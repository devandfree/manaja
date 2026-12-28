import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowUpRight,
  Briefcase,
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  MoreVertical,
  Paperclip,
  Plus,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import type { DashboardPrefs, ModuleKey, WorkspaceSnapshot } from '../types/app.ts';
import {
  formatAmountNumber,
  formatCurrencyCompact,
  formatDate,
} from '../lib/format.ts';
import {
  PRIORITY_I18N,
  QUOTE_STATUS_I18N,
  translateStatus,
  useI18n,
} from '../lib/i18n.tsx';
import { api } from '../lib/api.ts';

interface DashboardViewProps {
  data: WorkspaceSnapshot;
  onNavigate: (mod: ModuleKey) => void;
  onRefresh: () => Promise<void>;
}

function RadialProgress({
  percent,
  color,
  trackColor = 'var(--kp-subtle)',
  size = 64,
}: {
  percent: number;
  color: string;
  trackColor?: string;
  size?: number;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const stroke = 5;
  const radius = (size - stroke) / 2;
  const circ = 2 * Math.PI * radius;
  const dash = circ - (clamped / 100) * circ;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={trackColor}
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeDasharray={circ}
          strokeDashoffset={dash}
          strokeLinecap="round"
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center font-mono text-[13px] font-semibold text-[var(--kp-ink)] tabular-nums">
        {clamped}%
      </div>
    </div>
  );
}

/* Crisp inline line-art illustrations styled after the design reference */
function OrganizeIllustration() {
  return (
    <svg viewBox="0 0 96 80" className="h-16 w-20" fill="none" aria-hidden="true">
      <rect x="20" y="16" width="52" height="48" rx="8" fill="#FFFFFF" stroke="#1A173B" strokeWidth="2.2" />
      <path d="M20 28H72" stroke="#1A173B" strokeWidth="2.2" />
      <rect x="22" y="18" width="48" height="10" rx="5" fill="#6B6BE8" fillOpacity="0.85" />
      <path d="M32 11V21M46 11V21M60 11V21" stroke="#1A173B" strokeWidth="2.4" strokeLinecap="round" />
      <rect x="29" y="36" width="16" height="18" rx="3" fill="#EFEFFD" stroke="#1A173B" strokeWidth="1.6" />
      <path d="M33 45L36.5 48.5L42 42" stroke="#6B6BE8" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M51 39H64M51 46H61M51 53H58" stroke="#1A173B" strokeWidth="2" strokeLinecap="round" />
      <path d="M62 51L71 62L66 63.5L63 68L62 51Z" fill="#6B6BE8" stroke="#1A173B" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

function InvoiceIllustration() {
  return (
    <svg viewBox="0 0 96 80" className="h-16 w-20" fill="none" aria-hidden="true">
      <path d="M10 18C30 28 66 28 86 18" stroke="#1A173B" strokeWidth="2" strokeLinecap="round" />
      <rect x="18" y="26" width="26" height="32" rx="4" transform="rotate(-10 18 26)" fill="#FFFFFF" stroke="#1A173B" strokeWidth="2.1" />
      <path d="M24 36L37 34M26 42L38 40" stroke="#6B6BE8" strokeWidth="2.2" strokeLinecap="round" />
      <rect x="44" y="24" width="28" height="36" rx="4" transform="rotate(8 44 24)" fill="#EFEFFD" stroke="#1A173B" strokeWidth="2.1" />
      <path d="M50 36L63 38M49 43L62 45M48 50L57 51" stroke="#1A173B" strokeWidth="2" strokeLinecap="round" />
      <circle cx="67" cy="54" r="9" fill="#6B6BE8" stroke="#1A173B" strokeWidth="1.8" />
      <path d="M63.5 54L66 56.5L70.5 51.5" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CollaborateIllustration() {
  return (
    <svg viewBox="0 0 96 80" className="h-16 w-20" fill="none" aria-hidden="true">
      <rect x="16" y="20" width="56" height="38" rx="7" fill="#FFFFFF" stroke="#1A173B" strokeWidth="2.2" />
      <path d="M16 31H72" stroke="#1A173B" strokeWidth="2" />
      <rect x="22" y="24" width="24" height="4" rx="2" fill="#6B6BE8" />
      <rect x="25" y="37" width="38" height="14" rx="3" fill="#EFEFFD" stroke="#1A173B" strokeWidth="1.6" />
      <path d="M25 38L44 46L63 38" stroke="#1A173B" strokeWidth="1.6" strokeLinejoin="round" />
      <rect x="56" y="47" width="24" height="16" rx="4" fill="#6B6BE8" stroke="#1A173B" strokeWidth="1.8" />
      <path d="M62 55H74M62 59H70" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function AiPromoIllustration() {
  return (
    <svg viewBox="0 0 96 84" className="h-16 w-20" fill="none" aria-hidden="true">
      <rect x="24" y="34" width="48" height="34" rx="8" fill="#1A173B" stroke="#FFFFFF" strokeWidth="2" />
      <rect x="20" y="24" width="56" height="14" rx="5" fill="#FFFFFF" />
      <path d="M48 24V68" stroke="#6B6BE8" strokeWidth="4" />
      <path d="M48 24C42 12 28 14 33 24H48ZM48 24C54 12 68 14 63 24H48Z" fill="#EFEFFD" stroke="#1A173B" strokeWidth="1.8" strokeLinejoin="round" />
      <circle cx="16" cy="20" r="3" fill="#FFFFFF" fillOpacity="0.85" />
      <path d="M80 18L82 22L86 24L82 26L80 30L78 26L74 24L78 22L80 18Z" fill="#FFFFFF" />
      <circle cx="78" cy="54" r="2.5" fill="#FFFFFF" fillOpacity="0.7" />
    </svg>
  );
}

export function DashboardView({ data, onNavigate, onRefresh }: DashboardViewProps) {
  const { lang, locale, t } = useI18n();
  const [showCustomize, setShowCustomize] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [weekOffset, setWeekOffset] = useState(0);
  const [taskFilter, setTaskFilter] = useState<'all' | 'active'>('all');
  const [selectedDayIso, setSelectedDayIso] = useState(() => new Date().toISOString().slice(0, 10));

  const prefs = data.workspace.dashboardPrefs;
  const currency = data.workspace.currency;
  const clientById = useMemo(
    () => new Map(data.clients.map((c) => [c.id, c])),
    [data.clients],
  );

  const firstName = useMemo(() => {
    const raw = (data.user.fullName || data.workspace.name || 'Steve').trim();
    return raw.split(/\s+/)[0] || 'Steve';
  }, [data.user.fullName, data.workspace.name]);

  const metrics = useMemo(() => {
    const activeInvoices = data.invoices.filter(
      (i) => i.status !== 'annulee' && i.status !== 'brouillon',
    );
    const totalRevenue = activeInvoices.reduce((s, i) => s + i.totalCents, 0);
    const collected = data.invoices.reduce((s, i) => s + i.paidCents, 0);
    const unpaid = data.invoices
      .filter((i) => ['emise', 'envoyee', 'partiellement_payee', 'en_retard'].includes(i.status))
      .reduce((s, i) => s + Math.max(0, i.totalCents - i.paidCents), 0);
    const overdueCount = data.invoices.filter((i) => i.status === 'en_retard').length;
    const collectionRate = totalRevenue > 0 ? Math.round((collected / totalRevenue) * 100) : 0;

    const activeMissionsList = data.missions.filter((m) =>
      ['a_planifier', 'en_attente', 'en_cours', 'en_revision'].includes(m.status),
    );
    const missionAvgProgress =
      activeMissionsList.length > 0
        ? Math.round(
            activeMissionsList.reduce((s, m) => s + m.progress, 0) / activeMissionsList.length,
          )
        : 0;

    const activeClients = data.clients.filter(
      (c) => c.type === 'client' && c.status === 'active',
    ).length;
    const prospects = data.clients.filter(
      (c) => c.type === 'prospect' && c.pipelineStage !== 'perdu',
    ).length;
    const pendingQuotes = data.quotes.filter(
      (q) => q.status === 'envoye' || q.status === 'en_attente',
    );
    const totalExpenses = data.expenses.reduce((s, e) => s + e.amountCents, 0);
    const margin = Math.max(0, collected - totalExpenses);
    const pipelineValue = data.clients
      .filter((c) => c.type === 'prospect' && c.pipelineStage !== 'perdu')
      .reduce((s, c) => s + c.estimatedValueCents, 0);

    return {
      totalRevenue,
      collected,
      unpaid,
      overdueCount,
      collectionRate,
      activeMissions: activeMissionsList.length,
      missionAvgProgress,
      activeClients,
      prospects,
      pendingQuotes,
      totalExpenses,
      margin,
      pipelineValue,
      doneTasks: data.tasks.filter((t) => t.status === 'terminee').length,
      totalTasks: data.tasks.length,
    };
  }, [data]);

  // Mini week strip computed dynamically from current date + weekOffset
  const weekDays = useMemo(() => {
    const base = new Date();
    const day = base.getDay();
    const diffToMonday = day === 0 ? -6 : 1 - day;
    const monday = new Date(base);
    monday.setDate(base.getDate() + diffToMonday + weekOffset * 7);
    const labels = lang === 'en' ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] : ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
    return labels.map((lbl, idx) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + idx);
      return {
        label: lbl,
        num: d.getDate(),
        iso: d.toISOString().slice(0, 10),
        monthLabel: new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(d),
      };
    });
  }, [weekOffset, lang, locale]);

  const monthHeading = weekDays[3]?.monthLabel ?? 'December 2026';

  const visibleTasks = useMemo(() => {
    const list =
      taskFilter === 'active'
        ? data.tasks.filter((t) => t.status !== 'terminee')
        : data.tasks;
    return list.slice(0, 4);
  }, [data.tasks, taskFilter]);

  const monthlyChartData = useMemo(() => {
    const months: { key: string; label: string; revenus: number; depenses: number }[] = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = new Intl.DateTimeFormat(locale, { month: 'short' }).format(d);
      months.push({ key, label, revenus: 0, depenses: 0 });
    }
    const byKey = new Map(months.map((m) => [m.key, m]));
    for (const p of data.payments) {
      const row = byKey.get(p.paymentDate.slice(0, 7));
      if (row) row.revenus += Math.round(p.amountCents / 100);
    }
    for (const e of data.expenses) {
      const row = byKey.get(e.expenseDate.slice(0, 7));
      if (row) row.depenses += Math.round(e.amountCents / 100);
    }
    return months;
  }, [data.payments, data.expenses, locale]);

  const togglePref = async (key: keyof DashboardPrefs) => {
    setSavingPrefs(true);
    try {
      const next: DashboardPrefs = { ...prefs, [key]: !prefs[key] };
      await api.patch('/api/workspace', { dashboardPrefs: next });
      await onRefresh();
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleMarkAllRead = async () => {
    await api.post('/api/notifications/mark-read');
    await onRefresh();
  };

  const featuredQuote = metrics.pendingQuotes[0] ?? data.quotes[0] ?? null;
  const featuredNotif = data.notifications[0] ?? null;
  const secondNotif = data.notifications[1] ?? null;
  const nextEvent = data.calendarEvents[0] ?? null;
  const upcomingEvents = data.calendarEvents.slice(0, 2);

  const taskProgress = (status: string) =>
    status === 'terminee' ? 100 : status === 'en_revision' ? 85 : status === 'en_cours' ? 58 : 18;

  return (
    <div className="space-y-6">
      {/* ===== HERO GREETING + 4 QUICK ACTION CARDS ===== */}
      <section className="grid gap-5 lg:grid-cols-12 items-center">
        <div className="lg:col-span-5 pr-2">
          <h1 className="font-display text-[clamp(1.85rem,3vw,2.65rem)] font-bold leading-[1.12] tracking-tight text-[var(--kp-ink)]">
            {t(`Bonjour, ${firstName} !`, `Hello, ${firstName}!`)}
            <br />
            {t('Quelles sont vos priorités du jour ?', 'What are your priorities today?')}
          </h1>
          <p className="mt-3.5 max-w-md text-[14px] leading-relaxed text-[var(--kp-ink-secondary)]">
            {data.workspace.name} ·{' '}
            <span className="font-mono font-medium text-[var(--kp-ink)] tabular-nums">
              {formatCurrencyCompact(metrics.collected, currency)}
            </span>{' '}
            {t('encaissés sur', 'collected of')}{' '}
            <span className="font-mono font-medium text-[var(--kp-ink)] tabular-nums">
              {formatCurrencyCompact(metrics.totalRevenue, currency)}
            </span>{' '}
            {t('facturés.', 'invoiced.')}
          </p>
        </div>

        <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3.5">
          {/* Dashed quick-create slot */}
          <button
            type="button"
            onClick={() => onNavigate('quotes')}
            className="kp-card-dashed group flex flex-col items-center justify-center gap-2 p-5 min-h-[156px] transition-colors hover:border-[#6B6BE8]"
            aria-label={t('Nouveau devis', 'New quote')}
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#6B6BE8] text-white shadow-sm transition-transform group-hover:scale-105">
              <Plus className="h-5 w-5" />
            </span>
            <span className="text-xs font-semibold text-[var(--kp-ink-secondary)]">{t('Nouveau', 'New')}</span>
          </button>

          {/* Action Card 1: Organiser */}
          <button
            type="button"
            onClick={() => onNavigate('tasks')}
            className="kp-card group flex flex-col items-center justify-between p-4 min-h-[156px] text-center transition-transform duration-150 hover:-translate-y-0.5"
          >
            <div className="flex flex-1 items-center justify-center">
              <OrganizeIllustration />
            </div>
            <div>
              <div className="font-display text-[13px] font-bold text-[var(--kp-ink)]">
                {t('Organiser', 'Organize')}
              </div>
              <div className="mt-0.5 text-[11px] text-[var(--kp-ink-muted)]">
                {t('Tâches & agenda', 'Tasks & calendar')}
              </div>
            </div>
          </button>

          {/* Action Card 2: Facturer */}
          <button
            type="button"
            onClick={() => onNavigate('invoices')}
            className="kp-card group flex flex-col items-center justify-between p-4 min-h-[156px] text-center transition-transform duration-150 hover:-translate-y-0.5"
          >
            <div className="flex flex-1 items-center justify-center">
              <InvoiceIllustration />
            </div>
            <div>
              <div className="font-display text-[13px] font-bold text-[var(--kp-ink)]">
                {t('Facturer', 'Invoice')}
              </div>
              <div className="mt-0.5 text-[11px] text-[var(--kp-ink-muted)]">
                {t('Devis & proforma', 'Quotes & bills')}
              </div>
            </div>
          </button>

          {/* Action Card 3: Collaborer */}
          <button
            type="button"
            onClick={() => onNavigate('portal')}
            className="kp-card group flex flex-col items-center justify-between p-4 min-h-[156px] text-center transition-transform duration-150 hover:-translate-y-0.5"
          >
            <div className="flex flex-1 items-center justify-center">
              <CollaborateIllustration />
            </div>
            <div>
              <div className="font-display text-[13px] font-bold text-[var(--kp-ink)]">
                {t('Collaborer', 'Collaborate')}
              </div>
              <div className="mt-0.5 text-[11px] text-[var(--kp-ink-muted)]">
                {t('Portail client', 'Client portal')}
              </div>
            </div>
          </button>
        </div>
      </section>

      {/* ===== MIDDLE 3-COLUMN BENTO ROW ===== */}
      <section className="grid gap-5 lg:grid-cols-12 items-stretch">
        {/* Notifications Card */}
        <div className="kp-card lg:col-span-4 flex flex-col p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-[17px] font-bold text-[var(--kp-ink)]">Notifications</h2>
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="text-xs font-medium text-[var(--kp-ink-muted)] hover:text-[#6B6BE8] transition-colors"
            >
              {t('Tout lire', 'Mark all read')}
            </button>
          </div>

          <div className="flex-1 space-y-3">
            {featuredNotif ? (
              <div className="kp-card-float p-4 transition-transform duration-150 hover:-translate-y-0.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-display text-[13.5px] font-bold text-[var(--kp-ink)] leading-snug">
                    {featuredNotif.title}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate(
                        featuredNotif.category === 'facture'
                          ? 'invoices'
                          : featuredNotif.category === 'contrat'
                            ? 'contracts'
                            : 'quotes',
                      )
                    }
                    className="rounded-lg p-1 text-[var(--kp-ink-muted)] hover:bg-[var(--kp-subtle)]"
                    aria-label="Ouvrir"
                  >
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="mt-1 text-xs text-[var(--kp-ink-secondary)] leading-relaxed">
                  {featuredNotif.description}
                </p>
                <div className="mt-3 flex items-center gap-3 text-[11px] font-medium text-[var(--kp-ink-muted)]">
                  <span className="inline-flex items-center gap-1">
                    <CalendarIcon className="h-3 w-3" />
                    {formatDate(featuredNotif.createdAt)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">{featuredNotif.category}</span>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl bg-[var(--kp-subtle)] p-4 text-xs text-[var(--kp-ink-muted)]">
                {t('Aucune alerte urgente pour le moment.', 'No urgent alerts right now.')}
              </div>
            )}

            {secondNotif && (
              <button
                type="button"
                onClick={() =>
                  onNavigate(
                    secondNotif.category === 'facture'
                      ? 'invoices'
                      : secondNotif.category === 'contrat'
                        ? 'contracts'
                        : 'quotes',
                  )
                }
                className="block w-full rounded-2xl border border-[var(--kp-border)] bg-[var(--kp-canvas)] p-4 text-left hover:bg-[var(--kp-subtle)] transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="truncate font-display text-[13px] font-bold text-[var(--kp-ink)]">
                    {secondNotif.title}
                  </div>
                  <MoreVertical className="h-3.5 w-3.5 text-[var(--kp-ink-muted)] shrink-0" />
                </div>
                <div className="mt-2 rounded-xl bg-[var(--kp-subtle)] px-3 py-2 text-[11.5px] text-[var(--kp-ink-secondary)] truncate">
                  {secondNotif.description}
                </div>
              </button>
            )}
          </div>
        </div>

        {/* Priorités / Devis Card */}
        {prefs.showPendingQuotes ? (
          <div className="kp-card lg:col-span-4 flex flex-col p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-[17px] font-bold text-[var(--kp-ink)]">
                {t('Devis & priorités', 'Quotes & priorities')}
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('quotes')}
                className="text-xs font-medium text-[var(--kp-ink-muted)] hover:text-[#6B6BE8] transition-colors"
              >
                {t('Voir tout', 'View all')}
              </button>
            </div>

            {featuredQuote ? (
              <div className="flex-1 flex flex-col justify-between gap-3">
                <div className="rounded-2xl border border-[var(--kp-border)] bg-[var(--kp-canvas)] p-4">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[var(--kp-ink-muted)]">
                    <span className="truncate">
                      <span className="font-mono">{featuredQuote.reference}</span> ·{' '}
                      {translateStatus(QUOTE_STATUS_I18N, featuredQuote.status, lang)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigate('quotes')}
                      className="text-[var(--kp-ink-muted)] hover:text-[var(--kp-ink)]"
                      aria-label={t('Ouvrir devis', 'Open quote')}
                    >
                      <MoreVertical className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="mt-2.5 flex items-start justify-between gap-3">
                    <div className="font-display text-[14.5px] font-bold leading-snug text-[var(--kp-ink)]">
                      {featuredQuote.title}
                    </div>
                    <span className="shrink-0 rounded-xl bg-[var(--kp-coral-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--kp-coral-ink)]">
                      {metrics.pendingQuotes.length > 0 ? t('À suivre', 'Follow up') : t('Validé', 'Approved')}
                    </span>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2">
                    <span className="rounded-xl bg-[var(--kp-teal-soft)] px-3 py-1 font-mono text-[11.5px] font-semibold text-[var(--kp-teal-ink)] tabular-nums">
                      {formatCurrencyCompact(featuredQuote.totalCents, currency)}
                    </span>
                    <span className="truncate text-xs font-medium text-[var(--kp-ink-secondary)]">
                      {clientById.get(featuredQuote.clientId)?.companyName ?? t('Client', 'Client')}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onNavigate('quotes')}
                  className="kp-card-dashed flex items-center justify-center gap-2.5 rounded-2xl py-3.5 text-xs font-semibold text-[var(--kp-ink-secondary)] hover:border-[#6B6BE8] hover:text-[#6B6BE8] transition-colors"
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#6B6BE8] text-white">
                    <Plus className="h-3.5 w-3.5" />
                  </span>
                  <span>{t('Créer un nouveau devis', 'Create a new quote')}</span>
                </button>
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center rounded-2xl bg-[var(--kp-subtle)] p-6 text-center text-xs text-[var(--kp-ink-muted)]">
                {t('Aucun devis en attente.', 'No pending quotes.')}
              </div>
            )}
          </div>
        ) : (
          <div className="kp-card lg:col-span-4 flex flex-col justify-center p-6">
            <div className="text-xs text-[var(--kp-ink-muted)]">{t('Reste à encaisser', 'Outstanding balance')}</div>
            <div className="mt-2 font-mono text-3xl font-bold text-[var(--kp-ink)] tabular-nums">
              {formatCurrencyCompact(metrics.unpaid, currency)}
            </div>
            <p className="mt-2 text-xs text-[var(--kp-ink-secondary)]">
              {t(
                `${metrics.overdueCount} facture${metrics.overdueCount > 1 ? 's' : ''} en retard.`,
                `${metrics.overdueCount} overdue invoice${metrics.overdueCount > 1 ? 's' : ''}.`,
              )}
            </p>
          </div>
        )}

        {/* Mini Weekly Calendar Card */}
        <div className="kp-card lg:col-span-4 flex flex-col p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-[17px] font-bold capitalize text-[var(--kp-ink)]">
              {monthHeading}
            </h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setWeekOffset((w) => w - 1)}
                aria-label="Semaine précédente"
                className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--kp-border)] bg-[var(--kp-canvas)] text-[var(--kp-ink-secondary)] hover:bg-[var(--kp-subtle)]"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setWeekOffset((w) => w + 1)}
                aria-label="Semaine suivante"
                className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--kp-border)] bg-[var(--kp-canvas)] text-[var(--kp-ink-secondary)] hover:bg-[var(--kp-subtle)]"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* 7-day selector */}
          <div className="grid grid-cols-7 gap-1 text-center mb-5">
            {weekDays.map((d) => {
              const selected = d.iso === selectedDayIso;
              return (
                <button
                  key={d.iso}
                  type="button"
                  onClick={() => setSelectedDayIso(d.iso)}
                  className="flex flex-col items-center gap-1.5 py-1"
                >
                  <span className="text-[10px] font-medium text-[var(--kp-ink-muted)]">{d.label}</span>
                  <span
                    className={`flex h-8 w-8 items-center justify-center rounded-full font-mono text-xs font-semibold tabular-nums transition-colors ${
                      selected
                        ? 'bg-[#6B6BE8] text-white shadow-sm'
                        : 'text-[var(--kp-ink)] hover:bg-[var(--kp-subtle)]'
                    }`}
                  >
                    {d.num}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Dotted timeline event rows */}
          <div className="space-y-4 flex-1">
            {upcomingEvents.map((ev) => (
              <div key={ev.id}>
                <div className="flex items-center gap-2 text-[11px] font-mono font-semibold text-[var(--kp-ink-secondary)] tabular-nums">
                  <span>
                    {ev.startTime || '09:00'}-{ev.endTime || '10:00'}
                  </span>
                  <span className="flex-1 border-b border-dotted border-[var(--kp-border-strong)]" />
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('calendar')}
                  className="mt-2.5 flex w-full items-center gap-3 text-left group"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--kp-subtle)] text-[var(--kp-ink)] group-hover:bg-[#6B6BE8] group-hover:text-white transition-colors">
                    {ev.eventType === 'livraison' ? (
                      <Briefcase className="h-4 w-4" />
                    ) : (
                      <Users className="h-4 w-4" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-display text-[13px] font-bold text-[var(--kp-ink)]">
                      {ev.title}
                    </div>
                    <div className="truncate text-[11px] text-[var(--kp-ink-muted)]">
                      {formatDate(ev.eventDate)} · {ev.eventType}
                    </div>
                  </div>
                  <MoreVertical className="h-3.5 w-3.5 text-[var(--kp-ink-muted)] shrink-0" />
                </button>
              </div>
            ))}
            {upcomingEvents.length === 0 && (
              <div className="rounded-2xl bg-[var(--kp-subtle)] p-4 text-xs text-[var(--kp-ink-muted)]">
                {t('Aucun événement planifié.', 'No scheduled events.')}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ===== BOTTOM ASYMMETRIC BENTO ROW ===== */}
      <section className="grid gap-5 lg:grid-cols-12 items-stretch">
        {/* Today Tasks Card */}
        <div className="kp-card lg:col-span-6 flex flex-col p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h2 className="font-display text-[17px] font-bold text-[var(--kp-ink)]">
                {t('Tâches du jour', 'Today’s tasks')}
              </h2>
              <div className="flex -space-x-2">
                {data.collaborators.slice(0, 3).map((col) => (
                  <img
                    key={col.id}
                    src={col.avatarUrl || '/src/assets/images/kypilot_owner_avatar_1798034670184.jpg'}
                    alt={col.fullName}
                    referrerPolicy="no-referrer"
                    className="h-7 w-7 rounded-full object-cover ring-2 ring-[var(--kp-surface)]"
                  />
                ))}
                <button
                  type="button"
                  onClick={() => onNavigate('collaborators')}
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-[#6B6BE8] text-[10px] font-bold text-white ring-2 ring-[var(--kp-surface)]"
                  title={t('Collaborateurs', 'Collaborators')}
                >
                  +
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center rounded-xl bg-[var(--kp-subtle)] p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setTaskFilter('all')}
                  className={`rounded-lg px-2.5 py-1 transition-colors ${
                    taskFilter === 'all'
                      ? 'bg-[#6B6BE8] text-white'
                      : 'text-[var(--kp-ink-secondary)] hover:text-[var(--kp-ink)]'
                  }`}
                >
                  {t('Toutes', 'All')}
                </button>
                <button
                  type="button"
                  onClick={() => setTaskFilter('active')}
                  className={`rounded-lg px-2.5 py-1 transition-colors ${
                    taskFilter === 'active'
                      ? 'bg-[#6B6BE8] text-white'
                      : 'text-[var(--kp-ink-secondary)] hover:text-[var(--kp-ink)]'
                  }`}
                >
                  {t('Actives', 'Active')}
                </button>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('tasks')}
                className="text-xs font-medium text-[var(--kp-ink-muted)] hover:text-[#6B6BE8]"
              >
                {t('Gérer', 'Manage')}
              </button>
            </div>
          </div>

          <div className="space-y-3 flex-1">
            {visibleTasks.map((tk) => {
              const pct = taskProgress(tk.status);
              return (
                <button
                  key={tk.id}
                  type="button"
                  onClick={() => onNavigate('tasks')}
                  className="grid w-full grid-cols-1 sm:grid-cols-12 items-center gap-3 rounded-2xl border border-[var(--kp-border)] bg-[var(--kp-canvas)] px-4 py-3.5 text-left hover:bg-[var(--kp-subtle)] transition-colors"
                >
                  <div className="sm:col-span-5 min-w-0">
                    <div className="truncate font-display text-[13.5px] font-bold text-[var(--kp-ink)]">
                      {tk.title}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[var(--kp-ink-muted)]">
                      {tk.category} · {translateStatus(PRIORITY_I18N, tk.priority, lang)}
                    </div>
                  </div>
                  <div className="sm:col-span-2 text-[11px] text-[var(--kp-ink-muted)]">
                    <div className="hidden sm:block text-[10px]">{t('Échéance', 'Due')}</div>
                    <div className="font-mono font-medium text-[var(--kp-ink-secondary)] tabular-nums">
                      {formatDate(tk.dueDate)}
                    </div>
                  </div>
                  <div className="sm:col-span-3 flex items-center gap-2.5">
                    <span className="font-mono text-[11px] font-semibold text-[var(--kp-ink)] tabular-nums w-8">
                      {pct}%
                    </span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--kp-border)]">
                      <div
                        className="h-full rounded-full bg-[#6B6BE8] transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                  <div className="hidden sm:flex sm:col-span-2 items-center justify-end gap-2 text-[11px] text-[var(--kp-ink-muted)]">
                    {tk.attachmentLabel ? (
                      <Paperclip className="h-3.5 w-3.5 text-[#6B6BE8]" />
                    ) : tk.status === 'terminee' ? (
                      <Check className="h-3.5 w-3.5 text-[#4E9F8B]" />
                    ) : (
                      <Clock className="h-3.5 w-3.5" />
                    )}
                    <span className="truncate font-mono">#{tk.id}</span>
                  </div>
                </button>
              );
            })}
            {visibleTasks.length === 0 && (
              <div className="rounded-2xl bg-[var(--kp-subtle)] p-6 text-center text-xs text-[var(--kp-ink-muted)]">
                {t('Aucune tâche à afficher.', 'No tasks to display.')}
              </div>
            )}
          </div>
        </div>

        {/* Signature Solid Periwinkle Featured Card (Assistant IA) */}
        <div className="lg:col-span-2 flex flex-col items-center justify-between rounded-[28px] bg-gradient-to-b from-[#7474EC] via-[#6868E6] to-[#5858DC] p-6 text-center text-white shadow-[0_18px_36px_-14px_rgba(107,107,232,0.55)]">
          <div className="pt-2">
            <AiPromoIllustration />
          </div>
          <div className="my-4">
            <h2 className="font-display text-[18px] font-bold tracking-tight">
              {t('Manaja IA', 'Manaja AI')}
            </h2>
            <p className="mt-2 text-[12px] leading-relaxed text-white/85">
              {t(
                'Analysez vos factures impayées, marges et devis en quelques secondes.',
                'Analyze overdue invoices, margins and quotes in seconds.',
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('assistant')}
            className="w-full rounded-xl bg-[#1A173B] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#292459] whitespace-nowrap"
          >
            {t('Ouvrir l’IA', 'Open AI')}
          </button>
        </div>

        {/* Right Column: 2 Radial Progress Rings + Next Event Action Card */}
        <div className="lg:col-span-4 flex flex-col gap-5">
          <div className="grid grid-cols-2 gap-4">
            {/* Ring 1: Taux d'encaissement */}
            <div className="kp-card flex flex-col justify-between p-4">
              <div className="flex items-center gap-3">
                <RadialProgress percent={metrics.collectionRate} color="var(--kp-teal)" size={60} />
                <div className="min-w-0">
                  <div className="text-[10px] font-bold text-[var(--kp-teal-ink)] truncate">
                    {t('Encaissement', 'Collection')}
                  </div>
                  <div className="font-display text-[13px] font-bold text-[var(--kp-ink)] truncate">
                    {t('Factures', 'Invoices')}
                  </div>
                </div>
              </div>
              <div className="mt-3 text-[11px] text-[var(--kp-ink-muted)] font-mono tabular-nums truncate">
                {formatCurrencyCompact(metrics.collected, currency)}
              </div>
            </div>

            {/* Ring 2: Avancement missions */}
            <div className="kp-card flex flex-col justify-between p-4">
              <div className="flex items-center gap-3">
                <RadialProgress percent={metrics.missionAvgProgress} color="var(--kp-berry)" size={60} />
                <div className="min-w-0">
                  <div className="text-[10px] font-bold text-[var(--kp-berry)] truncate">
                    {t(`${metrics.activeMissions} actives`, `${metrics.activeMissions} active`)}
                  </div>
                  <div className="font-display text-[13px] font-bold text-[var(--kp-ink)] truncate">
                    Missions
                  </div>
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between gap-2">
                <span className="text-[11px] text-[var(--kp-ink-muted)] tabular-nums">
                  {metrics.doneTasks}/{metrics.totalTasks} {t('tâches', 'tasks')}
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('missions')}
                  className="rounded-lg bg-[#6B6BE8] px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-[#5858D6]"
                >
                  {t('Voir', 'View')}
                </button>
              </div>
            </div>
          </div>

          {/* Bottom Action Card: Next Meeting / Key Alert */}
          <div className="kp-card flex-1 flex flex-col justify-between p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-[15px] font-bold text-[var(--kp-ink)]">
                  {nextEvent ? nextEvent.title : t('Suivi des impayés', 'Overdue follow-up')}
                </h3>
                <div className="mt-1 flex items-center gap-1.5 text-[11.5px] text-[var(--kp-ink-muted)]">
                  <Clock className="h-3 w-3" />
                  <span>
                    {nextEvent
                      ? `${formatDate(nextEvent.eventDate)} ${t('à', 'at')} ${nextEvent.startTime || '10:00'}`
                      : t(`${metrics.overdueCount} facture(s) en retard`, `${metrics.overdueCount} overdue invoice(s)`)}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate(nextEvent ? 'calendar' : 'invoices')}
                className="text-xs font-medium text-[var(--kp-ink-muted)] hover:text-[#6B6BE8]"
              >
                {t('Éditer', 'Edit')}
              </button>
            </div>

            <p className="mt-3 text-xs text-[var(--kp-ink-secondary)] line-clamp-2">
              {nextEvent
                ? nextEvent.description || t('Rendez-vous planifié avec votre client.', 'Meeting scheduled with your client.')
                : `${t('Reste à encaisser :', 'Outstanding balance:')} ${formatCurrencyCompact(metrics.unpaid, currency)}.`}
            </p>

            <div className="mt-4 flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate(nextEvent ? 'calendar' : 'invoices')}
                className="flex-1 rounded-xl border border-[var(--kp-border)] bg-[var(--kp-canvas)] px-3 py-2 text-xs font-semibold text-[var(--kp-ink-secondary)] hover:bg-[var(--kp-subtle)] transition-colors whitespace-nowrap"
              >
                {t('Calendrier', 'Calendar')}
              </button>
              <button
                type="button"
                onClick={() => onNavigate(nextEvent ? 'missions' : 'invoices')}
                className="flex-1 rounded-xl bg-[#6B6BE8] px-3 py-2 text-xs font-semibold text-white hover:bg-[#5858D6] transition-colors whitespace-nowrap"
              >
                {t('Ouvrir', 'Open')}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ===== FINANCIAL OVERVIEW & CUSTOMIZATION STRIP ===== */}
      <section className="space-y-4 pt-1">
        <div className="flex flex-wrap items-center justify-between gap-3 px-1">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[var(--kp-ink-secondary)]">
            <span className="inline-flex items-center gap-2 font-display text-sm font-bold text-[var(--kp-ink)]">
              <FileText className="h-4 w-4 text-[#6B6BE8]" />
              {t(`Synthèse financière (${currency})`, `Financial summary (${currency})`)}
            </span>
            <span className="tabular-nums">
              {t('Marge nette :', 'Net margin:')}{' '}
              <strong className="font-mono text-[var(--kp-teal-ink)]">
                {formatCurrencyCompact(metrics.margin, currency)}
              </strong>
            </span>
            <span className="tabular-nums">
              {t('Dépenses :', 'Expenses:')}{' '}
              <strong className="font-mono text-[var(--kp-ink)]">
                {formatCurrencyCompact(metrics.totalExpenses, currency)}
              </strong>
            </span>
            <span className="tabular-nums">
              {t('Pipeline :', 'Pipeline:')}{' '}
              <strong className="font-mono text-[var(--kp-ink)]">
                {formatCurrencyCompact(metrics.pipelineValue, currency)}
              </strong>
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowCustomize((v) => !v)}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--kp-border)] bg-[var(--kp-surface)] px-3.5 py-2 text-xs font-medium text-[var(--kp-ink-secondary)] hover:bg-[var(--kp-subtle)]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            {t('Personnaliser', 'Customize')}
          </button>
        </div>

        {showCustomize && (
          <div className="kp-card flex flex-wrap items-center gap-x-6 gap-y-2 px-6 py-4 text-xs">
            {(
              [
                ['showRevenueChart', t('Graphique revenus / dépenses', 'Revenue / expenses chart')],
                ['showPipeline', t('Pipeline commercial', 'Sales pipeline')],
                ['showPendingQuotes', t('Devis en attente', 'Pending quotes')],
                ['showTasks', t('Tâches prioritaires', 'Priority tasks')],
                ['showDeadlines', t('Prochaines échéances', 'Upcoming deadlines')],
              ] as [keyof DashboardPrefs, string][]
            ).map(([key, label]) => (
              <label key={key} className="inline-flex cursor-pointer items-center gap-2 text-[var(--kp-ink-secondary)]">
                <input
                  type="checkbox"
                  checked={prefs[key]}
                  disabled={savingPrefs}
                  onChange={() => togglePref(key)}
                  className="rounded border-[var(--kp-border-strong)] accent-[#6B6BE8]"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        )}

        {prefs.showRevenueChart && (
          <div className="kp-card p-6">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-[var(--kp-ink)]">
                  {t(
                    'Revenus encaissés et dépenses (6 derniers mois)',
                    'Collected revenue & expenses (last 6 months)',
                  )}
                </h2>
                <p className="text-xs text-[var(--kp-ink-muted)]">
                  {t(
                    `${metrics.activeClients} clients actifs · ${metrics.prospects} prospects · ${metrics.pendingQuotes.length} devis en attente`,
                    `${metrics.activeClients} active clients · ${metrics.prospects} leads · ${metrics.pendingQuotes.length} pending quotes`,
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('finances')}
                className="text-xs font-semibold text-[#6B6BE8] hover:underline whitespace-nowrap"
              >
                {t('Voir les finances', 'View finances')}
              </button>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyChartData} barGap={8}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--kp-border)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: 'var(--kp-ink-muted)', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: 'var(--kp-ink-muted)', fontSize: 11 }} axisLine={false} tickLine={false} width={72} />
                  <Tooltip
                    formatter={(val: unknown) => formatAmountNumber(Number(val), currency)}
                    contentStyle={{
                      backgroundColor: 'var(--kp-surface)',
                      borderColor: 'var(--kp-border)',
                      borderRadius: '14px',
                      fontSize: '12px',
                      color: 'var(--kp-ink)',
                    }}
                  />
                  <Bar dataKey="revenus" name={t('Encaissé', 'Collected')} fill="#6B6BE8" radius={[8, 8, 0, 0]} />
                  <Bar dataKey="depenses" name={t('Dépenses', 'Expenses')} fill="#D2D3F4" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
