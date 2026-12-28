import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  CalendarClock,
  CheckCircle2,
  Clock,
  CreditCard,
  History,
  Lock,
  PauseCircle,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import type {
  AccountStatus,
  AdminAuditLogRecord,
  AdminUserRecord,
  AppLang,
  BillingCycle,
  SaasPaymentRecord,
  SaasPaymentStats,
  SubscriptionPlan,
  WorkspaceSnapshot,
} from '../types/app.ts';
import { api } from '../lib/api.ts';
import { useI18n } from '../lib/i18n.tsx';
import { btnDanger, btnPrimary, btnSecondary, Field, inputCls, Modal } from './ui/Modal.tsx';
import { AdminAuditTab, AdminPaymentsTab, RecordSaasPaymentModal } from './AdminPaymentsTab.tsx';

interface AdminStats {
  total: number;
  active: number;
  pending: number;
  suspended: number;
  banned: number;
  starter: number;
  professional: number;
  business: number;
  monthly: number;
  annual: number;
  expired: number;
  expiringSoon: number;
}

interface AdminUsersResponse {
  users: AdminUserRecord[];
  stats: AdminStats;
}

const STATUS_META: Record<
  AccountStatus,
  { label: { fr: string; en: string }; textClass: string; dotClass: string }
> = {
  pending: {
    label: { fr: 'En attente', en: 'Pending' },
    textClass: 'text-[#B87A14] dark:text-[#F0B857]',
    dotClass: 'bg-[#E5A336]',
  },
  active: {
    label: { fr: 'Actif', en: 'Active' },
    textClass: 'text-[#1F7A68] dark:text-[#5FD1BA]',
    dotClass: 'bg-[#2E9E86]',
  },
  suspended: {
    label: { fr: 'Suspendu', en: 'Suspended' },
    textClass: 'text-[#B45309] dark:text-[#F59E0B]',
    dotClass: 'bg-[#D97706]',
  },
  banned: {
    label: { fr: 'Banni', en: 'Banned' },
    textClass: 'text-[#B33B46] dark:text-[#F27C86]',
    dotClass: 'bg-[#B33B46]',
  },
};

const PLAN_LABELS: Record<SubscriptionPlan, string> = {
  starter: 'Starter',
  professional: 'Professional',
  business: 'Business',
};

const CYCLE_LABELS: Record<BillingCycle, { fr: string; en: string }> = {
  monthly: { fr: 'Mensuel', en: 'Monthly' },
  annual: { fr: 'Annuel', en: 'Annual' },
};

const formatDateShort = (value: string | null, locale: string) => {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(locale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const toDateInputValue = (value: string | null) => {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
};

const getExpiryInfo = (
  user: AdminUserRecord,
  lang: AppLang,
  locale: string,
): {
  state: 'unlimited' | 'expired' | 'soon' | 'valid';
  label: string;
  textClass: string;
  dateLabel: string;
} => {
  if (user.role === 'super_admin' || !user.subscriptionExpiresAt) {
    return {
      state: 'unlimited',
      label: lang === 'en' ? 'Unlimited' : 'Illimitée',
      textClass: 'text-[var(--kp-ink-muted)]',
      dateLabel: lang === 'en' ? 'No expiry' : 'Aucune échéance',
    };
  }
  const expMs = new Date(user.subscriptionExpiresAt).getTime();
  if (Number.isNaN(expMs)) {
    return {
      state: 'unlimited',
      label: lang === 'en' ? 'Unlimited' : 'Illimitée',
      textClass: 'text-[var(--kp-ink-muted)]',
      dateLabel: lang === 'en' ? 'No expiry' : 'Aucune échéance',
    };
  }
  const diffDays = Math.ceil((expMs - Date.now()) / (24 * 60 * 60 * 1000));
  const dateLabel = formatDateShort(user.subscriptionExpiresAt, locale);
  if (expMs <= Date.now()) {
    return {
      state: 'expired',
      label: lang === 'en' ? 'Expired' : 'Expiré',
      textClass: 'text-[#B33B46] dark:text-[#F27C86]',
      dateLabel,
    };
  }
  if (diffDays <= 7) {
    return {
      state: 'soon',
      label: lang === 'en' ? `In ${diffDays} d` : `Dans ${diffDays} j`,
      textClass: 'text-[#B87A14] dark:text-[#F0B857]',
      dateLabel,
    };
  }
  return {
    state: 'valid',
    label: lang === 'en' ? `${diffDays} d left` : `${diffDays} j restants`,
    textClass: 'text-[#1F7A68] dark:text-[#5FD1BA]',
    dateLabel,
  };
};

type CycleFilter = 'all' | 'monthly' | 'annual' | 'expired' | 'soon';

export function AdminPanelView({ data }: { data: WorkspaceSnapshot }) {
  const { lang, locale, t } = useI18n();
  const deleteKeyword = lang === 'en' ? 'DELETE' : 'SUPPRIMER';
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [stats, setStats] = useState<AdminStats>({
    total: 0,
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
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);

  const [activeTab, setActiveTab] = useState<'users' | 'payments' | 'audit'>('users');
  const [payments, setPayments] = useState<SaasPaymentRecord[]>([]);
  const [paymentStats, setPaymentStats] = useState<SaasPaymentStats>({
    totalCollectedCents: 0,
    thisMonthCents: 0,
    pendingCents: 0,
    refundedCents: 0,
    paidCount: 0,
    pendingCount: 0,
    refundedCount: 0,
    failedCount: 0,
    totalsByCurrency: {},
    primaryCurrency: 'XAF',
  });
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogRecord[]>([]);
  const [paymentModalUserId, setPaymentModalUserId] = useState<number | null>(null);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AccountStatus>('all');
  const [planFilter, setPlanFilter] = useState<'all' | SubscriptionPlan>('all');
  const [cycleFilter, setCycleFilter] = useState<CycleFilter>('all');

  const [expiryModalUser, setExpiryModalUser] = useState<AdminUserRecord | null>(null);
  const [expiryCycleInput, setExpiryCycleInput] = useState<BillingCycle>('monthly');
  const [expiryDateInput, setExpiryDateInput] = useState('');

  const [statusModal, setStatusModal] = useState<{
    user: AdminUserRecord;
    targetStatus: 'suspended' | 'banned';
  } | null>(null);
  const [statusNoteInput, setStatusNoteInput] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<AdminUserRecord | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');

  const showToast = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(''), 3500);
  };

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [usersRes, paymentsRes, auditRes] = await Promise.all([
        api.get<AdminUsersResponse>('/api/admin/users'),
        api.get<{ payments: SaasPaymentRecord[]; stats: SaasPaymentStats }>('/api/admin/payments'),
        api.get<{ logs: AdminAuditLogRecord[] }>('/api/admin/audit-logs'),
      ]);
      setUsers(usersRes.users);
      setStats(usersRes.stats);
      setPayments(paymentsRes.payments);
      setPaymentStats(paymentsRes.stats);
      setAuditLogs(auditRes.logs);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : t('Impossible de charger les données d’administration.', 'Unable to load administration data.'),
      );
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const filteredUsers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter((u) => {
      if (statusFilter !== 'all' && u.accountStatus !== statusFilter) return false;
      if (planFilter !== 'all' && u.plan !== planFilter) return false;
      if (cycleFilter === 'monthly' && (u.billingCycle || 'monthly') !== 'monthly') return false;
      if (cycleFilter === 'annual' && u.billingCycle !== 'annual') return false;
      if (cycleFilter === 'expired' && getExpiryInfo(u, lang, locale).state !== 'expired') return false;
      if (cycleFilter === 'soon' && getExpiryInfo(u, lang, locale).state !== 'soon') return false;
      if (!q) return true;
      return (
        u.email.toLowerCase().includes(q) ||
        u.fullName.toLowerCase().includes(q) ||
        (u.country || '').toLowerCase().includes(q)
      );
    });
  }, [users, query, statusFilter, planFilter, cycleFilter, lang, locale]);

  const updateAccount = async (
    targetId: number,
    payload: {
      accountStatus?: AccountStatus;
      plan?: SubscriptionPlan;
      billingCycle?: BillingCycle;
      subscriptionExpiresAt?: string | null;
      renewCycle?: BillingCycle;
      statusNote?: string;
    },
    successMessage: string,
  ) => {
    setBusyId(targetId);
    setError('');
    try {
      await api.patch<{ user: AdminUserRecord }>(`/api/admin/users/${targetId}`, payload);
      await loadUsers();
      showToast(successMessage);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : t('Échec de la mise à jour du compte.', 'Failed to update account.'),
      );
    } finally {
      setBusyId(null);
    }
  };

  const openExpiryModal = (user: AdminUserRecord) => {
    setExpiryModalUser(user);
    setExpiryCycleInput(user.billingCycle === 'annual' ? 'annual' : 'monthly');
    setExpiryDateInput(toDateInputValue(user.subscriptionExpiresAt));
  };

  const handleSaveCustomExpiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expiryModalUser) return;
    await updateAccount(
      expiryModalUser.id,
      {
        billingCycle: expiryCycleInput,
        subscriptionExpiresAt: expiryDateInput ? expiryDateInput : null,
      },
      expiryDateInput
        ? t(
            `Échéance (${CYCLE_LABELS[expiryCycleInput].fr}) de ${expiryModalUser.email} mise à jour au ${formatDateShort(expiryDateInput, locale)}.`,
            `Expiry (${CYCLE_LABELS[expiryCycleInput].en}) for ${expiryModalUser.email} updated to ${formatDateShort(expiryDateInput, locale)}.`,
          )
        : t(
            `Échéance de ${expiryModalUser.email} définie en illimitée (${CYCLE_LABELS[expiryCycleInput].fr}).`,
            `Expiry for ${expiryModalUser.email} set to unlimited (${CYCLE_LABELS[expiryCycleInput].en}).`,
          ),
    );
    setExpiryModalUser(null);
  };

  const handleQuickRenew = async (cycle: BillingCycle) => {
    if (!expiryModalUser) return;
    await updateAccount(
      expiryModalUser.id,
      { renewCycle: cycle },
      cycle === 'annual'
        ? t(
            `Abonnement annuel prolongé d’un an pour ${expiryModalUser.email}.`,
            `Annual subscription extended by 1 year for ${expiryModalUser.email}.`,
          )
        : t(
            `Abonnement mensuel prolongé d’un mois pour ${expiryModalUser.email}.`,
            `Monthly subscription extended by 1 month for ${expiryModalUser.email}.`,
          ),
    );
    setExpiryModalUser(null);
  };

  const handleSetUnlimited = async () => {
    if (!expiryModalUser) return;
    await updateAccount(
      expiryModalUser.id,
      { billingCycle: expiryCycleInput, subscriptionExpiresAt: null },
      t(
        `Accès illimité activé pour ${expiryModalUser.email}.`,
        `Unlimited access enabled for ${expiryModalUser.email}.`,
      ),
    );
    setExpiryModalUser(null);
  };

  const handleConfirmStatusChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusModal) return;
    const { user, targetStatus } = statusModal;
    await updateAccount(
      user.id,
      { accountStatus: targetStatus, statusNote: statusNoteInput.trim() },
      targetStatus === 'suspended'
        ? t(`Compte de ${user.email} suspendu.`, `Account for ${user.email} suspended.`)
        : t(`Compte de ${user.email} banni et révoqué.`, `Account for ${user.email} banned and revoked.`),
    );
    setStatusModal(null);
    setStatusNoteInput('');
  };

  const handleConfirmDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteTarget || deleteConfirmText.trim().toUpperCase() !== deleteKeyword) return;
    setBusyId(deleteTarget.id);
    setError('');
    try {
      await api.del(`/api/admin/users/${deleteTarget.id}`);
      const removedEmail = deleteTarget.email;
      setDeleteTarget(null);
      setDeleteConfirmText('');
      await loadUsers();
      showToast(
        t(
          `Compte ${removedEmail} supprimé définitivement.`,
          `Account ${removedEmail} permanently deleted.`,
        ),
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : t('Impossible de supprimer ce compte.', 'Unable to delete this account.'),
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#6B6BE8] dark:text-[#A5A5FF]">
            <ShieldCheck className="h-4 w-4" />
            <span>{t('Panneau de contrôle administrateur', 'Administrator Control Panel')}</span>
          </div>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--kp-ink)]">
            {t('Comptes & abonnements', 'Accounts & Subscriptions')}
          </h1>
          <p className="mt-1 text-sm text-[var(--kp-ink-secondary)]">
            {t(
              'Approuvez les inscriptions, gérez les formules et échéances (mensuel / annuel), suspendez, bannissez ou supprimez les comptes utilisateurs.',
              'Approve signups, manage plans and renewal dates (monthly / annual), suspend, ban, or delete user accounts.',
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={loadUsers}
          disabled={loading}
          className={btnSecondary}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{t('Actualiser', 'Refresh')}</span>
        </button>
      </div>

      {/* Privacy Guarantee Notice */}
      <div className="kp-card flex items-start gap-3.5 px-5 py-4">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-[var(--kp-accent-soft)] text-[var(--kp-accent-ink)]">
          <Lock className="h-4 w-4" />
        </div>
        <div className="text-xs leading-relaxed text-[var(--kp-ink-secondary)]">
          <span className="font-semibold text-[var(--kp-ink)]">
            {t('Confidentialité garantie par le serveur :', 'Server-enforced privacy:')}
          </span>{' '}
          {t(
            'cet espace affiche uniquement les métadonnées de compte et d’abonnement (nom, e-mail, statut, formule, cycle et échéance). Aucune donnée métier privée des autres utilisateurs (clients, devis, factures, missions, tâches, dépenses, documents, messages ou IA) n’est récupérée ni accessible.',
            'this panel only displays account and subscription metadata (name, email, status, plan, cycle, and expiry). No private business data from other users (clients, quotes, invoices, projects, tasks, expenses, documents, messages, or AI) is fetched or accessible.',
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-2xl bg-[var(--kp-danger-soft)] px-4 py-3 text-xs font-medium text-[var(--kp-danger)]">
          {error}
        </div>
      )}

      {feedback && (
        <div className="rounded-2xl bg-[var(--kp-teal-soft)] px-4 py-3 text-xs font-medium text-[var(--kp-teal-ink)]">
          {feedback}
        </div>
      )}

      {/* Segmented Navigation Tabs */}
      <div className="inline-flex flex-wrap items-center gap-1 rounded-2xl bg-[var(--kp-surface)] p-1.5 shadow-[var(--kp-shadow)]">
        <button
          type="button"
          onClick={() => setActiveTab('users')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === 'users'
              ? 'bg-[#6B6BE8] text-white'
              : 'text-[var(--kp-ink-secondary)] hover:bg-[var(--kp-subtle)] hover:text-[var(--kp-ink)]'
          }`}
        >
          <Users className="h-3.5 w-3.5" />
          <span>{t(`Comptes & abonnements (${stats.total})`, `Accounts & Subscriptions (${stats.total})`)}</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('payments')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === 'payments'
              ? 'bg-[#6B6BE8] text-white'
              : 'text-[var(--kp-ink-secondary)] hover:bg-[var(--kp-subtle)] hover:text-[var(--kp-ink)]'
          }`}
        >
          <CreditCard className="h-3.5 w-3.5" />
          <span>{t(`Paiements SaaS (${payments.length})`, `SaaS Payments (${payments.length})`)}</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('audit')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === 'audit'
              ? 'bg-[#6B6BE8] text-white'
              : 'text-[var(--kp-ink-secondary)] hover:bg-[var(--kp-subtle)] hover:text-[var(--kp-ink)]'
          }`}
        >
          <History className="h-3.5 w-3.5" />
          <span>{t('Journal d’audit', 'Audit Log')}</span>
        </button>
      </div>

      {activeTab === 'payments' && (
        <AdminPaymentsTab
          payments={payments}
          stats={paymentStats}
          loading={loading}
          onOpenNewPayment={() => {
            setPaymentModalUserId(null);
            setPaymentModalOpen(true);
          }}
          onRefresh={loadUsers}
          onNotify={showToast}
          onError={setError}
        />
      )}

      {activeTab === 'audit' && <AdminAuditTab logs={auditLogs} loading={loading} />}

      {activeTab === 'users' && (
        <div className="space-y-6">

      {/* KPI Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="kp-card p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--kp-ink-muted)]">
            <span>{t('Total des comptes', 'Total accounts')}</span>
            <Users className="h-4 w-4 text-[#6B6BE8]" />
          </div>
          <div className="mt-2 font-display text-3xl font-bold tabular-nums text-[var(--kp-ink)]">
            {stats.total}
          </div>
          <div className="mt-1 text-[11px] text-[var(--kp-ink-muted)] tabular-nums">
            {stats.starter} Starter · {stats.professional} Pro · {stats.business} Business
          </div>
        </div>

        <div className="kp-card p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--kp-ink-muted)]">
            <span>{t('Comptes actifs', 'Active accounts')}</span>
            <CheckCircle2 className="h-4 w-4 text-[#2E9E86]" />
          </div>
          <div className="mt-2 font-display text-3xl font-bold tabular-nums text-[var(--kp-ink)]">
            {stats.active}
          </div>
          <div className="mt-1 text-[11px] text-[#1F7A68] dark:text-[#5FD1BA] tabular-nums">
            {t(
              `${stats.monthly} mensuel(s) · ${stats.annual} annuel(s)`,
              `${stats.monthly} monthly · ${stats.annual} annual`,
            )}
          </div>
        </div>

        <div className="kp-card p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--kp-ink-muted)]">
            <span>{t('En attente d’approbation', 'Pending approval')}</span>
            <Clock className="h-4 w-4 text-[#E5A336]" />
          </div>
          <div className="mt-2 font-display text-3xl font-bold tabular-nums text-[var(--kp-ink)]">
            {stats.pending}
          </div>
          <div className="mt-1 text-[11px] text-[#B87A14] dark:text-[#F0B857]">
            {stats.pending > 0
              ? t('Validation requise', 'Approval required')
              : t('Aucune demande en attente', 'No pending requests')}
          </div>
        </div>

        <div className="kp-card p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--kp-ink-muted)]">
            <span>{t('Échéances & blocages', 'Expiries & blocks')}</span>
            <CalendarClock className="h-4 w-4 text-[#B33B46]" />
          </div>
          <div className="mt-2 font-display text-3xl font-bold tabular-nums text-[var(--kp-ink)]">
            {stats.expired + stats.suspended + stats.banned}
          </div>
          <div className="mt-1 text-[11px] text-[var(--kp-ink-muted)] tabular-nums">
            {t(
              `${stats.expired} expiré(s) · ${stats.expiringSoon} sous 7 j · ${stats.suspended + stats.banned} bloqué(s)`,
              `${stats.expired} expired · ${stats.expiringSoon} within 7 d · ${stats.suspended + stats.banned} blocked`,
            )}
          </div>
        </div>
      </div>

      {/* Filters + Users List */}
      <section className="kp-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--kp-border)] px-5 py-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', t(`Tous (${stats.total})`, `All (${stats.total})`)],
                ['pending', t(`En attente (${stats.pending})`, `Pending (${stats.pending})`)],
                ['active', t(`Actifs (${stats.active})`, `Active (${stats.active})`)],
                ['suspended', t(`Suspendus (${stats.suspended})`, `Suspended (${stats.suspended})`)],
                ['banned', t(`Bannis (${stats.banned})`, `Banned (${stats.banned})`)],
              ] as ['all' | AccountStatus, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  statusFilter === key
                    ? 'bg-[#6B6BE8] text-white'
                    : 'bg-[var(--kp-subtle)] text-[var(--kp-ink-secondary)] hover:text-[var(--kp-ink)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 w-full xl:w-auto">
            <div className="relative flex-1 sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--kp-ink-muted)]" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('Rechercher nom ou e-mail…', 'Search name or email…')}
                className={`${inputCls} pl-9`}
              />
            </div>
            <select
              value={planFilter}
              onChange={(e) => setPlanFilter(e.target.value as 'all' | SubscriptionPlan)}
              aria-label={t('Filtrer par abonnement', 'Filter by subscription plan')}
              className="rounded-xl border border-[var(--kp-border)] bg-[var(--kp-surface)] px-3 py-2 text-xs font-medium text-[var(--kp-ink)] focus:border-[#6B6BE8] focus:outline-none"
            >
              <option value="all">{t('Toutes formules', 'All plans')}</option>
              <option value="starter">Starter</option>
              <option value="professional">Professional</option>
              <option value="business">Business</option>
            </select>
            <select
              value={cycleFilter}
              onChange={(e) => setCycleFilter(e.target.value as CycleFilter)}
              aria-label={t('Filtrer par cycle ou échéance', 'Filter by cycle or expiry')}
              className="rounded-xl border border-[var(--kp-border)] bg-[var(--kp-surface)] px-3 py-2 text-xs font-medium text-[var(--kp-ink)] focus:border-[#6B6BE8] focus:outline-none"
            >
              <option value="all">{t('Toutes échéances', 'All expiries')}</option>
              <option value="monthly">{t('Cycle mensuel', 'Monthly cycle')}</option>
              <option value="annual">{t('Cycle annuel', 'Annual cycle')}</option>
              <option value="soon">{t('Expire sous 7 j', 'Expires in 7 d')}</option>
              <option value="expired">{t('Expirés', 'Expired')}</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--kp-border)] text-[11px] font-semibold text-[var(--kp-ink-muted)]">
                <th className="px-5 py-3.5">{t('Utilisateur', 'User')}</th>
                <th className="px-4 py-3.5">{t('Statut', 'Status')}</th>
                <th className="px-4 py-3.5">{t('Abonnement', 'Plan')}</th>
                <th className="px-4 py-3.5">{t('Cycle & échéance', 'Cycle & expiry')}</th>
                <th className="px-4 py-3.5 hidden xl:table-cell">{t('Dernière connexion', 'Last sign-in')}</th>
                <th className="px-5 py-3.5 text-right">{t('Actions', 'Actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--kp-border)]">
              {loading && users.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-[var(--kp-ink-muted)]">
                    {t('Chargement des comptes…', 'Loading accounts…')}
                  </td>
                </tr>
              )}
              {!loading && filteredUsers.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-[var(--kp-ink-muted)]">
                    {t('Aucun compte ne correspond à ces critères.', 'No accounts match these filters.')}
                  </td>
                </tr>
              )}
              {filteredUsers.map((u) => {
                const isSelf = u.id === data.user.id;
                const isProtected = isSelf || u.role === 'super_admin';
                const statusInfo = STATUS_META[u.accountStatus] || STATUS_META.pending;
                const expiry = getExpiryInfo(u, lang, locale);
                const cycle: BillingCycle = u.billingCycle === 'annual' ? 'annual' : 'monthly';
                const isBusy = busyId === u.id;

                return (
                  <tr
                    key={u.id}
                    className="transition-colors hover:bg-[var(--kp-subtle)]/50"
                  >
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={
                            u.avatarUrl ||
                            '/src/assets/images/kypilot_owner_avatar_1798034670184.jpg'
                          }
                          alt={u.fullName || u.email}
                          referrerPolicy="no-referrer"
                          className="h-9 w-9 rounded-full object-cover shrink-0 bg-[var(--kp-subtle)]"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate font-semibold text-[var(--kp-ink)]">
                              {u.fullName || t('Sans nom', 'Unnamed')}
                            </span>
                            {u.role === 'super_admin' && (
                              <span className="text-[10px] font-semibold text-[#6B6BE8] dark:text-[#A5A5FF]">
                                Super Admin
                              </span>
                            )}
                          </div>
                          <div className="truncate text-[11px] text-[var(--kp-ink-muted)]">
                            {u.email}
                          </div>
                          {u.statusNote && (
                            <div className="mt-0.5 truncate max-w-[260px] text-[10px] text-[var(--kp-ink-secondary)]">
                              {t('Motif :', 'Reason:')} {u.statusNote}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 font-semibold ${statusInfo.textClass}`}
                      >
                        <span className={`h-2 w-2 rounded-full ${statusInfo.dotClass}`} />
                        {statusInfo.label[lang]}
                      </span>
                    </td>

                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <select
                        value={u.plan || 'starter'}
                        disabled={isBusy}
                        aria-label={t(`Abonnement de ${u.email}`, `Plan for ${u.email}`)}
                        onChange={(e) => {
                          const nextPlan = e.target.value as SubscriptionPlan;
                          updateAccount(
                            u.id,
                            { plan: nextPlan },
                            t(
                              `Abonnement de ${u.email} modifié vers ${PLAN_LABELS[nextPlan]}.`,
                              `Plan for ${u.email} updated to ${PLAN_LABELS[nextPlan]}.`,
                            ),
                          );
                        }}
                        className="rounded-xl border border-[var(--kp-border)] bg-[var(--kp-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--kp-ink)] focus:border-[#6B6BE8] focus:outline-none disabled:opacity-50"
                      >
                        <option value="starter">Starter</option>
                        <option value="professional">Professional</option>
                        <option value="business">Business</option>
                      </select>
                    </td>

                    <td className="px-4 py-3.5 whitespace-nowrap">
                      {isProtected ? (
                        <div className="text-[11px]">
                          <div className="font-semibold text-[var(--kp-ink)]">
                            {t('Accès illimité', 'Unlimited access')}
                          </div>
                          <div className="text-[var(--kp-ink-muted)]">
                            {t('Sans échéance', 'No expiry')}
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2.5">
                          <select
                            value={cycle}
                            disabled={isBusy}
                            aria-label={t(`Cycle d’abonnement de ${u.email}`, `Billing cycle for ${u.email}`)}
                            onChange={(e) => {
                              const nextCycle = e.target.value as BillingCycle;
                              updateAccount(
                                u.id,
                                { billingCycle: nextCycle },
                                t(
                                  `Cycle de ${u.email} défini sur ${CYCLE_LABELS[nextCycle].fr}.`,
                                  `Billing cycle for ${u.email} set to ${CYCLE_LABELS[nextCycle].en}.`,
                                ),
                              );
                            }}
                            className="rounded-xl border border-[var(--kp-border)] bg-[var(--kp-surface)] px-2 py-1 text-[11px] font-medium text-[var(--kp-ink)] focus:border-[#6B6BE8] focus:outline-none disabled:opacity-50"
                          >
                            <option value="monthly">{t('Mensuel', 'Monthly')}</option>
                            <option value="annual">{t('Annuel', 'Annual')}</option>
                          </select>
                          <div className="tabular-nums leading-tight">
                            <div className="text-[11px] font-medium text-[var(--kp-ink)]">
                              {expiry.dateLabel}
                            </div>
                            <div className={`text-[10px] font-semibold ${expiry.textClass}`}>
                              {expiry.label}
                            </div>
                          </div>
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3.5 whitespace-nowrap tabular-nums text-[var(--kp-ink-muted)] hidden xl:table-cell">
                      {formatDateShort(u.lastLoginAt, locale)}
                    </td>

                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      {isProtected ? (
                        <span className="text-[11px] font-medium text-[var(--kp-ink-muted)]">
                          {isSelf ? t('Votre compte', 'Your account') : t('Compte protégé', 'Protected account')}
                        </span>
                      ) : (
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setPaymentModalUserId(u.id);
                              setPaymentModalOpen(true);
                            }}
                            title={t('Enregistrer un paiement SaaS', 'Record a SaaS payment')}
                            className="inline-flex items-center gap-1 rounded-xl bg-[var(--kp-teal-soft)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--kp-teal-ink)] hover:opacity-90 disabled:opacity-50"
                          >
                            <CreditCard className="h-3.5 w-3.5" />
                            <span>{t('Paiement', 'Payment')}</span>
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => openExpiryModal(u)}
                            className="inline-flex items-center gap-1 rounded-xl bg-[var(--kp-accent-soft)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--kp-accent-ink)] hover:opacity-90 disabled:opacity-50"
                          >
                            <CalendarClock className="h-3.5 w-3.5" />
                            <span>{t('Échéance', 'Expiry')}</span>
                          </button>

                          {u.accountStatus === 'pending' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                updateAccount(
                                  u.id,
                                  { accountStatus: 'active', statusNote: '' },
                                  t(
                                    `Compte de ${u.email} approuvé et activé.`,
                                    `Account for ${u.email} approved and activated.`,
                                  ),
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-xl bg-[#6B6BE8] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#5858D6] disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>{t('Approuver', 'Approve')}</span>
                            </button>
                          )}

                          {(u.accountStatus === 'suspended' || u.accountStatus === 'banned') && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                updateAccount(
                                  u.id,
                                  { accountStatus: 'active', statusNote: '' },
                                  t(`Compte de ${u.email} réactivé.`, `Account for ${u.email} reactivated.`),
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-xl bg-[var(--kp-teal-soft)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--kp-teal-ink)] hover:opacity-90 disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>{t('Activer', 'Activate')}</span>
                            </button>
                          )}

                          {u.accountStatus === 'active' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setStatusModal({ user: u, targetStatus: 'suspended' });
                                setStatusNoteInput(u.statusNote || '');
                              }}
                              className="inline-flex items-center gap-1 rounded-xl bg-[var(--kp-subtle)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--kp-ink)] hover:bg-[var(--kp-border)] disabled:opacity-50"
                            >
                              <PauseCircle className="h-3.5 w-3.5" />
                              <span>{t('Suspendre', 'Suspend')}</span>
                            </button>
                          )}

                          {u.accountStatus !== 'banned' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setStatusModal({ user: u, targetStatus: 'banned' });
                                setStatusNoteInput(u.statusNote || '');
                              }}
                              className="inline-flex items-center gap-1 rounded-xl bg-[var(--kp-danger-soft)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--kp-danger)] hover:opacity-90 disabled:opacity-50"
                            >
                              <Ban className="h-3.5 w-3.5" />
                              <span>{t('Bannir', 'Ban')}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isBusy}
                            aria-label={t(`Supprimer définitivement ${u.email}`, `Permanently delete ${u.email}`)}
                            title={t('Supprimer définitivement', 'Permanently delete')}
                            onClick={() => {
                              setDeleteTarget(u);
                              setDeleteConfirmText('');
                            }}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-xl text-[var(--kp-ink-muted)] hover:bg-[var(--kp-danger-soft)] hover:text-[var(--kp-danger)] disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
        </div>
      )}

      {paymentModalOpen && (
        <RecordSaasPaymentModal
          open={paymentModalOpen}
          users={users}
          initialUserId={paymentModalUserId}
          onClose={() => {
            setPaymentModalOpen(false);
            setPaymentModalUserId(null);
          }}
          onRecorded={async (msg) => {
            await loadUsers();
            showToast(msg);
          }}
        />
      )}

      {/* Subscription Expiration & Renewal Modal */}
      {expiryModalUser && (
        <Modal
          open={Boolean(expiryModalUser)}
          title={t('Gérer l’échéance d’abonnement', 'Manage subscription expiry')}
          subtitle={expiryModalUser.email}
          onClose={() => setExpiryModalUser(null)}
        >
          <div className="space-y-5">
            <div className="rounded-2xl bg-[var(--kp-subtle)] p-4 text-xs text-[var(--kp-ink-secondary)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {t('Échéance actuelle :', 'Current expiry:')}{' '}
                  <strong className="text-[var(--kp-ink)] tabular-nums">
                    {expiryModalUser.subscriptionExpiresAt
                      ? formatDateShort(expiryModalUser.subscriptionExpiresAt, locale)
                      : t('Illimitée', 'Unlimited')}
                  </strong>
                </span>
                <span className={`font-semibold ${getExpiryInfo(expiryModalUser, lang, locale).textClass}`}>
                  {getExpiryInfo(expiryModalUser, lang, locale).label}
                </span>
              </div>
              <p className="mt-1.5 text-[11px] text-[var(--kp-ink-muted)]">
                {t(
                  'Une fois la date dépassée, l’abonné ne peut plus accéder à son espace tant que l’échéance n’est pas prolongée.',
                  'Once this date passes, the subscriber cannot access their workspace until the expiry is extended.',
                )}
              </p>
            </div>

            <div>
              <div className="mb-2 text-xs font-medium text-[var(--kp-ink-secondary)]">
                {t('Renouvellement rapide', 'Quick renewal')}
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={busyId === expiryModalUser.id}
                  onClick={() => handleQuickRenew('monthly')}
                  className="rounded-2xl bg-[var(--kp-accent-soft)] px-4 py-3 text-left transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  <div className="font-display text-sm font-bold text-[var(--kp-accent-ink)]">
                    {t('+1 mois (Mensuel)', '+1 month (Monthly)')}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[var(--kp-ink-secondary)]">
                    {t(
                      'Prolonge à partir de la date actuelle ou d’expiration.',
                      'Extends from today or the current expiry date.',
                    )}
                  </div>
                </button>
                <button
                  type="button"
                  disabled={busyId === expiryModalUser.id}
                  onClick={() => handleQuickRenew('annual')}
                  className="rounded-2xl bg-[#6B6BE8] px-4 py-3 text-left text-white transition-opacity hover:opacity-95 disabled:opacity-50"
                >
                  <div className="font-display text-sm font-bold">
                    {t('+1 an (Annuel)', '+1 year (Annual)')}
                  </div>
                  <div className="mt-0.5 text-[11px] text-white/85">
                    {t(
                      'Prolonge d’une année complète sans perte de jours.',
                      'Extends by a full year with no lost days.',
                    )}
                  </div>
                </button>
              </div>
            </div>

            <form onSubmit={handleSaveCustomExpiry} className="space-y-4 border-t border-[var(--kp-border)] pt-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t('Cycle de facturation', 'Billing cycle')}>
                  <select
                    value={expiryCycleInput}
                    onChange={(e) => setExpiryCycleInput(e.target.value as BillingCycle)}
                    className={inputCls}
                  >
                    <option value="monthly">{t('Mensuel', 'Monthly')}</option>
                    <option value="annual">{t('Annuel', 'Annual')}</option>
                  </select>
                </Field>
                <Field label={t('Date d’échéance exacte', 'Exact expiry date')}>
                  <input
                    type="date"
                    value={expiryDateInput}
                    onChange={(e) => setExpiryDateInput(e.target.value)}
                    className={`${inputCls} tabular-nums`}
                  />
                </Field>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  disabled={busyId === expiryModalUser.id}
                  onClick={handleSetUnlimited}
                  className="text-xs font-semibold text-[var(--kp-ink-muted)] hover:text-[var(--kp-ink)] underline-offset-4 hover:underline disabled:opacity-50"
                >
                  {t('Rendre illimitée (retirer l’échéance)', 'Make unlimited (remove expiry)')}
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setExpiryModalUser(null)}
                    className={btnSecondary}
                  >
                    {t('Annuler', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={busyId === expiryModalUser.id}
                    className={btnPrimary}
                  >
                    {t('Enregistrer', 'Save')}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </Modal>
      )}

      {/* Suspend / Ban Confirmation Modal */}
      {statusModal && (
        <Modal
          open={Boolean(statusModal)}
          title={
            statusModal.targetStatus === 'suspended'
              ? t('Suspendre ce compte', 'Suspend this account')
              : t('Bannir ce compte', 'Ban this account')
          }
          subtitle={statusModal.user.email}
          onClose={() => setStatusModal(null)}
        >
          <form onSubmit={handleConfirmStatusChange} className="space-y-4">
            <p className="text-xs leading-relaxed text-[var(--kp-ink-secondary)]">
              {statusModal.targetStatus === 'suspended'
                ? t(
                    'L’utilisateur ne pourra plus accéder à son espace ni appeler l’API tant que le compte ne sera pas réactivé. Ses données resteront conservées.',
                    'The user will no longer be able to access their workspace or call the API until the account is reactivated. Their data remains preserved.',
                  )
                : t(
                    'L’utilisateur sera immédiatement déconnecté et son accès sera révoqué. Vous pourrez toutefois réactiver ou supprimer le compte ultérieurement.',
                    'The user will be signed out immediately and access will be revoked. You can still reactivate or delete the account later.',
                  )}
            </p>
            <Field label={t('Motif affiché à l’utilisateur (optionnel)', 'Reason shown to user (optional)')}>
              <textarea
                rows={3}
                maxLength={300}
                value={statusNoteInput}
                onChange={(e) => setStatusNoteInput(e.target.value)}
                placeholder={
                  statusModal.targetStatus === 'suspended'
                    ? t(
                        'Ex. Abonnement expiré ou vérification en cours…',
                        'E.g. Subscription expired or account under review…',
                      )
                    : t(
                        'Ex. Violation des conditions d’utilisation…',
                        'E.g. Violation of terms of service…',
                      )
                }
                className={inputCls}
              />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setStatusModal(null)}
                className={btnSecondary}
              >
                {t('Annuler', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={busyId === statusModal.user.id}
                className={
                  statusModal.targetStatus === 'banned' ? btnDanger : btnPrimary
                }
              >
                {statusModal.targetStatus === 'suspended'
                  ? t('Confirmer la suspension', 'Confirm suspension')
                  : t('Confirmer le bannissement', 'Confirm ban')}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Permanent Delete Confirmation Modal */}
      {deleteTarget && (
        <Modal
          open={Boolean(deleteTarget)}
          title={t('Suppression définitive du compte', 'Permanent account deletion')}
          subtitle={deleteTarget.email}
          onClose={() => setDeleteTarget(null)}
        >
          <form onSubmit={handleConfirmDelete} className="space-y-4">
            <div className="rounded-xl bg-[var(--kp-danger-soft)] px-4 py-3 text-xs leading-relaxed text-[var(--kp-danger)]">
              {t(
                'Cette action est irréversible. Le compte utilisateur, son espace de travail et l’intégralité de ses données seront définitivement supprimés de la base de données et de l’authentification.',
                'This action is irreversible. The user account, workspace, and all of its data will be permanently deleted from the database and authentication.',
              )}
            </div>
            <Field label={t(`Tapez ${deleteKeyword} pour confirmer`, `Type ${deleteKeyword} to confirm`)}>
              <input
                type="text"
                autoFocus
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder={deleteKeyword}
                className={`${inputCls} font-mono`}
              />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className={btnSecondary}
              >
                {t('Annuler', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={
                  deleteConfirmText.trim().toUpperCase() !== deleteKeyword ||
                  busyId === deleteTarget.id
                }
                className={btnDanger}
              >
                {t('Supprimer définitivement', 'Permanently delete')}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
