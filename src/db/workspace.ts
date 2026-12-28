import { desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  activityLogs,
  aiMessages,
  calendarEvents,
  clientMessages,
  clients,
  collaborators,
  contracts,
  documents,
  expenses,
  invoices,
  missions,
  notifications,
  payments,
  quotes,
  recurringInvoices,
  services,
  tasks,
  timeEntries,
  users,
  workspaces,
} from './schema.ts';

export async function getOrCreateWorkspaceForFirebaseUser(
  uid: string,
  email: string,
  fullName: string,
  avatarUrl: string,
  emailVerified = false,
) {
  try {
    const safeName = (fullName || email.split('@')[0] || 'Professionnel indépendant').slice(0, 120);
    const adminEmail = (process.env.SUPER_ADMIN_EMAIL || 'steve.emane97@gmail.com')
      .trim()
      .toLowerCase();
    const isVerifiedSuperAdminOwner =
      emailVerified && email.trim().toLowerCase() === adminEmail;
    const now = new Date();

    const [dbUser] = await db
      .insert(users)
      .values({
        uid,
        email,
        fullName: safeName,
        avatarUrl: avatarUrl || '/src/assets/images/kypilot_owner_avatar_1798034670184.jpg',
        role: isVerifiedSuperAdminOwner ? 'super_admin' : 'user',
        accountStatus: isVerifiedSuperAdminOwner ? 'active' : 'pending',
        statusNote: '',
        statusUpdatedAt: now,
        lastLoginAt: now,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          lastLoginAt: now,
          ...(fullName ? { fullName: safeName } : {}),
          ...(isVerifiedSuperAdminOwner
            ? {
                role: 'super_admin',
                accountStatus: 'active',
                statusNote: '',
              }
            : {}),
        },
      })
      .returning();

    let [workspace] = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.ownerId, dbUser.id))
      .limit(1);

    if (!workspace) {
      const [created] = await db
        .insert(workspaces)
        .values({
          ownerId: dbUser.id,
          name: 'Mon espace professionnel',
          email,
          legalName: safeName,
          plan: isVerifiedSuperAdminOwner ? 'professional' : 'starter',
          seeded: false,
        })
        .onConflictDoNothing()
        .returning();

      if (created) {
        workspace = created;
      } else {
        const [existing] = await db
          .select()
          .from(workspaces)
          .where(eq(workspaces.ownerId, dbUser.id))
          .limit(1);
        workspace = existing;
      }
    }

    return { user: dbUser, workspace };
  } catch (error) {
    console.error('Failed to get or create workspace:', error);
    throw new Error('Impossible d’accéder à l’espace de travail. Veuillez réessayer.', { cause: error });
  }
}

export async function getWorkspaceSnapshot(userId: number, workspaceId: number) {
  try {
    const [
      userRows,
      workspaceRows,
      clientRows,
      serviceRows,
      quoteRows,
      missionRows,
      collaboratorRows,
      taskRows,
      timeRows,
      recurringInvoiceRows,
      invoiceRows,
      paymentRows,
      expenseRows,
      contractRows,
      documentRows,
      eventRows,
      messageRows,
      notificationRows,
      logRows,
      aiRows,
    ] = await Promise.all([
      db
        .select({
          id: users.id,
          uid: users.uid,
          email: users.email,
          fullName: users.fullName,
          avatarUrl: users.avatarUrl,
          role: users.role,
          accountStatus: users.accountStatus,
          statusNote: users.statusNote,
          preferredLanguage: users.preferredLanguage,
        })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1),
      db.select().from(workspaces).where(eq(workspaces.id, workspaceId)).limit(1),
      db.select().from(clients).where(eq(clients.workspaceId, workspaceId)).orderBy(desc(clients.createdAt)),
      db.select().from(services).where(eq(services.workspaceId, workspaceId)).orderBy(desc(services.createdAt)),
      db.select().from(quotes).where(eq(quotes.workspaceId, workspaceId)).orderBy(desc(quotes.createdAt)),
      db.select().from(missions).where(eq(missions.workspaceId, workspaceId)).orderBy(desc(missions.createdAt)),
      db.select().from(collaborators).where(eq(collaborators.workspaceId, workspaceId)).orderBy(desc(collaborators.createdAt)),
      db.select().from(tasks).where(eq(tasks.workspaceId, workspaceId)).orderBy(desc(tasks.createdAt)),
      db.select().from(timeEntries).where(eq(timeEntries.workspaceId, workspaceId)).orderBy(desc(timeEntries.date), desc(timeEntries.createdAt)),
      db.select().from(recurringInvoices).where(eq(recurringInvoices.workspaceId, workspaceId)).orderBy(desc(recurringInvoices.createdAt)),
      db.select().from(invoices).where(eq(invoices.workspaceId, workspaceId)).orderBy(desc(invoices.createdAt)),
      db.select().from(payments).where(eq(payments.workspaceId, workspaceId)).orderBy(desc(payments.paymentDate), desc(payments.createdAt)),
      db.select().from(expenses).where(eq(expenses.workspaceId, workspaceId)).orderBy(desc(expenses.expenseDate), desc(expenses.createdAt)),
      db.select().from(contracts).where(eq(contracts.workspaceId, workspaceId)).orderBy(desc(contracts.createdAt)),
      db.select().from(documents).where(eq(documents.workspaceId, workspaceId)).orderBy(desc(documents.createdAt)),
      db.select().from(calendarEvents).where(eq(calendarEvents.workspaceId, workspaceId)).orderBy(calendarEvents.eventDate),
      db.select().from(clientMessages).where(eq(clientMessages.workspaceId, workspaceId)).orderBy(clientMessages.createdAt),
      db.select().from(notifications).where(eq(notifications.workspaceId, workspaceId)).orderBy(desc(notifications.createdAt)),
      db.select().from(activityLogs).where(eq(activityLogs.workspaceId, workspaceId)).orderBy(desc(activityLogs.createdAt)).limit(30),
      db.select().from(aiMessages).where(eq(aiMessages.workspaceId, workspaceId)).orderBy(aiMessages.createdAt).limit(50),
    ]);

    return {
      user: userRows[0],
      workspace: workspaceRows[0],
      clients: clientRows,
      services: serviceRows,
      quotes: quoteRows,
      missions: missionRows,
      collaborators: collaboratorRows,
      tasks: taskRows,
      timeEntries: timeRows,
      recurringInvoices: recurringInvoiceRows,
      invoices: invoiceRows,
      payments: paymentRows,
      expenses: expenseRows,
      contracts: contractRows,
      documents: documentRows,
      calendarEvents: eventRows,
      clientMessages: messageRows,
      notifications: notificationRows,
      activityLogs: logRows,
      aiMessages: aiRows,
    };
  } catch (error) {
    console.error('Failed to load workspace snapshot:', error);
    throw new Error('Erreur lors du chargement des données de l’espace.', { cause: error });
  }
}

export async function logActivity(
  workspaceId: number,
  action: string,
  entityType: string,
  entityLabel: string,
) {
  try {
    await db.insert(activityLogs).values({
      workspaceId,
      action,
      entityType,
      entityLabel: entityLabel.slice(0, 180),
    });
  } catch (err) {
    console.error('Activity log insert failed:', err);
  }
}
