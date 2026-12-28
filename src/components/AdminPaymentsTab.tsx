import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  History,
  Plus,
  Search,
  Trash2,
  Wallet,
} from 'lucide-react';
import type {
  AdminAuditLogRecord,
  AdminUserRecord,
  BillingCycle,
  SaasPaymentMethod,
  SaasPaymentRecord,
  SaasPaymentStats,
  SaasPaymentStatus,
  SubscriptionPlan,
} from '../types/app.ts';
import { api } from '../lib/api.ts';
import { formatCurrency } from '../lib/format.ts';
import { useI18n } from '../lib/i18n.tsx';
import { btnDanger, btnPrimary, btnSecondary, Field, inputCls, Modal } from './ui/Modal.tsx';

const METHOD_LABELS: Record<SaasPaymentMethod, { fr: string; en: string }> = {
  mobile_money: { fr: 'MTN Mobile Money', en: 'MTN Mobile Money' },
  orange_money: { fr: 'Orange Money', en: 'Orange Money' },
  virement: { fr: 'Virement bancaire', en: 'Bank transfer' },
  carte: { fr: 'Carte bancaire', en: 'Card' },
  especes: { fr: 'Espèces', en: 'Cash' },
  autre: { fr: 'Autre', en: 'Other' },
};

const PAYMENT_STATUS_META: Record<
  SaasPaymentStatus,
  { label: { fr: string; en: string }; textClass: string }
> = {
  paid: {
    label: { fr: 'Payé', en: 'Paid' },
    textClass: 'text-[#1F7A68] dark:text-[#5FD1BA]',
  },
  pending: {
    label: { fr: 'En attente', en: 'Pending' },
    textClass: 'text-[#B87A14] dark:text-[#F0B857]',
  },
  refunded: {
    label: { fr: 'Remboursé', en: 'Refunded' },
    textClass: 'text-[var(--kp-ink-secondary)]',
  },
  failed: {
    label: { fr: 'Échoué', en: 'Failed' },
    textClass: 'text-[#B33B46] dark:text-[#F27C86]',
  },
};

const PLAN_LABELS: Record<SubscriptionPlan, string> = {
  starter: 'Starter',
  professional: 'Professional',
  business: 'Business',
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

const formatDateTime = (value: string | null, locale: string) => {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(locale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const csvSafe = (raw: string | number | null | undefined) => {
  const s = String(raw ?? '');
  const guarded = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${guarded.replace(/"/g, '""')}"`;
};

export function RecordSaasPaymentModal({
  open,
  users,
  initialUserId,
  onClose,
  onRecorded,
}: {
  open: boolean;
  users: AdminUserRecord[];
  initialUserId: number | null;
  onClose: () => void;
  onRecorded: (message: string) => Promise<void>;
}) {
  const { t } = useI18n();
  const selectableUsers = useMemo(
    () => users.filter((u) => u.role !== 'super_admin'),
    [users],
  );
  const initialUser =
    selectableUsers.find((u) => u.id === initialUserId) || selectableUsers[0] || null;

  const [userId, setUserId] = useState<string>(initialUser ? String(initialUser.id) : '');
  const [plan, setPlan] = useState<SubscriptionPlan>(initialUser?.plan || 'professional');
  const [billingCycle, setBillingCycle] = useState<BillingCycle>(
    initialUser?.billingCycle === 'annual' ? 'annual' : 'monthly',
  );
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState(initialUser?.currency || 'XAF');
  const [paymentMethod, setPaymentMethod] = useState<SaasPaymentMethod>('mobile_money');
  const [reference, setReference] = useState('');
  const [status, setStatus] = useState<SaasPaymentStatus>('paid');
  const [paidAt, setPaidAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [extendSubscription, setExtendSubscription] = useState(true);
  const [activateIfPending, setActivateIfPending] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  const selectedUser = selectableUsers.find((u) => String(u.id) === userId) || null;

  const handleUserChange = (nextId: string) => {
    setUserId(nextId);
    const found = selectableUsers.find((u) => String(u.id) === nextId);
    if (found) {
      if (found.plan) setPlan(found.plan);
      if (found.billingCycle) setBillingCycle(found.billingCycle);
      if (found.currency) setCurrency(found.currency);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amount.replace(/\s/g, '').replace(',', '.'));
    if (!userId || !Number.isFinite(numericAmount) || numericAmount <= 0) {
      setErrMsg(
        t(
          'Veuillez sélectionner un abonné et saisir un montant valide supérieur à 0.',
          'Please select a subscriber and enter a valid amount greater than 0.',
        ),
      );
      return;
    }

    setSaving(true);
    setErrMsg('');
    try {
      await api.post('/api/admin/payments', {
        userId: Number(userId),
        plan,
        billingCycle,
        amount: numericAmount,
        currency,
        paymentMethod,
        reference: reference.trim(),
        status,
        paidAt: paidAt ? `${paidAt}T12:00:00.000Z` : undefined,
        notes: notes.trim(),
        extendSubscription: status === 'paid' && extendSubscription,
        activateIfPending: status === 'paid' && activateIfPending,
      });
      await onRecorded(
        selectedUser
          ? t(
              `Paiement SaaS enregistré pour ${selectedUser.email}.`,
              `SaaS payment recorded for ${selectedUser.email}.`,
            )
          : t('Paiement SaaS enregistré.', 'SaaS payment recorded.'),
      );
      onClose();
    } catch (err: unknown) {
      setErrMsg(
        err instanceof Error
          ? err.message
          : t('Impossible d’enregistrer le paiement.', 'Unable to record payment.'),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('Enregistrer un paiement SaaS', 'Record a SaaS payment')}
      subtitle={t(
        'Suivi de facturation plateforme — aucune donnée métier privée n’est modifiée.',
        'Platform billing tracking — no private business data is modified.',
      )}
      size="lg"
    >
      {selectableUsers.length === 0 ? (
        <div className="space-y-4">
          <p className="text-sm text-[var(--kp-ink-secondary)]">
            {t(
              'Aucun compte abonné n’est encore inscrit sur la plateforme. Dès qu’un utilisateur s’inscrira, vous pourrez enregistrer ses paiements mensuels ou annuels ici.',
              'No subscriber accounts are registered yet. As soon as a user signs up, you can record their monthly or annual payments here.',
            )}
          </p>
          <div className="flex justify-end">
            <button type="button" onClick={onClose} className={btnSecondary}>
              {t('Fermer', 'Close')}
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {errMsg && (
            <div className="rounded-xl bg-[var(--kp-danger-soft)] px-4 py-2.5 text-xs font-medium text-[var(--kp-danger)]">
              {errMsg}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('Abonné', 'Subscriber')}>
              <select
                required
                value={userId}
                onChange={(e) => handleUserChange(e.target.value)}
                className={inputCls}
              >
                {selectableUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName ? `${u.fullName} — ${u.email}` : u.email}
                  </option>
                ))}
              </select>
            </Field>

            <Field label={t('Statut du paiement', 'Payment status')}>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as SaasPaymentStatus)}
                className={inputCls}
              >
                <option value="paid">{t('Payé (encaissé)', 'Paid (collected)')}</option>
                <option value="pending">{t('En attente de confirmation', 'Pending confirmation')}</option>
                <option value="refunded">{t('Remboursé', 'Refunded')}</option>
                <option value="failed">{t('Échoué', 'Failed')}</option>
              </select>
            </Field>

            <Field label={t('Formule', 'Plan')}>
              <select
                value={plan}
                onChange={(e) => setPlan(e.target.value as SubscriptionPlan)}
                className={inputCls}
              >
                <option value="starter">Starter</option>
                <option value="professional">Professional</option>
                <option value="business">Business</option>
              </select>
            </Field>

            <Field label={t('Cycle d’abonnement', 'Billing cycle')}>
              <select
                value={billingCycle}
                onChange={(e) => setBillingCycle(e.target.value as BillingCycle)}
                className={inputCls}
              >
                <option value="monthly">{t('Mensuel (+1 mois)', 'Monthly (+1 month)')}</option>
                <option value="annual">{t('Annuel (+1 an)', 'Annual (+1 year)')}</option>
              </select>
            </Field>

            <Field label={t('Montant encaissé', 'Amount collected')}>
              <input
                required
                type="number"
                min="1"
                step="any"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder={t('Ex. 15000', 'E.g. 29')}
                className={`${inputCls} font-mono tabular-nums`}
              />
            </Field>

            <Field label={t('Devise', 'Currency')}>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className={inputCls}
              >
                <option value="XAF">{t('XAF — Franc CFA (CEMAC)', 'XAF — CFA Franc (CEMAC)')}</option>
                <option value="XOF">{t('XOF — Franc CFA (UEMOA)', 'XOF — CFA Franc (UEMOA)')}</option>
                <option value="EUR">EUR (€)</option>
                <option value="USD">USD ($)</option>
                <option value="GBP">GBP (£)</option>
                <option value="CHF">CHF</option>
              </select>
            </Field>

            <Field label={t('Moyen de paiement', 'Payment method')}>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as SaasPaymentMethod)}
                className={inputCls}
              >
                <option value="mobile_money">MTN Mobile Money</option>
                <option value="orange_money">Orange Money</option>
                <option value="virement">{t('Virement bancaire', 'Bank transfer')}</option>
                <option value="carte">{t('Carte bancaire', 'Card')}</option>
                <option value="especes">{t('Espèces', 'Cash')}</option>
                <option value="autre">{t('Autre', 'Other')}</option>
              </select>
            </Field>

            <Field label={t('Date de paiement', 'Payment date')}>
              <input
                type="date"
                value={paidAt}
                onChange={(e) => setPaidAt(e.target.value)}
                className={`${inputCls} tabular-nums`}
              />
            </Field>
          </div>

          <Field label={t('Référence / ID de transaction (optionnel)', 'Reference / Transaction ID (optional)')}>
            <input
              type="text"
              maxLength={100}
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder={t('Ex. MOMO-2026-00481', 'E.g. TXN-2026-00481')}
              className={`${inputCls} font-mono`}
            />
          </Field>

          <Field label={t('Note interne (optionnel)', 'Internal note (optional)')}>
            <textarea
              rows={2}
              maxLength={300}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t('Remarque de facturation ou justificatif…', 'Billing remark or receipt note…')}
              className={inputCls}
            />
          </Field>

          {status === 'paid' && (
            <div className="space-y-2 rounded-2xl bg-[var(--kp-subtle)] px-4 py-3 text-xs text-[var(--kp-ink-secondary)]">
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={extendSubscription}
                  onChange={(e) => setExtendSubscription(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#6B6BE8]"
                />
                <span>
                  {t('Prolonger automatiquement l’échéance de l’abonné de', 'Automatically extend the subscriber expiry by')}{' '}
                  <strong className="text-[var(--kp-ink)]">
                    {billingCycle === 'annual' ? t('1 an', '1 year') : t('1 mois', '1 month')}
                  </strong>{' '}
                  {t('et appliquer la formule', 'and apply the plan')}{' '}
                  <strong className="text-[var(--kp-ink)]">{PLAN_LABELS[plan]}</strong>.
                </span>
              </label>

              {selectedUser?.accountStatus === 'pending' && (
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activateIfPending}
                    onChange={(e) => setActivateIfPending(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#6B6BE8]"
                  />
                  <span>
                    {t('Approuver et activer immédiatement le compte en attente de', 'Immediately approve and activate the pending account for')}{' '}
                    <strong className="text-[var(--kp-ink)]">{selectedUser.email}</strong>.
                  </span>
                </label>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className={btnSecondary}>
              {t('Annuler', 'Cancel')}
            </button>
            <button type="submit" disabled={saving} className={btnPrimary}>
              {saving
                ? t('Enregistrement…', 'Saving…')
                : t('Enregistrer le paiement', 'Record payment')}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export function AdminPaymentsTab({
  payments,
  stats,
  loading,
  onOpenNewPayment,
  onRefresh,
  onNotify,
  onError,
}: {
  payments: SaasPaymentRecord[];
  stats: SaasPaymentStats;
  loading: boolean;
  onOpenNewPayment: () => void;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const { lang, locale, t } = useI18n();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | SaasPaymentStatus>('all');
  const [cycleFilter, setCycleFilter] = useState<'all' | BillingCycle>('all');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SaasPaymentRecord | null>(null);

  const filteredPayments = useMemo(() => {
    const q = query.trim().toLowerCase();
    return payments.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (cycleFilter !== 'all' && p.billingCycle !== cycleFilter) return false;
      if (!q) return true;
      return (
        p.subscriberEmail.toLowerCase().includes(q) ||
        p.subscriberName.toLowerCase().includes(q) ||
        p.reference.toLowerCase().includes(q) ||
        METHOD_LABELS[p.paymentMethod][lang].toLowerCase().includes(q)
      );
    });
  }, [payments, query, statusFilter, cycleFilter, lang]);

  const otherCurrencyTotals = useMemo(
    () =>
      Object.entries(stats.totalsByCurrency || {}).filter(
        ([code, val]) => code !== stats.primaryCurrency && val > 0,
      ),
    [stats],
  );

  const handleStatusChange = async (payment: SaasPaymentRecord, nextStatus: SaasPaymentStatus) => {
    setBusyId(payment.id);
    try {
      await api.patch(`/api/admin/payments/${payment.id}`, { status: nextStatus });
      await onRefresh();
      onNotify(
        t(
          `Statut du paiement #${payment.id} mis à jour (${PAYMENT_STATUS_META[nextStatus].label.fr}).`,
          `Payment #${payment.id} status updated (${PAYMENT_STATUS_META[nextStatus].label.en}).`,
        ),
      );
    } catch (err: unknown) {
      onError(
        err instanceof Error
          ? err.message
          : t('Échec de mise à jour du paiement.', 'Failed to update payment.'),
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      await api.del(`/api/admin/payments/${deleteTarget.id}`);
      const removedId = deleteTarget.id;
      setDeleteTarget(null);
      await onRefresh();
      onNotify(
        t(`Paiement #${removedId} supprimé du journal.`, `Payment #${removedId} removed from ledger.`),
      );
    } catch (err: unknown) {
      onError(
        err instanceof Error
          ? err.message
          : t('Impossible de supprimer ce paiement.', 'Unable to delete this payment.'),
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleExportCsv = () => {
    const headers =
      lang === 'en'
        ? [
            'ID',
            'Date',
            'Subscriber',
            'Email',
            'Plan',
            'Cycle',
            'Period start',
            'Period end',
            'Method',
            'Reference',
            'Amount',
            'Currency',
            'Status',
            'Notes',
          ]
        : [
            'ID',
            'Date',
            'Abonné',
            'E-mail',
            'Formule',
            'Cycle',
            'Période début',
            'Période fin',
            'Méthode',
            'Référence',
            'Montant',
            'Devise',
            'Statut',
            'Notes',
          ];
    const lines = [
      headers.map(csvSafe).join(';'),
      ...filteredPayments.map((p) =>
        [
          p.id,
          formatDateShort(p.paidAt, locale),
          p.subscriberName,
          p.subscriberEmail,
          PLAN_LABELS[p.plan] || p.plan,
          p.billingCycle === 'annual' ? t('Annuel', 'Annual') : t('Mensuel', 'Monthly'),
          formatDateShort(p.periodStart, locale),
          formatDateShort(p.periodEnd, locale),
          METHOD_LABELS[p.paymentMethod]?.[lang] || p.paymentMethod,
          p.reference,
          (p.amountCents / 100).toString(),
          p.currency,
          PAYMENT_STATUS_META[p.status]?.label[lang] || p.status,
          p.notes,
        ]
          .map(csvSafe)
          .join(';'),
      ),
    ];
    const blob = new Blob([`\uFEFF${lines.join('\n')}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `manaja-${lang === 'en' ? 'saas-payments' : 'paiements-saas'}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="kp-card p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--kp-ink-muted)]">
            <span>{t('Total encaissé', 'Total collected')}</span>
            <Wallet className="h-4 w-4 text-[#6B6BE8]" />
          </div>
          <div className="mt-2 font-display text-2xl sm:text-3xl font-bold tabular-nums text-[var(--kp-ink)]">
            {formatCurrency(stats.totalCollectedCents, stats.primaryCurrency)}
          </div>
          <div className="mt-1 text-[11px] text-[var(--kp-ink-muted)] tabular-nums">
            {t(`${stats.paidCount} paiement(s) validé(s)`, `${stats.paidCount} confirmed payment(s)`)}
            {otherCurrencyTotals.length > 0 && (
              <> · {otherCurrencyTotals.map(([c, v]) => formatCurrency(v, c)).join(' · ')}</>
            )}
          </div>
        </div>

        <div className="kp-card p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--kp-ink-muted)]">
            <span>{t('Encaissé ce mois', 'Collected this month')}</span>
            <CheckCircle2 className="h-4 w-4 text-[#2E9E86]" />
          </div>
          <div className="mt-2 font-display text-2xl sm:text-3xl font-bold tabular-nums text-[var(--kp-ink)]">
            {formatCurrency(stats.thisMonthCents, stats.primaryCurrency)}
          </div>
          <div className="mt-1 text-[11px] text-[#1F7A68] dark:text-[#5FD1BA]">
            {t('Revenus SaaS du mois en cours', 'SaaS revenue for current month')}
          </div>
        </div>

        <div className="kp-card p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--kp-ink-muted)]">
            <span>{t('En attente', 'Pending')}</span>
            <Clock className="h-4 w-4 text-[#E5A336]" />
          </div>
          <div className="mt-2 font-display text-2xl sm:text-3xl font-bold tabular-nums text-[var(--kp-ink)]">
            {formatCurrency(stats.pendingCents, stats.primaryCurrency)}
          </div>
          <div className="mt-1 text-[11px] text-[#B87A14] dark:text-[#F0B857] tabular-nums">
            {t(
              `${stats.pendingCount} transaction(s) à confirmer`,
              `${stats.pendingCount} transaction(s) to confirm`,
            )}
          </div>
        </div>

        <div className="kp-card p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--kp-ink-muted)]">
            <span>{t('Remboursés / Échoués', 'Refunded / Failed')}</span>
            <CreditCard className="h-4 w-4 text-[#B33B46]" />
          </div>
          <div className="mt-2 font-display text-2xl sm:text-3xl font-bold tabular-nums text-[var(--kp-ink)]">
            {stats.refundedCount + stats.failedCount}
          </div>
          <div className="mt-1 text-[11px] text-[var(--kp-ink-muted)] tabular-nums">
            {formatCurrency(stats.refundedCents, stats.primaryCurrency)} {t('remboursés', 'refunded')}
          </div>
        </div>
      </div>

      {/* Toolbar & Ledger Table */}
      <section className="kp-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--kp-border)] px-5 py-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', t(`Tous (${payments.length})`, `All (${payments.length})`)],
                ['paid', t(`Payés (${stats.paidCount})`, `Paid (${stats.paidCount})`)],
                ['pending', t(`En attente (${stats.pendingCount})`, `Pending (${stats.pendingCount})`)],
                ['refunded', t(`Remboursés (${stats.refundedCount})`, `Refunded (${stats.refundedCount})`)],
                ['failed', t(`Échoués (${stats.failedCount})`, `Failed (${stats.failedCount})`)],
              ] as ['all' | SaasPaymentStatus, string][]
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
            <div className="relative flex-1 sm:w-52">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--kp-ink-muted)]" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('Abonné ou référence…', 'Subscriber or reference…')}
                className={`${inputCls} pl-9`}
              />
            </div>

            <select
              value={cycleFilter}
              onChange={(e) => setCycleFilter(e.target.value as 'all' | BillingCycle)}
              aria-label={t('Filtrer par cycle', 'Filter by billing cycle')}
              className="rounded-xl border border-[var(--kp-border)] bg-[var(--kp-surface)] px-3 py-2 text-xs font-medium text-[var(--kp-ink)] focus:border-[#6B6BE8] focus:outline-none"
            >
              <option value="all">{t('Tous les cycles', 'All cycles')}</option>
              <option value="monthly">{t('Mensuel', 'Monthly')}</option>
              <option value="annual">{t('Annuel', 'Annual')}</option>
            </select>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredPayments.length === 0}
              className={btnSecondary}
            >
              <Download className="h-3.5 w-3.5" />
              <span>CSV</span>
            </button>

            <button type="button" onClick={onOpenNewPayment} className={btnPrimary}>
              <Plus className="h-3.5 w-3.5" />
              <span>{t('Enregistrer un paiement', 'Record payment')}</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--kp-border)] text-[11px] font-semibold text-[var(--kp-ink-muted)]">
                <th className="px-5 py-3.5">{t('Date', 'Date')}</th>
                <th className="px-4 py-3.5">{t('Abonné', 'Subscriber')}</th>
                <th className="px-4 py-3.5">{t('Formule & cycle', 'Plan & cycle')}</th>
                <th className="px-4 py-3.5 hidden lg:table-cell">{t('Période couverte', 'Covered period')}</th>
                <th className="px-4 py-3.5">{t('Méthode & réf.', 'Method & ref.')}</th>
                <th className="px-4 py-3.5 text-right">{t('Montant', 'Amount')}</th>
                <th className="px-4 py-3.5">{t('Statut', 'Status')}</th>
                <th className="px-5 py-3.5 text-right">{t('Action', 'Action')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--kp-border)]">
              {loading && payments.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-[var(--kp-ink-muted)]">
                    {t('Chargement des paiements SaaS…', 'Loading SaaS payments…')}
                  </td>
                </tr>
              )}
              {!loading && filteredPayments.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center text-[var(--kp-ink-muted)]">
                    {t(
                      'Aucun paiement enregistré pour le moment. Cliquez sur « Enregistrer un paiement » pour suivre les renouvellements de vos abonnés.',
                      'No payments recorded yet. Click “Record payment” to track subscriber renewals.',
                    )}
                  </td>
                </tr>
              )}
              {filteredPayments.map((p) => {
                const isBusy = busyId === p.id;
                const statusInfo = PAYMENT_STATUS_META[p.status] || PAYMENT_STATUS_META.pending;
                return (
                  <tr
                    key={p.id}
                    className="transition-colors hover:bg-[var(--kp-subtle)]/50"
                  >
                    <td className="px-5 py-3.5 whitespace-nowrap tabular-nums text-[var(--kp-ink-secondary)]">
                      {formatDateShort(p.paidAt, locale)}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-[var(--kp-ink)] truncate max-w-[200px]">
                        {p.subscriberName || t('Abonné', 'Subscriber')}
                      </div>
                      <div className="text-[11px] text-[var(--kp-ink-muted)] truncate max-w-[220px]">
                        {p.subscriberEmail}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <div className="font-semibold text-[var(--kp-ink)]">
                        {PLAN_LABELS[p.plan] || p.plan}
                      </div>
                      <div className="text-[11px] text-[var(--kp-ink-muted)]">
                        {p.billingCycle === 'annual' ? t('Annuel', 'Annual') : t('Mensuel', 'Monthly')}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap tabular-nums text-[var(--kp-ink-secondary)] hidden lg:table-cell">
                      {p.periodStart && p.periodEnd
                        ? `${formatDateShort(p.periodStart, locale)} → ${formatDateShort(p.periodEnd, locale)}`
                        : '—'}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <div className="font-medium text-[var(--kp-ink)]">
                        {METHOD_LABELS[p.paymentMethod]?.[lang] || p.paymentMethod}
                      </div>
                      <div className="font-mono text-[10px] text-[var(--kp-ink-muted)]">
                        {p.reference || `#${p.id}`}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap font-mono font-semibold tabular-nums text-[var(--kp-ink)]">
                      {formatCurrency(p.amountCents, p.currency)}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <select
                        value={p.status}
                        disabled={isBusy}
                        aria-label={t(`Statut du paiement ${p.id}`, `Status for payment ${p.id}`)}
                        onChange={(e) =>
                          handleStatusChange(p, e.target.value as SaasPaymentStatus)
                        }
                        className={`rounded-xl border border-[var(--kp-border)] bg-[var(--kp-surface)] px-2 py-1 text-[11px] font-semibold focus:border-[#6B6BE8] focus:outline-none disabled:opacity-50 ${statusInfo.textClass}`}
                      >
                        <option value="paid">{t('Payé', 'Paid')}</option>
                        <option value="pending">{t('En attente', 'Pending')}</option>
                        <option value="refunded">{t('Remboursé', 'Refunded')}</option>
                        <option value="failed">{t('Échoué', 'Failed')}</option>
                      </select>
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setDeleteTarget(p)}
                        title={t('Supprimer cette ligne', 'Delete this entry')}
                        aria-label={t(`Supprimer le paiement ${p.id}`, `Delete payment ${p.id}`)}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-xl text-[var(--kp-ink-muted)] hover:bg-[var(--kp-danger-soft)] hover:text-[var(--kp-danger)] disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <Modal
        open={Boolean(deleteTarget)}
        title={t('Supprimer ce paiement SaaS', 'Delete this SaaS payment')}
        subtitle={
          deleteTarget
            ? `${deleteTarget.subscriberEmail} · ${formatCurrency(deleteTarget.amountCents, deleteTarget.currency)}`
            : undefined
        }
        onClose={() => setDeleteTarget(null)}
      >
        <div className="space-y-4">
          <p className="text-xs leading-relaxed text-[var(--kp-ink-secondary)]">
            {t(
              'Cette écriture sera retirée du journal des paiements SaaS. L’échéance actuelle du compte abonné ne sera pas modifiée automatiquement.',
              'This entry will be removed from the SaaS payment ledger. The subscriber account expiry date will not be modified automatically.',
            )}
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setDeleteTarget(null)} className={btnSecondary}>
              {t('Annuler', 'Cancel')}
            </button>
            <button
              type="button"
              disabled={busyId === deleteTarget?.id}
              onClick={handleConfirmDelete}
              className={btnDanger}
            >
              {t('Supprimer', 'Delete')}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export function AdminAuditTab({
  logs,
  loading,
}: {
  logs: AdminAuditLogRecord[];
  loading: boolean;
}) {
  const { locale, t } = useI18n();
  return (
    <section className="kp-card overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-[var(--kp-border)] px-5 py-4">
        <div className="flex items-center gap-2.5">
          <History className="h-4 w-4 text-[#6B6BE8]" />
          <h2 className="font-display text-sm font-bold text-[var(--kp-ink)]">
            {t('Journal des actions administrateur', 'Administrator action log')}
          </h2>
        </div>
        <span className="text-[11px] text-[var(--kp-ink-muted)] tabular-nums">
          {t(`${logs.length} entrée(s)`, `${logs.length} entr${logs.length === 1 ? 'y' : 'ies'}`)}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[var(--kp-border)] text-[11px] font-semibold text-[var(--kp-ink-muted)]">
              <th className="px-5 py-3.5">{t('Date', 'Date')}</th>
              <th className="px-4 py-3.5">{t('Action', 'Action')}</th>
              <th className="px-4 py-3.5">{t('Compte concerné', 'Target account')}</th>
              <th className="px-4 py-3.5">{t('Détail', 'Details')}</th>
              <th className="px-5 py-3.5 hidden md:table-cell">{t('Administrateur', 'Administrator')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--kp-border)]">
            {loading && logs.length === 0 && (
              <tr>
                <td colSpan={5} className="px-5 py-10 text-center text-[var(--kp-ink-muted)]">
                  {t('Chargement du journal…', 'Loading audit log…')}
                </td>
              </tr>
            )}
            {!loading && logs.length === 0 && (
              <tr>
                <td colSpan={5} className="px-5 py-10 text-center text-[var(--kp-ink-muted)]">
                  {t(
                    'Aucune action administrateur enregistrée pour le moment.',
                    'No administrator actions recorded yet.',
                  )}
                </td>
              </tr>
            )}
            {logs.map((log) => (
              <tr key={log.id} className="hover:bg-[var(--kp-subtle)]/40 transition-colors">
                <td className="px-5 py-3 whitespace-nowrap tabular-nums text-[var(--kp-ink-muted)]">
                  {formatDateTime(log.createdAt, locale)}
                </td>
                <td className="px-4 py-3 whitespace-nowrap font-semibold text-[var(--kp-ink)]">
                  {log.action}
                </td>
                <td className="px-4 py-3 whitespace-nowrap text-[var(--kp-ink-secondary)]">
                  {log.targetEmail || '—'}
                </td>
                <td className="px-4 py-3 text-[var(--kp-ink-secondary)]">{log.detail || '—'}</td>
                <td className="px-5 py-3 whitespace-nowrap text-[var(--kp-ink-muted)] hidden md:table-cell">
                  {log.adminEmail}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
