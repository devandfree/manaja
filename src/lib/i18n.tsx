import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { Globe } from 'lucide-react';
import type { AppLang, ModuleKey, SubscriptionPlan } from '../types/app.ts';
import { setActiveFormatLang } from './format.ts';

const STORAGE_KEY = 'manaja_lang';

function readStoredLang(): AppLang {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'fr') return saved;
  } catch {
    // ignore storage access errors
  }
  return 'fr';
}

interface I18nContextValue {
  lang: AppLang;
  locale: 'fr-FR' | 'en-US';
  setLang: (next: AppLang, persistRemote?: boolean) => void;
  t: (fr: string, en: string) => string;
  hydrateFromUser: (preferred?: string | null) => void;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'fr',
  locale: 'fr-FR',
  setLang: () => {},
  t: (fr) => fr,
  hydrateFromUser: () => {},
});

export function I18nProvider({
  children,
  onPersistLanguage,
}: {
  children: ReactNode;
  onPersistLanguage?: (lang: AppLang) => void;
}) {
  const [lang, setLangState] = useState<AppLang>(() => {
    const initial = typeof window !== 'undefined' ? readStoredLang() : 'fr';
    setActiveFormatLang(initial);
    return initial;
  });

  useEffect(() => {
    setActiveFormatLang(lang);
    document.documentElement.lang = lang;
    try {
      window.localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // ignore
    }
  }, [lang]);

  const setLang = useCallback(
    (next: AppLang, persistRemote = true) => {
      setActiveFormatLang(next);
      setLangState(next);
      if (persistRemote && onPersistLanguage) {
        onPersistLanguage(next);
      }
    },
    [onPersistLanguage],
  );

  const hydrateFromUser = useCallback((preferred?: string | null) => {
    if (preferred === 'en' || preferred === 'fr') {
      setActiveFormatLang(preferred);
      setLangState(preferred);
    }
  }, []);

  const t = useCallback((fr: string, en: string) => (lang === 'en' ? en : fr), [lang]);

  const value = useMemo<I18nContextValue>(
    () => ({
      lang,
      locale: lang === 'en' ? 'en-US' : 'fr-FR',
      setLang,
      t,
      hydrateFromUser,
    }),
    [lang, setLang, t, hydrateFromUser],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}

export function LanguageSwitcher({
  lang,
  onChange,
  compact = false,
}: {
  lang: AppLang;
  onChange: (next: AppLang) => void;
  compact?: boolean;
}) {
  return (
    <div
      className="inline-flex items-center rounded-2xl border border-[var(--kp-border)] bg-[var(--kp-surface)] p-1"
      role="group"
      aria-label={lang === 'en' ? 'Interface language' : 'Langue de l’interface'}
    >
      {!compact && (
        <span className="hidden xl:inline-flex items-center pl-1.5 pr-1 text-[var(--kp-ink-muted)]">
          <Globe className="h-3.5 w-3.5" />
        </span>
      )}
      {(['fr', 'en'] as const).map((code) => {
        const active = lang === code;
        return (
          <button
            key={code}
            type="button"
            onClick={() => onChange(code)}
            aria-pressed={active}
            className={`rounded-xl px-2 py-1 text-[11px] font-semibold uppercase tracking-wide transition-all whitespace-nowrap ${
              active
                ? 'bg-[#6B6BE8] text-white shadow-sm'
                : 'text-[var(--kp-ink-muted)] hover:text-[var(--kp-ink)]'
            }`}
          >
            {code}
          </button>
        );
      })}
    </div>
  );
}

export const MODULE_LABELS_I18N: Record<ModuleKey, { fr: string; en: string }> = {
  dashboard: { fr: 'Dashboard', en: 'Dashboard' },
  crm: { fr: 'Clients & Prospects', en: 'Clients & Leads' },
  services: { fr: 'Services', en: 'Services' },
  quotes: { fr: 'Devis', en: 'Quotes' },
  missions: { fr: 'Missions & Projets', en: 'Missions & Projects' },
  tasks: { fr: 'Tâches', en: 'Tasks' },
  time: { fr: 'Temps', en: 'Time Tracking' },
  calendar: { fr: 'Calendrier', en: 'Calendar' },
  invoices: { fr: 'Factures', en: 'Invoices' },
  expenses: { fr: 'Dépenses', en: 'Expenses' },
  finances: { fr: 'Finances', en: 'Finances' },
  contracts: { fr: 'Contrats', en: 'Contracts' },
  documents: { fr: 'Documents', en: 'Documents' },
  collaborators: { fr: 'Collaborateurs', en: 'Collaborators' },
  portal: { fr: 'Portail client', en: 'Client Portal' },
  reports: { fr: 'Rapports', en: 'Reports' },
  assistant: { fr: 'Assistant IA', en: 'AI Assistant' },
  settings: { fr: 'Paramètres', en: 'Settings' },
  admin: { fr: 'Administration', en: 'Administration' },
};

export function getModuleLabel(mod: ModuleKey, lang: AppLang): string {
  return MODULE_LABELS_I18N[mod]?.[lang] ?? mod;
}

export const PLAN_DETAILS_I18N: Record<
  SubscriptionPlan,
  {
    title: string;
    desc: { fr: string; en: string };
    features: { fr: string; en: string };
    perks: { fr: string[]; en: string[] };
  }
> = {
  starter: {
    title: 'Starter',
    desc: {
      fr: 'Pour structurer le lancement de votre activité.',
      en: 'To organize the launch of your business.',
    },
    features: {
      fr: 'Clients & prospects, services, devis, missions, tâches, calendrier et factures.',
      en: 'Clients & leads, services, quotes, missions, tasks, calendar and invoices.',
    },
    perks: {
      fr: [
        'CRM, fiches clients et prospects',
        'Catalogue de services et devis PDF',
        'Missions, tâches et calendrier',
        'Facturation, acomptes, avoirs et paiements',
      ],
      en: [
        'CRM, client and lead records',
        'Services catalog and PDF quotes',
        'Missions, tasks and calendar',
        'Invoicing, deposits, credit notes and payments',
      ],
    },
  },
  professional: {
    title: 'Professional',
    desc: {
      fr: 'Pour les professionnels avec une activité régulière.',
      en: 'For professionals with recurring client work.',
    },
    features: {
      fr: 'Tout Starter + suivi du temps, dépenses, finances, contrats, documents et Manaja IA.',
      en: 'Everything in Starter + time tracking, expenses, finances, contracts, documents and Manaja AI.',
    },
    perks: {
      fr: [
        'Suivi du temps et rentabilité horaire',
        'Gestion des dépenses et tableau financier',
        'Contrats et coffre-fort documentaire',
        'Assistant intelligent Manaja IA intégré',
      ],
      en: [
        'Time tracking and hourly profitability',
        'Expense tracking and financial overview',
        'Contracts and document vault',
        'Built-in Manaja AI assistant',
      ],
    },
  },
  business: {
    title: 'Business',
    desc: {
      fr: 'Pour évoluer vers un cabinet ou une petite agence.',
      en: 'To grow into a consulting firm or small agency.',
    },
    features: {
      fr: 'Tout Professional + collaborateurs, portail client dédié et rapports complets.',
      en: 'Everything in Professional + collaborators, dedicated client portal and full reports.',
    },
    perks: {
      fr: [
        'Gestion des collaborateurs, sous-traitants et rôles',
        'Portail client dédié avec validation des devis',
        'Messagerie client et partage sécurisé de livrables',
        'Rapports complets de performance et de rentabilité',
      ],
      en: [
        'Collaborators, subcontractors and roles management',
        'Dedicated client portal with quote approval',
        'Client messaging and secure deliverable sharing',
        'Complete performance and profitability reports',
      ],
    },
  },
};

export function translateStatus(
  map: Record<string, { fr: string; en: string }>,
  key: string,
  lang: AppLang,
): string {
  return map[key]?.[lang] ?? key;
}

export const PIPELINE_LABEL_I18N: Record<string, { fr: string; en: string }> = {
  nouveau: { fr: 'Nouveau prospect', en: 'New lead' },
  premier_contact: { fr: 'Premier contact', en: 'First contact' },
  besoin_identifie: { fr: 'Besoin identifié', en: 'Need identified' },
  proposition: { fr: 'Proposition', en: 'Proposal' },
  devis_envoye: { fr: 'Devis envoyé', en: 'Quote sent' },
  negociation: { fr: 'Négociation', en: 'Negotiation' },
  gagne: { fr: 'Gagné', en: 'Won' },
  perdu: { fr: 'Perdu', en: 'Lost' },
};

export const QUOTE_STATUS_I18N: Record<string, { fr: string; en: string }> = {
  brouillon: { fr: 'Brouillon', en: 'Draft' },
  envoye: { fr: 'Envoyé', en: 'Sent' },
  en_attente: { fr: 'En attente', en: 'Pending' },
  accepte: { fr: 'Accepté', en: 'Accepted' },
  refuse: { fr: 'Refusé', en: 'Declined' },
  expire: { fr: 'Expiré', en: 'Expired' },
};

export const INVOICE_STATUS_I18N: Record<string, { fr: string; en: string }> = {
  brouillon: { fr: 'Brouillon', en: 'Draft' },
  emise: { fr: 'Émise', en: 'Issued' },
  envoyee: { fr: 'Envoyée', en: 'Sent' },
  partiellement_payee: { fr: 'Partiellement payée', en: 'Partially paid' },
  payee: { fr: 'Payée', en: 'Paid' },
  en_retard: { fr: 'En retard', en: 'Overdue' },
  annulee: { fr: 'Annulée', en: 'Cancelled' },
};

export const MISSION_STATUS_I18N: Record<string, { fr: string; en: string }> = {
  a_planifier: { fr: 'À planifier', en: 'To schedule' },
  en_attente: { fr: 'En attente', en: 'On hold' },
  en_cours: { fr: 'En cours', en: 'In progress' },
  en_revision: { fr: 'En révision', en: 'In review' },
  en_pause: { fr: 'En pause', en: 'Paused' },
  terminee: { fr: 'Terminée', en: 'Completed' },
  annulee: { fr: 'Annulée', en: 'Cancelled' },
};

export const TASK_STATUS_I18N: Record<string, { fr: string; en: string }> = {
  a_faire: { fr: 'À faire', en: 'To do' },
  en_cours: { fr: 'En cours', en: 'In progress' },
  en_revision: { fr: 'En révision', en: 'In review' },
  terminee: { fr: 'Terminée', en: 'Completed' },
};

export const PRIORITY_I18N: Record<string, { fr: string; en: string }> = {
  faible: { fr: 'Faible', en: 'Low' },
  normale: { fr: 'Normale', en: 'Normal' },
  elevee: { fr: 'Élevée', en: 'High' },
  urgente: { fr: 'Urgente', en: 'Urgent' },
};

export const CONTRACT_STATUS_I18N: Record<string, { fr: string; en: string }> = {
  brouillon: { fr: 'Brouillon', en: 'Draft' },
  actif: { fr: 'Actif', en: 'Active' },
  a_renouveler: { fr: 'À renouveler', en: 'To renew' },
  expire: { fr: 'Expiré', en: 'Expired' },
  archive: { fr: 'Archivé', en: 'Archived' },
};

export const BILLING_UNIT_I18N: Record<string, { fr: string; en: string }> = {
  heure: { fr: 'heure', en: 'hour' },
  jour: { fr: 'jour', en: 'day' },
  forfait: { fr: 'forfait', en: 'fixed' },
  mois: { fr: 'mois', en: 'month' },
  unite: { fr: 'unité', en: 'unit' },
};
