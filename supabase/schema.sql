-- =============================================================================
-- Manaja by Kyrosoft — Schéma PostgreSQL complet pour Supabase
-- =============================================================================
-- Exécution :
--   1. Ouvrez votre projet Supabase → SQL Editor → New query
--   2. Collez tout le contenu de ce fichier
--   3. Cliquez sur "Run"
--
-- Ce script est idempotent (CREATE TABLE IF NOT EXISTS) et crée les 26 tables
-- exactement alignées avec /src/db/schema.ts.
-- =============================================================================

-- 1. users
CREATE TABLE IF NOT EXISTS public.users (
  id serial PRIMARY KEY,
  uid text NOT NULL UNIQUE,
  email text NOT NULL,
  full_name text NOT NULL DEFAULT '',
  avatar_url text NOT NULL DEFAULT '',
  role text NOT NULL DEFAULT 'user',
  account_status text NOT NULL DEFAULT 'pending',
  status_note text NOT NULL DEFAULT '',
  status_updated_at timestamp,
  last_login_at timestamp,
  preferred_language text NOT NULL DEFAULT 'fr',
  created_at timestamp NOT NULL DEFAULT now()
);

-- 2. workspaces
CREATE TABLE IF NOT EXISTS public.workspaces (
  id serial PRIMARY KEY,
  owner_id integer NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT 'Manaja Studio',
  tagline text NOT NULL DEFAULT 'Votre activité professionnelle, simplement organisée et maîtrisée.',
  owner_title text NOT NULL DEFAULT 'Consultant indépendant',
  country text NOT NULL DEFAULT 'Cameroun',
  currency text NOT NULL DEFAULT 'XAF',
  tax_rate double precision NOT NULL DEFAULT 19.25,
  legal_name text NOT NULL DEFAULT '',
  siret text NOT NULL DEFAULT '',
  vat_number text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  iban text NOT NULL DEFAULT '',
  quote_prefix text NOT NULL DEFAULT 'DEV',
  invoice_prefix text NOT NULL DEFAULT 'FAC',
  logo_data_url text NOT NULL DEFAULT '',
  pdf_accent_color text NOT NULL DEFAULT '#6B6BE8',
  default_quote_terms text NOT NULL DEFAULT '',
  default_invoice_terms text NOT NULL DEFAULT '',
  pdf_footer_note text NOT NULL DEFAULT '',
  plan text NOT NULL DEFAULT 'professional',
  billing_cycle text NOT NULL DEFAULT 'monthly',
  subscription_expires_at timestamp,
  seeded boolean NOT NULL DEFAULT false,
  dashboard_prefs jsonb NOT NULL DEFAULT '{"showPipeline":true,"showRevenueChart":true,"showTasks":true,"showDeadlines":true,"showPendingQuotes":true}'::jsonb,
  created_at timestamp NOT NULL DEFAULT now()
);

-- 3. clients
CREATE TABLE IF NOT EXISTS public.clients (
  id serial PRIMARY KEY,
  workspace_id integer NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  type text NOT NULL DEFAULT 'prospect',
  status text NOT NULL DEFAULT 'active',
  pipeline_stage text NOT NULL DEFAULT 'nouveau',
  company_name text NOT NULL,
  contact_name text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  city text NOT NULL DEFAULT '',
  country text NOT NULL DEFAULT 'Cameroun',
  source text NOT NULL DEFAULT 'Recommandation',
  estimated_value_cents bigint NOT NULL DEFAULT 0,
  notes text NOT NULL DEFAULT '',
  portal_token text NOT NULL UNIQUE,
  created_at timestamp NOT NULL DEFAULT now()
);

-- 4. services
CREATE TABLE IF NOT EXISTS public.services (
  id serial PRIMARY KEY,
  workspace_id integer NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'Conseil',
  unit_price_cents bigint NOT NULL DEFAULT 0,
  billing_unit text NOT NULL DEFAULT 'jour',
  estimated_duration text NOT NULL DEFAULT '',
  terms text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamp NOT NULL DEFAULT now()
);

-- 5. quotes
CREATE TABLE IF NOT EXISTS public.quotes (
  id serial PRIMARY KEY,
  workspace_id integer NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  client_id integer NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  reference text NOT NULL,
  title text NOT NULL,
  status text NOT NULL DEFAULT 'brouillon',
  issue_date text NOT NULL,
  valid_until text NOT NULL,
  discount_percent double precision NOT NULL DEFAULT 0,
  tax_rate double precision NOT NULL DEFAULT 19.25,
  subtotal_cents bigint NOT NULL DEFAULT 0,
  tax_cents bigint NOT NULL DEFAULT 0,
  total_cents bigint NOT NULL DEFAULT 0,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  terms text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  created_at timestamp NOT NULL DEFAULT now()
);

-- 6. missions
CREATE TABLE IF NOT EXISTS public.missions (
  id serial PRIMARY KEY,
  workspace_id integer NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  client_id integer NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  quote_id integer REFERENCES public.quotes(id) ON DELETE SET NULL,
  title text NOT NULL,
  objectives text NOT NULL DEFAULT '',
  scope text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'a_planifier',
  progress integer NOT NULL DEFAULT 0,
  start_date text NOT NULL,
  end_date text NOT NULL,
  budget_cents bigint NOT NULL DEFAULT 0,
  cost_cents bigint NOT NULL DEFAULT 0,
  deliverables jsonb NOT NULL DEFAULT '[]'::jsonb,
  notes text NOT NULL DEFAULT '',
  created_at timestamp NOT NULL DEFAULT now()
);

-- 7. collaborators
CREATE TABLE IF NOT EXISTS public.collaborators (
  id serial PRIMARY KEY,
  workspace_id integer NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  role text NOT NULL DEFAULT 'sous_traitant',
  specialty text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  daily_rate_cents bigint NOT NULL DEFAULT 0,
  access_level text NOT NULL DEFAULT 'missions_taches',
  avatar_url text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  created_at timestamp NOT NULL DEFAULT now()
);

-- 8. tasks
CREATE TABLE IF NOT EXISTS public.tasks (
  id serial PRIMARY KEY,
  workspace_id integer NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  mission_id integer REFERENCES public.missions(id) ON DELETE SET NULL,
  client_id integer REFERENCES public.clients(id) ON DELETE SET NULL,
  assignee_id integer REFERENCES public.collaborators(id) ON DELETE SET NULL,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'Opérationnel',
  priority text NOT NULL DEFAULT 'normale',
  status text NOT NULL DEFAULT 'a_faire',
  due_date text NOT NULL,
  attachment_label text NOT NULL DEFAULT '',
  attachment_type text NOT NULL DEFAULT 'none',
  external_url text NOT NULL DEFAULT '',
  file_name text NOT NULL DEFAULT '',
  file_size_bytes integer NOT NULL DEFAULT 0,
  mime_type text NOT NULL DEFAULT 'application/octet-stream',
  created_at timestamp NOT NULL DEFAULT now()
);

-- 9. task_files
CREATE TABLE IF NOT EXISTS public.task_files (
  id serial PRIMARY KEY,
  task_id integer NOT NULL UNIQUE REFERENCES public.tasks(id) ON DELETE CASCADE,
  workspace_id integer NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  file_name text NOT NULL,
  mime_type text NOT NULL,
  size_bytes integer NOT NULL,
  content_base64 text NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);

-- 10. time_entries
CREATE TABLE IF NOT EXISTS public.time_entries (
  id serial PRIMARY KEY,
  workspace_id integer NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  mission_id integer REFERENCES public.missions(id) ON DELETE SET NULL,
  task_id integer REFERENCES public.tasks(id) ON DELETE SET NULL,
  client_id integer REFERENCES public.clients(id) ON DELETE SET NULL,
  description text NOT NULL,
  date text NOT NULL,
  duration_minutes integer NOT NULL DEFAULT 0,
  billable boolean NOT NULL DEFAULT true,
  hourly_rate_cents bigint NOT NULL DEFAULT 5000000,
  created_at timestamp NOT NULL DEFAULT now()
);

-- 11. recurring_invoices
CREATE TABLE IF NOT EXISTS public.recurring_invoices (
  id serial PRIMARY KEY,
  workspace_id integer NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  client_id integer NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  mission_id integer REFERENCES public.missions(id) ON DELETE SET NULL,
  title text NOT NULL,
  frequency text NOT NULL DEFAULT 'monthly',
  start_date text NOT NULL,
  next_run_date text NOT NULL,
  last_generated_date text NOT NULL DEFAULT '',
  end_date text NOT NULL DEFAULT '',
  payment_terms_days integer NOT NULL DEFAULT 30,
  is_active boolean NOT NULL DEFAULT true,
  discount_percent double precision NOT NULL DEFAULT 0,
  tax_rate double precision NOT NULL DEFAULT 19.25,
  subtotal_cents bigint NOT NULL DEFAULT 0,
  tax_cents bigint NOT NULL DEFAULT 0,
  total_cents bigint NOT NULL DEFAULT 0,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  terms text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  generated_count integer NOT NULL DEFAULT 0,
  created_at timestamp NOT NULL DEFAULT now()
);

-- 12. invoices
CREATE TABLE IF NOT EXISTS public.invoices (
  id serial PRIMARY KEY,
  workspace_id integer NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  client_id integer NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  quote_id integer REFERENCES public.quotes(id) ON DELETE SET NULL,
  mission_id integer REFERENCES public.missions(id) ON DELETE SET NULL,
  recurring_invoice_id integer REFERENCES public.recurring_invoices(id) ON DELETE SET NULL,
  reference text NOT NULL,
  type text NOT NULL DEFAULT 'facture',
  title text NOT NULL,
  status text NOT NULL DEFAULT 'brouillon',
  issue_date text NOT NULL,
  due_date text NOT NULL,
  discount_percent double precision NOT NULL DEFAULT 0,
  tax_rate double precision NOT NULL DEFAULT 19.25,
  subtotal_cents bigint NOT NULL DEFAULT 0,
  tax_cents bigint NOT NULL DEFAULT 0,
  total_cents bigint NOT NULL DEFAULT 0,
  paid_cents bigint NOT NULL DEFAULT 0,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  terms text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  created_at timestamp NOT NULL DEFAULT now()
);

-- 13. payments
CREATE TABLE IF NOT EXISTS public.payments (
  id serial PRIMARY KEY,
  workspace_id integer NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  invoice_id integer NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  amount_cents bigint NOT NULL,
  payment_date text NOT NULL,
  method text NOT NULL DEFAULT 'virement',
  reference text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  created_at timestamp NOT NULL DEFAULT now()
);

-- 14. expenses
CREATE TABLE IF NOT EXISTS public.expenses (
  id serial PRIMARY KEY,
  workspace_id integer NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  mission_id integer REFERENCES public.missions(id) ON DELETE SET NULL,
  category text NOT NULL DEFAULT 'Logiciels et abonnements',
  supplier text NOT NULL,
  description text NOT NULL,
  amount_cents bigint NOT NULL,
  expense_date text NOT NULL,
  payment_method text NOT NULL DEFAULT 'Carte bancaire',
  is_recurring boolean NOT NULL DEFAULT false,
  receipt_name text NOT NULL DEFAULT '',
  attachment_type text NOT NULL DEFAULT 'none',
  external_url text NOT NULL DEFAULT '',
  file_name text NOT NULL DEFAULT '',
  file_size_bytes integer NOT NULL DEFAULT 0,
  mime_type text NOT NULL DEFAULT 'application/pdf',
  created_at timestamp NOT NULL DEFAULT now()
);

-- 15. expense_files
CREATE TABLE IF NOT EXISTS public.expense_files (
  id serial PRIMARY KEY,
  expense_id integer NOT NULL UNIQUE REFERENCES public.expenses(id) ON DELETE CASCADE,
  workspace_id integer NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  file_name text NOT NULL,
  mime_type text NOT NULL,
  size_bytes integer NOT NULL,
  content_base64 text NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);

-- 16. contracts
CREATE TABLE IF NOT EXISTS public.contracts (
  id serial PRIMARY KEY,
  workspace_id integer NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  client_id integer NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  mission_id integer REFERENCES public.missions(id) ON DELETE SET NULL,
  reference text NOT NULL,
  title text NOT NULL,
  status text NOT NULL DEFAULT 'actif',
  signed_date text NOT NULL DEFAULT '',
  start_date text NOT NULL,
  end_date text NOT NULL,
  amount_cents bigint NOT NULL DEFAULT 0,
  terms text NOT NULL DEFAULT '',
  file_label text NOT NULL DEFAULT '',
  attachment_type text NOT NULL DEFAULT 'none',
  external_url text NOT NULL DEFAULT '',
  file_name text NOT NULL DEFAULT '',
  file_size_bytes integer NOT NULL DEFAULT 0,
  mime_type text NOT NULL DEFAULT 'application/pdf',
  created_at timestamp NOT NULL DEFAULT now()
);

-- 17. contract_files
CREATE TABLE IF NOT EXISTS public.contract_files (
  id serial PRIMARY KEY,
  contract_id integer NOT NULL UNIQUE REFERENCES public.contracts(id) ON DELETE CASCADE,
  workspace_id integer NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  file_name text NOT NULL,
  mime_type text NOT NULL,
  size_bytes integer NOT NULL,
  content_base64 text NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);

-- 18. documents
CREATE TABLE IF NOT EXISTS public.documents (
  id serial PRIMARY KEY,
  workspace_id integer NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  client_id integer REFERENCES public.clients(id) ON DELETE SET NULL,
  mission_id integer REFERENCES public.missions(id) ON DELETE SET NULL,
  folder text NOT NULL DEFAULT 'Général',
  category text NOT NULL DEFAULT 'Rapports',
  name text NOT NULL,
  file_size_label text NOT NULL DEFAULT '—',
  mime_type text NOT NULL DEFAULT 'text/plain',
  attachment_type text NOT NULL DEFAULT 'none',
  external_url text NOT NULL DEFAULT '',
  file_name text NOT NULL DEFAULT '',
  file_size_bytes integer NOT NULL DEFAULT 0,
  shared_with_client boolean NOT NULL DEFAULT false,
  archived boolean NOT NULL DEFAULT false,
  content_note text NOT NULL DEFAULT '',
  created_at timestamp NOT NULL DEFAULT now()
);

-- 19. document_files
CREATE TABLE IF NOT EXISTS public.document_files (
  id serial PRIMARY KEY,
  document_id integer NOT NULL UNIQUE REFERENCES public.documents(id) ON DELETE CASCADE,
  workspace_id integer NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  file_name text NOT NULL,
  mime_type text NOT NULL,
  size_bytes integer NOT NULL,
  content_base64 text NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);

-- 20. calendar_events
CREATE TABLE IF NOT EXISTS public.calendar_events (
  id serial PRIMARY KEY,
  workspace_id integer NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  client_id integer REFERENCES public.clients(id) ON DELETE SET NULL,
  mission_id integer REFERENCES public.missions(id) ON DELETE SET NULL,
  title text NOT NULL,
  event_type text NOT NULL DEFAULT 'rendez_vous',
  event_date text NOT NULL,
  start_time text NOT NULL DEFAULT '09:00',
  end_time text NOT NULL DEFAULT '10:00',
  description text NOT NULL DEFAULT '',
  created_at timestamp NOT NULL DEFAULT now()
);

-- 21. client_messages
CREATE TABLE IF NOT EXISTS public.client_messages (
  id serial PRIMARY KEY,
  workspace_id integer NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  client_id integer NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  mission_id integer REFERENCES public.missions(id) ON DELETE SET NULL,
  author_type text NOT NULL DEFAULT 'owner',
  author_name text NOT NULL,
  message text NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);

-- 22. notifications
CREATE TABLE IF NOT EXISTS public.notifications (
  id serial PRIMARY KEY,
  workspace_id integer NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'mission',
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamp NOT NULL DEFAULT now()
);

-- 23. activity_logs
CREATE TABLE IF NOT EXISTS public.activity_logs (
  id serial PRIMARY KEY,
  workspace_id integer NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_label text NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);

-- 24. ai_messages
CREATE TABLE IF NOT EXISTS public.ai_messages (
  id serial PRIMARY KEY,
  workspace_id integer NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  role text NOT NULL,
  content text NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);

-- 25. subscription_payments
CREATE TABLE IF NOT EXISTS public.subscription_payments (
  id serial PRIMARY KEY,
  user_id integer REFERENCES public.users(id) ON DELETE SET NULL,
  subscriber_email text NOT NULL,
  subscriber_name text NOT NULL DEFAULT '',
  plan text NOT NULL DEFAULT 'starter',
  billing_cycle text NOT NULL DEFAULT 'monthly',
  amount_cents bigint NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'XAF',
  payment_method text NOT NULL DEFAULT 'mobile_money',
  reference text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'paid',
  period_start timestamp,
  period_end timestamp,
  paid_at timestamp NOT NULL DEFAULT now(),
  notes text NOT NULL DEFAULT '',
  recorded_by_admin_id integer REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamp NOT NULL DEFAULT now()
);

-- 26. admin_audit_logs
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id serial PRIMARY KEY,
  admin_id integer REFERENCES public.users(id) ON DELETE SET NULL,
  admin_email text NOT NULL,
  action text NOT NULL,
  target_email text NOT NULL DEFAULT '',
  detail text NOT NULL DEFAULT '',
  created_at timestamp NOT NULL DEFAULT now()
);

-- Note sécurité : Manaja accède à PostgreSQL uniquement côté serveur via DATABASE_URL.
-- Pensez à désactiver l'API publique (Data API) dans Supabase → Settings → Data API
-- si vous ne l'utilisez pas pour d'autres applications.
