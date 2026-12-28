import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type Request, type Response, type NextFunction } from 'express';
import { and, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from './src/db/index.ts';
import {
  adminAuditLogs,
  aiMessages,
  calendarEvents,
  clientMessages,
  clients,
  collaborators,
  contractFiles,
  contracts,
  documentFiles,
  documents,
  expenseFiles,
  expenses,
  invoices,
  missions,
  notifications,
  payments,
  quotes,
  recurringInvoices,
  services,
  subscriptionPayments,
  taskFiles,
  tasks,
  timeEntries,
  users,
  workspaces,
  type DeliverableItem,
  type LineItem,
} from './src/db/schema.ts';
import {
  getOrCreateWorkspaceForFirebaseUser,
  getWorkspaceSnapshot,
  logActivity,
} from './src/db/workspace.ts';
import { seedWorkspaceDemoData } from './src/db/seed.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import { ai, GEMINI_ASSISTANT_MODEL } from './src/lib/gemini.ts';
import { hasPlanAccess, normalizePlan, PLAN_LABELS } from './src/lib/plans.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import type { SubscriptionPlan } from './src/types/app.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', 1);

const defaultJsonParser = express.json({ limit: '2mb' });
const documentUploadJsonParser = express.json({ limit: '12mb' });
app.use((req: Request, res: Response, next: NextFunction) => {
  if (
    (req.method === 'POST' &&
      (req.path === '/api/documents/upload' ||
        req.path === '/api/contracts/upload' ||
        req.path === '/api/expenses/upload' ||
        req.path === '/api/tasks/upload')) ||
    (req.method === 'PUT' &&
      (/^\/api\/documents\/\d+\/attachment$/.test(req.path) ||
        /^\/api\/contracts\/\d+\/attachment$/.test(req.path) ||
        /^\/api\/expenses\/\d+\/attachment$/.test(req.path) ||
        /^\/api\/tasks\/\d+\/attachment$/.test(req.path)))
  ) {
    documentUploadJsonParser(req, res, next);
    return;
  }
  defaultJsonParser(req, res, next);
});

const MAX_DOCUMENT_BYTES = 8 * 1024 * 1024; // 8 MB max binary attachment
const ALLOWED_DOCUMENT_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'text/plain',
  'text/csv',
  'application/rtf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.oasis.opendocument.text',
  'application/vnd.oasis.opendocument.spreadsheet',
  'application/vnd.oasis.opendocument.presentation',
  'application/zip',
  'application/x-zip-compressed',
]);
const PREVIEWABLE_DOCUMENT_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

const sanitizeDownloadFileName = (raw: string) => {
  const cleaned = path
    .basename(String(raw || 'document'))
    .replace(/[\r\n\0"<>|:*?\\/]+/g, '_')
    .trim();
  return cleaned.slice(0, 180) || 'document';
};

const isSafeHttpUrl = (raw: string): boolean => {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
};

const formatBytesLabel = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`;
};

const decodeBase64Attachment = (raw: string): Buffer | null => {
  const stripped = raw.includes(',') && raw.startsWith('data:') ? raw.slice(raw.indexOf(',') + 1) : raw;
  const compact = stripped.replace(/\s+/g, '');
  if (!compact || !/^[A-Za-z0-9+/]+={0,2}$/.test(compact)) return null;
  const buf = Buffer.from(compact, 'base64');
  if (buf.length === 0 || buf.length > MAX_DOCUMENT_BYTES) return null;
  return buf;
};

const inferSafeMimeType = (fileName: string, providedMime: string): string | null => {
  const normalized = String(providedMime || '').split(';')[0].trim().toLowerCase();
  if (ALLOWED_DOCUMENT_MIME_TYPES.has(normalized)) return normalized;
  const ext = path.extname(fileName).toLowerCase();
  const byExt: Record<string, string> = {
    '.pdf': 'application/pdf',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.txt': 'text/plain',
    '.csv': 'text/csv',
    '.rtf': 'application/rtf',
    '.doc': 'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.xls': 'application/vnd.ms-excel',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.ppt': 'application/vnd.ms-powerpoint',
    '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    '.odt': 'application/vnd.oasis.opendocument.text',
    '.ods': 'application/vnd.oasis.opendocument.spreadsheet',
    '.odp': 'application/vnd.oasis.opendocument.presentation',
    '.zip': 'application/zip',
  };
  return byExt[ext] ?? null;
};

const sendDocumentFile = (
  res: Response,
  file: { fileName: string; mimeType: string; contentBase64: string },
  inlineRequested: boolean,
) => {
  const buf = Buffer.from(file.contentBase64, 'base64');
  const safeName = sanitizeDownloadFileName(file.fileName);
  const safeMime = ALLOWED_DOCUMENT_MIME_TYPES.has(file.mimeType)
    ? file.mimeType
    : 'application/octet-stream';
  const disposition =
    inlineRequested && PREVIEWABLE_DOCUMENT_MIME_TYPES.has(safeMime) ? 'inline' : 'attachment';
  const encodedName = encodeURIComponent(safeName);

  res.setHeader('Content-Type', safeMime);
  res.setHeader('Content-Length', String(buf.length));
  res.setHeader(
    'Content-Disposition',
    `${disposition}; filename="${safeName.replace(/"/g, '')}"; filename*=UTF-8''${encodedName}`,
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(buf);
};

const ACCOUNT_STATUS_MESSAGES: Record<string, string> = {
  pending:
    'Votre compte a bien été créé et est en attente d’approbation par l’administrateur de la plateforme.',
  suspended:
    'Votre compte a été temporairement suspendu par l’administrateur de la plateforme.',
  banned:
    'L’accès à votre compte a été définitivement révoqué par l’administrateur de la plateforme.',
};

// Attach workspace helper middleware after requireAuth
const attachWorkspace = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const uid = req.user?.uid;
    if (!uid) {
      res.status(401).json({ error: 'Utilisateur non authentifié.' });
      return;
    }
    const email = req.user?.email ?? '';
    const emailVerified = Boolean(req.user?.email_verified);
    const name = (req.user?.name as string | undefined) ?? '';
    const picture = (req.user?.picture as string | undefined) ?? '';
    const { user, workspace } = await getOrCreateWorkspaceForFirebaseUser(
      uid,
      email,
      name,
      picture,
      emailVerified,
    );
    req.dbUserId = user.id;
    req.workspaceId = workspace.id;
    req.dbUserRole = user.role;
    req.accountStatus = user.accountStatus;
    req.statusNote = user.statusNote;
    req.workspacePlan = normalizePlan(workspace.plan);
    req.preferredLanguage = user.preferredLanguage === 'en' ? 'en' : 'fr';

    if (user.accountStatus !== 'active') {
      res.status(403).json({
        error:
          ACCOUNT_STATUS_MESSAGES[user.accountStatus] ||
          'Votre compte n’est pas actif actuellement.',
        code: 'ACCOUNT_STATUS',
        accountStatus: user.accountStatus,
        statusNote: user.statusNote || '',
      });
      return;
    }

    // Server-enforced subscription expiration gate (super_admin is always exempt)
    if (
      user.role !== 'super_admin' &&
      workspace.subscriptionExpiresAt &&
      new Date(workspace.subscriptionExpiresAt).getTime() <= Date.now()
    ) {
      const expiredLabel = new Date(workspace.subscriptionExpiresAt).toLocaleDateString('fr-FR', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      });
      res.status(403).json({
        error:
          'Votre abonnement a expiré. Contactez l’administrateur de la plateforme pour renouveler votre accès.',
        code: 'ACCOUNT_STATUS',
        accountStatus: 'expired',
        statusNote: `Échéance dépassée le ${expiredLabel}`,
      });
      return;
    }
    next();
  } catch (err) {
    console.error('attachWorkspace error:', err);
    res.status(500).json({ error: 'Impossible d’initialiser votre espace professionnel.' });
  }
};

// Server-side RBAC check verifying real-time DB super_admin role
const requireSuperAdmin = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.dbUserId) {
      res.status(401).json({ error: 'Authentification requise.' });
      return;
    }
    const [fresh] = await db
      .select({ role: users.role, accountStatus: users.accountStatus })
      .from(users)
      .where(eq(users.id, req.dbUserId))
      .limit(1);

    if (!fresh || fresh.role !== 'super_admin' || fresh.accountStatus !== 'active') {
      res.status(403).json({ error: 'Accès réservé à l’administrateur de la plateforme.' });
      return;
    }
    next();
  } catch (err) {
    console.error('requireSuperAdmin error:', err);
    res.status(500).json({ error: 'Erreur lors de la vérification des droits.' });
  }
};

// Server-side subscription plan enforcement (super_admin is always exempt)
const requirePlan = (requiredPlan: SubscriptionPlan) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (req.dbUserRole === 'super_admin') {
      next();
      return;
    }
    const currentPlan = normalizePlan(req.workspacePlan);
    if (!hasPlanAccess(currentPlan, requiredPlan, false)) {
      const isEn = req.preferredLanguage === 'en';
      res.status(403).json({
        error: isEn
          ? `This feature requires the ${PLAN_LABELS[requiredPlan]} plan.`
          : `Cette fonctionnalité nécessite la formule ${PLAN_LABELS[requiredPlan]}.`,
        code: 'PLAN_REQUIRED',
        requiredPlan,
        currentPlan,
      });
      return;
    }
    next();
  };
};

// Verify that a workspace owner has access to the Client Portal (Business plan or super_admin)
const workspaceHasPortalAccess = async (
  workspaceId: number,
): Promise<{ allowed: boolean; currentPlan: SubscriptionPlan }> => {
  const [row] = await db
    .select({
      plan: workspaces.plan,
      ownerRole: users.role,
    })
    .from(workspaces)
    .innerJoin(users, eq(users.id, workspaces.ownerId))
    .where(eq(workspaces.id, workspaceId))
    .limit(1);

  if (!row) {
    return { allowed: false, currentPlan: 'starter' };
  }
  const currentPlan = normalizePlan(row.plan);
  const allowed =
    row.ownerRole === 'super_admin' || hasPlanAccess(currentPlan, 'business', false);
  return { allowed, currentPlan };
};

const parseId = (raw: string | undefined): number | null => {
  if (!raw) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
};

const lineItemSchema = z.object({
  id: z.string().min(1).max(80).default(() => crypto.randomUUID()),
  description: z.string().min(1).max(500),
  quantity: z.number().finite().positive().max(100000),
  unitPriceCents: z.number().int().min(-100000000000).max(100000000000),
  billingUnit: z.string().min(1).max(40).default('forfait'),
  serviceId: z.number().int().positive().nullable().optional(),
});

const computeDocumentTotals = (
  items: LineItem[],
  discountPercent: number,
  taxRate: number,
) => {
  const rawSubtotal = items.reduce(
    (sum, item) => sum + Math.round(item.quantity * item.unitPriceCents),
    0,
  );
  const clampedDiscount = Math.max(0, Math.min(100, discountPercent || 0));
  const subtotalCents = Math.round(rawSubtotal * (1 - clampedDiscount / 100));
  const clampedTax = Math.max(0, Math.min(100, taxRate || 0));
  const taxCents = Math.round(subtotalCents * (clampedTax / 100));
  const totalCents = subtotalCents + taxCents;
  return { subtotalCents, taxCents, totalCents };
};

const nextRefNumber = (prefix: string, count: number) => {
  const year = new Date().getFullYear();
  return `${prefix}-${year}-${String(count + 1).padStart(3, '0')}`;
};

const formatServerCurrency = (cents: number, currency = 'XAF') => {
  const amount = cents / 100;
  if (currency === 'XAF' || currency === 'XOF') {
    return `${Math.round(amount).toLocaleString('fr-FR')} FCFA`;
  }
  const symbol =
    currency === 'EUR' ? '€' : currency === 'USD' ? '$' : currency === 'GBP' ? '£' : currency;
  return `${amount.toFixed(2)} ${symbol}`;
};

const handleError = (res: Response, error: unknown, fallback: string) => {
  console.error(fallback, error);
  res.status(500).json({ error: fallback });
};

// ---------------- PUBLIC CLIENT PORTAL ROUTES ----------------

app.get('/api/portal/:token', async (req: Request, res: Response) => {
  try {
    const token = String(req.params.token ?? '').trim();
    if (!token || token.length < 12) {
      res.status(404).json({ error: 'Lien de portail invalide.' });
      return;
    }

    const [client] = await db
      .select({
        id: clients.id,
        workspaceId: clients.workspaceId,
        companyName: clients.companyName,
        contactName: clients.contactName,
        email: clients.email,
        city: clients.city,
        country: clients.country,
      })
      .from(clients)
      .where(eq(clients.portalToken, token))
      .limit(1);

    if (!client) {
      res.status(404).json({ error: 'Portail client introuvable.' });
      return;
    }

    const portalAccess = await workspaceHasPortalAccess(client.workspaceId);
    if (!portalAccess.allowed) {
      res.status(403).json({
        error: 'Ce portail client est réservé à la formule Business.',
        code: 'PLAN_REQUIRED',
        requiredPlan: 'business',
        currentPlan: portalAccess.currentPlan,
      });
      return;
    }

    const [workspace] = await db
      .select({
        name: workspaces.name,
        ownerTitle: workspaces.ownerTitle,
        email: workspaces.email,
        phone: workspaces.phone,
        currency: workspaces.currency,
        legalName: workspaces.legalName,
      })
      .from(workspaces)
      .where(eq(workspaces.id, client.workspaceId))
      .limit(1);

    const [clientQuotes, clientInvoices, clientMissions, clientDocs, clientMsgs] =
      await Promise.all([
        db
          .select()
          .from(quotes)
          .where(and(eq(quotes.workspaceId, client.workspaceId), eq(quotes.clientId, client.id)))
          .orderBy(desc(quotes.createdAt)),
        db
          .select()
          .from(invoices)
          .where(and(eq(invoices.workspaceId, client.workspaceId), eq(invoices.clientId, client.id)))
          .orderBy(desc(invoices.createdAt)),
        db
          .select({
            id: missions.id,
            title: missions.title,
            objectives: missions.objectives,
            scope: missions.scope,
            status: missions.status,
            progress: missions.progress,
            startDate: missions.startDate,
            endDate: missions.endDate,
            deliverables: missions.deliverables,
          })
          .from(missions)
          .where(and(eq(missions.workspaceId, client.workspaceId), eq(missions.clientId, client.id)))
          .orderBy(desc(missions.createdAt)),
        db
          .select({
            id: documents.id,
            name: documents.name,
            category: documents.category,
            fileSizeLabel: documents.fileSizeLabel,
            mimeType: documents.mimeType,
            attachmentType: documents.attachmentType,
            externalUrl: documents.externalUrl,
            fileName: documents.fileName,
            fileSizeBytes: documents.fileSizeBytes,
            contentNote: documents.contentNote,
            createdAt: documents.createdAt,
          })
          .from(documents)
          .where(
            and(
              eq(documents.workspaceId, client.workspaceId),
              eq(documents.clientId, client.id),
              eq(documents.sharedWithClient, true),
              eq(documents.archived, false),
            ),
          )
          .orderBy(desc(documents.createdAt)),
        db
          .select()
          .from(clientMessages)
          .where(
            and(
              eq(clientMessages.workspaceId, client.workspaceId),
              eq(clientMessages.clientId, client.id),
            ),
          )
          .orderBy(clientMessages.createdAt),
      ]);

    const visibleMissions = clientMissions.map((m) => ({
      ...m,
      deliverables: (m.deliverables ?? []).filter((d) => d.sharedWithClient),
    }));

    const safeDocs = clientDocs.map((doc) => ({
      ...doc,
      externalUrl: doc.attachmentType === 'link' && isSafeHttpUrl(doc.externalUrl) ? doc.externalUrl : '',
    }));

    res.json({
      workspace,
      client: {
        id: client.id,
        companyName: client.companyName,
        contactName: client.contactName,
        email: client.email,
        city: client.city,
        country: client.country,
      },
      quotes: clientQuotes.filter((q) => q.status !== 'brouillon'),
      invoices: clientInvoices.filter((i) => i.status !== 'brouillon'),
      missions: visibleMissions,
      documents: safeDocs,
      messages: clientMsgs,
    });
  } catch (error) {
    handleError(res, error, 'Impossible de charger le portail client.');
  }
});

app.get('/api/portal/:token/documents/:docId/download', async (req: Request, res: Response) => {
  try {
    const token = String(req.params.token ?? '').trim();
    const docId = parseId(req.params.docId);
    if (!token || token.length < 12 || !docId) {
      res.status(404).json({ error: 'Document introuvable.' });
      return;
    }

    const [client] = await db
      .select({ id: clients.id, workspaceId: clients.workspaceId })
      .from(clients)
      .where(eq(clients.portalToken, token))
      .limit(1);

    if (!client) {
      res.status(404).json({ error: 'Portail client introuvable.' });
      return;
    }

    const portalAccess = await workspaceHasPortalAccess(client.workspaceId);
    if (!portalAccess.allowed) {
      res.status(403).json({
        error: 'Ce portail client est réservé à la formule Business.',
        code: 'PLAN_REQUIRED',
      });
      return;
    }

    const [doc] = await db
      .select({
        id: documents.id,
        attachmentType: documents.attachmentType,
      })
      .from(documents)
      .where(
        and(
          eq(documents.id, docId),
          eq(documents.workspaceId, client.workspaceId),
          eq(documents.clientId, client.id),
          eq(documents.sharedWithClient, true),
          eq(documents.archived, false),
        ),
      )
      .limit(1);

    if (!doc || doc.attachmentType !== 'file') {
      res.status(404).json({ error: 'Pièce jointe introuvable.' });
      return;
    }

    const [file] = await db
      .select({
        fileName: documentFiles.fileName,
        mimeType: documentFiles.mimeType,
        contentBase64: documentFiles.contentBase64,
      })
      .from(documentFiles)
      .where(and(eq(documentFiles.documentId, doc.id), eq(documentFiles.workspaceId, client.workspaceId)))
      .limit(1);

    if (!file) {
      res.status(404).json({ error: 'Fichier introuvable.' });
      return;
    }

    sendDocumentFile(res, file, req.query.inline === '1');
  } catch (error) {
    handleError(res, error, 'Impossible de télécharger ce document.');
  }
});

app.post('/api/portal/:token/quotes/:quoteId/respond', async (req: Request, res: Response) => {
  try {
    const token = String(req.params.token ?? '').trim();
    const quoteId = parseId(req.params.quoteId);
    const parsed = z.object({ action: z.enum(['accepte', 'refuse']) }).safeParse(req.body);
    if (!token || !quoteId || !parsed.success) {
      res.status(400).json({ error: 'Paramètres invalides.' });
      return;
    }

    const [client] = await db
      .select()
      .from(clients)
      .where(eq(clients.portalToken, token))
      .limit(1);
    if (!client) {
      res.status(404).json({ error: 'Portail client introuvable.' });
      return;
    }

    const portalAccess = await workspaceHasPortalAccess(client.workspaceId);
    if (!portalAccess.allowed) {
      res.status(403).json({
        error: 'Ce portail client est réservé à la formule Business.',
        code: 'PLAN_REQUIRED',
        requiredPlan: 'business',
        currentPlan: portalAccess.currentPlan,
      });
      return;
    }

    const [updated] = await db
      .update(quotes)
      .set({ status: parsed.data.action })
      .where(
        and(
          eq(quotes.id, quoteId),
          eq(quotes.workspaceId, client.workspaceId),
          eq(quotes.clientId, client.id),
        ),
      )
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Devis introuvable.' });
      return;
    }

    await db.insert(notifications).values({
      workspaceId: client.workspaceId,
      title:
        parsed.data.action === 'accepte'
          ? `Devis ${updated.reference} accepté`
          : `Devis ${updated.reference} refusé`,
      description: `${client.companyName} a répondu via le portail client.`,
      category: 'devis',
    });

    await logActivity(
      client.workspaceId,
      parsed.data.action === 'accepte' ? 'Devis accepté (portail client)' : 'Devis refusé (portail client)',
      'devis',
      `${updated.reference} — ${client.companyName}`,
    );

    res.json({ quote: updated });
  } catch (error) {
    handleError(res, error, 'Impossible de mettre à jour le devis.');
  }
});

app.post('/api/portal/:token/messages', async (req: Request, res: Response) => {
  try {
    const token = String(req.params.token ?? '').trim();
    const parsed = z
      .object({
        message: z.string().min(1).max(2000),
        missionId: z.number().int().positive().nullable().optional(),
      })
      .safeParse(req.body);
    if (!token || !parsed.success) {
      res.status(400).json({ error: 'Message invalide.' });
      return;
    }

    const [client] = await db
      .select()
      .from(clients)
      .where(eq(clients.portalToken, token))
      .limit(1);
    if (!client) {
      res.status(404).json({ error: 'Portail client introuvable.' });
      return;
    }

    const portalAccess = await workspaceHasPortalAccess(client.workspaceId);
    if (!portalAccess.allowed) {
      res.status(403).json({
        error: 'Ce portail client est réservé à la formule Business.',
        code: 'PLAN_REQUIRED',
        requiredPlan: 'business',
        currentPlan: portalAccess.currentPlan,
      });
      return;
    }

    const [created] = await db
      .insert(clientMessages)
      .values({
        workspaceId: client.workspaceId,
        clientId: client.id,
        missionId: parsed.data.missionId ?? null,
        authorType: 'client',
        authorName: client.contactName || client.companyName,
        message: parsed.data.message.trim(),
      })
      .returning();

    await db.insert(notifications).values({
      workspaceId: client.workspaceId,
      title: `Nouveau message de ${client.companyName}`,
      description: parsed.data.message.slice(0, 120),
      category: 'mission',
    });

    res.status(201).json({ message: created });
  } catch (error) {
    handleError(res, error, 'Impossible d’envoyer le message.');
  }
});

// ---------------- USER LANGUAGE PREFERENCE (WORKS FOR ALL AUTHENTICATED USERS) ----------------

app.patch('/api/me/language', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = z.object({ language: z.enum(['fr', 'en']) }).safeParse(req.body);
    if (!parsed.success || !req.user?.uid) {
      res.status(400).json({ error: 'Invalid language / Langue invalide.' });
      return;
    }
    const [updated] = await db
      .update(users)
      .set({ preferredLanguage: parsed.data.language })
      .where(eq(users.uid, req.user.uid))
      .returning({ preferredLanguage: users.preferredLanguage });
    res.json({ preferredLanguage: updated?.preferredLanguage || parsed.data.language });
  } catch (error) {
    handleError(res, error, 'Impossible d’enregistrer la langue.');
  }
});

// ---------------- PROTECTED WORKSPACE ROUTES ----------------

const api = express.Router();
api.use(requireAuth, attachWorkspace);

// Health / Full workspace snapshot
api.get('/workspace', async (req: AuthRequest, res: Response) => {
  try {
    const snapshot = await getWorkspaceSnapshot(req.dbUserId!, req.workspaceId!);
    res.json(snapshot);
  } catch (error) {
    handleError(res, error, 'Impossible de charger votre espace de travail.');
  }
});

api.patch('/workspace', async (req: AuthRequest, res: Response) => {
  try {
    const schema = z.object({
      name: z.string().min(1).max(120).optional(),
      tagline: z.string().max(240).optional(),
      ownerTitle: z.string().max(160).optional(),
      country: z.string().max(80).optional(),
      currency: z.string().min(3).max(6).optional(),
      taxRate: z.number().min(0).max(50).optional(),
      legalName: z.string().max(180).optional(),
      siret: z.string().max(60).optional(),
      vatNumber: z.string().max(60).optional(),
      address: z.string().max(260).optional(),
      phone: z.string().max(60).optional(),
      email: z.string().max(160).optional(),
      iban: z.string().max(80).optional(),
      quotePrefix: z.string().min(1).max(12).optional(),
      invoicePrefix: z.string().min(1).max(12).optional(),
      logoDataUrl: z.string().max(720000).optional(),
      pdfAccentColor: z
        .string()
        .regex(/^#[0-9a-fA-F]{6}$/)
        .optional(),
      defaultQuoteTerms: z.string().max(1000).optional(),
      defaultInvoiceTerms: z.string().max(1000).optional(),
      pdfFooterNote: z.string().max(300).optional(),
      dashboardPrefs: z
        .object({
          showPipeline: z.boolean(),
          showRevenueChart: z.boolean(),
          showTasks: z.boolean(),
          showDeadlines: z.boolean(),
          showPendingQuotes: z.boolean(),
        })
        .optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Paramètres invalides.' });
      return;
    }

    const updatePayload = { ...parsed.data };
    if (updatePayload.logoDataUrl !== undefined) {
      const rawLogo = updatePayload.logoDataUrl.trim();
      if (!rawLogo) {
        updatePayload.logoDataUrl = '';
      } else {
        const match = /^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/=]+)$/.exec(rawLogo);
        if (!match) {
          res.status(400).json({ error: 'Format de logo invalide (PNG ou JPEG uniquement).' });
          return;
        }
        const mime = match[1];
        const decoded = Buffer.from(match[2], 'base64');
        if (decoded.length === 0 || decoded.length > 512 * 1024) {
          res.status(400).json({ error: 'Le logo ne doit pas dépasser 512 Ko.' });
          return;
        }
        const isPng =
          decoded.length >= 8 &&
          decoded[0] === 0x89 &&
          decoded[1] === 0x50 &&
          decoded[2] === 0x4e &&
          decoded[3] === 0x47 &&
          decoded[4] === 0x0d &&
          decoded[5] === 0x0a &&
          decoded[6] === 0x1a &&
          decoded[7] === 0x0a;
        const isJpeg =
          decoded.length >= 3 &&
          decoded[0] === 0xff &&
          decoded[1] === 0xd8 &&
          decoded[2] === 0xff;
        if ((mime === 'image/png' && !isPng) || (mime === 'image/jpeg' && !isJpeg)) {
          res.status(400).json({ error: 'Contenu du logo invalide ou corrompu.' });
          return;
        }
        updatePayload.logoDataUrl = `data:${mime};base64,${decoded.toString('base64')}`;
      }
    }

    if (updatePayload.pdfAccentColor !== undefined) {
      updatePayload.pdfAccentColor = updatePayload.pdfAccentColor.toUpperCase();
    }

    const [updated] = await db
      .update(workspaces)
      .set(updatePayload)
      .where(eq(workspaces.id, req.workspaceId!))
      .returning();

    res.json({ workspace: updated });
  } catch (error) {
    handleError(res, error, 'Impossible d’enregistrer les paramètres.');
  }
});

api.post('/workspace/seed', async (req: AuthRequest, res: Response) => {
  try {
    const name = (req.user?.name as string | undefined) ?? 'Consultant';
    await seedWorkspaceDemoData(req.workspaceId!, name);
    const snapshot = await getWorkspaceSnapshot(req.dbUserId!, req.workspaceId!);
    res.json(snapshot);
  } catch (error) {
    handleError(res, error, 'Impossible d’initialiser les données de démonstration.');
  }
});

api.get('/workspace/export', async (req: AuthRequest, res: Response) => {
  try {
    const snapshot = await getWorkspaceSnapshot(req.dbUserId!, req.workspaceId!);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="manaja-export.json"');
    res.send(JSON.stringify(snapshot, null, 2));
  } catch (error) {
    handleError(res, error, 'Impossible d’exporter vos données.');
  }
});

// ---- CLIENTS & PROSPECTS (CRM) ----
const clientSchema = z.object({
  type: z.enum(['prospect', 'client']).default('prospect'),
  status: z.enum(['active', 'inactive']).default('active'),
  pipelineStage: z
    .enum([
      'nouveau',
      'premier_contact',
      'besoin_identifie',
      'proposition',
      'devis_envoye',
      'negociation',
      'gagne',
      'perdu',
    ])
    .default('nouveau'),
  companyName: z.string().min(1).max(160),
  contactName: z.string().max(160).default(''),
  email: z.string().max(160).default(''),
  phone: z.string().max(60).default(''),
  address: z.string().max(260).default(''),
  city: z.string().max(120).default(''),
  country: z.string().max(80).default('Cameroun'),
  source: z.string().max(80).default('Recommandation'),
  estimatedValueCents: z.number().int().min(0).max(100000000000).default(0),
  notes: z.string().max(4000).default(''),
});

api.post('/clients', async (req: AuthRequest, res: Response) => {
  try {
    const parsed = clientSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Données client invalides.' });
      return;
    }
    const [created] = await db
      .insert(clients)
      .values({
        ...parsed.data,
        workspaceId: req.workspaceId!,
        portalToken: crypto.randomBytes(16).toString('hex'),
      })
      .returning();
    await logActivity(
      req.workspaceId!,
      parsed.data.type === 'client' ? 'Nouveau client créé' : 'Nouveau prospect ajouté',
      'client',
      created.companyName,
    );
    res.status(201).json({ client: created });
  } catch (error) {
    handleError(res, error, 'Impossible de créer cette fiche.');
  }
});

api.patch('/clients/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    const parsed = clientSchema.partial().safeParse(req.body);
    if (!id || !parsed.success) {
      res.status(400).json({ error: 'Données invalides.' });
      return;
    }
    const [updated] = await db
      .update(clients)
      .set(parsed.data)
      .where(and(eq(clients.id, id), eq(clients.workspaceId, req.workspaceId!)))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Fiche introuvable.' });
      return;
    }
    res.json({ client: updated });
  } catch (error) {
    handleError(res, error, 'Impossible de mettre à jour cette fiche.');
  }
});

api.post('/clients/:id/convert', async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const [updated] = await db
      .update(clients)
      .set({ type: 'client', status: 'active', pipelineStage: 'gagne' })
      .where(and(eq(clients.id, id), eq(clients.workspaceId, req.workspaceId!)))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Prospect introuvable.' });
      return;
    }
    await logActivity(req.workspaceId!, 'Prospect converti en client', 'client', updated.companyName);
    res.json({ client: updated });
  } catch (error) {
    handleError(res, error, 'Impossible de convertir le prospect.');
  }
});

api.delete('/clients/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    await db
      .delete(clients)
      .where(and(eq(clients.id, id), eq(clients.workspaceId, req.workspaceId!)));
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error, 'Impossible de supprimer cette fiche.');
  }
});

// ---- SERVICES ----
const serviceSchema = z.object({
  name: z.string().min(1).max(160),
  description: z.string().max(2000).default(''),
  category: z.string().max(80).default('Conseil'),
  unitPriceCents: z.number().int().min(0).max(100000000000),
  billingUnit: z.enum(['heure', 'jour', 'forfait', 'mois', 'unite']).default('jour'),
  estimatedDuration: z.string().max(80).default(''),
  terms: z.string().max(1000).default(''),
  isActive: z.boolean().default(true),
});

api.post('/services', async (req: AuthRequest, res: Response) => {
  try {
    const parsed = serviceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Données de service invalides.' });
      return;
    }
    const [created] = await db
      .insert(services)
      .values({ ...parsed.data, workspaceId: req.workspaceId! })
      .returning();
    await logActivity(req.workspaceId!, 'Service ajouté au catalogue', 'service', created.name);
    res.status(201).json({ service: created });
  } catch (error) {
    handleError(res, error, 'Impossible de créer ce service.');
  }
});

api.patch('/services/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    const parsed = serviceSchema.partial().safeParse(req.body);
    if (!id || !parsed.success) {
      res.status(400).json({ error: 'Données invalides.' });
      return;
    }
    const [updated] = await db
      .update(services)
      .set(parsed.data)
      .where(and(eq(services.id, id), eq(services.workspaceId, req.workspaceId!)))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Service introuvable.' });
      return;
    }
    res.json({ service: updated });
  } catch (error) {
    handleError(res, error, 'Impossible de mettre à jour ce service.');
  }
});

api.delete('/services/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    await db
      .delete(services)
      .where(and(eq(services.id, id), eq(services.workspaceId, req.workspaceId!)));
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error, 'Impossible de supprimer ce service.');
  }
});

// ---- QUOTES (DEVIS) ----
const quoteSchema = z.object({
  clientId: z.number().int().positive(),
  title: z.string().min(1).max(200),
  status: z
    .enum(['brouillon', 'envoye', 'en_attente', 'accepte', 'refuse', 'expire'])
    .default('brouillon'),
  issueDate: z.string().min(8).max(20),
  validUntil: z.string().min(8).max(20),
  discountPercent: z.number().min(0).max(100).default(0),
  taxRate: z.number().min(0).max(50).default(19.25),
  items: z.array(lineItemSchema).min(1),
  terms: z.string().max(2000).default(''),
  notes: z.string().max(2000).default(''),
});

api.post('/quotes', async (req: AuthRequest, res: Response) => {
  try {
    const parsed = quoteSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Données du devis invalides.' });
      return;
    }
    const [client] = await db
      .select({ id: clients.id })
      .from(clients)
      .where(and(eq(clients.id, parsed.data.clientId), eq(clients.workspaceId, req.workspaceId!)))
      .limit(1);
    if (!client) {
      res.status(404).json({ error: 'Client introuvable.' });
      return;
    }

    const [ws] = await db.select().from(workspaces).where(eq(workspaces.id, req.workspaceId!)).limit(1);
    const [{ cnt }] = await db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(quotes)
      .where(eq(quotes.workspaceId, req.workspaceId!));

    const totals = computeDocumentTotals(
      parsed.data.items,
      parsed.data.discountPercent,
      parsed.data.taxRate,
    );

    const [created] = await db
      .insert(quotes)
      .values({
        workspaceId: req.workspaceId!,
        reference: nextRefNumber(ws?.quotePrefix || 'DEV', cnt),
        ...parsed.data,
        ...totals,
      })
      .returning();

    await logActivity(req.workspaceId!, 'Devis créé', 'devis', `${created.reference} — ${created.title}`);
    res.status(201).json({ quote: created });
  } catch (error) {
    handleError(res, error, 'Impossible de créer le devis.');
  }
});

api.patch('/quotes/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    const parsed = quoteSchema.partial().safeParse(req.body);
    if (!id || !parsed.success) {
      res.status(400).json({ error: 'Données invalides.' });
      return;
    }
    const [existing] = await db
      .select()
      .from(quotes)
      .where(and(eq(quotes.id, id), eq(quotes.workspaceId, req.workspaceId!)))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Devis introuvable.' });
      return;
    }
    const items = parsed.data.items ?? existing.items;
    const discountPercent = parsed.data.discountPercent ?? existing.discountPercent;
    const taxRate = parsed.data.taxRate ?? existing.taxRate;
    const totals = computeDocumentTotals(items, discountPercent, taxRate);

    const [updated] = await db
      .update(quotes)
      .set({ ...parsed.data, ...totals })
      .where(and(eq(quotes.id, id), eq(quotes.workspaceId, req.workspaceId!)))
      .returning();

    res.json({ quote: updated });
  } catch (error) {
    handleError(res, error, 'Impossible de mettre à jour le devis.');
  }
});

api.post('/quotes/:id/convert-to-mission', async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const [quote] = await db
      .select()
      .from(quotes)
      .where(and(eq(quotes.id, id), eq(quotes.workspaceId, req.workspaceId!)))
      .limit(1);
    if (!quote) {
      res.status(404).json({ error: 'Devis introuvable.' });
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const end = new Date();
    end.setDate(end.getDate() + 30);

    const [mission] = await db
      .insert(missions)
      .values({
        workspaceId: req.workspaceId!,
        clientId: quote.clientId,
        quoteId: quote.id,
        title: quote.title,
        objectives: `Mission créée depuis le devis ${quote.reference}.`,
        scope: quote.items.map((it) => `${it.description} (×${it.quantity})`).join('\n'),
        status: 'a_planifier',
        progress: 0,
        startDate: today,
        endDate: end.toISOString().slice(0, 10),
        budgetCents: quote.subtotalCents,
        costCents: 0,
        deliverables: quote.items.slice(0, 5).map((it) => ({
          id: crypto.randomUUID(),
          label: it.description,
          completed: false,
          sharedWithClient: true,
        })),
        notes: quote.notes,
      })
      .returning();

    await db
      .update(quotes)
      .set({ status: 'accepte' })
      .where(eq(quotes.id, quote.id));

    await db
      .update(clients)
      .set({ type: 'client', status: 'active', pipelineStage: 'gagne' })
      .where(eq(clients.id, quote.clientId));

    await logActivity(req.workspaceId!, 'Devis converti en mission', 'mission', mission.title);
    res.status(201).json({ mission });
  } catch (error) {
    handleError(res, error, 'Impossible de convertir ce devis en mission.');
  }
});

api.post('/quotes/:id/convert-to-invoice', async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const [quote] = await db
      .select()
      .from(quotes)
      .where(and(eq(quotes.id, id), eq(quotes.workspaceId, req.workspaceId!)))
      .limit(1);
    if (!quote) {
      res.status(404).json({ error: 'Devis introuvable.' });
      return;
    }

    const [ws] = await db.select().from(workspaces).where(eq(workspaces.id, req.workspaceId!)).limit(1);
    const [{ cnt }] = await db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(invoices)
      .where(eq(invoices.workspaceId, req.workspaceId!));

    const today = new Date().toISOString().slice(0, 10);
    const due = new Date();
    due.setDate(due.getDate() + 30);

    const [invoice] = await db
      .insert(invoices)
      .values({
        workspaceId: req.workspaceId!,
        clientId: quote.clientId,
        quoteId: quote.id,
        missionId: null,
        reference: nextRefNumber(ws?.invoicePrefix || 'FAC', cnt),
        type: 'facture',
        title: quote.title,
        status: 'emise',
        issueDate: today,
        dueDate: due.toISOString().slice(0, 10),
        discountPercent: quote.discountPercent,
        taxRate: quote.taxRate,
        subtotalCents: quote.subtotalCents,
        taxCents: quote.taxCents,
        totalCents: quote.totalCents,
        paidCents: 0,
        items: quote.items,
        terms: quote.terms || 'Règlement à 30 jours date de facture.',
        notes: quote.notes,
      })
      .returning();

    await db.update(quotes).set({ status: 'accepte' }).where(eq(quotes.id, quote.id));
    await logActivity(req.workspaceId!, 'Devis converti en facture', 'facture', invoice.reference);
    res.status(201).json({ invoice });
  } catch (error) {
    handleError(res, error, 'Impossible de convertir ce devis en facture.');
  }
});

api.delete('/quotes/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    await db
      .delete(quotes)
      .where(and(eq(quotes.id, id), eq(quotes.workspaceId, req.workspaceId!)));
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error, 'Impossible de supprimer ce devis.');
  }
});

// ---- MISSIONS ----
const deliverableSchema = z.object({
  id: z.string().min(1).max(80).default(() => crypto.randomUUID()),
  label: z.string().min(1).max(240),
  completed: z.boolean().default(false),
  sharedWithClient: z.boolean().default(true),
  dueDate: z.string().max(20).optional(),
});

const missionSchema = z.object({
  clientId: z.number().int().positive(),
  quoteId: z.number().int().positive().nullable().optional(),
  title: z.string().min(1).max(200),
  objectives: z.string().max(2000).default(''),
  scope: z.string().max(3000).default(''),
  status: z
    .enum([
      'a_planifier',
      'en_attente',
      'en_cours',
      'en_revision',
      'en_pause',
      'terminee',
      'annulee',
    ])
    .default('a_planifier'),
  progress: z.number().int().min(0).max(100).default(0),
  startDate: z.string().min(8).max(20),
  endDate: z.string().min(8).max(20),
  budgetCents: z.number().int().min(0).max(100000000000).default(0),
  costCents: z.number().int().min(0).max(100000000000).default(0),
  deliverables: z.array(deliverableSchema).default([]),
  notes: z.string().max(3000).default(''),
});

api.post('/missions', async (req: AuthRequest, res: Response) => {
  try {
    const parsed = missionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Données de mission invalides.' });
      return;
    }
    const [created] = await db
      .insert(missions)
      .values({ ...parsed.data, workspaceId: req.workspaceId! })
      .returning();
    await logActivity(req.workspaceId!, 'Mission créée', 'mission', created.title);
    res.status(201).json({ mission: created });
  } catch (error) {
    handleError(res, error, 'Impossible de créer cette mission.');
  }
});

api.patch('/missions/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    const parsed = missionSchema.partial().safeParse(req.body);
    if (!id || !parsed.success) {
      res.status(400).json({ error: 'Données invalides.' });
      return;
    }
    const dataToUpdate: Record<string, unknown> = { ...parsed.data };
    if (parsed.data.deliverables && parsed.data.progress === undefined) {
      const ds: DeliverableItem[] = parsed.data.deliverables;
      if (ds.length > 0) {
        dataToUpdate.progress = Math.round((ds.filter((d) => d.completed).length / ds.length) * 100);
      }
    }
    const [updated] = await db
      .update(missions)
      .set(dataToUpdate)
      .where(and(eq(missions.id, id), eq(missions.workspaceId, req.workspaceId!)))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Mission introuvable.' });
      return;
    }
    res.json({ mission: updated });
  } catch (error) {
    handleError(res, error, 'Impossible de mettre à jour la mission.');
  }
});

api.delete('/missions/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    await db
      .delete(missions)
      .where(and(eq(missions.id, id), eq(missions.workspaceId, req.workspaceId!)));
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error, 'Impossible de supprimer la mission.');
  }
});

// ---- TASKS ----
const taskSchema = z.object({
  missionId: z.number().int().positive().nullable().optional(),
  clientId: z.number().int().positive().nullable().optional(),
  assigneeId: z.number().int().positive().nullable().optional(),
  title: z.string().min(1).max(200),
  description: z.string().max(2000).default(''),
  category: z.string().max(80).default('Opérationnel'),
  priority: z.enum(['faible', 'normale', 'elevee', 'urgente']).default('normale'),
  status: z.enum(['a_faire', 'en_cours', 'en_revision', 'terminee']).default('a_faire'),
  dueDate: z.string().min(8).max(20),
  attachmentLabel: z.string().max(200).default(''),
  attachmentType: z.enum(['none', 'file', 'link']).optional(),
  externalUrl: z.string().max(2000).optional(),
});

const taskUploadSchema = z.object({
  missionId: z.number().int().positive().nullable().optional(),
  clientId: z.number().int().positive().nullable().optional(),
  assigneeId: z.number().int().positive().nullable().optional(),
  title: z.string().min(1).max(200),
  description: z.string().max(2000).default(''),
  category: z.string().max(80).default('Opérationnel'),
  priority: z.enum(['faible', 'normale', 'elevee', 'urgente']).default('normale'),
  status: z.enum(['a_faire', 'en_cours', 'en_revision', 'terminee']).default('a_faire'),
  dueDate: z.string().min(8).max(20),
  fileName: z.string().min(1).max(220),
  mimeType: z.string().max(150).default('application/octet-stream'),
  contentBase64: z.string().min(1),
});

const assertWorkspaceAssignee = async (workspaceId: number, assigneeId?: number | null) => {
  if (!assigneeId) return true;
  const [found] = await db
    .select({ id: collaborators.id })
    .from(collaborators)
    .where(and(eq(collaborators.id, assigneeId), eq(collaborators.workspaceId, workspaceId)))
    .limit(1);
  return Boolean(found);
};

api.post('/tasks', async (req: AuthRequest, res: Response) => {
  try {
    const parsed = taskSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Données de tâche invalides.' });
      return;
    }
    const refsOk =
      (await assertWorkspaceDocRefs(req.workspaceId!, parsed.data.clientId, parsed.data.missionId)) &&
      (await assertWorkspaceAssignee(req.workspaceId!, parsed.data.assigneeId));
    if (!refsOk) {
      res.status(400).json({ error: 'Client, mission ou collaborateur invalide.' });
      return;
    }
    const trimmedUrl = (parsed.data.externalUrl ?? '').trim();
    const isLink = parsed.data.attachmentType === 'link' || Boolean(trimmedUrl);
    if (isLink && !isSafeHttpUrl(trimmedUrl)) {
      res.status(400).json({ error: 'Le lien externe doit commencer par https:// ou http://.' });
      return;
    }
    const [created] = await db
      .insert(tasks)
      .values({
        workspaceId: req.workspaceId!,
        missionId: parsed.data.missionId ?? null,
        clientId: parsed.data.clientId ?? null,
        assigneeId: parsed.data.assigneeId ?? null,
        title: parsed.data.title,
        description: parsed.data.description,
        category: parsed.data.category,
        priority: parsed.data.priority,
        status: parsed.data.status,
        dueDate: parsed.data.dueDate,
        attachmentLabel: isLink ? 'Lien externe' : parsed.data.attachmentLabel,
        attachmentType: isLink ? 'link' : 'none',
        externalUrl: isLink ? trimmedUrl : '',
        fileName: '',
        fileSizeBytes: 0,
        mimeType: isLink ? 'text/uri-list' : 'application/octet-stream',
      })
      .returning();
    await logActivity(req.workspaceId!, 'Tâche créée', 'tache', created.title);
    res.status(201).json({ task: created });
  } catch (error) {
    handleError(res, error, 'Impossible de créer la tâche.');
  }
});

api.post('/tasks/upload', async (req: AuthRequest, res: Response) => {
  try {
    const parsed = taskUploadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Tâche ou pièce jointe invalide.' });
      return;
    }
    const refsOk =
      (await assertWorkspaceDocRefs(req.workspaceId!, parsed.data.clientId, parsed.data.missionId)) &&
      (await assertWorkspaceAssignee(req.workspaceId!, parsed.data.assigneeId));
    if (!refsOk) {
      res.status(400).json({ error: 'Client, mission ou collaborateur invalide.' });
      return;
    }
    const safeFileName = sanitizeDownloadFileName(parsed.data.fileName);
    const safeMime = inferSafeMimeType(safeFileName, parsed.data.mimeType);
    if (!safeMime) {
      res.status(400).json({
        error:
          'Format de fichier non autorisé. Formats acceptés : PDF, images (PNG, JPG, WEBP, GIF), Office, OpenDocument, TXT, CSV, RTF ou ZIP.',
      });
      return;
    }
    const buffer = decodeBase64Attachment(parsed.data.contentBase64);
    if (!buffer) {
      res.status(400).json({ error: 'Fichier vide, corrompu ou supérieur à 8 Mo.' });
      return;
    }
    const canonicalBase64 = buffer.toString('base64');
    const sizeBytes = buffer.length;

    const created = await db.transaction(async (tx) => {
      const [taskRow] = await tx
        .insert(tasks)
        .values({
          workspaceId: req.workspaceId!,
          missionId: parsed.data.missionId ?? null,
          clientId: parsed.data.clientId ?? null,
          assigneeId: parsed.data.assigneeId ?? null,
          title: parsed.data.title,
          description: parsed.data.description,
          category: parsed.data.category,
          priority: parsed.data.priority,
          status: parsed.data.status,
          dueDate: parsed.data.dueDate,
          attachmentLabel: safeFileName,
          attachmentType: 'file',
          externalUrl: '',
          fileName: safeFileName,
          fileSizeBytes: sizeBytes,
          mimeType: safeMime,
        })
        .returning();

      await tx.insert(taskFiles).values({
        taskId: taskRow.id,
        workspaceId: req.workspaceId!,
        fileName: safeFileName,
        mimeType: safeMime,
        sizeBytes,
        contentBase64: canonicalBase64,
      });

      return taskRow;
    });

    await logActivity(req.workspaceId!, 'Tâche créée', 'tache', created.title);
    res.status(201).json({ task: created });
  } catch (error) {
    handleError(res, error, 'Impossible de créer la tâche avec pièce jointe.');
  }
});

api.put('/tasks/:id/attachment', async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    const parsed = docReplaceAttachmentSchema.safeParse(req.body);
    if (!id || !parsed.success) {
      res.status(400).json({ error: 'Pièce jointe invalide.' });
      return;
    }
    const [existing] = await db
      .select({ id: tasks.id })
      .from(tasks)
      .where(and(eq(tasks.id, id), eq(tasks.workspaceId, req.workspaceId!)))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Tâche introuvable.' });
      return;
    }
    const safeFileName = sanitizeDownloadFileName(parsed.data.fileName);
    const safeMime = inferSafeMimeType(safeFileName, parsed.data.mimeType);
    if (!safeMime) {
      res.status(400).json({
        error:
          'Format de fichier non autorisé. Formats acceptés : PDF, images (PNG, JPG, WEBP, GIF), Office, OpenDocument, TXT, CSV, RTF ou ZIP.',
      });
      return;
    }
    const buffer = decodeBase64Attachment(parsed.data.contentBase64);
    if (!buffer) {
      res.status(400).json({ error: 'Fichier vide, corrompu ou supérieur à 8 Mo.' });
      return;
    }
    const canonicalBase64 = buffer.toString('base64');
    const sizeBytes = buffer.length;

    const updated = await db.transaction(async (tx) => {
      await tx
        .insert(taskFiles)
        .values({
          taskId: id,
          workspaceId: req.workspaceId!,
          fileName: safeFileName,
          mimeType: safeMime,
          sizeBytes,
          contentBase64: canonicalBase64,
        })
        .onConflictDoUpdate({
          target: taskFiles.taskId,
          set: {
            fileName: safeFileName,
            mimeType: safeMime,
            sizeBytes,
            contentBase64: canonicalBase64,
          },
        });

      const [taskRow] = await tx
        .update(tasks)
        .set({
          attachmentType: 'file',
          externalUrl: '',
          fileName: safeFileName,
          attachmentLabel: safeFileName,
          fileSizeBytes: sizeBytes,
          mimeType: safeMime,
        })
        .where(and(eq(tasks.id, id), eq(tasks.workspaceId, req.workspaceId!)))
        .returning();

      return taskRow;
    });

    res.json({ task: updated });
  } catch (error) {
    handleError(res, error, 'Impossible de remplacer la pièce jointe de la tâche.');
  }
});

api.get('/tasks/:id/download', async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const [file] = await db
      .select({
        fileName: taskFiles.fileName,
        mimeType: taskFiles.mimeType,
        contentBase64: taskFiles.contentBase64,
      })
      .from(taskFiles)
      .where(and(eq(taskFiles.taskId, id), eq(taskFiles.workspaceId, req.workspaceId!)))
      .limit(1);
    if (!file) {
      res.status(404).json({ error: 'Aucune pièce jointe pour cette tâche.' });
      return;
    }
    sendDocumentFile(res, file, req.query.inline === '1');
  } catch (error) {
    handleError(res, error, 'Impossible de télécharger la pièce jointe.');
  }
});

api.patch('/tasks/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    const parsed = taskSchema.partial().safeParse(req.body);
    if (!id || !parsed.success) {
      res.status(400).json({ error: 'Données invalides.' });
      return;
    }
    const refsOk =
      (await assertWorkspaceDocRefs(req.workspaceId!, parsed.data.clientId, parsed.data.missionId)) &&
      (await assertWorkspaceAssignee(req.workspaceId!, parsed.data.assigneeId));
    if (!refsOk) {
      res.status(400).json({ error: 'Client, mission ou collaborateur invalide.' });
      return;
    }

    const patch: Record<string, unknown> = { ...parsed.data };
    let removeStoredFile = false;

    if (parsed.data.attachmentType === 'link') {
      const trimmedUrl = (parsed.data.externalUrl ?? '').trim();
      if (!isSafeHttpUrl(trimmedUrl)) {
        res.status(400).json({ error: 'Le lien externe doit commencer par https:// ou http://.' });
        return;
      }
      patch.attachmentType = 'link';
      patch.externalUrl = trimmedUrl;
      patch.fileName = '';
      patch.fileSizeBytes = 0;
      patch.attachmentLabel = 'Lien externe';
      patch.mimeType = 'text/uri-list';
      removeStoredFile = true;
    } else if (parsed.data.attachmentType === 'none') {
      patch.attachmentType = 'none';
      patch.externalUrl = '';
      patch.fileName = '';
      patch.fileSizeBytes = 0;
      patch.attachmentLabel = parsed.data.attachmentLabel ?? '';
      removeStoredFile = true;
    } else if (parsed.data.attachmentType === 'file') {
      delete patch.attachmentType;
    } else if (parsed.data.externalUrl !== undefined) {
      const trimmedUrl = parsed.data.externalUrl.trim();
      if (trimmedUrl && !isSafeHttpUrl(trimmedUrl)) {
        res.status(400).json({ error: 'Le lien externe doit commencer par https:// ou http://.' });
        return;
      }
      patch.externalUrl = trimmedUrl;
    }

    const updated = await db.transaction(async (tx) => {
      if (removeStoredFile) {
        await tx
          .delete(taskFiles)
          .where(and(eq(taskFiles.taskId, id), eq(taskFiles.workspaceId, req.workspaceId!)));
      }
      const [taskRow] = await tx
        .update(tasks)
        .set(patch)
        .where(and(eq(tasks.id, id), eq(tasks.workspaceId, req.workspaceId!)))
        .returning();
      return taskRow;
    });

    if (!updated) {
      res.status(404).json({ error: 'Tâche introuvable.' });
      return;
    }
    res.json({ task: updated });
  } catch (error) {
    handleError(res, error, 'Impossible de mettre à jour la tâche.');
  }
});

api.delete('/tasks/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    await db
      .delete(tasks)
      .where(and(eq(tasks.id, id), eq(tasks.workspaceId, req.workspaceId!)));
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error, 'Impossible de supprimer la tâche.');
  }
});

// ---- TIME TRACKING ----
const timeSchema = z.object({
  missionId: z.number().int().positive().nullable().optional(),
  taskId: z.number().int().positive().nullable().optional(),
  clientId: z.number().int().positive().nullable().optional(),
  description: z.string().min(1).max(300),
  date: z.string().min(8).max(20),
  durationMinutes: z.number().int().min(1).max(24 * 60),
  billable: z.boolean().default(true),
  hourlyRateCents: z.number().int().min(0).max(1000000000).default(5000000),
});

api.post('/time-entries', requirePlan('professional'), async (req: AuthRequest, res: Response) => {
  try {
    const parsed = timeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Entrée de temps invalide.' });
      return;
    }
    const [created] = await db
      .insert(timeEntries)
      .values({ ...parsed.data, workspaceId: req.workspaceId! })
      .returning();
    res.status(201).json({ timeEntry: created });
  } catch (error) {
    handleError(res, error, 'Impossible d’enregistrer ce temps.');
  }
});

api.delete('/time-entries/:id', requirePlan('professional'), async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    await db
      .delete(timeEntries)
      .where(and(eq(timeEntries.id, id), eq(timeEntries.workspaceId, req.workspaceId!)));
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error, 'Impossible de supprimer ce temps.');
  }
});

// ---- INVOICES & PAYMENTS ----
const invoiceSchema = z.object({
  clientId: z.number().int().positive(),
  quoteId: z.number().int().positive().nullable().optional(),
  missionId: z.number().int().positive().nullable().optional(),
  type: z.enum(['facture', 'acompte', 'avoir']).default('facture'),
  title: z.string().min(1).max(200),
  status: z
    .enum([
      'brouillon',
      'emise',
      'envoyee',
      'partiellement_payee',
      'payee',
      'en_retard',
      'annulee',
    ])
    .default('brouillon'),
  issueDate: z.string().min(8).max(20),
  dueDate: z.string().min(8).max(20),
  discountPercent: z.number().min(0).max(100).default(0),
  taxRate: z.number().min(0).max(50).default(19.25),
  items: z.array(lineItemSchema).min(1),
  terms: z.string().max(2000).default(''),
  notes: z.string().max(2000).default(''),
});

api.post('/invoices', async (req: AuthRequest, res: Response) => {
  try {
    const parsed = invoiceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Données de facture invalides.' });
      return;
    }
    const [ws] = await db.select().from(workspaces).where(eq(workspaces.id, req.workspaceId!)).limit(1);
    const [{ cnt }] = await db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(invoices)
      .where(eq(invoices.workspaceId, req.workspaceId!));

    const totals = computeDocumentTotals(
      parsed.data.items,
      parsed.data.discountPercent,
      parsed.data.taxRate,
    );
    const prefix = parsed.data.type === 'avoir' ? 'AVO' : ws?.invoicePrefix || 'FAC';

    const [created] = await db
      .insert(invoices)
      .values({
        workspaceId: req.workspaceId!,
        reference: nextRefNumber(prefix, cnt),
        ...parsed.data,
        ...totals,
        paidCents: 0,
      })
      .returning();

    await logActivity(req.workspaceId!, 'Facture créée', 'facture', `${created.reference} — ${created.title}`);
    res.status(201).json({ invoice: created });
  } catch (error) {
    handleError(res, error, 'Impossible de créer la facture.');
  }
});

api.patch('/invoices/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    const parsed = invoiceSchema.partial().safeParse(req.body);
    if (!id || !parsed.success) {
      res.status(400).json({ error: 'Données invalides.' });
      return;
    }
    const [existing] = await db
      .select()
      .from(invoices)
      .where(and(eq(invoices.id, id), eq(invoices.workspaceId, req.workspaceId!)))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Facture introuvable.' });
      return;
    }
    const items = parsed.data.items ?? existing.items;
    const discountPercent = parsed.data.discountPercent ?? existing.discountPercent;
    const taxRate = parsed.data.taxRate ?? existing.taxRate;
    const totals = computeDocumentTotals(items, discountPercent, taxRate);

    const [updated] = await db
      .update(invoices)
      .set({ ...parsed.data, ...totals })
      .where(and(eq(invoices.id, id), eq(invoices.workspaceId, req.workspaceId!)))
      .returning();

    res.json({ invoice: updated });
  } catch (error) {
    handleError(res, error, 'Impossible de mettre à jour la facture.');
  }
});

// ---- RECURRING INVOICES (SUBSCRIPTIONS / RETAINERS) ----
const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

const todayIsoUtc = () => new Date().toISOString().slice(0, 10);

const parseIsoUtcParts = (iso: string): { y: number; m: number; d: number } => {
  const [yStr, mStr, dStr] = iso.split('-');
  return {
    y: Number(yStr) || new Date().getUTCFullYear(),
    m: Number(mStr) || 1,
    d: Number(dStr) || 1,
  };
};

const pad2 = (n: number) => String(n).padStart(2, '0');

const addDaysToIso = (iso: string, days: number): string => {
  const { y, m, d } = parseIsoUtcParts(iso);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
};

const advanceRecurringDate = (
  iso: string,
  frequency: 'monthly' | 'quarterly' | 'annual',
): string => {
  const { y, m, d } = parseIsoUtcParts(iso);
  const monthsToAdd = frequency === 'annual' ? 12 : frequency === 'quarterly' ? 3 : 1;
  const targetTotalMonths = y * 12 + (m - 1) + monthsToAdd;
  const nextY = Math.floor(targetTotalMonths / 12);
  const nextM = (targetTotalMonths % 12) + 1;
  const maxDayInMonth = new Date(Date.UTC(nextY, nextM, 0)).getUTCDate();
  const nextD = Math.min(d, maxDayInMonth);
  return `${nextY}-${pad2(nextM)}-${pad2(nextD)}`;
};

const formatPeriodLabel = (
  iso: string,
  frequency: 'monthly' | 'quarterly' | 'annual',
): string => {
  const { y, m } = parseIsoUtcParts(iso);
  if (frequency === 'annual') return String(y);
  if (frequency === 'quarterly') return `T${Math.floor((m - 1) / 3) + 1} ${y}`;
  return `${y}-${pad2(m)}`;
};

const recurringInvoiceSchema = z.object({
  clientId: z.number().int().positive(),
  missionId: z.number().int().positive().nullable().optional(),
  title: z.string().min(1).max(200),
  frequency: z.enum(['monthly', 'quarterly', 'annual']).default('monthly'),
  startDate: z.string().regex(isoDateRegex),
  nextRunDate: z.string().regex(isoDateRegex).optional(),
  endDate: z
    .string()
    .refine((v) => v === '' || isoDateRegex.test(v))
    .default(''),
  paymentTermsDays: z.number().int().min(0).max(180).default(30),
  isActive: z.boolean().default(true),
  discountPercent: z.number().min(0).max(100).default(0),
  taxRate: z.number().min(0).max(50).default(19.25),
  items: z.array(lineItemSchema).min(1).max(50),
  terms: z.string().max(2000).default(''),
  notes: z.string().max(2000).default(''),
});

api.get('/recurring-invoices', async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(recurringInvoices)
      .where(eq(recurringInvoices.workspaceId, req.workspaceId!))
      .orderBy(desc(recurringInvoices.createdAt));
    res.json({ recurringInvoices: rows });
  } catch (error) {
    handleError(res, error, 'Impossible de charger les factures récurrentes.');
  }
});

api.post('/recurring-invoices', async (req: AuthRequest, res: Response) => {
  try {
    const parsed = recurringInvoiceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Données de récurrence invalides.' });
      return;
    }
    const validRefs = await assertWorkspaceDocRefs(
      req.workspaceId!,
      parsed.data.clientId,
      parsed.data.missionId ?? null,
    );
    if (!validRefs) {
      res.status(400).json({ error: 'Client ou mission introuvable dans votre espace.' });
      return;
    }

    const totals = computeDocumentTotals(
      parsed.data.items,
      parsed.data.discountPercent,
      parsed.data.taxRate,
    );
    const nextRunDate = parsed.data.nextRunDate || parsed.data.startDate;

    const [created] = await db
      .insert(recurringInvoices)
      .values({
        workspaceId: req.workspaceId!,
        clientId: parsed.data.clientId,
        missionId: parsed.data.missionId ?? null,
        title: parsed.data.title.trim(),
        frequency: parsed.data.frequency,
        startDate: parsed.data.startDate,
        nextRunDate,
        lastGeneratedDate: '',
        endDate: parsed.data.endDate,
        paymentTermsDays: parsed.data.paymentTermsDays,
        isActive: parsed.data.isActive,
        discountPercent: parsed.data.discountPercent,
        taxRate: parsed.data.taxRate,
        items: parsed.data.items,
        terms: parsed.data.terms,
        notes: parsed.data.notes,
        generatedCount: 0,
        ...totals,
      })
      .returning();

    await logActivity(
      req.workspaceId!,
      'Facture récurrente programmée',
      'facture',
      `${created.title} (${created.frequency})`,
    );
    res.status(201).json({ recurringInvoice: created });
  } catch (error) {
    handleError(res, error, 'Impossible de créer la facture récurrente.');
  }
});

api.patch('/recurring-invoices/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    const parsed = recurringInvoiceSchema.partial().safeParse(req.body);
    if (!id || !parsed.success) {
      res.status(400).json({ error: 'Données invalides.' });
      return;
    }
    const [existing] = await db
      .select()
      .from(recurringInvoices)
      .where(
        and(eq(recurringInvoices.id, id), eq(recurringInvoices.workspaceId, req.workspaceId!)),
      )
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Facture récurrente introuvable.' });
      return;
    }

    const nextClientId = parsed.data.clientId ?? existing.clientId;
    const nextMissionId =
      parsed.data.missionId !== undefined ? parsed.data.missionId : existing.missionId;
    const validRefs = await assertWorkspaceDocRefs(req.workspaceId!, nextClientId, nextMissionId);
    if (!validRefs) {
      res.status(400).json({ error: 'Client ou mission introuvable dans votre espace.' });
      return;
    }

    const items = parsed.data.items ?? existing.items;
    const discountPercent = parsed.data.discountPercent ?? existing.discountPercent;
    const taxRate = parsed.data.taxRate ?? existing.taxRate;
    const totals = computeDocumentTotals(items, discountPercent, taxRate);

    const [updated] = await db
      .update(recurringInvoices)
      .set({
        ...parsed.data,
        ...(parsed.data.title !== undefined ? { title: parsed.data.title.trim() } : {}),
        ...totals,
      })
      .where(
        and(eq(recurringInvoices.id, id), eq(recurringInvoices.workspaceId, req.workspaceId!)),
      )
      .returning();

    res.json({ recurringInvoice: updated });
  } catch (error) {
    handleError(res, error, 'Impossible de mettre à jour la facture récurrente.');
  }
});

api.delete('/recurring-invoices/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const [deleted] = await db
      .delete(recurringInvoices)
      .where(
        and(eq(recurringInvoices.id, id), eq(recurringInvoices.workspaceId, req.workspaceId!)),
      )
      .returning();
    if (!deleted) {
      res.status(404).json({ error: 'Facture récurrente introuvable.' });
      return;
    }
    await logActivity(req.workspaceId!, 'Facture récurrente supprimée', 'facture', deleted.title);
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error, 'Impossible de supprimer la facture récurrente.');
  }
});

api.post('/recurring-invoices/generate-due', async (req: AuthRequest, res: Response) => {
  try {
    const workspaceId = req.workspaceId!;
    const today = todayIsoUtc();

    const createdInvoices = await db.transaction(async (tx) => {
      const [ws] = await tx
        .select({ invoicePrefix: workspaces.invoicePrefix })
        .from(workspaces)
        .where(eq(workspaces.id, workspaceId))
        .limit(1);
      const prefix = ws?.invoicePrefix || 'FAC';

      const dueSchedulesResult = await tx.execute(sql`
        SELECT id
        FROM recurring_invoices
        WHERE workspace_id = ${workspaceId}
          AND is_active = true
          AND next_run_date <= ${today}
        ORDER BY next_run_date ASC, id ASC
        FOR UPDATE SKIP LOCKED
      `);

      const dueIds = (dueSchedulesResult.rows ?? [])
        .map((r) => Number((r as { id: number }).id))
        .filter((n) => Number.isInteger(n) && n > 0);

      if (dueIds.length === 0) return [];

      const [{ cnt }] = await tx
        .select({ cnt: sql<number>`count(*)::int` })
        .from(invoices)
        .where(eq(invoices.workspaceId, workspaceId));
      let runningCount = cnt;

      const generated: (typeof invoices.$inferSelect)[] = [];

      for (const schedId of dueIds) {
        const [schedule] = await tx
          .select()
          .from(recurringInvoices)
          .where(
            and(
              eq(recurringInvoices.id, schedId),
              eq(recurringInvoices.workspaceId, workspaceId),
            ),
          )
          .limit(1);
        if (!schedule || !schedule.isActive) continue;

        const freq = (
          schedule.frequency === 'annual' || schedule.frequency === 'quarterly'
            ? schedule.frequency
            : 'monthly'
        ) as 'monthly' | 'quarterly' | 'annual';

        let cursorDate = schedule.nextRunDate;
        let lastGenerated = schedule.lastGeneratedDate;
        let countForSchedule = schedule.generatedCount;
        let stillActive: boolean = schedule.isActive;
        let safetyIterations = 0;

        while (cursorDate <= today && safetyIterations < 12) {
          if (schedule.endDate && cursorDate > schedule.endDate) {
            stillActive = false;
            break;
          }

          const totals = computeDocumentTotals(
            schedule.items,
            schedule.discountPercent,
            schedule.taxRate,
          );
          const periodLabel = formatPeriodLabel(cursorDate, freq);
          const dueDate = addDaysToIso(cursorDate, schedule.paymentTermsDays);
          const ref = nextRefNumber(prefix, runningCount);
          runningCount += 1;

          const [draft] = await tx
            .insert(invoices)
            .values({
              workspaceId,
              clientId: schedule.clientId,
              missionId: schedule.missionId,
              recurringInvoiceId: schedule.id,
              reference: ref,
              type: 'facture',
              title: `${schedule.title} (${periodLabel})`,
              status: 'brouillon',
              issueDate: cursorDate,
              dueDate,
              discountPercent: schedule.discountPercent,
              taxRate: schedule.taxRate,
              items: schedule.items,
              terms: schedule.terms,
              notes: schedule.notes,
              paidCents: 0,
              ...totals,
            })
            .returning();

          generated.push(draft);
          lastGenerated = cursorDate;
          countForSchedule += 1;
          cursorDate = advanceRecurringDate(cursorDate, freq);
          safetyIterations += 1;

          if (schedule.endDate && cursorDate > schedule.endDate) {
            stillActive = false;
            break;
          }
        }

        await tx
          .update(recurringInvoices)
          .set({
            nextRunDate: cursorDate,
            lastGeneratedDate: lastGenerated,
            generatedCount: countForSchedule,
            isActive: stillActive,
          })
          .where(
            and(
              eq(recurringInvoices.id, schedule.id),
              eq(recurringInvoices.workspaceId, workspaceId),
            ),
          );
      }

      if (generated.length > 0) {
        await tx.insert(notifications).values({
          workspaceId,
          title:
            generated.length === 1
              ? '1 facture récurrente en brouillon'
              : `${generated.length} factures récurrentes en brouillon`,
          description:
            generated.length === 1
              ? `Le brouillon ${generated[0].reference} est prêt à être vérifié et validé.`
              : `${generated.length} brouillons ont été générés automatiquement et sont prêts à être validés.`,
          category: 'facture',
          isRead: false,
        });
      }

      return generated;
    });

    if (createdInvoices.length > 0) {
      await logActivity(
        workspaceId,
        'Brouillons récurrents générés',
        'facture',
        `${createdInvoices.length} brouillon(s)`,
      );
    }

    res.json({ createdCount: createdInvoices.length, invoices: createdInvoices });
  } catch (error) {
    handleError(res, error, 'Impossible de générer les brouillons dus.');
  }
});

api.post('/recurring-invoices/:id/generate', async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const workspaceId = req.workspaceId!;

    const result = await db.transaction(async (tx) => {
      const lockRes = await tx.execute(sql`
        SELECT id
        FROM recurring_invoices
        WHERE id = ${id} AND workspace_id = ${workspaceId}
        FOR UPDATE
      `);
      if (!lockRes.rows || lockRes.rows.length === 0) return null;

      const [schedule] = await tx
        .select()
        .from(recurringInvoices)
        .where(
          and(eq(recurringInvoices.id, id), eq(recurringInvoices.workspaceId, workspaceId)),
        )
        .limit(1);
      if (!schedule) return null;

      const [ws] = await tx
        .select({ invoicePrefix: workspaces.invoicePrefix })
        .from(workspaces)
        .where(eq(workspaces.id, workspaceId))
        .limit(1);
      const prefix = ws?.invoicePrefix || 'FAC';

      const [{ cnt }] = await tx
        .select({ cnt: sql<number>`count(*)::int` })
        .from(invoices)
        .where(eq(invoices.workspaceId, workspaceId));

      const freq = (
        schedule.frequency === 'annual' || schedule.frequency === 'quarterly'
          ? schedule.frequency
          : 'monthly'
      ) as 'monthly' | 'quarterly' | 'annual';

      const issueDate = schedule.nextRunDate || todayIsoUtc();
      const dueDate = addDaysToIso(issueDate, schedule.paymentTermsDays);
      const periodLabel = formatPeriodLabel(issueDate, freq);
      const totals = computeDocumentTotals(
        schedule.items,
        schedule.discountPercent,
        schedule.taxRate,
      );

      const [draft] = await tx
        .insert(invoices)
        .values({
          workspaceId,
          clientId: schedule.clientId,
          missionId: schedule.missionId,
          recurringInvoiceId: schedule.id,
          reference: nextRefNumber(prefix, cnt),
          type: 'facture',
          title: `${schedule.title} (${periodLabel})`,
          status: 'brouillon',
          issueDate,
          dueDate,
          discountPercent: schedule.discountPercent,
          taxRate: schedule.taxRate,
          items: schedule.items,
          terms: schedule.terms,
          notes: schedule.notes,
          paidCents: 0,
          ...totals,
        })
        .returning();

      const nextDate = advanceRecurringDate(issueDate, freq);
      const stillActive =
        schedule.endDate && nextDate > schedule.endDate ? false : schedule.isActive;

      const [updatedSchedule] = await tx
        .update(recurringInvoices)
        .set({
          nextRunDate: nextDate,
          lastGeneratedDate: issueDate,
          generatedCount: schedule.generatedCount + 1,
          isActive: stillActive,
        })
        .where(
          and(eq(recurringInvoices.id, schedule.id), eq(recurringInvoices.workspaceId, workspaceId)),
        )
        .returning();

      return { invoice: draft, recurringInvoice: updatedSchedule };
    });

    if (!result) {
      res.status(404).json({ error: 'Facture récurrente introuvable.' });
      return;
    }

    await logActivity(
      workspaceId,
      'Brouillon récurrent généré',
      'facture',
      `${result.invoice.reference} — ${result.invoice.title}`,
    );
    res.status(201).json(result);
  } catch (error) {
    handleError(res, error, 'Impossible de générer la facture brouillon.');
  }
});

api.post('/invoices/:id/payments', async (req: AuthRequest, res: Response) => {
  try {
    const invoiceId = parseId(req.params.id);
    const parsed = z
      .object({
        amountCents: z.number().int().positive().max(100000000000),
        paymentDate: z.string().min(8).max(20),
        method: z.enum(['virement', 'carte', 'cheque', 'especes', 'prelevement']).default('virement'),
        reference: z.string().max(120).default(''),
        notes: z.string().max(500).default(''),
      })
      .safeParse(req.body);

    if (!invoiceId || !parsed.success) {
      res.status(400).json({ error: 'Paiement invalide.' });
      return;
    }

    const [invoice] = await db
      .select()
      .from(invoices)
      .where(and(eq(invoices.id, invoiceId), eq(invoices.workspaceId, req.workspaceId!)))
      .limit(1);
    if (!invoice) {
      res.status(404).json({ error: 'Facture introuvable.' });
      return;
    }

    const [payment] = await db
      .insert(payments)
      .values({
        workspaceId: req.workspaceId!,
        invoiceId,
        ...parsed.data,
      })
      .returning();

    const [{ totalPaidRaw }] = await db
      .select({ totalPaidRaw: sql<string>`coalesce(sum(${payments.amountCents}), 0)::bigint` })
      .from(payments)
      .where(and(eq(payments.workspaceId, req.workspaceId!), eq(payments.invoiceId, invoiceId)));
    const totalPaid = Number(totalPaidRaw) || 0;

    const newStatus =
      totalPaid >= invoice.totalCents
        ? 'payee'
        : totalPaid > 0
          ? 'partiellement_payee'
          : invoice.status;

    const [updatedInvoice] = await db
      .update(invoices)
      .set({ paidCents: totalPaid, status: newStatus })
      .where(eq(invoices.id, invoiceId))
      .returning();

    const [wsRow] = await db
      .select({ currency: workspaces.currency })
      .from(workspaces)
      .where(eq(workspaces.id, req.workspaceId!))
      .limit(1);

    await logActivity(
      req.workspaceId!,
      'Paiement enregistré',
      'facture',
      `${invoice.reference} (${formatServerCurrency(parsed.data.amountCents, wsRow?.currency ?? 'XAF')})`,
    );

    res.status(201).json({ payment, invoice: updatedInvoice });
  } catch (error) {
    handleError(res, error, 'Impossible d’enregistrer le paiement.');
  }
});

api.post('/invoices/:id/credit-note', async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const [orig] = await db
      .select()
      .from(invoices)
      .where(and(eq(invoices.id, id), eq(invoices.workspaceId, req.workspaceId!)))
      .limit(1);
    if (!orig) {
      res.status(404).json({ error: 'Facture introuvable.' });
      return;
    }
    const [{ cnt }] = await db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(invoices)
      .where(eq(invoices.workspaceId, req.workspaceId!));
    const today = new Date().toISOString().slice(0, 10);

    const [creditNote] = await db
      .insert(invoices)
      .values({
        workspaceId: req.workspaceId!,
        clientId: orig.clientId,
        quoteId: orig.quoteId,
        missionId: orig.missionId,
        reference: nextRefNumber('AVO', cnt),
        type: 'avoir',
        title: `Avoir sur ${orig.reference} — ${orig.title}`,
        status: 'emise',
        issueDate: today,
        dueDate: today,
        discountPercent: orig.discountPercent,
        taxRate: orig.taxRate,
        subtotalCents: -Math.abs(orig.subtotalCents),
        taxCents: -Math.abs(orig.taxCents),
        totalCents: -Math.abs(orig.totalCents),
        paidCents: 0,
        items: orig.items.map((it) => ({
          ...it,
          unitPriceCents: -Math.abs(it.unitPriceCents),
        })),
        terms: `Avoir annulant la facture ${orig.reference}.`,
        notes: '',
      })
      .returning();

    await logActivity(req.workspaceId!, 'Avoir émis', 'facture', `${creditNote.reference} (${orig.reference})`);
    res.status(201).json({ invoice: creditNote });
  } catch (error) {
    handleError(res, error, 'Impossible de créer l’avoir.');
  }
});

api.delete('/invoices/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    await db
      .delete(invoices)
      .where(and(eq(invoices.id, id), eq(invoices.workspaceId, req.workspaceId!)));
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error, 'Impossible de supprimer la facture.');
  }
});

// ---- EXPENSES ----
const expenseSchema = z.object({
  missionId: z.number().int().positive().nullable().optional(),
  category: z.string().min(1).max(100),
  supplier: z.string().min(1).max(160),
  description: z.string().min(1).max(300),
  amountCents: z.number().int().positive().max(100000000000),
  expenseDate: z.string().min(8).max(20),
  paymentMethod: z.string().max(80).default('Carte bancaire'),
  isRecurring: z.boolean().default(false),
  receiptName: z.string().max(200).default(''),
  attachmentType: z.enum(['none', 'file', 'link']).optional(),
  externalUrl: z.string().max(2000).optional(),
});

const expenseUploadSchema = z.object({
  missionId: z.number().int().positive().nullable().optional(),
  category: z.string().min(1).max(100),
  supplier: z.string().min(1).max(160),
  description: z.string().min(1).max(300),
  amountCents: z.number().int().positive().max(100000000000),
  expenseDate: z.string().min(8).max(20),
  paymentMethod: z.string().max(80).default('Carte bancaire'),
  isRecurring: z.boolean().default(false),
  fileName: z.string().min(1).max(220),
  mimeType: z.string().max(150).default('application/octet-stream'),
  contentBase64: z.string().min(1),
});

api.post('/expenses', requirePlan('professional'), async (req: AuthRequest, res: Response) => {
  try {
    const parsed = expenseSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Dépense invalide.' });
      return;
    }
    const refsOk = await assertWorkspaceDocRefs(req.workspaceId!, null, parsed.data.missionId);
    if (!refsOk) {
      res.status(400).json({ error: 'Mission invalide.' });
      return;
    }
    const trimmedUrl = (parsed.data.externalUrl ?? '').trim();
    const isLink = parsed.data.attachmentType === 'link' || Boolean(trimmedUrl);
    if (isLink && !isSafeHttpUrl(trimmedUrl)) {
      res.status(400).json({ error: 'Le lien externe doit commencer par https:// ou http://.' });
      return;
    }
    const [created] = await db
      .insert(expenses)
      .values({
        workspaceId: req.workspaceId!,
        missionId: parsed.data.missionId ?? null,
        category: parsed.data.category,
        supplier: parsed.data.supplier,
        description: parsed.data.description,
        amountCents: parsed.data.amountCents,
        expenseDate: parsed.data.expenseDate,
        paymentMethod: parsed.data.paymentMethod,
        isRecurring: parsed.data.isRecurring,
        receiptName: isLink ? 'Lien externe' : parsed.data.receiptName,
        attachmentType: isLink ? 'link' : 'none',
        externalUrl: isLink ? trimmedUrl : '',
        fileName: '',
        fileSizeBytes: 0,
        mimeType: isLink ? 'text/uri-list' : 'application/pdf',
      })
      .returning();
    await logActivity(req.workspaceId!, 'Dépense enregistrée', 'depense', `${created.supplier} — ${created.description}`);
    res.status(201).json({ expense: created });
  } catch (error) {
    handleError(res, error, 'Impossible d’enregistrer cette dépense.');
  }
});

api.post('/expenses/upload', requirePlan('professional'), async (req: AuthRequest, res: Response) => {
  try {
    const parsed = expenseUploadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Dépense ou justificatif invalide.' });
      return;
    }
    const refsOk = await assertWorkspaceDocRefs(req.workspaceId!, null, parsed.data.missionId);
    if (!refsOk) {
      res.status(400).json({ error: 'Mission invalide.' });
      return;
    }
    const safeFileName = sanitizeDownloadFileName(parsed.data.fileName);
    const safeMime = inferSafeMimeType(safeFileName, parsed.data.mimeType);
    if (!safeMime) {
      res.status(400).json({
        error:
          'Format de fichier non autorisé. Formats acceptés : PDF, images (PNG, JPG, WEBP, GIF), Office, OpenDocument, TXT, CSV, RTF ou ZIP.',
      });
      return;
    }
    const buffer = decodeBase64Attachment(parsed.data.contentBase64);
    if (!buffer) {
      res.status(400).json({ error: 'Fichier vide, corrompu ou supérieur à 8 Mo.' });
      return;
    }
    const canonicalBase64 = buffer.toString('base64');
    const sizeBytes = buffer.length;

    const created = await db.transaction(async (tx) => {
      const [exp] = await tx
        .insert(expenses)
        .values({
          workspaceId: req.workspaceId!,
          missionId: parsed.data.missionId ?? null,
          category: parsed.data.category,
          supplier: parsed.data.supplier,
          description: parsed.data.description,
          amountCents: parsed.data.amountCents,
          expenseDate: parsed.data.expenseDate,
          paymentMethod: parsed.data.paymentMethod,
          isRecurring: parsed.data.isRecurring,
          receiptName: safeFileName,
          attachmentType: 'file',
          externalUrl: '',
          fileName: safeFileName,
          fileSizeBytes: sizeBytes,
          mimeType: safeMime,
        })
        .returning();

      await tx.insert(expenseFiles).values({
        expenseId: exp.id,
        workspaceId: req.workspaceId!,
        fileName: safeFileName,
        mimeType: safeMime,
        sizeBytes,
        contentBase64: canonicalBase64,
      });

      return exp;
    });

    await logActivity(req.workspaceId!, 'Dépense enregistrée', 'depense', `${created.supplier} — ${created.description}`);
    res.status(201).json({ expense: created });
  } catch (error) {
    handleError(res, error, 'Impossible d’enregistrer cette dépense.');
  }
});

api.put('/expenses/:id/attachment', requirePlan('professional'), async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    const parsed = docReplaceAttachmentSchema.safeParse(req.body);
    if (!id || !parsed.success) {
      res.status(400).json({ error: 'Justificatif invalide.' });
      return;
    }
    const [existing] = await db
      .select({ id: expenses.id })
      .from(expenses)
      .where(and(eq(expenses.id, id), eq(expenses.workspaceId, req.workspaceId!)))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Dépense introuvable.' });
      return;
    }
    const safeFileName = sanitizeDownloadFileName(parsed.data.fileName);
    const safeMime = inferSafeMimeType(safeFileName, parsed.data.mimeType);
    if (!safeMime) {
      res.status(400).json({
        error:
          'Format de fichier non autorisé. Formats acceptés : PDF, images (PNG, JPG, WEBP, GIF), Office, OpenDocument, TXT, CSV, RTF ou ZIP.',
      });
      return;
    }
    const buffer = decodeBase64Attachment(parsed.data.contentBase64);
    if (!buffer) {
      res.status(400).json({ error: 'Fichier vide, corrompu ou supérieur à 8 Mo.' });
      return;
    }
    const canonicalBase64 = buffer.toString('base64');
    const sizeBytes = buffer.length;

    const updated = await db.transaction(async (tx) => {
      await tx
        .insert(expenseFiles)
        .values({
          expenseId: id,
          workspaceId: req.workspaceId!,
          fileName: safeFileName,
          mimeType: safeMime,
          sizeBytes,
          contentBase64: canonicalBase64,
        })
        .onConflictDoUpdate({
          target: expenseFiles.expenseId,
          set: {
            fileName: safeFileName,
            mimeType: safeMime,
            sizeBytes,
            contentBase64: canonicalBase64,
          },
        });

      const [exp] = await tx
        .update(expenses)
        .set({
          attachmentType: 'file',
          externalUrl: '',
          fileName: safeFileName,
          receiptName: safeFileName,
          fileSizeBytes: sizeBytes,
          mimeType: safeMime,
        })
        .where(and(eq(expenses.id, id), eq(expenses.workspaceId, req.workspaceId!)))
        .returning();

      return exp;
    });

    res.json({ expense: updated });
  } catch (error) {
    handleError(res, error, 'Impossible de remplacer le justificatif.');
  }
});

api.get('/expenses/:id/download', requirePlan('professional'), async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const [file] = await db
      .select({
        fileName: expenseFiles.fileName,
        mimeType: expenseFiles.mimeType,
        contentBase64: expenseFiles.contentBase64,
      })
      .from(expenseFiles)
      .where(and(eq(expenseFiles.expenseId, id), eq(expenseFiles.workspaceId, req.workspaceId!)))
      .limit(1);
    if (!file) {
      res.status(404).json({ error: 'Aucun justificatif pour cette dépense.' });
      return;
    }
    sendDocumentFile(res, file, req.query.inline === '1');
  } catch (error) {
    handleError(res, error, 'Impossible de télécharger ce justificatif.');
  }
});

api.patch('/expenses/:id', requirePlan('professional'), async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    const parsed = expenseSchema.partial().safeParse(req.body);
    if (!id || !parsed.success) {
      res.status(400).json({ error: 'Données invalides.' });
      return;
    }
    const refsOk = await assertWorkspaceDocRefs(req.workspaceId!, null, parsed.data.missionId);
    if (!refsOk) {
      res.status(400).json({ error: 'Mission invalide.' });
      return;
    }

    const patch: Record<string, unknown> = { ...parsed.data };
    let removeStoredFile = false;

    if (parsed.data.attachmentType === 'link') {
      const trimmedUrl = (parsed.data.externalUrl ?? '').trim();
      if (!isSafeHttpUrl(trimmedUrl)) {
        res.status(400).json({ error: 'Le lien externe doit commencer par https:// ou http://.' });
        return;
      }
      patch.attachmentType = 'link';
      patch.externalUrl = trimmedUrl;
      patch.fileName = '';
      patch.fileSizeBytes = 0;
      patch.receiptName = 'Lien externe';
      patch.mimeType = 'text/uri-list';
      removeStoredFile = true;
    } else if (parsed.data.attachmentType === 'none') {
      patch.attachmentType = 'none';
      patch.externalUrl = '';
      patch.fileName = '';
      patch.fileSizeBytes = 0;
      patch.receiptName = parsed.data.receiptName ?? '';
      removeStoredFile = true;
    } else if (parsed.data.attachmentType === 'file') {
      delete patch.attachmentType;
    } else if (parsed.data.externalUrl !== undefined) {
      const trimmedUrl = parsed.data.externalUrl.trim();
      if (trimmedUrl && !isSafeHttpUrl(trimmedUrl)) {
        res.status(400).json({ error: 'Le lien externe doit commencer par https:// ou http://.' });
        return;
      }
      patch.externalUrl = trimmedUrl;
    }

    const updated = await db.transaction(async (tx) => {
      if (removeStoredFile) {
        await tx
          .delete(expenseFiles)
          .where(and(eq(expenseFiles.expenseId, id), eq(expenseFiles.workspaceId, req.workspaceId!)));
      }
      const [exp] = await tx
        .update(expenses)
        .set(patch)
        .where(and(eq(expenses.id, id), eq(expenses.workspaceId, req.workspaceId!)))
        .returning();
      return exp;
    });

    if (!updated) {
      res.status(404).json({ error: 'Dépense introuvable.' });
      return;
    }
    res.json({ expense: updated });
  } catch (error) {
    handleError(res, error, 'Impossible de modifier cette dépense.');
  }
});

api.delete('/expenses/:id', requirePlan('professional'), async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    await db
      .delete(expenses)
      .where(and(eq(expenses.id, id), eq(expenses.workspaceId, req.workspaceId!)));
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error, 'Impossible de supprimer cette dépense.');
  }
});

// ---- CONTRACTS ----
const contractSchema = z.object({
  clientId: z.number().int().positive(),
  missionId: z.number().int().positive().nullable().optional(),
  title: z.string().min(1).max(200),
  status: z.enum(['brouillon', 'actif', 'a_renouveler', 'expire', 'archive']).default('actif'),
  signedDate: z.string().max(20).default(''),
  startDate: z.string().min(8).max(20),
  endDate: z.string().min(8).max(20),
  amountCents: z.number().int().min(0).max(100000000000).default(0),
  terms: z.string().max(3000).default(''),
  fileLabel: z.string().max(200).default(''),
  attachmentType: z.enum(['none', 'file', 'link']).optional(),
  externalUrl: z.string().max(2000).optional(),
});

const contractUploadSchema = z.object({
  clientId: z.number().int().positive(),
  missionId: z.number().int().positive().nullable().optional(),
  title: z.string().min(1).max(200),
  status: z.enum(['brouillon', 'actif', 'a_renouveler', 'expire', 'archive']).default('actif'),
  signedDate: z.string().max(20).default(''),
  startDate: z.string().min(8).max(20),
  endDate: z.string().min(8).max(20),
  amountCents: z.number().int().min(0).max(100000000000).default(0),
  terms: z.string().max(3000).default(''),
  fileName: z.string().min(1).max(220),
  mimeType: z.string().max(150).default('application/octet-stream'),
  contentBase64: z.string().min(1),
});

api.post('/contracts', requirePlan('professional'), async (req: AuthRequest, res: Response) => {
  try {
    const parsed = contractSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Données du contrat invalides.' });
      return;
    }

    const refsOk = await assertWorkspaceDocRefs(
      req.workspaceId!,
      parsed.data.clientId,
      parsed.data.missionId,
    );
    if (!refsOk) {
      res.status(400).json({ error: 'Client ou mission invalide.' });
      return;
    }

    const trimmedUrl = (parsed.data.externalUrl ?? '').trim();
    const isLink = parsed.data.attachmentType === 'link' || Boolean(trimmedUrl);
    if (isLink && !isSafeHttpUrl(trimmedUrl)) {
      res.status(400).json({ error: 'Le lien externe doit commencer par https:// ou http://.' });
      return;
    }

    const [{ cnt }] = await db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(contracts)
      .where(eq(contracts.workspaceId, req.workspaceId!));

    const [created] = await db
      .insert(contracts)
      .values({
        workspaceId: req.workspaceId!,
        reference: nextRefNumber('CTR', cnt),
        clientId: parsed.data.clientId,
        missionId: parsed.data.missionId ?? null,
        title: parsed.data.title,
        status: parsed.data.status,
        signedDate: parsed.data.signedDate,
        startDate: parsed.data.startDate,
        endDate: parsed.data.endDate,
        amountCents: parsed.data.amountCents,
        terms: parsed.data.terms,
        fileLabel: isLink ? 'Lien externe' : parsed.data.fileLabel,
        attachmentType: isLink ? 'link' : 'none',
        externalUrl: isLink ? trimmedUrl : '',
        fileName: '',
        fileSizeBytes: 0,
        mimeType: isLink ? 'text/uri-list' : 'application/pdf',
      })
      .returning();
    await logActivity(req.workspaceId!, 'Contrat ajouté', 'contrat', `${created.reference} — ${created.title}`);
    res.status(201).json({ contract: created });
  } catch (error) {
    handleError(res, error, 'Impossible de créer ce contrat.');
  }
});

api.post('/contracts/upload', requirePlan('professional'), async (req: AuthRequest, res: Response) => {
  try {
    const parsed = contractUploadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Données du contrat ou pièce jointe invalides.' });
      return;
    }

    const refsOk = await assertWorkspaceDocRefs(
      req.workspaceId!,
      parsed.data.clientId,
      parsed.data.missionId,
    );
    if (!refsOk) {
      res.status(400).json({ error: 'Client ou mission invalide.' });
      return;
    }

    const safeFileName = sanitizeDownloadFileName(parsed.data.fileName);
    const safeMime = inferSafeMimeType(safeFileName, parsed.data.mimeType);
    if (!safeMime) {
      res.status(400).json({
        error:
          'Format de fichier non autorisé. Formats acceptés : PDF, images (PNG, JPG, WEBP, GIF), Office, OpenDocument, TXT, CSV, RTF ou ZIP.',
      });
      return;
    }

    const buffer = decodeBase64Attachment(parsed.data.contentBase64);
    if (!buffer) {
      res.status(400).json({ error: 'Fichier vide, corrompu ou supérieur à 8 Mo.' });
      return;
    }

    const canonicalBase64 = buffer.toString('base64');
    const sizeBytes = buffer.length;

    const [{ cnt }] = await db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(contracts)
      .where(eq(contracts.workspaceId, req.workspaceId!));

    const created = await db.transaction(async (tx) => {
      const [ctr] = await tx
        .insert(contracts)
        .values({
          workspaceId: req.workspaceId!,
          reference: nextRefNumber('CTR', cnt),
          clientId: parsed.data.clientId,
          missionId: parsed.data.missionId ?? null,
          title: parsed.data.title,
          status: parsed.data.status,
          signedDate: parsed.data.signedDate,
          startDate: parsed.data.startDate,
          endDate: parsed.data.endDate,
          amountCents: parsed.data.amountCents,
          terms: parsed.data.terms,
          fileLabel: safeFileName,
          attachmentType: 'file',
          externalUrl: '',
          fileName: safeFileName,
          fileSizeBytes: sizeBytes,
          mimeType: safeMime,
        })
        .returning();

      await tx.insert(contractFiles).values({
        contractId: ctr.id,
        workspaceId: req.workspaceId!,
        fileName: safeFileName,
        mimeType: safeMime,
        sizeBytes,
        contentBase64: canonicalBase64,
      });

      return ctr;
    });

    await logActivity(req.workspaceId!, 'Contrat ajouté', 'contrat', `${created.reference} — ${created.title}`);
    res.status(201).json({ contract: created });
  } catch (error) {
    handleError(res, error, 'Impossible d’enregistrer ce contrat.');
  }
});

api.put('/contracts/:id/attachment', requirePlan('professional'), async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    const parsed = docReplaceAttachmentSchema.safeParse(req.body);
    if (!id || !parsed.success) {
      res.status(400).json({ error: 'Pièce jointe invalide.' });
      return;
    }

    const [existing] = await db
      .select({ id: contracts.id })
      .from(contracts)
      .where(and(eq(contracts.id, id), eq(contracts.workspaceId, req.workspaceId!)))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: 'Contrat introuvable.' });
      return;
    }

    const safeFileName = sanitizeDownloadFileName(parsed.data.fileName);
    const safeMime = inferSafeMimeType(safeFileName, parsed.data.mimeType);
    if (!safeMime) {
      res.status(400).json({
        error:
          'Format de fichier non autorisé. Formats acceptés : PDF, images (PNG, JPG, WEBP, GIF), Office, OpenDocument, TXT, CSV, RTF ou ZIP.',
      });
      return;
    }

    const buffer = decodeBase64Attachment(parsed.data.contentBase64);
    if (!buffer) {
      res.status(400).json({ error: 'Fichier vide, corrompu ou supérieur à 8 Mo.' });
      return;
    }

    const canonicalBase64 = buffer.toString('base64');
    const sizeBytes = buffer.length;

    const updated = await db.transaction(async (tx) => {
      await tx
        .insert(contractFiles)
        .values({
          contractId: id,
          workspaceId: req.workspaceId!,
          fileName: safeFileName,
          mimeType: safeMime,
          sizeBytes,
          contentBase64: canonicalBase64,
        })
        .onConflictDoUpdate({
          target: contractFiles.contractId,
          set: {
            fileName: safeFileName,
            mimeType: safeMime,
            sizeBytes,
            contentBase64: canonicalBase64,
          },
        });

      const [ctr] = await tx
        .update(contracts)
        .set({
          attachmentType: 'file',
          externalUrl: '',
          fileName: safeFileName,
          fileLabel: safeFileName,
          fileSizeBytes: sizeBytes,
          mimeType: safeMime,
        })
        .where(and(eq(contracts.id, id), eq(contracts.workspaceId, req.workspaceId!)))
        .returning();

      return ctr;
    });

    res.json({ contract: updated });
  } catch (error) {
    handleError(res, error, 'Impossible de remplacer la pièce jointe du contrat.');
  }
});

api.get('/contracts/:id/download', requirePlan('professional'), async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }

    const [file] = await db
      .select({
        fileName: contractFiles.fileName,
        mimeType: contractFiles.mimeType,
        contentBase64: contractFiles.contentBase64,
      })
      .from(contractFiles)
      .where(and(eq(contractFiles.contractId, id), eq(contractFiles.workspaceId, req.workspaceId!)))
      .limit(1);

    if (!file) {
      res.status(404).json({ error: 'Aucune pièce jointe pour ce contrat.' });
      return;
    }

    sendDocumentFile(res, file, req.query.inline === '1');
  } catch (error) {
    handleError(res, error, 'Impossible de télécharger ce contrat.');
  }
});

api.patch('/contracts/:id', requirePlan('professional'), async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    const parsed = contractSchema.partial().safeParse(req.body);
    if (!id || !parsed.success) {
      res.status(400).json({ error: 'Données invalides.' });
      return;
    }

    const refsOk = await assertWorkspaceDocRefs(
      req.workspaceId!,
      parsed.data.clientId,
      parsed.data.missionId,
    );
    if (!refsOk) {
      res.status(400).json({ error: 'Client ou mission invalide.' });
      return;
    }

    const patch: Record<string, unknown> = { ...parsed.data };
    let removeStoredFile = false;

    if (parsed.data.attachmentType === 'link') {
      const trimmedUrl = (parsed.data.externalUrl ?? '').trim();
      if (!isSafeHttpUrl(trimmedUrl)) {
        res.status(400).json({ error: 'Le lien externe doit commencer par https:// ou http://.' });
        return;
      }
      patch.attachmentType = 'link';
      patch.externalUrl = trimmedUrl;
      patch.fileName = '';
      patch.fileSizeBytes = 0;
      patch.fileLabel = 'Lien externe';
      patch.mimeType = 'text/uri-list';
      removeStoredFile = true;
    } else if (parsed.data.attachmentType === 'none') {
      patch.attachmentType = 'none';
      patch.externalUrl = '';
      patch.fileName = '';
      patch.fileSizeBytes = 0;
      patch.fileLabel = parsed.data.fileLabel ?? '';
      removeStoredFile = true;
    } else if (parsed.data.attachmentType === 'file') {
      delete patch.attachmentType;
    } else if (parsed.data.externalUrl !== undefined) {
      const trimmedUrl = parsed.data.externalUrl.trim();
      if (trimmedUrl && !isSafeHttpUrl(trimmedUrl)) {
        res.status(400).json({ error: 'Le lien externe doit commencer par https:// ou http://.' });
        return;
      }
      patch.externalUrl = trimmedUrl;
    }

    const updated = await db.transaction(async (tx) => {
      if (removeStoredFile) {
        await tx
          .delete(contractFiles)
          .where(
            and(eq(contractFiles.contractId, id), eq(contractFiles.workspaceId, req.workspaceId!)),
          );
      }
      const [ctr] = await tx
        .update(contracts)
        .set(patch)
        .where(and(eq(contracts.id, id), eq(contracts.workspaceId, req.workspaceId!)))
        .returning();
      return ctr;
    });

    if (!updated) {
      res.status(404).json({ error: 'Contrat introuvable.' });
      return;
    }

    res.json({ contract: updated });
  } catch (error) {
    handleError(res, error, 'Impossible de mettre à jour ce contrat.');
  }
});

api.delete('/contracts/:id', requirePlan('professional'), async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    await db
      .delete(contracts)
      .where(and(eq(contracts.id, id), eq(contracts.workspaceId, req.workspaceId!)));
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error, 'Impossible de supprimer ce contrat.');
  }
});

// ---- DOCUMENTS ----
const docSchema = z.object({
  clientId: z.number().int().positive().nullable().optional(),
  missionId: z.number().int().positive().nullable().optional(),
  folder: z.string().min(1).max(120).default('Général'),
  category: z.string().min(1).max(100).default('Rapports'),
  name: z.string().min(1).max(200),
  fileSizeLabel: z.string().max(40).default('—'),
  mimeType: z.string().max(120).default('text/plain'),
  attachmentType: z.enum(['none', 'file', 'link']).optional(),
  externalUrl: z.string().max(2000).optional(),
  sharedWithClient: z.boolean().default(false),
  archived: z.boolean().default(false),
  contentNote: z.string().max(3000).default(''),
});

const docUploadSchema = z.object({
  clientId: z.number().int().positive().nullable().optional(),
  missionId: z.number().int().positive().nullable().optional(),
  folder: z.string().min(1).max(120).default('Général'),
  category: z.string().min(1).max(100).default('Rapports'),
  name: z.string().min(1).max(200).optional(),
  sharedWithClient: z.boolean().default(false),
  contentNote: z.string().max(3000).default(''),
  fileName: z.string().min(1).max(220),
  mimeType: z.string().max(150).default('application/octet-stream'),
  contentBase64: z.string().min(1),
});

const docReplaceAttachmentSchema = z.object({
  fileName: z.string().min(1).max(220),
  mimeType: z.string().max(150).default('application/octet-stream'),
  contentBase64: z.string().min(1),
});

const assertWorkspaceDocRefs = async (
  workspaceId: number,
  clientId?: number | null,
  missionId?: number | null,
): Promise<boolean> => {
  if (clientId) {
    const [foundClient] = await db
      .select({ id: clients.id })
      .from(clients)
      .where(and(eq(clients.id, clientId), eq(clients.workspaceId, workspaceId)))
      .limit(1);
    if (!foundClient) return false;
  }
  if (missionId) {
    const [foundMission] = await db
      .select({ id: missions.id })
      .from(missions)
      .where(and(eq(missions.id, missionId), eq(missions.workspaceId, workspaceId)))
      .limit(1);
    if (!foundMission) return false;
  }
  return true;
};

api.post('/documents', requirePlan('professional'), async (req: AuthRequest, res: Response) => {
  try {
    const parsed = docSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Document invalide.' });
      return;
    }

    const refsOk = await assertWorkspaceDocRefs(
      req.workspaceId!,
      parsed.data.clientId,
      parsed.data.missionId,
    );
    if (!refsOk) {
      res.status(400).json({ error: 'Client ou mission invalide.' });
      return;
    }

    const trimmedUrl = (parsed.data.externalUrl ?? '').trim();
    const isLink = parsed.data.attachmentType === 'link' || Boolean(trimmedUrl);
    if (isLink && !isSafeHttpUrl(trimmedUrl)) {
      res.status(400).json({ error: 'Le lien externe doit commencer par https:// ou http://.' });
      return;
    }

    const [created] = await db
      .insert(documents)
      .values({
        workspaceId: req.workspaceId!,
        clientId: parsed.data.clientId ?? null,
        missionId: parsed.data.missionId ?? null,
        folder: parsed.data.folder,
        category: parsed.data.category,
        name: parsed.data.name,
        fileSizeLabel: isLink ? 'Lien externe' : parsed.data.fileSizeLabel || '—',
        mimeType: isLink ? 'text/uri-list' : parsed.data.mimeType || 'text/plain',
        attachmentType: isLink ? 'link' : 'none',
        externalUrl: isLink ? trimmedUrl : '',
        fileName: '',
        fileSizeBytes: 0,
        sharedWithClient: parsed.data.sharedWithClient,
        archived: parsed.data.archived,
        contentNote: parsed.data.contentNote,
      })
      .returning();

    await logActivity(req.workspaceId!, 'Document classé', 'document', created.name);
    res.status(201).json({ document: created });
  } catch (error) {
    handleError(res, error, 'Impossible d’enregistrer ce document.');
  }
});

api.post('/documents/upload', requirePlan('professional'), async (req: AuthRequest, res: Response) => {
  try {
    const parsed = docUploadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Fichier ou métadonnées invalides.' });
      return;
    }

    const refsOk = await assertWorkspaceDocRefs(
      req.workspaceId!,
      parsed.data.clientId,
      parsed.data.missionId,
    );
    if (!refsOk) {
      res.status(400).json({ error: 'Client ou mission invalide.' });
      return;
    }

    const safeFileName = sanitizeDownloadFileName(parsed.data.fileName);
    const safeMime = inferSafeMimeType(safeFileName, parsed.data.mimeType);
    if (!safeMime) {
      res.status(400).json({
        error:
          'Format de fichier non autorisé. Formats acceptés : PDF, images (PNG, JPG, WEBP, GIF), Office, OpenDocument, TXT, CSV, RTF ou ZIP.',
      });
      return;
    }

    const buffer = decodeBase64Attachment(parsed.data.contentBase64);
    if (!buffer) {
      res.status(400).json({ error: 'Fichier vide, corrompu ou supérieur à 8 Mo.' });
      return;
    }

    const canonicalBase64 = buffer.toString('base64');
    const sizeBytes = buffer.length;
    const sizeLabel = formatBytesLabel(sizeBytes);
    const docName = (parsed.data.name || safeFileName).trim().slice(0, 200) || safeFileName;

    const created = await db.transaction(async (tx) => {
      const [doc] = await tx
        .insert(documents)
        .values({
          workspaceId: req.workspaceId!,
          clientId: parsed.data.clientId ?? null,
          missionId: parsed.data.missionId ?? null,
          folder: parsed.data.folder.trim() || 'Général',
          category: parsed.data.category,
          name: docName,
          fileSizeLabel: sizeLabel,
          mimeType: safeMime,
          attachmentType: 'file',
          externalUrl: '',
          fileName: safeFileName,
          fileSizeBytes: sizeBytes,
          sharedWithClient: parsed.data.sharedWithClient,
          archived: false,
          contentNote: parsed.data.contentNote.trim(),
        })
        .returning();

      await tx.insert(documentFiles).values({
        documentId: doc.id,
        workspaceId: req.workspaceId!,
        fileName: safeFileName,
        mimeType: safeMime,
        sizeBytes,
        contentBase64: canonicalBase64,
      });

      return doc;
    });

    await logActivity(req.workspaceId!, 'Document téléversé', 'document', created.name);
    res.status(201).json({ document: created });
  } catch (error) {
    handleError(res, error, 'Impossible de téléverser cette pièce jointe.');
  }
});

api.put('/documents/:id/attachment', requirePlan('professional'), async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    const parsed = docReplaceAttachmentSchema.safeParse(req.body);
    if (!id || !parsed.success) {
      res.status(400).json({ error: 'Pièce jointe invalide.' });
      return;
    }

    const [existing] = await db
      .select({ id: documents.id })
      .from(documents)
      .where(and(eq(documents.id, id), eq(documents.workspaceId, req.workspaceId!)))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: 'Document introuvable.' });
      return;
    }

    const safeFileName = sanitizeDownloadFileName(parsed.data.fileName);
    const safeMime = inferSafeMimeType(safeFileName, parsed.data.mimeType);
    if (!safeMime) {
      res.status(400).json({
        error:
          'Format de fichier non autorisé. Formats acceptés : PDF, images (PNG, JPG, WEBP, GIF), Office, OpenDocument, TXT, CSV, RTF ou ZIP.',
      });
      return;
    }

    const buffer = decodeBase64Attachment(parsed.data.contentBase64);
    if (!buffer) {
      res.status(400).json({ error: 'Fichier vide, corrompu ou supérieur à 8 Mo.' });
      return;
    }

    const canonicalBase64 = buffer.toString('base64');
    const sizeBytes = buffer.length;
    const sizeLabel = formatBytesLabel(sizeBytes);

    const updated = await db.transaction(async (tx) => {
      await tx
        .insert(documentFiles)
        .values({
          documentId: id,
          workspaceId: req.workspaceId!,
          fileName: safeFileName,
          mimeType: safeMime,
          sizeBytes,
          contentBase64: canonicalBase64,
        })
        .onConflictDoUpdate({
          target: documentFiles.documentId,
          set: {
            fileName: safeFileName,
            mimeType: safeMime,
            sizeBytes,
            contentBase64: canonicalBase64,
          },
        });

      const [doc] = await tx
        .update(documents)
        .set({
          attachmentType: 'file',
          externalUrl: '',
          fileName: safeFileName,
          fileSizeBytes: sizeBytes,
          fileSizeLabel: sizeLabel,
          mimeType: safeMime,
        })
        .where(and(eq(documents.id, id), eq(documents.workspaceId, req.workspaceId!)))
        .returning();

      return doc;
    });

    res.json({ document: updated });
  } catch (error) {
    handleError(res, error, 'Impossible de remplacer la pièce jointe.');
  }
});

api.get('/documents/:id/download', requirePlan('professional'), async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }

    const [file] = await db
      .select({
        fileName: documentFiles.fileName,
        mimeType: documentFiles.mimeType,
        contentBase64: documentFiles.contentBase64,
      })
      .from(documentFiles)
      .where(and(eq(documentFiles.documentId, id), eq(documentFiles.workspaceId, req.workspaceId!)))
      .limit(1);

    if (!file) {
      res.status(404).json({ error: 'Aucune pièce jointe pour ce document.' });
      return;
    }

    sendDocumentFile(res, file, req.query.inline === '1');
  } catch (error) {
    handleError(res, error, 'Impossible de télécharger ce document.');
  }
});

api.patch('/documents/:id', requirePlan('professional'), async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    const parsed = docSchema.partial().safeParse(req.body);
    if (!id || !parsed.success) {
      res.status(400).json({ error: 'Données invalides.' });
      return;
    }

    const refsOk = await assertWorkspaceDocRefs(
      req.workspaceId!,
      parsed.data.clientId,
      parsed.data.missionId,
    );
    if (!refsOk) {
      res.status(400).json({ error: 'Client ou mission invalide.' });
      return;
    }

    const patch: Record<string, unknown> = { ...parsed.data };
    let removeStoredFile = false;

    if (parsed.data.attachmentType === 'link') {
      const trimmedUrl = (parsed.data.externalUrl ?? '').trim();
      if (!isSafeHttpUrl(trimmedUrl)) {
        res.status(400).json({ error: 'Le lien externe doit commencer par https:// ou http://.' });
        return;
      }
      patch.attachmentType = 'link';
      patch.externalUrl = trimmedUrl;
      patch.fileName = '';
      patch.fileSizeBytes = 0;
      patch.fileSizeLabel = 'Lien externe';
      patch.mimeType = 'text/uri-list';
      removeStoredFile = true;
    } else if (parsed.data.attachmentType === 'none') {
      patch.attachmentType = 'none';
      patch.externalUrl = '';
      patch.fileName = '';
      patch.fileSizeBytes = 0;
      patch.fileSizeLabel = parsed.data.fileSizeLabel ?? '—';
      removeStoredFile = true;
    } else if (parsed.data.attachmentType === 'file') {
      // Prevent changing attachmentType to 'file' without an actual stored file
      delete patch.attachmentType;
    } else if (parsed.data.externalUrl !== undefined) {
      const trimmedUrl = parsed.data.externalUrl.trim();
      if (trimmedUrl && !isSafeHttpUrl(trimmedUrl)) {
        res.status(400).json({ error: 'Le lien externe doit commencer par https:// ou http://.' });
        return;
      }
      patch.externalUrl = trimmedUrl;
    }

    const updated = await db.transaction(async (tx) => {
      if (removeStoredFile) {
        await tx
          .delete(documentFiles)
          .where(
            and(eq(documentFiles.documentId, id), eq(documentFiles.workspaceId, req.workspaceId!)),
          );
      }
      const [doc] = await tx
        .update(documents)
        .set(patch)
        .where(and(eq(documents.id, id), eq(documents.workspaceId, req.workspaceId!)))
        .returning();
      return doc;
    });

    if (!updated) {
      res.status(404).json({ error: 'Document introuvable.' });
      return;
    }

    res.json({ document: updated });
  } catch (error) {
    handleError(res, error, 'Impossible de modifier ce document.');
  }
});

api.delete('/documents/:id', requirePlan('professional'), async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    await db
      .delete(documents)
      .where(and(eq(documents.id, id), eq(documents.workspaceId, req.workspaceId!)));
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error, 'Impossible de supprimer ce document.');
  }
});

// ---- CALENDAR EVENTS ----
const eventSchema = z.object({
  clientId: z.number().int().positive().nullable().optional(),
  missionId: z.number().int().positive().nullable().optional(),
  title: z.string().min(1).max(200),
  eventType: z.enum(['rendez_vous', 'echeance', 'livraison', 'rappel']).default('rendez_vous'),
  eventDate: z.string().min(8).max(20),
  startTime: z.string().max(10).default('09:00'),
  endTime: z.string().max(10).default('10:00'),
  description: z.string().max(1000).default(''),
});

api.post('/events', async (req: AuthRequest, res: Response) => {
  try {
    const parsed = eventSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Événement invalide.' });
      return;
    }
    const [created] = await db
      .insert(calendarEvents)
      .values({ ...parsed.data, workspaceId: req.workspaceId! })
      .returning();
    res.status(201).json({ event: created });
  } catch (error) {
    handleError(res, error, 'Impossible de planifier cet événement.');
  }
});

api.delete('/events/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    await db
      .delete(calendarEvents)
      .where(and(eq(calendarEvents.id, id), eq(calendarEvents.workspaceId, req.workspaceId!)));
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error, 'Impossible de supprimer cet événement.');
  }
});

// ---- COLLABORATORS ----
const collabSchema = z.object({
  fullName: z.string().min(1).max(160),
  role: z.enum(['collaborateur', 'sous_traitant', 'partenaire']).default('sous_traitant'),
  specialty: z.string().max(160).default(''),
  email: z.string().max(160).default(''),
  phone: z.string().max(60).default(''),
  dailyRateCents: z.number().int().min(0).max(1000000000).default(0),
  accessLevel: z
    .enum(['missions_taches', 'lecture_seule', 'operationnel_complet'])
    .default('missions_taches'),
  notes: z.string().max(2000).default(''),
});

api.post('/collaborators', requirePlan('business'), async (req: AuthRequest, res: Response) => {
  try {
    const parsed = collabSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Données du collaborateur invalides.' });
      return;
    }
    const [created] = await db
      .insert(collaborators)
      .values({ ...parsed.data, workspaceId: req.workspaceId!, avatarUrl: '' })
      .returning();
    await logActivity(req.workspaceId!, 'Collaborateur ajouté', 'collaborateur', created.fullName);
    res.status(201).json({ collaborator: created });
  } catch (error) {
    handleError(res, error, 'Impossible d’ajouter ce collaborateur.');
  }
});

api.patch('/collaborators/:id', requirePlan('business'), async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    const parsed = collabSchema.partial().safeParse(req.body);
    if (!id || !parsed.success) {
      res.status(400).json({ error: 'Données invalides.' });
      return;
    }
    const [updated] = await db
      .update(collaborators)
      .set(parsed.data)
      .where(and(eq(collaborators.id, id), eq(collaborators.workspaceId, req.workspaceId!)))
      .returning();
    res.json({ collaborator: updated });
  } catch (error) {
    handleError(res, error, 'Impossible de modifier ce collaborateur.');
  }
});

api.delete('/collaborators/:id', requirePlan('business'), async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    await db
      .delete(collaborators)
      .where(and(eq(collaborators.id, id), eq(collaborators.workspaceId, req.workspaceId!)));
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error, 'Impossible de supprimer ce collaborateur.');
  }
});

// ---- CLIENT MESSAGES (OWNER SIDE) ----
api.post('/client-messages', requirePlan('business'), async (req: AuthRequest, res: Response) => {
  try {
    const parsed = z
      .object({
        clientId: z.number().int().positive(),
        missionId: z.number().int().positive().nullable().optional(),
        authorType: z.enum(['owner', 'client']).default('owner'),
        authorName: z.string().min(1).max(120).optional(),
        message: z.string().min(1).max(2000),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Message invalide.' });
      return;
    }
    const [client] = await db
      .select()
      .from(clients)
      .where(and(eq(clients.id, parsed.data.clientId), eq(clients.workspaceId, req.workspaceId!)))
      .limit(1);
    if (!client) {
      res.status(404).json({ error: 'Client introuvable.' });
      return;
    }

    const defaultAuthor =
      parsed.data.authorType === 'client'
        ? client.contactName || client.companyName
        : ((req.user?.name as string | undefined) || 'Consultant');

    const [created] = await db
      .insert(clientMessages)
      .values({
        workspaceId: req.workspaceId!,
        clientId: client.id,
        missionId: parsed.data.missionId ?? null,
        authorType: parsed.data.authorType,
        authorName: parsed.data.authorName || defaultAuthor,
        message: parsed.data.message.trim(),
      })
      .returning();

    res.status(201).json({ message: created });
  } catch (error) {
    handleError(res, error, 'Impossible d’envoyer ce message.');
  }
});

// ---- NOTIFICATIONS ----
api.post('/notifications/mark-read', async (req: AuthRequest, res: Response) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.workspaceId, req.workspaceId!));
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error, 'Impossible de marquer les notifications comme lues.');
  }
});

// ---- GEMINI AI ASSISTANT (SERVER-SIDE INTERACTIONS API) ----
const buildWorkspaceContextSummary = async (workspaceId: number) => {
  const [wsRows, cRows, qRows, mRows, tRows, iRows, eRows, ctrRows, timeRows] = await Promise.all([
    db.select().from(workspaces).where(eq(workspaces.id, workspaceId)).limit(1),
    db.select().from(clients).where(eq(clients.workspaceId, workspaceId)),
    db.select().from(quotes).where(eq(quotes.workspaceId, workspaceId)),
    db.select().from(missions).where(eq(missions.workspaceId, workspaceId)),
    db.select().from(tasks).where(eq(tasks.workspaceId, workspaceId)),
    db.select().from(invoices).where(eq(invoices.workspaceId, workspaceId)),
    db.select().from(expenses).where(eq(expenses.workspaceId, workspaceId)),
    db.select().from(contracts).where(eq(contracts.workspaceId, workspaceId)),
    db.select().from(timeEntries).where(eq(timeEntries.workspaceId, workspaceId)),
  ]);

  const ws = wsRows[0];
  const clientById = new Map(cRows.map((c) => [c.id, c.companyName]));
  const totalInvoiced = iRows
    .filter((i) => i.status !== 'annulee' && i.status !== 'brouillon')
    .reduce((s, i) => s + i.totalCents, 0);
  const totalPaid = iRows.reduce((s, i) => s + i.paidCents, 0);
  const totalExpenses = eRows.reduce((s, e) => s + e.amountCents, 0);
  const overdueInvoices = iRows.filter((i) => i.status === 'en_retard');
  const pendingQuotes = qRows.filter((q) => q.status === 'envoye' || q.status === 'en_attente');
  const totalMinutes = timeRows.reduce((s, t) => s + t.durationMinutes, 0);
  const billableMinutes = timeRows.filter((t) => t.billable).reduce((s, t) => s + t.durationMinutes, 0);

  const cur = ws?.currency ?? 'XAF';
  return `
Entreprise : ${ws?.name ?? 'Manaja'} (${ws?.country ?? 'Cameroun'}, ${cur}, TVA ${ws?.taxRate ?? 19.25}%)
Date du jour : ${new Date().toISOString().slice(0, 10)}
Chiffre d'affaires facturé TTC : ${formatServerCurrency(totalInvoiced, cur)}
Montant encaissé : ${formatServerCurrency(totalPaid, cur)}
Reste à encaisser : ${formatServerCurrency(totalInvoiced - totalPaid, cur)}
Total dépenses : ${formatServerCurrency(totalExpenses, cur)}
Temps total enregistré : ${(totalMinutes / 60).toFixed(1)} h (dont ${(billableMinutes / 60).toFixed(1)} h facturables)

Clients & Prospects (${cRows.length}) :
${cRows.slice(0, 20).map((c) => `- ${c.companyName} (${c.type}, ${c.pipelineStage}, contact: ${c.contactName}, valeur: ${formatServerCurrency(c.estimatedValueCents, cur)})`).join('\n')}

Devis en attente (${pendingQuotes.length}) :
${pendingQuotes.map((q) => `- ${q.reference} | ${clientById.get(q.clientId) ?? ''} | ${q.title} | ${formatServerCurrency(q.totalCents, cur)} | statut: ${q.status} | valable jusqu'au ${q.validUntil}`).join('\n') || 'Aucun'}

Factures en retard (${overdueInvoices.length}) :
${overdueInvoices.map((i) => `- ${i.reference} | ${clientById.get(i.clientId) ?? ''} | Reste: ${formatServerCurrency(i.totalCents - i.paidCents, cur)} | échéance: ${i.dueDate}`).join('\n') || 'Aucune'}

Missions (${mRows.length}) :
${mRows.slice(0, 15).map((m) => `- ${m.title} (${clientById.get(m.clientId) ?? ''}) | statut: ${m.status} | avancement: ${m.progress}% | fin: ${m.endDate}`).join('\n') || 'Aucune'}

Tâches prioritaires non terminées :
${tRows.filter((t) => t.status !== 'terminee').slice(0, 15).map((t) => `- [${t.priority}] ${t.title} (échéance: ${t.dueDate}, statut: ${t.status})`).join('\n') || 'Aucune'}

Contrats à surveiller :
${ctrRows.slice(0, 10).map((c) => `- ${c.reference} | ${clientById.get(c.clientId) ?? ''} | ${c.status} | fin: ${c.endDate}`).join('\n') || 'Aucun'}
`.trim();
};

api.post('/ai/chat', requirePlan('professional'), async (req: AuthRequest, res: Response) => {
  try {
    const parsed = z.object({ message: z.string().min(1).max(3000) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Question invalide.' });
      return;
    }

    const userText = parsed.data.message.trim();
    const [savedUserMsg] = await db
      .insert(aiMessages)
      .values({ workspaceId: req.workspaceId!, role: 'user', content: userText })
      .returning();

    const contextSummary = await buildWorkspaceContextSummary(req.workspaceId!);

    const isEn = req.preferredLanguage === 'en';
    const interaction = await ai.interactions.create({
      model: GEMINI_ASSISTANT_MODEL,
      input: isEn
        ? `Real Manaja workspace context:\n${contextSummary}\n\nUser request:\n${userText}`
        : `Contexte réel de l'espace Manaja :\n${contextSummary}\n\nDemande de l'utilisateur :\n${userText}`,
      system_instruction: isEn
        ? "You are the built-in intelligent business assistant inside Manaja (published by Kyrosoft — Manaja by Kyrosoft), a lightweight ERP platform for independent professionals. Always reply in clear, structured, concise, actionable English. Base your analysis strictly on the real data provided in the context. Never invent figures missing from the context. If the user asks for a financial or contractual action (e.g., follow-up, quote, email), propose a draft ready for user approval without claiming to have sent it automatically. Avoid technical jargon and excessive markdown."
        : "Tu es l'assistant professionnel intelligent intégré à Manaja (édité par Kyrosoft — Manaja by Kyrosoft), une plateforme ERP de gestion pour professionnels indépendants. Réponds toujours en français clair, structuré, concis et directement actionnable. Base tes analyses uniquement sur les données réelles fournies dans le contexte. N'invente jamais de chiffres absents du contexte. Si l'utilisateur demande une action financière ou contractuelle (ex: relance, devis, email), propose un brouillon prêt à valider par l'utilisateur sans prétendre l'avoir envoyé automatiquement. N'utilise pas de jargon technique ni de markdown excessif.",
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const replyText =
      interaction.output_text?.trim() ||
      (isEn
        ? 'I could not formulate an answer for this request. Please rephrase.'
        : 'Je n’ai pas pu formuler de réponse pour cette demande. Veuillez reformuler.');

    const [savedAiMsg] = await db
      .insert(aiMessages)
      .values({ workspaceId: req.workspaceId!, role: 'assistant', content: replyText })
      .returning();

    res.json({ userMessage: savedUserMsg, assistantMessage: savedAiMsg });
  } catch (error) {
    console.error('Gemini AI chat error:', error);
    res.status(502).json({
      error:
        'L’assistant IA est momentanément indisponible. Vérifiez la configuration de la clé API Gemini dans Settings > Secrets.',
    });
  }
});

api.delete('/ai/history', requirePlan('professional'), async (req: AuthRequest, res: Response) => {
  try {
    await db.delete(aiMessages).where(eq(aiMessages.workspaceId, req.workspaceId!));
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error, 'Impossible de réinitialiser la conversation.');
  }
});

api.post('/ai/generate-tasks', requirePlan('professional'), async (req: AuthRequest, res: Response) => {
  try {
    const parsed = z.object({ missionId: z.number().int().positive() }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Mission invalide.' });
      return;
    }

    const [mission] = await db
      .select()
      .from(missions)
      .where(and(eq(missions.id, parsed.data.missionId), eq(missions.workspaceId, req.workspaceId!)))
      .limit(1);
    if (!mission) {
      res.status(404).json({ error: 'Mission introuvable.' });
      return;
    }

    const isEn = req.preferredLanguage === 'en';
    const interaction = await ai.interactions.create({
      model: GEMINI_ASSISTANT_MODEL,
      input: isEn
        ? `Suggest 4 concrete, sequential operational tasks to deliver this independent mission.\nTitle: ${mission.title}\nObjectives: ${mission.objectives}\nScope: ${mission.scope}`
        : `Propose 4 tâches opérationnelles concrètes et séquentielles pour réussir cette mission indépendante.\nTitre : ${mission.title}\nObjectifs : ${mission.objectives}\nPérimètre : ${mission.scope}`,
      system_instruction: isEn
        ? 'You are an experienced project manager. Return only a JSON array of 4 concrete tasks in English.'
        : 'Tu es un chef de projet expérimenté. Génère uniquement un tableau JSON de 4 tâches concrètes en français.',
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              description: { type: 'string' },
              category: { type: 'string' },
              priority: { type: 'string', enum: ['faible', 'normale', 'elevee', 'urgente'] },
            },
            required: ['title', 'description', 'category', 'priority'],
          },
        },
      },
    });

    const rawJson = interaction.output_text?.trim() || '[]';
    const suggested = z
      .array(
        z.object({
          title: z.string().min(1).max(180),
          description: z.string().max(500).default(''),
          category: z.string().max(60).default('Opérationnel'),
          priority: z.enum(['faible', 'normale', 'elevee', 'urgente']).default('normale'),
        }),
      )
      .parse(JSON.parse(rawJson));

    const createdTasks = [];
    for (let i = 0; i < Math.min(suggested.length, 6); i++) {
      const s = suggested[i];
      const due = new Date();
      due.setDate(due.getDate() + (i + 1) * 3);
      const [created] = await db
        .insert(tasks)
        .values({
          workspaceId: req.workspaceId!,
          missionId: mission.id,
          clientId: mission.clientId,
          title: s.title,
          description: s.description,
          category: s.category,
          priority: s.priority,
          status: 'a_faire',
          dueDate: due.toISOString().slice(0, 10),
        })
        .returning();
      createdTasks.push(created);
    }

    await logActivity(req.workspaceId!, 'Plan de tâches généré par IA', 'mission', mission.title);
    res.status(201).json({ tasks: createdTasks });
  } catch (error) {
    console.error('Gemini generate-tasks error:', error);
    res.status(502).json({
      error: 'Impossible de générer les tâches automatiquement pour le moment.',
    });
  }
});

// ---------------- SUPER ADMIN CONTROL PANEL (METADATA ONLY) ----------------
// Strict privacy boundary: NEVER queries or returns any private workspace/business data
// (clients, quotes, invoices, missions, tasks, expenses, contracts, documents, messages,
// notes, IBAN, phone, address, RCCM/NIU, revenue, or AI chats).

const adminRouter = express.Router();
adminRouter.use(requireSuperAdmin);

const addCycleDuration = (base: Date, cycle: 'monthly' | 'annual'): Date => {
  const result = new Date(base.getTime());
  if (cycle === 'annual') {
    const day = result.getUTCDate();
    result.setUTCFullYear(result.getUTCFullYear() + 1);
    if (result.getUTCDate() !== day) {
      result.setUTCDate(0);
    }
  } else {
    const day = result.getUTCDate();
    result.setUTCDate(1);
    result.setUTCMonth(result.getUTCMonth() + 1);
    const maxDay = new Date(
      Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
    ).getUTCDate();
    result.setUTCDate(Math.min(day, maxDay));
  }
  return result;
};

const selectSafeAdminUser = () =>
  db
    .select({
      id: users.id,
      email: users.email,
      fullName: users.fullName,
      avatarUrl: users.avatarUrl,
      role: users.role,
      accountStatus: users.accountStatus,
      statusNote: users.statusNote,
      statusUpdatedAt: users.statusUpdatedAt,
      lastLoginAt: users.lastLoginAt,
      createdAt: users.createdAt,
      plan: workspaces.plan,
      billingCycle: workspaces.billingCycle,
      subscriptionExpiresAt: workspaces.subscriptionExpiresAt,
      country: workspaces.country,
      currency: workspaces.currency,
      workspaceCreatedAt: workspaces.createdAt,
    })
    .from(users)
    .leftJoin(workspaces, eq(workspaces.ownerId, users.id));

adminRouter.get('/users', async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await selectSafeAdminUser().orderBy(desc(users.createdAt));
    const nowMs = Date.now();
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    const stats = {
      total: rows.length,
      active: 0,
      pending: 0,
      suspended: 0,
      banned: 0,
      starter: 0,
      professional: 0,
      business: 0,
      monthly: 0,
      annual: 0,
      expired: 0,
      expiringSoon: 0,
    };
    for (const r of rows) {
      if (r.accountStatus === 'active') stats.active += 1;
      else if (r.accountStatus === 'pending') stats.pending += 1;
      else if (r.accountStatus === 'suspended') stats.suspended += 1;
      else if (r.accountStatus === 'banned') stats.banned += 1;

      if (r.plan === 'starter') stats.starter += 1;
      else if (r.plan === 'professional') stats.professional += 1;
      else if (r.plan === 'business') stats.business += 1;

      if (r.billingCycle === 'annual') stats.annual += 1;
      else stats.monthly += 1;

      if (r.role !== 'super_admin' && r.subscriptionExpiresAt) {
        const expMs = new Date(r.subscriptionExpiresAt).getTime();
        if (expMs <= nowMs) stats.expired += 1;
        else if (expMs - nowMs <= sevenDaysMs) stats.expiringSoon += 1;
      }
    }
    res.json({ users: rows, stats });
  } catch (error) {
    handleError(res, error, 'Impossible de charger la liste des comptes.');
  }
});

adminRouter.patch('/users/:id', async (req: AuthRequest, res: Response) => {
  try {
    const targetId = parseId(req.params.id);
    if (!targetId) {
      res.status(400).json({ error: 'Identifiant utilisateur invalide.' });
      return;
    }

    const schema = z.object({
      accountStatus: z.enum(['pending', 'active', 'suspended', 'banned']).optional(),
      plan: z.enum(['starter', 'professional', 'business']).optional(),
      billingCycle: z.enum(['monthly', 'annual']).optional(),
      subscriptionExpiresAt: z.string().nullable().optional(),
      renewCycle: z.enum(['monthly', 'annual']).optional(),
      statusNote: z.string().max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Paramètres de mise à jour invalides.' });
      return;
    }
    if (
      parsed.data.accountStatus === undefined &&
      parsed.data.plan === undefined &&
      parsed.data.billingCycle === undefined &&
      parsed.data.subscriptionExpiresAt === undefined &&
      parsed.data.renewCycle === undefined &&
      parsed.data.statusNote === undefined
    ) {
      res.status(400).json({ error: 'Aucune modification fournie.' });
      return;
    }

    const [target] = await db
      .select({
        id: users.id,
        uid: users.uid,
        email: users.email,
        role: users.role,
        accountStatus: users.accountStatus,
      })
      .from(users)
      .where(eq(users.id, targetId))
      .limit(1);

    if (!target) {
      res.status(404).json({ error: 'Utilisateur introuvable.' });
      return;
    }

    if (
      parsed.data.accountStatus !== undefined &&
      parsed.data.accountStatus !== 'active' &&
      target.id === req.dbUserId
    ) {
      res.status(400).json({
        error: 'Vous ne pouvez pas suspendre, bannir ou désactiver votre propre compte administrateur.',
      });
      return;
    }

    if (
      parsed.data.accountStatus !== undefined &&
      parsed.data.accountStatus !== 'active' &&
      target.role === 'super_admin'
    ) {
      res.status(403).json({ error: 'Impossible de bloquer un compte super administrateur.' });
      return;
    }

    if (
      target.role === 'super_admin' &&
      (parsed.data.renewCycle !== undefined ||
        (parsed.data.subscriptionExpiresAt !== undefined &&
          parsed.data.subscriptionExpiresAt !== null))
    ) {
      res.status(400).json({
        error: 'Le compte super administrateur dispose d’un accès illimité sans échéance.',
      });
      return;
    }

    if (parsed.data.accountStatus !== undefined || parsed.data.statusNote !== undefined) {
      const userPatch: {
        accountStatus?: string;
        statusNote?: string;
        statusUpdatedAt: Date;
      } = { statusUpdatedAt: new Date() };
      if (parsed.data.accountStatus !== undefined) {
        userPatch.accountStatus = parsed.data.accountStatus;
      }
      if (parsed.data.statusNote !== undefined) {
        userPatch.statusNote = parsed.data.statusNote.trim();
      } else if (parsed.data.accountStatus === 'active') {
        userPatch.statusNote = '';
      }
      await db.update(users).set(userPatch).where(eq(users.id, targetId));

      if (parsed.data.accountStatus === 'suspended' || parsed.data.accountStatus === 'banned') {
        try {
          await adminAuth.revokeRefreshTokens(target.uid);
        } catch (authErr) {
          console.warn('Could not revoke Firebase refresh tokens:', authErr);
        }
        try {
          await adminAuth.updateUser(target.uid, { disabled: true });
        } catch (authErr) {
          console.warn('Could not disable Firebase user:', authErr);
        }
      } else if (parsed.data.accountStatus === 'active') {
        try {
          await adminAuth.updateUser(target.uid, { disabled: false });
        } catch (authErr) {
          console.warn('Could not re-enable Firebase user:', authErr);
        }
      }
    }

    if (
      parsed.data.plan !== undefined ||
      parsed.data.billingCycle !== undefined ||
      parsed.data.subscriptionExpiresAt !== undefined ||
      parsed.data.renewCycle !== undefined
    ) {
      const wsPatch: {
        plan?: string;
        billingCycle?: string;
        subscriptionExpiresAt?: Date | null;
      } = {};

      if (parsed.data.plan !== undefined) {
        wsPatch.plan = parsed.data.plan;
      }
      if (parsed.data.billingCycle !== undefined) {
        wsPatch.billingCycle = parsed.data.billingCycle;
      }

      if (parsed.data.renewCycle !== undefined) {
        const [existingWs] = await db
          .select({ subscriptionExpiresAt: workspaces.subscriptionExpiresAt })
          .from(workspaces)
          .where(eq(workspaces.ownerId, targetId))
          .limit(1);
        const now = new Date();
        const existingDate = existingWs?.subscriptionExpiresAt
          ? new Date(existingWs.subscriptionExpiresAt)
          : null;
        const baseDate =
          existingDate && existingDate.getTime() > now.getTime() ? existingDate : now;
        const nextExpiry = addCycleDuration(baseDate, parsed.data.renewCycle);
        wsPatch.billingCycle = parsed.data.renewCycle;
        wsPatch.subscriptionExpiresAt = nextExpiry;
      } else if (parsed.data.subscriptionExpiresAt !== undefined) {
        if (parsed.data.subscriptionExpiresAt === null || parsed.data.subscriptionExpiresAt === '') {
          wsPatch.subscriptionExpiresAt = null;
        } else {
          const raw = parsed.data.subscriptionExpiresAt.trim();
          const normalized = /^\d{4}-\d{2}-\d{2}$/.test(raw)
            ? `${raw}T23:59:59.999Z`
            : raw;
          const parsedDate = new Date(normalized);
          if (Number.isNaN(parsedDate.getTime())) {
            res.status(400).json({ error: 'Date d’échéance invalide.' });
            return;
          }
          wsPatch.subscriptionExpiresAt = parsedDate;
        }
      }

      await db.update(workspaces).set(wsPatch).where(eq(workspaces.ownerId, targetId));
    }

    const [updated] = await selectSafeAdminUser().where(eq(users.id, targetId)).limit(1);

    const changes: string[] = [];
    if (parsed.data.accountStatus !== undefined) changes.push(`statut: ${parsed.data.accountStatus}`);
    if (parsed.data.plan !== undefined) changes.push(`formule: ${parsed.data.plan}`);
    if (parsed.data.billingCycle !== undefined) changes.push(`cycle: ${parsed.data.billingCycle}`);
    if (parsed.data.renewCycle !== undefined) changes.push(`prolongation: +1 ${parsed.data.renewCycle === 'annual' ? 'an' : 'mois'}`);
    if (parsed.data.subscriptionExpiresAt !== undefined) {
      changes.push(parsed.data.subscriptionExpiresAt ? `échéance: ${parsed.data.subscriptionExpiresAt}` : 'échéance: illimitée');
    }
    if (changes.length > 0) {
      await recordAdminAudit(req, 'Compte mis à jour', target.email, changes.join(' · '));
    }

    res.json({ user: updated });
  } catch (error) {
    handleError(res, error, 'Impossible de mettre à jour ce compte utilisateur.');
  }
});

adminRouter.delete('/users/:id', async (req: AuthRequest, res: Response) => {
  try {
    const targetId = parseId(req.params.id);
    if (!targetId) {
      res.status(400).json({ error: 'Identifiant utilisateur invalide.' });
      return;
    }

    if (targetId === req.dbUserId) {
      res.status(400).json({
        error: 'Vous ne pouvez pas supprimer votre propre compte administrateur.',
      });
      return;
    }

    const [target] = await db
      .select({ id: users.id, uid: users.uid, email: users.email, role: users.role })
      .from(users)
      .where(eq(users.id, targetId))
      .limit(1);

    if (!target) {
      res.status(404).json({ error: 'Utilisateur introuvable.' });
      return;
    }

    if (target.role === 'super_admin') {
      res.status(403).json({ error: 'Impossible de supprimer un compte super administrateur.' });
      return;
    }

    // Cascade deletion in PostgreSQL permanently deletes user, workspace, and all child rows.
    await db.delete(users).where(eq(users.id, targetId));

    try {
      await adminAuth.deleteUser(target.uid);
    } catch (authErr) {
      console.warn('Could not delete Firebase user (DB row already removed):', authErr);
    }

    await recordAdminAudit(
      req,
      'Compte supprimé définitivement',
      target.email,
      'Suppression en cascade de l’espace et révocation d’accès',
    );

    res.json({ ok: true, deletedId: target.id });
  } catch (error) {
    handleError(res, error, 'Impossible de supprimer définitivement ce compte.');
  }
});

// Helper: record metadata-only Super Admin audit event
const recordAdminAudit = async (
  req: AuthRequest,
  action: string,
  targetEmail: string,
  detail: string,
) => {
  try {
    await db.insert(adminAuditLogs).values({
      adminId: req.dbUserId ?? null,
      adminEmail: req.user?.email || 'super-admin',
      action: action.slice(0, 120),
      targetEmail: targetEmail.slice(0, 180),
      detail: detail.slice(0, 320),
    });
  } catch (err) {
    console.warn('Could not write admin audit log:', err);
  }
};

// SaaS subscription payment ledger routes (strictly billing metadata — zero private user data)
adminRouter.get('/payments', async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(subscriptionPayments)
      .orderBy(desc(subscriptionPayments.paidAt), desc(subscriptionPayments.createdAt));

    const now = new Date();
    const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const totalsByCurrency: Record<string, number> = {};
    let totalCollectedCents = 0;
    let thisMonthCents = 0;
    let pendingCents = 0;
    let refundedCents = 0;
    let paidCount = 0;
    let pendingCount = 0;
    let refundedCount = 0;
    let failedCount = 0;
    const primaryCurrency = 'XAF';

    for (const row of rows) {
      if (row.status === 'paid') {
        paidCount += 1;
        totalsByCurrency[row.currency] =
          (totalsByCurrency[row.currency] || 0) + Number(row.amountCents || 0);
        if (row.currency === primaryCurrency) {
          totalCollectedCents += Number(row.amountCents || 0);
          if (new Date(row.paidAt).getTime() >= startOfMonth.getTime()) {
            thisMonthCents += Number(row.amountCents || 0);
          }
        }
      } else if (row.status === 'pending') {
        pendingCount += 1;
        if (row.currency === primaryCurrency) {
          pendingCents += Number(row.amountCents || 0);
        }
      } else if (row.status === 'refunded') {
        refundedCount += 1;
        if (row.currency === primaryCurrency) {
          refundedCents += Number(row.amountCents || 0);
        }
      } else if (row.status === 'failed') {
        failedCount += 1;
      }
    }

    res.json({
      payments: rows,
      stats: {
        totalCollectedCents,
        thisMonthCents,
        pendingCents,
        refundedCents,
        paidCount,
        pendingCount,
        refundedCount,
        failedCount,
        totalsByCurrency,
        primaryCurrency,
      },
    });
  } catch (error) {
    handleError(res, error, 'Impossible de charger les paiements SaaS.');
  }
});

adminRouter.post('/payments', async (req: AuthRequest, res: Response) => {
  try {
    const schema = z.object({
      userId: z.number().int().positive(),
      plan: z.enum(['starter', 'professional', 'business']).optional(),
      billingCycle: z.enum(['monthly', 'annual']),
      amount: z.number().finite().positive().max(1_000_000_000),
      currency: z.enum(['XAF', 'XOF', 'EUR', 'USD', 'GBP', 'CHF']).default('XAF'),
      paymentMethod: z
        .enum(['mobile_money', 'orange_money', 'virement', 'carte', 'especes', 'autre'])
        .default('mobile_money'),
      reference: z.string().max(100).default(''),
      status: z.enum(['paid', 'pending', 'refunded', 'failed']).default('paid'),
      paidAt: z.string().optional(),
      notes: z.string().max(300).default(''),
      extendSubscription: z.boolean().default(true),
      activateIfPending: z.boolean().default(true),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Données de paiement invalides.' });
      return;
    }

    const [target] = await db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        accountStatus: users.accountStatus,
        plan: workspaces.plan,
        subscriptionExpiresAt: workspaces.subscriptionExpiresAt,
      })
      .from(users)
      .leftJoin(workspaces, eq(workspaces.ownerId, users.id))
      .where(eq(users.id, parsed.data.userId))
      .limit(1);

    if (!target) {
      res.status(404).json({ error: 'Abonné introuvable.' });
      return;
    }

    const paidDate = parsed.data.paidAt ? new Date(parsed.data.paidAt) : new Date();
    if (Number.isNaN(paidDate.getTime())) {
      res.status(400).json({ error: 'Date de paiement invalide.' });
      return;
    }

    const effectivePlan = parsed.data.plan || (target.plan as 'starter' | 'professional' | 'business') || 'starter';
    const amountCents = Math.round(parsed.data.amount * 100);
    let periodStart: Date | null = null;
    let periodEnd: Date | null = null;

    if (
      parsed.data.status === 'paid' &&
      parsed.data.extendSubscription &&
      target.role !== 'super_admin'
    ) {
      const now = new Date();
      const existingExp = target.subscriptionExpiresAt
        ? new Date(target.subscriptionExpiresAt)
        : null;
      periodStart =
        existingExp && existingExp.getTime() > now.getTime() ? existingExp : now;
      periodEnd = addCycleDuration(periodStart, parsed.data.billingCycle);

      await db
        .update(workspaces)
        .set({
          plan: effectivePlan,
          billingCycle: parsed.data.billingCycle,
          subscriptionExpiresAt: periodEnd,
        })
        .where(eq(workspaces.ownerId, target.id));

      if (parsed.data.activateIfPending && target.accountStatus === 'pending') {
        await db
          .update(users)
          .set({ accountStatus: 'active', statusNote: '', statusUpdatedAt: new Date() })
          .where(eq(users.id, target.id));
      }
    }

    const [created] = await db
      .insert(subscriptionPayments)
      .values({
        userId: target.id,
        subscriberEmail: target.email,
        subscriberName: target.fullName || '',
        plan: effectivePlan,
        billingCycle: parsed.data.billingCycle,
        amountCents,
        currency: parsed.data.currency,
        paymentMethod: parsed.data.paymentMethod,
        reference: parsed.data.reference.trim(),
        status: parsed.data.status,
        periodStart,
        periodEnd,
        paidAt: paidDate,
        notes: parsed.data.notes.trim(),
        recordedByAdminId: req.dbUserId ?? null,
      })
      .returning();

    await recordAdminAudit(
      req,
      'Paiement SaaS enregistré',
      target.email,
      `${formatServerCurrency(amountCents, parsed.data.currency)} · ${effectivePlan} (${parsed.data.billingCycle === 'annual' ? 'annuel' : 'mensuel'}) · ${parsed.data.status}`,
    );

    res.status(201).json({ payment: created });
  } catch (error) {
    handleError(res, error, 'Impossible d’enregistrer le paiement SaaS.');
  }
});

adminRouter.patch('/payments/:id', async (req: AuthRequest, res: Response) => {
  try {
    const paymentId = parseId(req.params.id);
    if (!paymentId) {
      res.status(400).json({ error: 'Identifiant de paiement invalide.' });
      return;
    }

    const schema = z.object({
      status: z.enum(['paid', 'pending', 'refunded', 'failed']).optional(),
      paymentMethod: z
        .enum(['mobile_money', 'orange_money', 'virement', 'carte', 'especes', 'autre'])
        .optional(),
      reference: z.string().max(100).optional(),
      notes: z.string().max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Mise à jour de paiement invalide.' });
      return;
    }

    const patch: {
      status?: string;
      paymentMethod?: string;
      reference?: string;
      notes?: string;
    } = {};
    if (parsed.data.status !== undefined) patch.status = parsed.data.status;
    if (parsed.data.paymentMethod !== undefined) patch.paymentMethod = parsed.data.paymentMethod;
    if (parsed.data.reference !== undefined) patch.reference = parsed.data.reference.trim();
    if (parsed.data.notes !== undefined) patch.notes = parsed.data.notes.trim();

    if (Object.keys(patch).length === 0) {
      res.status(400).json({ error: 'Aucune modification fournie.' });
      return;
    }

    const [updated] = await db
      .update(subscriptionPayments)
      .set(patch)
      .where(eq(subscriptionPayments.id, paymentId))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Paiement introuvable.' });
      return;
    }

    await recordAdminAudit(
      req,
      'Paiement SaaS modifié',
      updated.subscriberEmail,
      `#${updated.id} · statut: ${updated.status}`,
    );

    res.json({ payment: updated });
  } catch (error) {
    handleError(res, error, 'Impossible de modifier ce paiement.');
  }
});

adminRouter.delete('/payments/:id', async (req: AuthRequest, res: Response) => {
  try {
    const paymentId = parseId(req.params.id);
    if (!paymentId) {
      res.status(400).json({ error: 'Identifiant de paiement invalide.' });
      return;
    }

    const [deleted] = await db
      .delete(subscriptionPayments)
      .where(eq(subscriptionPayments.id, paymentId))
      .returning();

    if (!deleted) {
      res.status(404).json({ error: 'Paiement introuvable.' });
      return;
    }

    await recordAdminAudit(
      req,
      'Paiement SaaS supprimé',
      deleted.subscriberEmail,
      `${formatServerCurrency(Number(deleted.amountCents), deleted.currency)} (${deleted.reference || `#${deleted.id}`})`,
    );

    res.json({ ok: true, deletedId: deleted.id });
  } catch (error) {
    handleError(res, error, 'Impossible de supprimer ce paiement.');
  }
});

adminRouter.get('/audit-logs', async (_req: AuthRequest, res: Response) => {
  try {
    const logs = await db
      .select()
      .from(adminAuditLogs)
      .orderBy(desc(adminAuditLogs.createdAt))
      .limit(80);
    res.json({ logs });
  } catch (error) {
    handleError(res, error, 'Impossible de charger le journal d’audit.');
  }
});

api.use('/admin', adminRouter);

app.use('/api', api);

// Unknown API routes -> JSON 404
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'Route API introuvable.' });
});

// Mount Vite in development or static dist in production
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Manaja by Kyrosoft server listening on http://0.0.0.0:${port}`);
  });
}

if (process.env.VERCEL !== '1') {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

export default app;
