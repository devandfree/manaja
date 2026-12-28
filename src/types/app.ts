import type { DashboardPrefs, DeliverableItem, LineItem } from '../db/schema.ts';

export type ModuleKey =
  | 'dashboard'
  | 'crm'
  | 'services'
  | 'quotes'
  | 'missions'
  | 'tasks'
  | 'time'
  | 'invoices'
  | 'expenses'
  | 'finances'
  | 'contracts'
  | 'documents'
  | 'calendar'
  | 'collaborators'
  | 'portal'
  | 'reports'
  | 'assistant'
  | 'settings'
  | 'admin';

export type UserRole = 'user' | 'super_admin';
export type AccountStatus = 'pending' | 'active' | 'suspended' | 'banned';
export type SubscriptionPlan = 'starter' | 'professional' | 'business';
export type BillingCycle = 'monthly' | 'annual';
export type AppLang = 'fr' | 'en';

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  avatarUrl: string;
  role: UserRole;
  accountStatus: AccountStatus;
  statusNote?: string;
  preferredLanguage?: AppLang;
}

export interface AdminUserRecord {
  id: number;
  email: string;
  fullName: string;
  avatarUrl: string;
  role: UserRole;
  accountStatus: AccountStatus;
  statusNote: string;
  statusUpdatedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  plan: SubscriptionPlan | null;
  billingCycle: BillingCycle | null;
  subscriptionExpiresAt: string | null;
  country: string | null;
  currency: string | null;
  workspaceCreatedAt: string | null;
}

export type SaasPaymentMethod =
  | 'mobile_money'
  | 'orange_money'
  | 'virement'
  | 'carte'
  | 'especes'
  | 'autre';

export type SaasPaymentStatus = 'paid' | 'pending' | 'refunded' | 'failed';

export interface SaasPaymentRecord {
  id: number;
  userId: number | null;
  subscriberEmail: string;
  subscriberName: string;
  plan: SubscriptionPlan;
  billingCycle: BillingCycle;
  amountCents: number;
  currency: string;
  paymentMethod: SaasPaymentMethod;
  reference: string;
  status: SaasPaymentStatus;
  periodStart: string | null;
  periodEnd: string | null;
  paidAt: string;
  notes: string;
  recordedByAdminId: number | null;
  createdAt: string;
}

export interface SaasPaymentStats {
  totalCollectedCents: number;
  thisMonthCents: number;
  pendingCents: number;
  refundedCents: number;
  paidCount: number;
  pendingCount: number;
  refundedCount: number;
  failedCount: number;
  totalsByCurrency: Record<string, number>;
  primaryCurrency: string;
}

export interface AdminAuditLogRecord {
  id: number;
  adminId: number | null;
  adminEmail: string;
  action: string;
  targetEmail: string;
  detail: string;
  createdAt: string;
}

export interface Workspace {
  id: number;
  ownerId: number;
  name: string;
  tagline: string;
  ownerTitle: string;
  country: string;
  currency: string;
  taxRate: number;
  legalName: string;
  siret: string;
  vatNumber: string;
  address: string;
  phone: string;
  email: string;
  iban: string;
  quotePrefix: string;
  invoicePrefix: string;
  logoDataUrl?: string;
  pdfAccentColor?: string;
  defaultQuoteTerms?: string;
  defaultInvoiceTerms?: string;
  pdfFooterNote?: string;
  plan: 'starter' | 'professional' | 'business';
  billingCycle: BillingCycle;
  subscriptionExpiresAt: string | null;
  seeded: boolean;
  dashboardPrefs: DashboardPrefs;
  createdAt: string;
}

export interface Client {
  id: number;
  workspaceId: number;
  type: 'prospect' | 'client';
  status: 'active' | 'inactive';
  pipelineStage:
    | 'nouveau'
    | 'premier_contact'
    | 'besoin_identifie'
    | 'proposition'
    | 'devis_envoye'
    | 'negociation'
    | 'gagne'
    | 'perdu';
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  country: string;
  source: string;
  estimatedValueCents: number;
  notes: string;
  portalToken: string;
  createdAt: string;
}

export interface ServiceItem {
  id: number;
  workspaceId: number;
  name: string;
  description: string;
  category: string;
  unitPriceCents: number;
  billingUnit: 'heure' | 'jour' | 'forfait' | 'mois' | 'unite';
  estimatedDuration: string;
  terms: string;
  isActive: boolean;
  createdAt: string;
}

export interface Quote {
  id: number;
  workspaceId: number;
  clientId: number;
  reference: string;
  title: string;
  status: 'brouillon' | 'envoye' | 'en_attente' | 'accepte' | 'refuse' | 'expire';
  issueDate: string;
  validUntil: string;
  discountPercent: number;
  taxRate: number;
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  items: LineItem[];
  terms: string;
  notes: string;
  createdAt: string;
}

export interface Mission {
  id: number;
  workspaceId: number;
  clientId: number;
  quoteId: number | null;
  title: string;
  objectives: string;
  scope: string;
  status:
    | 'a_planifier'
    | 'en_attente'
    | 'en_cours'
    | 'en_revision'
    | 'en_pause'
    | 'terminee'
    | 'annulee';
  progress: number;
  startDate: string;
  endDate: string;
  budgetCents: number;
  costCents: number;
  deliverables: DeliverableItem[];
  notes: string;
  createdAt: string;
}

export interface Collaborator {
  id: number;
  workspaceId: number;
  fullName: string;
  role: 'collaborateur' | 'sous_traitant' | 'partenaire';
  specialty: string;
  email: string;
  phone: string;
  dailyRateCents: number;
  accessLevel: 'missions_taches' | 'lecture_seule' | 'operationnel_complet';
  avatarUrl: string;
  notes: string;
  createdAt: string;
}

export interface TaskItem {
  id: number;
  workspaceId: number;
  missionId: number | null;
  clientId: number | null;
  assigneeId: number | null;
  title: string;
  description: string;
  category: string;
  priority: 'faible' | 'normale' | 'elevee' | 'urgente';
  status: 'a_faire' | 'en_cours' | 'en_revision' | 'terminee';
  dueDate: string;
  attachmentLabel: string;
  attachmentType?: DocumentAttachmentType;
  externalUrl?: string;
  fileName?: string;
  fileSizeBytes?: number;
  mimeType?: string;
  createdAt: string;
}

export interface TimeEntry {
  id: number;
  workspaceId: number;
  missionId: number | null;
  taskId: number | null;
  clientId: number | null;
  description: string;
  date: string;
  durationMinutes: number;
  billable: boolean;
  hourlyRateCents: number;
  createdAt: string;
}

export type RecurringInvoiceFrequency = 'monthly' | 'quarterly' | 'annual';

export interface RecurringInvoice {
  id: number;
  workspaceId: number;
  clientId: number;
  missionId: number | null;
  title: string;
  frequency: RecurringInvoiceFrequency;
  startDate: string;
  nextRunDate: string;
  lastGeneratedDate: string;
  endDate: string;
  paymentTermsDays: number;
  isActive: boolean;
  discountPercent: number;
  taxRate: number;
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  items: LineItem[];
  terms: string;
  notes: string;
  generatedCount: number;
  createdAt: string;
}

export interface Invoice {
  id: number;
  workspaceId: number;
  clientId: number;
  quoteId: number | null;
  missionId: number | null;
  recurringInvoiceId?: number | null;
  reference: string;
  type: 'facture' | 'acompte' | 'avoir';
  title: string;
  status:
    | 'brouillon'
    | 'emise'
    | 'envoyee'
    | 'partiellement_payee'
    | 'payee'
    | 'en_retard'
    | 'annulee';
  issueDate: string;
  dueDate: string;
  discountPercent: number;
  taxRate: number;
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  paidCents: number;
  items: LineItem[];
  terms: string;
  notes: string;
  createdAt: string;
}

export interface Payment {
  id: number;
  workspaceId: number;
  invoiceId: number;
  amountCents: number;
  paymentDate: string;
  method: 'virement' | 'carte' | 'cheque' | 'especes' | 'prelevement';
  reference: string;
  notes: string;
  createdAt: string;
}

export interface Expense {
  id: number;
  workspaceId: number;
  missionId: number | null;
  category: string;
  supplier: string;
  description: string;
  amountCents: number;
  expenseDate: string;
  paymentMethod: string;
  isRecurring: boolean;
  receiptName: string;
  attachmentType?: DocumentAttachmentType;
  externalUrl?: string;
  fileName?: string;
  fileSizeBytes?: number;
  mimeType?: string;
  createdAt: string;
}

export interface Contract {
  id: number;
  workspaceId: number;
  clientId: number;
  missionId: number | null;
  reference: string;
  title: string;
  status: 'brouillon' | 'actif' | 'a_renouveler' | 'expire' | 'archive';
  signedDate: string;
  startDate: string;
  endDate: string;
  amountCents: number;
  terms: string;
  fileLabel: string;
  attachmentType?: DocumentAttachmentType;
  externalUrl?: string;
  fileName?: string;
  fileSizeBytes?: number;
  mimeType?: string;
  createdAt: string;
}

export type DocumentAttachmentType = 'none' | 'file' | 'link';

export interface DocumentItem {
  id: number;
  workspaceId: number;
  clientId: number | null;
  missionId: number | null;
  folder: string;
  category: string;
  name: string;
  fileSizeLabel: string;
  mimeType: string;
  attachmentType?: DocumentAttachmentType;
  externalUrl?: string;
  fileName?: string;
  fileSizeBytes?: number;
  sharedWithClient: boolean;
  archived: boolean;
  contentNote: string;
  createdAt: string;
}

export interface CalendarEvent {
  id: number;
  workspaceId: number;
  clientId: number | null;
  missionId: number | null;
  title: string;
  eventType: 'rendez_vous' | 'echeance' | 'livraison' | 'rappel';
  eventDate: string;
  startTime: string;
  endTime: string;
  description: string;
  createdAt: string;
}

export interface ClientMessage {
  id: number;
  workspaceId: number;
  clientId: number;
  missionId: number | null;
  authorType: 'owner' | 'client';
  authorName: string;
  message: string;
  createdAt: string;
}

export interface NotificationItem {
  id: number;
  workspaceId: number;
  title: string;
  description: string;
  category: 'facture' | 'devis' | 'mission' | 'contrat' | 'tache';
  isRead: boolean;
  createdAt: string;
}

export interface ActivityLog {
  id: number;
  workspaceId: number;
  action: string;
  entityType: string;
  entityLabel: string;
  createdAt: string;
}

export interface AiMessage {
  id: number;
  workspaceId: number;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

export interface WorkspaceSnapshot {
  user: UserProfile;
  workspace: Workspace;
  clients: Client[];
  services: ServiceItem[];
  quotes: Quote[];
  missions: Mission[];
  collaborators: Collaborator[];
  tasks: TaskItem[];
  timeEntries: TimeEntry[];
  recurringInvoices?: RecurringInvoice[];
  invoices: Invoice[];
  payments: Payment[];
  expenses: Expense[];
  contracts: Contract[];
  documents: DocumentItem[];
  calendarEvents: CalendarEvent[];
  clientMessages: ClientMessage[];
  notifications: NotificationItem[];
  activityLogs: ActivityLog[];
  aiMessages: AiMessage[];
}

export type { DashboardPrefs, DeliverableItem, LineItem };
