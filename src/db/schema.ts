import {
  bigint,
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export interface LineItem {
  id: string;
  description: string;
  quantity: number;
  unitPriceCents: number;
  billingUnit: string;
  serviceId?: number | null;
}

export interface DeliverableItem {
  id: string;
  label: string;
  completed: boolean;
  sharedWithClient: boolean;
  dueDate?: string;
}

export interface DashboardPrefs {
  showPipeline: boolean;
  showRevenueChart: boolean;
  showTasks: boolean;
  showDeadlines: boolean;
  showPendingQuotes: boolean;
}

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  fullName: text('full_name').notNull().default(''),
  avatarUrl: text('avatar_url').notNull().default(''),
  role: text('role').notNull().default('user'), // user | super_admin
  accountStatus: text('account_status').notNull().default('pending'), // pending | active | suspended | banned
  statusNote: text('status_note').notNull().default(''),
  statusUpdatedAt: timestamp('status_updated_at'),
  lastLoginAt: timestamp('last_login_at'),
  preferredLanguage: text('preferred_language').notNull().default('fr'), // fr | en
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const workspaces = pgTable('workspaces', {
  id: serial('id').primaryKey(),
  ownerId: integer('owner_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  name: text('name').notNull().default('Manaja Studio'),
  tagline: text('tagline')
    .notNull()
    .default('Votre activité professionnelle, simplement organisée et maîtrisée.'),
  ownerTitle: text('owner_title').notNull().default('Consultant indépendant'),
  country: text('country').notNull().default('Cameroun'),
  currency: text('currency').notNull().default('XAF'),
  taxRate: doublePrecision('tax_rate').notNull().default(19.25),
  legalName: text('legal_name').notNull().default(''),
  siret: text('siret').notNull().default(''),
  vatNumber: text('vat_number').notNull().default(''),
  address: text('address').notNull().default(''),
  phone: text('phone').notNull().default(''),
  email: text('email').notNull().default(''),
  iban: text('iban').notNull().default(''),
  quotePrefix: text('quote_prefix').notNull().default('DEV'),
  invoicePrefix: text('invoice_prefix').notNull().default('FAC'),
  logoDataUrl: text('logo_data_url').notNull().default(''),
  pdfAccentColor: text('pdf_accent_color').notNull().default('#6B6BE8'),
  defaultQuoteTerms: text('default_quote_terms').notNull().default(''),
  defaultInvoiceTerms: text('default_invoice_terms').notNull().default(''),
  pdfFooterNote: text('pdf_footer_note').notNull().default(''),
  plan: text('plan').notNull().default('professional'),
  billingCycle: text('billing_cycle').notNull().default('monthly'), // monthly | annual
  subscriptionExpiresAt: timestamp('subscription_expires_at'),
  seeded: boolean('seeded').notNull().default(false),
  dashboardPrefs: jsonb('dashboard_prefs')
    .$type<DashboardPrefs>()
    .notNull()
    .default({
      showPipeline: true,
      showRevenueChart: true,
      showTasks: true,
      showDeadlines: true,
      showPendingQuotes: true,
    }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const clients = pgTable('clients', {
  id: serial('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  type: text('type').notNull().default('prospect'), // prospect | client
  status: text('status').notNull().default('active'), // active | inactive
  pipelineStage: text('pipeline_stage').notNull().default('nouveau'),
  companyName: text('company_name').notNull(),
  contactName: text('contact_name').notNull().default(''),
  email: text('email').notNull().default(''),
  phone: text('phone').notNull().default(''),
  address: text('address').notNull().default(''),
  city: text('city').notNull().default(''),
  country: text('country').notNull().default('Cameroun'),
  source: text('source').notNull().default('Recommandation'),
  estimatedValueCents: bigint('estimated_value_cents', { mode: 'number' }).notNull().default(0),
  notes: text('notes').notNull().default(''),
  portalToken: text('portal_token').notNull().unique(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const services = pgTable('services', {
  id: serial('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  category: text('category').notNull().default('Conseil'),
  unitPriceCents: bigint('unit_price_cents', { mode: 'number' }).notNull().default(0),
  billingUnit: text('billing_unit').notNull().default('jour'),
  estimatedDuration: text('estimated_duration').notNull().default(''),
  terms: text('terms').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const quotes = pgTable('quotes', {
  id: serial('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  clientId: integer('client_id')
    .references(() => clients.id, { onDelete: 'cascade' })
    .notNull(),
  reference: text('reference').notNull(),
  title: text('title').notNull(),
  status: text('status').notNull().default('brouillon'),
  issueDate: text('issue_date').notNull(),
  validUntil: text('valid_until').notNull(),
  discountPercent: doublePrecision('discount_percent').notNull().default(0),
  taxRate: doublePrecision('tax_rate').notNull().default(19.25),
  subtotalCents: bigint('subtotal_cents', { mode: 'number' }).notNull().default(0),
  taxCents: bigint('tax_cents', { mode: 'number' }).notNull().default(0),
  totalCents: bigint('total_cents', { mode: 'number' }).notNull().default(0),
  items: jsonb('items').$type<LineItem[]>().notNull().default([]),
  terms: text('terms').notNull().default(''),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const missions = pgTable('missions', {
  id: serial('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  clientId: integer('client_id')
    .references(() => clients.id, { onDelete: 'cascade' })
    .notNull(),
  quoteId: integer('quote_id').references(() => quotes.id, {
    onDelete: 'set null',
  }),
  title: text('title').notNull(),
  objectives: text('objectives').notNull().default(''),
  scope: text('scope').notNull().default(''),
  status: text('status').notNull().default('a_planifier'),
  progress: integer('progress').notNull().default(0),
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  budgetCents: bigint('budget_cents', { mode: 'number' }).notNull().default(0),
  costCents: bigint('cost_cents', { mode: 'number' }).notNull().default(0),
  deliverables: jsonb('deliverables')
    .$type<DeliverableItem[]>()
    .notNull()
    .default([]),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const collaborators = pgTable('collaborators', {
  id: serial('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  fullName: text('full_name').notNull(),
  role: text('role').notNull().default('sous_traitant'),
  specialty: text('specialty').notNull().default(''),
  email: text('email').notNull().default(''),
  phone: text('phone').notNull().default(''),
  dailyRateCents: bigint('daily_rate_cents', { mode: 'number' }).notNull().default(0),
  accessLevel: text('access_level').notNull().default('missions_taches'),
  avatarUrl: text('avatar_url').notNull().default(''),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const tasks = pgTable('tasks', {
  id: serial('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  missionId: integer('mission_id').references(() => missions.id, {
    onDelete: 'set null',
  }),
  clientId: integer('client_id').references(() => clients.id, {
    onDelete: 'set null',
  }),
  assigneeId: integer('assignee_id').references(() => collaborators.id, {
    onDelete: 'set null',
  }),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  category: text('category').notNull().default('Opérationnel'),
  priority: text('priority').notNull().default('normale'),
  status: text('status').notNull().default('a_faire'),
  dueDate: text('due_date').notNull(),
  attachmentLabel: text('attachment_label').notNull().default(''),
  attachmentType: text('attachment_type').notNull().default('none'), // none | file | link
  externalUrl: text('external_url').notNull().default(''),
  fileName: text('file_name').notNull().default(''),
  fileSizeBytes: integer('file_size_bytes').notNull().default(0),
  mimeType: text('mime_type').notNull().default('application/octet-stream'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const taskFiles = pgTable('task_files', {
  id: serial('id').primaryKey(),
  taskId: integer('task_id')
    .references(() => tasks.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  contentBase64: text('content_base64').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const timeEntries = pgTable('time_entries', {
  id: serial('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  missionId: integer('mission_id').references(() => missions.id, {
    onDelete: 'set null',
  }),
  taskId: integer('task_id').references(() => tasks.id, {
    onDelete: 'set null',
  }),
  clientId: integer('client_id').references(() => clients.id, {
    onDelete: 'set null',
  }),
  description: text('description').notNull(),
  date: text('date').notNull(),
  durationMinutes: integer('duration_minutes').notNull().default(0),
  billable: boolean('billable').notNull().default(true),
  hourlyRateCents: bigint('hourly_rate_cents', { mode: 'number' }).notNull().default(5000000),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const recurringInvoices = pgTable('recurring_invoices', {
  id: serial('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  clientId: integer('client_id')
    .references(() => clients.id, { onDelete: 'cascade' })
    .notNull(),
  missionId: integer('mission_id').references(() => missions.id, {
    onDelete: 'set null',
  }),
  title: text('title').notNull(),
  frequency: text('frequency').notNull().default('monthly'), // monthly | quarterly | annual
  startDate: text('start_date').notNull(),
  nextRunDate: text('next_run_date').notNull(),
  lastGeneratedDate: text('last_generated_date').notNull().default(''),
  endDate: text('end_date').notNull().default(''),
  paymentTermsDays: integer('payment_terms_days').notNull().default(30),
  isActive: boolean('is_active').notNull().default(true),
  discountPercent: doublePrecision('discount_percent').notNull().default(0),
  taxRate: doublePrecision('tax_rate').notNull().default(19.25),
  subtotalCents: bigint('subtotal_cents', { mode: 'number' }).notNull().default(0),
  taxCents: bigint('tax_cents', { mode: 'number' }).notNull().default(0),
  totalCents: bigint('total_cents', { mode: 'number' }).notNull().default(0),
  items: jsonb('items').$type<LineItem[]>().notNull().default([]),
  terms: text('terms').notNull().default(''),
  notes: text('notes').notNull().default(''),
  generatedCount: integer('generated_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const invoices = pgTable('invoices', {
  id: serial('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  clientId: integer('client_id')
    .references(() => clients.id, { onDelete: 'cascade' })
    .notNull(),
  quoteId: integer('quote_id').references(() => quotes.id, {
    onDelete: 'set null',
  }),
  missionId: integer('mission_id').references(() => missions.id, {
    onDelete: 'set null',
  }),
  recurringInvoiceId: integer('recurring_invoice_id').references(() => recurringInvoices.id, {
    onDelete: 'set null',
  }),
  reference: text('reference').notNull(),
  type: text('type').notNull().default('facture'), // facture | acompte | avoir
  title: text('title').notNull(),
  status: text('status').notNull().default('brouillon'),
  issueDate: text('issue_date').notNull(),
  dueDate: text('due_date').notNull(),
  discountPercent: doublePrecision('discount_percent').notNull().default(0),
  taxRate: doublePrecision('tax_rate').notNull().default(19.25),
  subtotalCents: bigint('subtotal_cents', { mode: 'number' }).notNull().default(0),
  taxCents: bigint('tax_cents', { mode: 'number' }).notNull().default(0),
  totalCents: bigint('total_cents', { mode: 'number' }).notNull().default(0),
  paidCents: bigint('paid_cents', { mode: 'number' }).notNull().default(0),
  items: jsonb('items').$type<LineItem[]>().notNull().default([]),
  terms: text('terms').notNull().default(''),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  invoiceId: integer('invoice_id')
    .references(() => invoices.id, { onDelete: 'cascade' })
    .notNull(),
  amountCents: bigint('amount_cents', { mode: 'number' }).notNull(),
  paymentDate: text('payment_date').notNull(),
  method: text('method').notNull().default('virement'),
  reference: text('reference').notNull().default(''),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const expenses = pgTable('expenses', {
  id: serial('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  missionId: integer('mission_id').references(() => missions.id, {
    onDelete: 'set null',
  }),
  category: text('category').notNull().default('Logiciels et abonnements'),
  supplier: text('supplier').notNull(),
  description: text('description').notNull(),
  amountCents: bigint('amount_cents', { mode: 'number' }).notNull(),
  expenseDate: text('expense_date').notNull(),
  paymentMethod: text('payment_method').notNull().default('Carte bancaire'),
  isRecurring: boolean('is_recurring').notNull().default(false),
  receiptName: text('receipt_name').notNull().default(''),
  attachmentType: text('attachment_type').notNull().default('none'), // none | file | link
  externalUrl: text('external_url').notNull().default(''),
  fileName: text('file_name').notNull().default(''),
  fileSizeBytes: integer('file_size_bytes').notNull().default(0),
  mimeType: text('mime_type').notNull().default('application/pdf'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const expenseFiles = pgTable('expense_files', {
  id: serial('id').primaryKey(),
  expenseId: integer('expense_id')
    .references(() => expenses.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  contentBase64: text('content_base64').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const contracts = pgTable('contracts', {
  id: serial('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  clientId: integer('client_id')
    .references(() => clients.id, { onDelete: 'cascade' })
    .notNull(),
  missionId: integer('mission_id').references(() => missions.id, {
    onDelete: 'set null',
  }),
  reference: text('reference').notNull(),
  title: text('title').notNull(),
  status: text('status').notNull().default('actif'),
  signedDate: text('signed_date').notNull().default(''),
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  amountCents: bigint('amount_cents', { mode: 'number' }).notNull().default(0),
  terms: text('terms').notNull().default(''),
  fileLabel: text('file_label').notNull().default(''),
  attachmentType: text('attachment_type').notNull().default('none'), // none | file | link
  externalUrl: text('external_url').notNull().default(''),
  fileName: text('file_name').notNull().default(''),
  fileSizeBytes: integer('file_size_bytes').notNull().default(0),
  mimeType: text('mime_type').notNull().default('application/pdf'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const contractFiles = pgTable('contract_files', {
  id: serial('id').primaryKey(),
  contractId: integer('contract_id')
    .references(() => contracts.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  contentBase64: text('content_base64').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const documents = pgTable('documents', {
  id: serial('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  clientId: integer('client_id').references(() => clients.id, {
    onDelete: 'set null',
  }),
  missionId: integer('mission_id').references(() => missions.id, {
    onDelete: 'set null',
  }),
  folder: text('folder').notNull().default('Général'),
  category: text('category').notNull().default('Rapports'),
  name: text('name').notNull(),
  fileSizeLabel: text('file_size_label').notNull().default('—'),
  mimeType: text('mime_type').notNull().default('text/plain'),
  attachmentType: text('attachment_type').notNull().default('none'), // none | file | link
  externalUrl: text('external_url').notNull().default(''),
  fileName: text('file_name').notNull().default(''),
  fileSizeBytes: integer('file_size_bytes').notNull().default(0),
  sharedWithClient: boolean('shared_with_client').notNull().default(false),
  archived: boolean('archived').notNull().default(false),
  contentNote: text('content_note').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const documentFiles = pgTable('document_files', {
  id: serial('id').primaryKey(),
  documentId: integer('document_id')
    .references(() => documents.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  contentBase64: text('content_base64').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const calendarEvents = pgTable('calendar_events', {
  id: serial('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  clientId: integer('client_id').references(() => clients.id, {
    onDelete: 'set null',
  }),
  missionId: integer('mission_id').references(() => missions.id, {
    onDelete: 'set null',
  }),
  title: text('title').notNull(),
  eventType: text('event_type').notNull().default('rendez_vous'),
  eventDate: text('event_date').notNull(),
  startTime: text('start_time').notNull().default('09:00'),
  endTime: text('end_time').notNull().default('10:00'),
  description: text('description').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const clientMessages = pgTable('client_messages', {
  id: serial('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  clientId: integer('client_id')
    .references(() => clients.id, { onDelete: 'cascade' })
    .notNull(),
  missionId: integer('mission_id').references(() => missions.id, {
    onDelete: 'set null',
  }),
  authorType: text('author_type').notNull().default('owner'), // owner | client
  authorName: text('author_name').notNull(),
  message: text('message').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  category: text('category').notNull().default('mission'),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const activityLogs = pgTable('activity_logs', {
  id: serial('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityLabel: text('entity_label').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const aiMessages = pgTable('ai_messages', {
  id: serial('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  role: text('role').notNull(), // user | assistant
  content: text('content').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// SaaS subscription payment ledger (platform billing only — zero private workspace data)
export const subscriptionPayments = pgTable('subscription_payments', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  subscriberEmail: text('subscriber_email').notNull(),
  subscriberName: text('subscriber_name').notNull().default(''),
  plan: text('plan').notNull().default('starter'), // starter | professional | business
  billingCycle: text('billing_cycle').notNull().default('monthly'), // monthly | annual
  amountCents: bigint('amount_cents', { mode: 'number' }).notNull().default(0),
  currency: text('currency').notNull().default('XAF'),
  paymentMethod: text('payment_method').notNull().default('mobile_money'), // mobile_money | orange_money | virement | carte | especes | autre
  reference: text('reference').notNull().default(''),
  status: text('status').notNull().default('paid'), // paid | pending | refunded | failed
  periodStart: timestamp('period_start'),
  periodEnd: timestamp('period_end'),
  paidAt: timestamp('paid_at').defaultNow().notNull(),
  notes: text('notes').notNull().default(''),
  recordedByAdminId: integer('recorded_by_admin_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Metadata-only Super Admin audit trail (never logs private business content)
export const adminAuditLogs = pgTable('admin_audit_logs', {
  id: serial('id').primaryKey(),
  adminId: integer('admin_id').references(() => users.id, { onDelete: 'set null' }),
  adminEmail: text('admin_email').notNull(),
  action: text('action').notNull(),
  targetEmail: text('target_email').notNull().default(''),
  detail: text('detail').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
