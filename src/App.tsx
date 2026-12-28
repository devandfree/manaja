import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  BarChart3,
  Bell,
  Bot,
  Briefcase,
  Calendar,
  CheckSquare,
  Clock,
  Download,
  FileSignature,
  FileText,
  FolderOpen,
  LayoutGrid,
  Layers,
  Lock,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  PieChart,
  Plus,
  Receipt,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  Sun,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { auth, logOut } from './lib/firebase.ts';
import { api, ApiError } from './lib/api.ts';
import {
  canAccessModule,
  getRequiredPlanForModule,
  PLAN_LABELS,
  PLAN_SHORT_LABELS,
} from './lib/plans.ts';
import { getModuleLabel, LanguageSwitcher, useI18n } from './lib/i18n.tsx';
import type { ModuleKey, WorkspaceSnapshot } from './types/app.ts';
import { LandingAuth } from './components/LandingAuth.tsx';
import { PlanUpgradeGate } from './components/PlanUpgradeGate.tsx';
import { PublicPortalView } from './components/PublicPortalView.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { CrmView } from './components/CrmView.tsx';
import { ServicesView } from './components/ServicesView.tsx';
import { QuotesView } from './components/QuotesView.tsx';
import { MissionsView } from './components/MissionsView.tsx';
import { TasksView } from './components/TasksView.tsx';
import { TimeView } from './components/TimeView.tsx';
import { InvoicesView } from './components/InvoicesView.tsx';
import { ExpensesView } from './components/ExpensesView.tsx';
import { FinancesView } from './components/FinancesView.tsx';
import { ContractsView } from './components/ContractsView.tsx';
import { DocumentsView } from './components/DocumentsView.tsx';
import { CalendarView } from './components/CalendarView.tsx';
import { CollaboratorsView } from './components/CollaboratorsView.tsx';
import { PortalManagerView } from './components/PortalManagerView.tsx';
import { ReportsView } from './components/ReportsView.tsx';
import { AssistantAiView } from './components/AssistantAiView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { AdminPanelView } from './components/AdminPanelView.tsx';

const NAV_GROUP_DEFS: {
  labelFr: string;
  labelEn: string;
  items: { key: ModuleKey; icon: React.ComponentType<{ className?: string }> }[];
}[] = [
  {
    labelFr: 'Pilotage',
    labelEn: 'Overview',
    items: [{ key: 'dashboard', icon: LayoutGrid }],
  },
  {
    labelFr: 'Commercial',
    labelEn: 'Sales',
    items: [
      { key: 'crm', icon: Users },
      { key: 'services', icon: Layers },
      { key: 'quotes', icon: FileText },
    ],
  },
  {
    labelFr: 'Opérations',
    labelEn: 'Operations',
    items: [
      { key: 'missions', icon: Briefcase },
      { key: 'tasks', icon: CheckSquare },
      { key: 'time', icon: Clock },
      { key: 'calendar', icon: Calendar },
    ],
  },
  {
    labelFr: 'Finance',
    labelEn: 'Finance',
    items: [
      { key: 'invoices', icon: Receipt },
      { key: 'expenses', icon: Wallet },
      { key: 'finances', icon: PieChart },
    ],
  },
  {
    labelFr: 'Admin & Équipe',
    labelEn: 'Admin & Team',
    items: [
      { key: 'contracts', icon: FileSignature },
      { key: 'documents', icon: FolderOpen },
      { key: 'collaborators', icon: UserCheck },
      { key: 'portal', icon: Share2 },
    ],
  },
  {
    labelFr: 'Analyse & IA',
    labelEn: 'Analytics & AI',
    items: [
      { key: 'reports', icon: BarChart3 },
      { key: 'assistant', icon: Bot },
      { key: 'settings', icon: Settings },
    ],
  },
];

const RAIL_ITEMS: { key: ModuleKey; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'dashboard', icon: LayoutGrid },
  { key: 'crm', icon: Users },
  { key: 'finances', icon: PieChart },
  { key: 'invoices', icon: Receipt },
  { key: 'calendar', icon: Calendar },
  { key: 'quotes', icon: FileText },
  { key: 'tasks', icon: CheckSquare },
  { key: 'assistant', icon: MessageSquare },
];

const TOP_TABS: { key: ModuleKey; labelFr: string; labelEn: string }[] = [
  { key: 'dashboard', labelFr: 'Dashboard', labelEn: 'Dashboard' },
  { key: 'missions', labelFr: 'Missions', labelEn: 'Missions' },
  { key: 'invoices', labelFr: 'Facturation', labelEn: 'Billing' },
];

export default function App() {
  const { lang, setLang, t, hydrateFromUser } = useI18n();
  const portalToken = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('portal')?.trim() || '';
  }, []);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = window.localStorage.getItem('kypilot_theme');
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // ignore
    }
    return 'light';
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      window.localStorage.setItem('kypilot_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [data, setData] = useState<WorkspaceSnapshot | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState('');
  const [blockedAccount, setBlockedAccount] = useState<{
    accountStatus: string;
    statusNote: string;
    message: string;
  } | null>(null);
  const [activeMod, setActiveMod] = useState<ModuleKey>('dashboard');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);

  const loadWorkspace = useCallback(async () => {
    setLoadingData(true);
    setDataError('');
    setBlockedAccount(null);
    try {
      const snapshot = await api.get<WorkspaceSnapshot>('/api/workspace');
      setData(snapshot);
      if (snapshot.user?.preferredLanguage) {
        hydrateFromUser(snapshot.user.preferredLanguage);
      }
    } catch (err: unknown) {
      if (err instanceof ApiError && err.code === 'ACCOUNT_STATUS') {
        setData(null);
        setBlockedAccount({
          accountStatus: err.accountStatus || 'pending',
          statusNote: err.statusNote || '',
          message: err.message,
        });
      } else {
        setDataError(
          err instanceof Error
            ? err.message
            : t(
                'Erreur lors du chargement de votre espace.',
                'Error loading your workspace.',
              ),
        );
      }
    } finally {
      setLoadingData(false);
    }
  }, [hydrateFromUser, t]);

  useEffect(() => {
    if (portalToken) return;
    const unsub = onAuthStateChanged(auth, (u) => {
      setAuthUser(u);
      setAuthReady(true);
      if (u) {
        loadWorkspace();
      } else {
        setData(null);
      }
    });
    return unsub;
  }, [portalToken, loadWorkspace]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const searchResults = useMemo(() => {
    if (!data || !searchQuery.trim()) return [];
    const q = searchQuery.toLowerCase();
    const results: { label: string; sub: string; mod: ModuleKey }[] = [];
    for (const c of data.clients) {
      if (c.companyName.toLowerCase().includes(q) || c.contactName.toLowerCase().includes(q)) {
        results.push({
          label: c.companyName,
          sub: c.type === 'client' ? t('Client', 'Client') : t('Prospect', 'Lead'),
          mod: 'crm',
        });
      }
    }
    for (const quote of data.quotes) {
      if (quote.reference.toLowerCase().includes(q) || quote.title.toLowerCase().includes(q)) {
        results.push({ label: `${quote.reference} — ${quote.title}`, sub: t('Devis', 'Quote'), mod: 'quotes' });
      }
    }
    for (const m of data.missions) {
      if (m.title.toLowerCase().includes(q)) {
        results.push({ label: m.title, sub: 'Mission', mod: 'missions' });
      }
    }
    for (const inv of data.invoices) {
      if (inv.reference.toLowerCase().includes(q) || inv.title.toLowerCase().includes(q)) {
        results.push({ label: `${inv.reference} — ${inv.title}`, sub: t('Facture', 'Invoice'), mod: 'invoices' });
      }
    }
    return results.slice(0, 8);
  }, [data, searchQuery, t]);

  const handleExport = async () => {
    const user = auth.currentUser;
    if (!user) return;
    const token = await user.getIdToken();
    const res = await fetch('/api/workspace/export', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'manaja-export.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  if (portalToken) {
    return <PublicPortalView token={portalToken} />;
  }

  const renderBrandLoader = (message: string) => (
    <div
      className="relative flex min-h-screen w-full flex-col items-center justify-center overflow-hidden bg-[var(--kp-canvas)] px-6 text-center transition-colors duration-200"
      role="status"
      aria-live="polite"
    >
      <div
        className="pointer-events-none absolute h-72 w-72 rounded-full bg-[#6B6BE8]/15 blur-3xl dark:bg-[#6B6BE8]/20"
        aria-hidden="true"
      />
      <div className="relative flex flex-col items-center">
        <div className="relative flex h-24 w-24 items-center justify-center">
          <span
            className="absolute inset-0 rounded-full border-2 border-[var(--kp-border)] border-t-[#6B6BE8] dark:border-t-[#A5A5FF] animate-spin"
            aria-hidden="true"
          />
          <img
            src="/favicon.ico"
            alt="Manaja"
            className="kp-loader-logo h-14 w-14 rounded-2xl object-cover shadow-[0_12px_28px_-10px_rgba(107,107,232,0.5)]"
          />
        </div>

        <div className="mt-5 font-display text-2xl font-bold tracking-tight text-[var(--kp-ink)]">
          Manaja
        </div>
        <div className="text-[11px] font-medium text-[var(--kp-ink-muted)]">by Kyrosoft</div>

        <div className="mt-6 h-1 w-44 overflow-hidden rounded-full bg-[var(--kp-border)]">
          <div className="kp-loader-bar h-full w-2/5 rounded-full bg-[#6B6BE8] dark:bg-[#8E8EFF]" />
        </div>

        <p className="mt-4 text-xs font-medium text-[var(--kp-ink-secondary)]">{message}</p>
      </div>
    </div>
  );

  if (!authReady) {
    return renderBrandLoader(t('Initialisation de Manaja…', 'Initializing Manaja…'));
  }

  if (!authUser) {
    return <LandingAuth theme={theme} onToggleTheme={() => setTheme((v) => (v === 'light' ? 'dark' : 'light'))} />;
  }

  if (!data && loadingData) {
    return renderBrandLoader(
      t('Ouverture de votre espace de travail…', 'Opening your workspace…'),
    );
  }

  if (blockedAccount && !data) {
    const titleByStatus: Record<string, string> = {
      pending: t('Compte en attente d’approbation', 'Account pending approval'),
      suspended: t('Compte temporairement suspendu', 'Account temporarily suspended'),
      banned: t('Accès au compte révoqué', 'Account access revoked'),
      expired: t('Abonnement expiré', 'Subscription expired'),
    };
    const accentByStatus: Record<string, string> = {
      pending: 'text-[#B87A14] bg-[#FEF3C7] dark:bg-[#F0B857]/15 dark:text-[#F0B857]',
      suspended: 'text-[#B45309] bg-[#FFEDD5] dark:bg-[#F59E0B]/15 dark:text-[#F59E0B]',
      banned: 'text-[#B33B46] bg-[#FEE2E2] dark:bg-[#F27C86]/15 dark:text-[#F27C86]',
      expired: 'text-[#B33B46] bg-[#FEE2E2] dark:bg-[#F27C86]/15 dark:text-[#F27C86]',
    };
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--kp-canvas)] px-6 text-center">
        <div className="mb-4">
          <LanguageSwitcher lang={lang} onChange={setLang} compact />
        </div>
        <div className="kp-card max-w-md w-full p-8">
          <div
            className={`mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl ${
              accentByStatus[blockedAccount.accountStatus] || accentByStatus.pending
            }`}
          >
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h1 className="font-display text-xl font-bold text-[var(--kp-ink)]">
            {titleByStatus[blockedAccount.accountStatus] || t('Accès restreint', 'Restricted access')}
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-[var(--kp-ink-secondary)]">
            {blockedAccount.message}
          </p>
          {blockedAccount.statusNote && (
            <div className="mt-4 rounded-2xl bg-[var(--kp-subtle)] px-4 py-3 text-left text-xs text-[var(--kp-ink-secondary)]">
              <span className="font-semibold text-[var(--kp-ink)]">{t('Motif : ', 'Reason: ')}</span>
              {blockedAccount.statusNote}
            </div>
          )}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            {blockedAccount.accountStatus !== 'banned' && (
              <button
                type="button"
                onClick={loadWorkspace}
                className="rounded-xl bg-[#6B6BE8] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#5858D6]"
              >
                {t('Vérifier le statut', 'Check status')}
              </button>
            )}
            <button
              type="button"
              onClick={() => logOut()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--kp-subtle)] px-5 py-2.5 text-xs font-semibold text-[var(--kp-ink)] hover:bg-[var(--kp-border)]"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{t('Se déconnecter', 'Sign out')}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (dataError && !data) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--kp-canvas)] px-6 text-center">
        <div className="kp-card max-w-md p-8">
          <h1 className="font-display text-lg font-bold text-[var(--kp-ink)]">
            {t('Connexion à l’espace impossible', 'Unable to connect to workspace')}
          </h1>
          <p className="mt-2 text-sm text-[var(--kp-ink-secondary)]">{dataError}</p>
          <button
            type="button"
            onClick={loadWorkspace}
            className="mt-5 rounded-xl bg-[#6B6BE8] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#5858D6]"
          >
            {t('Réessayer', 'Retry')}
          </button>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const isSuperAdmin = data.user.role === 'super_admin';
  const currentPlan = data.workspace.plan;
  const isModuleAllowed = (mod: ModuleKey) => canAccessModule(mod, currentPlan, isSuperAdmin);
  const activeModAllowed = isModuleAllowed(activeMod);
  const activeRequiredPlan = getRequiredPlanForModule(activeMod);

  const unreadCount = data.notifications.filter((n) => !n.isRead).length;

  const navigate = (mod: ModuleKey) => {
    setActiveMod(mod);
    setDrawerOpen(false);
    setSearchOpen(false);
    setQuickOpen(false);
    setNotifOpen(false);
  };

  return (
    <div className="min-h-screen w-full bg-[var(--kp-canvas)] text-[var(--kp-ink)] transition-colors duration-200">
      {/* Fixed Desktop Periwinkle Icon Rail */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden lg:flex w-[76px] flex-col items-center justify-center no-print">
        <div className="kp-rail-wave flex w-[66px] flex-col items-center gap-2 rounded-r-[36px] py-6 px-2 text-white">
          {RAIL_ITEMS.map((item) => {
            const Icon = item.icon;
            const label = getModuleLabel(item.key, lang);
            const active = activeMod === item.key;
            const locked = !isModuleAllowed(item.key);
            const reqPlan = getRequiredPlanForModule(item.key);
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => navigate(item.key)}
                title={
                  locked && reqPlan
                    ? `${label} (${t('Formule', 'Plan')} ${PLAN_LABELS[reqPlan]})`
                    : label
                }
                aria-label={label}
                className={`group relative flex h-11 w-11 items-center justify-center rounded-2xl transition-all duration-150 ${
                  active
                    ? 'bg-white text-[#6B6BE8] shadow-md scale-105'
                    : locked
                      ? 'text-white/45 hover:bg-white/10 hover:text-white/75'
                      : 'text-white/80 hover:bg-white/15 hover:text-white'
                }`}
              >
                <Icon className="h-[19px] w-[19px]" />
                {locked && (
                  <Lock className="absolute right-1.5 top-1.5 h-2.5 w-2.5 opacity-90" />
                )}
              </button>
            );
          })}
          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => navigate('admin')}
              title={t('Administration', 'Administration')}
              aria-label={t('Administration', 'Administration')}
              className={`group relative flex h-11 w-11 items-center justify-center rounded-2xl transition-all duration-150 ${
                activeMod === 'admin'
                  ? 'bg-white text-[#6B6BE8] shadow-md scale-105'
                  : 'text-white/80 hover:bg-white/15 hover:text-white'
              }`}
            >
              <ShieldCheck className="h-[19px] w-[19px]" />
            </button>
          )}
          <div className="mt-2 pt-3 border-t border-white/20">
            <button
              type="button"
              onClick={() => navigate('settings')}
              title={data.user.fullName || 'Paramètres'}
              className="block h-10 w-10 overflow-hidden rounded-full ring-2 ring-white/50 hover:ring-white transition-all"
            >
              <img
                src={data.user.avatarUrl || '/src/assets/images/kypilot_owner_avatar_1798034670184.jpg'}
                alt={data.user.fullName}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </button>
          </div>
        </div>
      </aside>

      {/* Main full-screen shell offset by fixed sidebar */}
      <div className="flex min-h-screen w-full flex-col lg:pl-[76px]">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex h-[74px] w-full items-center justify-between gap-4 border-b border-[var(--kp-border)] bg-[var(--kp-canvas)]/95 px-4 sm:px-8 backdrop-blur-md no-print">
          {/* Left: Mobile/Modules trigger + Primary Underline Tabs */}
          <div className="flex items-center gap-5 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label={t('Tous les modules', 'All modules')}
              className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--kp-surface)] border border-[var(--kp-border)] text-[var(--kp-ink)] hover:bg-[var(--kp-subtle)] transition-colors shrink-0"
            >
              <Menu className="h-4.5 w-4.5" />
            </button>

            <nav className="hidden md:flex items-center gap-6">
              {TOP_TABS.map((tab) => {
                const isActive =
                  activeMod === tab.key ||
                  (tab.key === 'invoices' && ['invoices', 'quotes', 'expenses', 'finances'].includes(activeMod)) ||
                  (tab.key === 'missions' && ['missions', 'tasks', 'time', 'calendar'].includes(activeMod));
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => navigate(tab.key)}
                    className={`relative py-2 text-[14px] transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'font-bold text-[var(--kp-ink)]'
                        : 'font-medium text-[var(--kp-ink-secondary)] hover:text-[var(--kp-ink)]'
                    }`}
                  >
                    {lang === 'en' ? tab.labelEn : tab.labelFr}
                    {isActive && (
                      <span className="absolute inset-x-0 -bottom-0.5 h-[2.5px] rounded-full bg-[#6B6BE8]" />
                    )}
                  </button>
                );
              })}
            </nav>

            <span className="md:hidden truncate font-display text-sm font-bold text-[var(--kp-ink)]">
              {getModuleLabel(activeMod, lang)}
            </span>
          </div>

          {/* Center: Soft rounded search trigger */}
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="hidden xl:flex w-full max-w-[260px] items-center gap-2.5 rounded-2xl border border-[var(--kp-border)] bg-[var(--kp-surface)] px-4 py-2.5 text-xs text-[var(--kp-ink-muted)] hover:border-[var(--kp-border-strong)] transition-colors"
          >
            <Search className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{t('Rechercher ou commande…', 'Search or command…')}</span>
          </button>

          {/* Right: Language switch, Light/Dark pill, Bell, Settings, Export, Primary CTA */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label={t('Rechercher', 'Search')}
              className="xl:hidden flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--kp-border)] bg-[var(--kp-surface)] text-[var(--kp-ink-secondary)] hover:text-[var(--kp-ink)]"
            >
              <Search className="h-4 w-4" />
            </button>

            <LanguageSwitcher lang={lang} onChange={setLang} />

            {/* Dual-theme Light / Dark switch */}
            <div className="hidden sm:flex items-center rounded-2xl border border-[var(--kp-border)] bg-[var(--kp-surface)] p-1">
              <button
                type="button"
                onClick={() => setTheme('light')}
                className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-[11px] font-semibold transition-all whitespace-nowrap ${
                  theme === 'light'
                    ? 'bg-[#6B6BE8] text-white shadow-sm'
                    : 'text-[var(--kp-ink-muted)] hover:text-[var(--kp-ink)]'
                }`}
              >
                <Sun className="h-3 w-3" />
                <span className="hidden 2xl:inline">{t('Clair', 'Light')}</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme('dark')}
                className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-[11px] font-semibold transition-all whitespace-nowrap ${
                  theme === 'dark'
                    ? 'bg-[#6B6BE8] text-white shadow-sm'
                    : 'text-[var(--kp-ink-muted)] hover:text-[var(--kp-ink)]'
                }`}
              >
                <Moon className="h-3 w-3" />
                <span className="hidden 2xl:inline">{t('Sombre', 'Dark')}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setTheme((v) => (v === 'light' ? 'dark' : 'light'))}
              aria-label={t('Basculer le thème', 'Toggle theme')}
              className="sm:hidden flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--kp-border)] bg-[var(--kp-surface)] text-[var(--kp-ink-secondary)]"
            >
              {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                onClick={async () => {
                  const next = !notifOpen;
                  setNotifOpen(next);
                  setQuickOpen(false);
                  if (next && unreadCount > 0) {
                    await api.post('/api/notifications/mark-read');
                    await loadWorkspace();
                  }
                }}
                aria-label="Notifications"
                className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--kp-border)] bg-[var(--kp-surface)] text-[var(--kp-ink-secondary)] hover:bg-[var(--kp-subtle)] hover:text-[var(--kp-ink)] transition-colors"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#B33B46] font-mono text-[10px] font-semibold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="kp-card-float absolute right-0 mt-2.5 w-80 p-4 text-xs z-40">
                  <div className="mb-2.5 flex items-center justify-between">
                    <span className="font-display text-sm font-bold text-[var(--kp-ink)]">Notifications</span>
                    <span className="text-[11px] text-[var(--kp-ink-muted)]">{data.notifications.length}</span>
                  </div>
                  <div className="divide-y divide-[var(--kp-border)] max-h-64 overflow-y-auto">
                    {data.notifications.map((n) => (
                      <div key={n.id} className="py-2.5">
                        <div className="font-semibold text-[var(--kp-ink)]">{n.title}</div>
                        <div className="mt-0.5 text-[var(--kp-ink-secondary)]">{n.description}</div>
                      </div>
                    ))}
                    {data.notifications.length === 0 && (
                      <p className="py-4 text-[var(--kp-ink-muted)]">
                        {t('Aucune notification.', 'No notifications.')}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => navigate('settings')}
              aria-label={t('Paramètres', 'Settings')}
              className="hidden sm:flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--kp-border)] bg-[var(--kp-surface)] text-[var(--kp-ink-secondary)] hover:bg-[var(--kp-subtle)] hover:text-[var(--kp-ink)] transition-colors"
            >
              <Settings className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={handleExport}
              className="hidden lg:inline-flex items-center gap-2 rounded-xl border border-[var(--kp-border)] bg-[var(--kp-surface)] px-3 py-2 text-xs font-medium text-[var(--kp-ink-secondary)] hover:bg-[var(--kp-subtle)] hover:text-[var(--kp-ink)] transition-colors whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t('Exporter', 'Export')}</span>
              <span className="rounded-md bg-[var(--kp-accent-soft)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--kp-accent-ink)]">
                json
              </span>
            </button>

            {/* Quick Create Primary Action */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setQuickOpen((v) => !v);
                  setNotifOpen(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1A173B] dark:bg-[#6B6BE8] px-3.5 sm:px-4 py-2 text-xs font-semibold text-white hover:bg-[#2B265C] dark:hover:bg-[#7A7AF2] transition-colors whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t('Créer', 'New')}</span>
              </button>
              {quickOpen && (
                <div className="kp-card-float absolute right-0 mt-2.5 w-52 p-2 text-xs z-40">
                  {(
                    [
                      ['crm', t('Client ou prospect', 'Client or lead')],
                      ['quotes', t('Nouveau devis', 'New quote')],
                      ['missions', t('Nouvelle mission', 'New mission')],
                      ['invoices', t('Nouvelle facture', 'New invoice')],
                      ['tasks', t('Nouvelle tâche', 'New task')],
                      ['expenses', t('Nouvelle dépense', 'New expense')],
                    ] as [ModuleKey, string][]
                  ).map(([k, lbl]) => {
                    const locked = !isModuleAllowed(k);
                    const reqPlan = getRequiredPlanForModule(k);
                    return (
                      <button
                        key={k}
                        type="button"
                        onClick={() => navigate(k)}
                        className="flex w-full items-center justify-between gap-2 rounded-xl px-3.5 py-2 text-left font-medium text-[var(--kp-ink-secondary)] hover:bg-[var(--kp-subtle)] hover:text-[var(--kp-ink)] transition-colors"
                      >
                        <span className={locked ? 'text-[var(--kp-ink-muted)]' : ''}>{lbl}</span>
                        {locked && reqPlan && (
                          <span className="inline-flex items-center gap-1 text-[10px] text-[var(--kp-ink-muted)]">
                            <Lock className="h-2.5 w-2.5" />
                            {PLAN_SHORT_LABELS[reqPlan]}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Module Content — edge-to-edge full screen */}
        <main className="w-full flex-1 px-4 py-6 sm:px-8 sm:py-7 min-w-0">
            {activeMod !== 'admin' && !activeModAllowed && activeRequiredPlan ? (
              <PlanUpgradeGate
                moduleKey={activeMod}
                moduleLabel={getModuleLabel(activeMod, lang)}
                currentPlan={currentPlan}
                requiredPlan={activeRequiredPlan}
                onNavigate={navigate}
              />
            ) : (
              <>
                {activeMod === 'dashboard' && (
                  <DashboardView data={data} onNavigate={navigate} onRefresh={loadWorkspace} />
                )}
                {activeMod === 'crm' && <CrmView data={data} onRefresh={loadWorkspace} />}
                {activeMod === 'services' && <ServicesView data={data} onRefresh={loadWorkspace} />}
                {activeMod === 'quotes' && <QuotesView data={data} onRefresh={loadWorkspace} />}
                {activeMod === 'missions' && <MissionsView data={data} onRefresh={loadWorkspace} />}
                {activeMod === 'tasks' && <TasksView data={data} onRefresh={loadWorkspace} />}
                {activeMod === 'time' && <TimeView data={data} onRefresh={loadWorkspace} />}
                {activeMod === 'invoices' && <InvoicesView data={data} onRefresh={loadWorkspace} />}
                {activeMod === 'expenses' && <ExpensesView data={data} onRefresh={loadWorkspace} />}
                {activeMod === 'finances' && <FinancesView data={data} />}
                {activeMod === 'contracts' && <ContractsView data={data} onRefresh={loadWorkspace} />}
                {activeMod === 'documents' && <DocumentsView data={data} onRefresh={loadWorkspace} />}
                {activeMod === 'calendar' && <CalendarView data={data} onRefresh={loadWorkspace} />}
                {activeMod === 'collaborators' && <CollaboratorsView data={data} onRefresh={loadWorkspace} />}
                {activeMod === 'portal' && <PortalManagerView data={data} onRefresh={loadWorkspace} />}
                {activeMod === 'reports' && <ReportsView data={data} />}
                {activeMod === 'assistant' && <AssistantAiView data={data} onRefresh={loadWorkspace} />}
                {activeMod === 'settings' && <SettingsView data={data} onRefresh={loadWorkspace} />}
                {activeMod === 'admin' && isSuperAdmin && <AdminPanelView data={data} />}
              </>
            )}
          </main>
        </div>

      {/* Full Navigation Drawer (All 18 modules) */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex no-print">
          <div
            className="fixed inset-0 bg-[#1A173B]/40 dark:bg-black/60 backdrop-blur-[2px]"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative flex h-full w-72 max-w-[85vw] flex-col bg-[var(--kp-surface)] border-r border-[var(--kp-border)] shadow-2xl">
            <div className="flex h-[70px] items-center justify-between px-6 border-b border-[var(--kp-border)] shrink-0">
              <button
                type="button"
                onClick={() => navigate('dashboard')}
                className="flex items-center gap-3 text-left"
              >
                <img
                  src="/favicon.ico"
                  alt="Manaja"
                  className="h-9 w-9 shrink-0 rounded-xl object-cover shadow-sm"
                />
                <span className="flex flex-col leading-tight">
                  <span className="font-display text-lg font-bold tracking-tight text-[var(--kp-ink)] whitespace-nowrap">
                    Manaja
                  </span>
                  <span className="text-[10px] font-medium text-[var(--kp-ink-muted)] whitespace-nowrap">
                    by Kyrosoft
                  </span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="rounded-xl p-1.5 text-[var(--kp-ink-muted)] hover:bg-[var(--kp-subtle)]"
                aria-label={t('Fermer', 'Close')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-4 py-5 space-y-5">
              {NAV_GROUP_DEFS.map((group) => (
                <div key={group.labelFr}>
                  <div className="mb-1.5 px-3 text-[11px] font-semibold text-[var(--kp-ink-muted)]">
                    {lang === 'en' ? group.labelEn : group.labelFr}
                  </div>
                  <div className="space-y-0.5">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const label = getModuleLabel(item.key, lang);
                      const active = activeMod === item.key;
                      const locked = !isModuleAllowed(item.key);
                      const reqPlan = getRequiredPlanForModule(item.key);
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => navigate(item.key)}
                          className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-[13px] transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-[#6B6BE8] font-semibold text-white shadow-sm'
                              : locked
                                ? 'font-medium text-[var(--kp-ink-muted)] hover:bg-[var(--kp-subtle)]'
                                : 'font-medium text-[var(--kp-ink-secondary)] hover:bg-[var(--kp-subtle)] hover:text-[var(--kp-ink)]'
                          }`}
                        >
                          <Icon
                            className={`h-4 w-4 shrink-0 ${
                              active ? 'text-white' : 'text-[var(--kp-ink-muted)]'
                            }`}
                          />
                          <span className="flex-1 truncate text-left">{label}</span>
                          {locked && reqPlan && (
                            <span
                              className={`inline-flex shrink-0 items-center gap-1 text-[10px] font-medium ${
                                active ? 'text-white/85' : 'text-[var(--kp-ink-muted)]'
                              }`}
                            >
                              <Lock className="h-3 w-3" />
                              {PLAN_SHORT_LABELS[reqPlan]}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
              {isSuperAdmin && (
                <div>
                  <div className="mb-1.5 px-3 text-[11px] font-semibold text-[var(--kp-ink-muted)]">
                    {t('Plateforme', 'Platform')}
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('admin')}
                    className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-[13px] transition-colors whitespace-nowrap ${
                      activeMod === 'admin'
                        ? 'bg-[#6B6BE8] font-semibold text-white shadow-sm'
                        : 'font-medium text-[var(--kp-ink-secondary)] hover:bg-[var(--kp-subtle)] hover:text-[var(--kp-ink)]'
                    }`}
                  >
                    <ShieldCheck
                      className={`h-4 w-4 shrink-0 ${
                        activeMod === 'admin' ? 'text-white' : 'text-[#6B6BE8] dark:text-[#A5A5FF]'
                      }`}
                    />
                    <span className="truncate">{t('Administration', 'Administration')}</span>
                  </button>
                </div>
              )}
            </nav>
            <div className="border-t border-[var(--kp-border)] p-4 shrink-0">
              <button
                type="button"
                onClick={() => navigate('settings')}
                className="flex w-full items-center gap-3 rounded-2xl p-2 text-left hover:bg-[var(--kp-subtle)] transition-colors"
              >
                <img
                  src={data.user.avatarUrl || '/src/assets/images/kypilot_owner_avatar_1798034670184.jpg'}
                  alt={data.user.fullName}
                  referrerPolicy="no-referrer"
                  className="h-9 w-9 rounded-full border border-[var(--kp-border)] object-cover shrink-0"
                />
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-[var(--kp-ink)]">
                    {data.user.fullName || data.workspace.name}
                  </div>
                  <div className="truncate text-[11px] text-[var(--kp-ink-muted)]">
                    {t(
                      `Formule ${PLAN_LABELS[data.workspace.plan]} · ${data.workspace.currency}`,
                      `${PLAN_LABELS[data.workspace.plan]} plan · ${data.workspace.currency}`,
                    )}
                  </div>
                </div>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Global Search Modal */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-[#1A173B]/40 dark:bg-black/60 backdrop-blur-[2px] p-4 pt-20 no-print"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSearchOpen(false);
          }}
        >
          <div className="kp-card-float w-full max-w-lg overflow-hidden">
            <div className="flex items-center gap-2.5 border-b border-[var(--kp-border)] px-5 py-3.5">
              <Search className="h-4 w-4 text-[var(--kp-ink-muted)]" />
              <input
                autoFocus
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t(
                  'Rechercher un client, devis, mission ou facture…',
                  'Search a client, quote, mission or invoice…',
                )}
                className="flex-1 bg-transparent text-sm text-[var(--kp-ink)] placeholder:text-[var(--kp-ink-muted)] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="rounded-lg bg-[var(--kp-subtle)] px-2 py-1 text-[11px] font-medium text-[var(--kp-ink-muted)] hover:text-[var(--kp-ink)]"
              >
                {t('Échap', 'Esc')}
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-[var(--kp-border)]">
              {searchResults.map((r, idx) => {
                const locked = !isModuleAllowed(r.mod);
                const reqPlan = getRequiredPlanForModule(r.mod);
                return (
                  <button
                    key={`${r.mod}-${idx}`}
                    type="button"
                    onClick={() => navigate(r.mod)}
                    className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left text-xs hover:bg-[var(--kp-subtle)] transition-colors"
                  >
                    <span className={`truncate font-semibold ${locked ? 'text-[var(--kp-ink-muted)]' : 'text-[var(--kp-ink)]'}`}>
                      {r.label}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1.5 text-[var(--kp-ink-muted)]">
                      {locked && reqPlan && <Lock className="h-3 w-3" />}
                      <span>{locked && reqPlan ? `${r.sub} · ${PLAN_SHORT_LABELS[reqPlan]}` : r.sub}</span>
                    </span>
                  </button>
                );
              })}
              {searchQuery.trim() && searchResults.length === 0 && (
                <div className="px-5 py-6 text-center text-xs text-[var(--kp-ink-muted)]">
                  {t(
                    `Aucun résultat pour « ${searchQuery} ».`,
                    `No results for “${searchQuery}”.`,
                  )}
                </div>
              )}
              {!searchQuery.trim() && (
                <div className="px-5 py-5 text-xs text-[var(--kp-ink-muted)]">
                  {t(
                    'Tapez un nom de client, référence de devis ou de facture…',
                    'Type a client name, quote or invoice reference…',
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
