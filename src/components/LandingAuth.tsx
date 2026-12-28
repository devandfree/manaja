import { useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Briefcase,
  ChevronDown,
  Clock,
  FileSignature,
  FileText,
  Layers,
  Moon,
  Receipt,
  ShieldCheck,
  Sun,
  Users,
} from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase.ts';
import { LanguageSwitcher, useI18n } from '../lib/i18n.tsx';

const HERO_IMG = '/src/assets/images/manaja_hero_workspace_1798436342649.jpg';
const DASHBOARD_PREVIEW_LIGHT = '/assets/aistudio/Capture_d__cran_2026-12-27_232007_c1cb1cd2.png';
const DASHBOARD_PREVIEW_DARK = '/assets/aistudio/Capture_d__cran_2026-12-27_231917_ae794bd0.png';

type PillarKey = 'commercial' | 'operations' | 'finance';

interface PillarItem {
  key: PillarKey;
  index: string;
  label: { fr: string; en: string };
  summary: { fr: string; en: string };
  cardTitle: { fr: string; en: string };
  cardSubtitle: { fr: string; en: string };
  rows: { label: { fr: string; en: string }; meta: { fr: string; en: string }; pct: number }[];
}

const PILLARS: PillarItem[] = [
  {
    key: 'commercial',
    index: '01',
    label: { fr: 'Commercial', en: 'Sales' },
    summary: { fr: 'CRM, pipeline & devis', en: 'CRM, pipeline & quotes' },
    cardTitle: { fr: 'Cycle commercial unifié', en: 'Unified sales cycle' },
    cardSubtitle: {
      fr: 'Suivez chaque opportunité jusqu’à la signature du devis.',
      en: 'Track every opportunity through to quote approval.',
    },
    rows: [
      { label: { fr: 'Qualification prospect', en: 'Lead qualification' }, meta: { fr: 'Pipeline', en: 'Pipeline' }, pct: 86 },
      { label: { fr: 'Catalogue de prestations', en: 'Service catalog' }, meta: { fr: 'Services', en: 'Services' }, pct: 68 },
      { label: { fr: 'Devis & propositions PDF', en: 'Quotes & PDF proposals' }, meta: { fr: 'Signature', en: 'Approval' }, pct: 54 },
    ],
  },
  {
    key: 'operations',
    index: '02',
    label: { fr: 'Opérations', en: 'Operations' },
    summary: { fr: 'Missions, tâches & temps', en: 'Missions, tasks & time' },
    cardTitle: { fr: 'Exécution maîtrisée', en: 'Controlled execution' },
    cardSubtitle: {
      fr: 'Organisez vos livrables, votre agenda et le portail client.',
      en: 'Organize deliverables, schedule and your client portal.',
    },
    rows: [
      { label: { fr: 'Missions & livrables', en: 'Missions & deliverables' }, meta: { fr: 'Suivi', en: 'Tracking' }, pct: 90 },
      { label: { fr: 'Tâches & priorités', en: 'Tasks & priorities' }, meta: { fr: 'Kanban', en: 'Kanban' }, pct: 74 },
      { label: { fr: 'Temps & calendrier', en: 'Time & calendar' }, meta: { fr: 'Charge', en: 'Workload' }, pct: 62 },
    ],
  },
  {
    key: 'finance',
    index: '03',
    label: { fr: 'Finance', en: 'Finance' },
    summary: { fr: 'Factures, dépenses & contrats', en: 'Invoices, expenses & contracts' },
    cardTitle: { fr: 'Pilotage administratif', en: 'Administrative control' },
    cardSubtitle: {
      fr: 'Centralisez facturation, paiements et pièces justificatives.',
      en: 'Centralize invoicing, payments and supporting documents.',
    },
    rows: [
      { label: { fr: 'Facturation & relances', en: 'Invoicing & follow-ups' }, meta: { fr: 'PDF', en: 'PDF' }, pct: 82 },
      { label: { fr: 'Dépenses & rentabilité', en: 'Expenses & margin' }, meta: { fr: 'Justificatifs', en: 'Receipts' }, pct: 64 },
      { label: { fr: 'Contrats & documents', en: 'Contracts & documents' }, meta: { fr: 'Pièces jointes', en: 'Attachments' }, pct: 78 },
    ],
  },
];

const FEATURE_CARDS = [
  {
    icon: Users,
    title: { fr: 'CRM & Pipeline commercial', en: 'CRM & Sales Pipeline' },
    desc: {
      fr: 'Centralisez prospects et clients, identifiez vos sources d’acquisition, suivez vos échanges et pilotez chaque opportunité en 8 étapes jusqu’au gain.',
      en: 'Centralize leads and clients, track acquisition sources, log exchanges and manage every deal across an 8-stage pipeline through to closing.',
    },
  },
  {
    icon: FileText,
    title: { fr: 'Catalogue & Devis PDF', en: 'Catalog & PDF Quotes' },
    desc: {
      fr: 'Structurez vos prestations types, générez des propositions commerciales avec remises et taxes configurables, puis convertissez-les en mission ou facture.',
      en: 'Organize standard services, generate commercial proposals with configurable discounts and taxes, then convert them into missions or invoices in one click.',
    },
  },
  {
    icon: Briefcase,
    title: { fr: 'Missions, Tâches & Agenda', en: 'Missions, Tasks & Calendar' },
    desc: {
      fr: 'Définissez périmètres, objectifs et livrables. Organisez vos priorités en vue liste, Kanban ou calendrier avec briefs et pièces jointes (fichiers jusqu’à 8 Mo ou liens).',
      en: 'Define scopes, objectives and deliverables. Organize priorities across list, Kanban or calendar views with briefs and attachments (files up to 8 MB or links).',
    },
  },
  {
    icon: Clock,
    title: { fr: 'Suivi du temps & Productivité', en: 'Time Tracking & Productivity' },
    desc: {
      fr: 'Mesurez précisément le temps consacré à chaque mission, distinguez les heures facturables et évaluez la rentabilité réelle de vos prestations.',
      en: 'Measure exact time spent on each mission, separate billable hours and evaluate true profitability across your services.',
    },
  },
  {
    icon: Receipt,
    title: { fr: 'Facturation, Dépenses & Finances', en: 'Invoicing, Expenses & Finances' },
    desc: {
      fr: 'Produisez vos factures, acomptes et avoirs en PDF A4, suivez vos encaissements et impayés, et archivez vos dépenses avec leurs justificatifs joints.',
      en: 'Issue invoices, deposits and credit notes as A4 PDFs, track payments and overdue balances, and archive business expenses with attached receipts.',
    },
  },
  {
    icon: FileSignature,
    title: { fr: 'Contrats, Documents & Manaja IA', en: 'Contracts, Documents & Manaja AI' },
    desc: {
      fr: 'Centralisez contrats et documents avec aperçu PDF/image et téléchargement, partagez-les via le portail client et interrogez Manaja IA sur vos données réelles.',
      en: 'Centralize contracts and documents with PDF/image preview and download, share them via the client portal and query Manaja AI on your live data.',
    },
  },
];

const STEPS = [
  {
    num: '01',
    title: { fr: 'Créez votre compte', en: 'Create your account' },
    desc: {
      fr: 'Connectez-vous en un clic avec Google. Votre espace professionnel est créé de façon isolée et prête à être activée.',
      en: 'Sign in in one click with Google. Your isolated workspace is created instantly and ready for activation.',
    },
  },
  {
    num: '02',
    title: { fr: 'Configurez votre activité', en: 'Configure your business' },
    desc: {
      fr: 'Choisissez votre langue (FR/EN), puis renseignez votre identité légale, votre devise, vos préfixes de numérotation et votre catalogue de prestations.',
      en: 'Pick your language (FR/EN), then set up your legal identity, currency, numbering prefixes and service catalog.',
    },
  },
  {
    num: '03',
    title: { fr: 'Gérez clients et missions', en: 'Manage clients & missions' },
    desc: {
      fr: 'Ajoutez vos prospects, envoyez vos devis PDF, puis pilotez vos projets, tâches, échéances et heures passées.',
      en: 'Add leads, send PDF quotes, then manage projects, tasks, deadlines and tracked hours.',
    },
  },
  {
    num: '04',
    title: { fr: 'Facturez et pilotez', en: 'Invoice & stay on top' },
    desc: {
      fr: 'Transformez vos prestations en factures, enregistrez les règlements et suivez vos indicateurs depuis le tableau de bord.',
      en: 'Turn services into invoices, record payments and monitor key metrics from your dashboard.',
    },
  },
];

const AUDIENCES = [
  {
    title: { fr: 'Consultants & conseillers', en: 'Consultants & advisors' },
    items: {
      fr: 'Management, transformation digitale, organisation, informatique, stratégie et conseil.',
      en: 'Management, digital transformation, operations, IT, strategy and advisory.',
    },
  },
  {
    title: { fr: 'Professionnels du numérique', en: 'Digital professionals' },
    items: {
      fr: 'Développeurs web et mobile, designers UI/UX, graphistes, cybersécurité, automatisation et IA.',
      en: 'Web and mobile developers, UI/UX designers, graphic designers, cybersecurity, automation and AI.',
    },
  },
  {
    title: { fr: 'Prestataires de services', en: 'Service providers' },
    items: {
      fr: 'Photographes, vidéastes, rédacteurs, traducteurs, community managers, formateurs et coachs.',
      en: 'Photographers, videographers, writers, translators, social media managers, trainers and coaches.',
    },
  },
  {
    title: { fr: 'Entrepreneurs & structures', en: 'Entrepreneurs & small teams' },
    items: {
      fr: 'Artisans, créateurs de contenu, agents commerciaux, experts métiers et petites agences en croissance.',
      en: 'Craftspeople, content creators, sales agents, domain experts and growing boutique agencies.',
    },
  },
];

const PLANS = [
  {
    key: 'starter',
    name: 'Starter',
    tagline: {
      fr: 'Pour structurer le lancement de votre activité.',
      en: 'To organize the launch of your business.',
    },
    features: {
      fr: [
        'CRM, fiches clients et prospects',
        'Catalogue de services et devis PDF',
        'Missions, tâches (avec pièces jointes) et calendrier',
        'Facturation, acomptes, avoirs et paiements',
      ],
      en: [
        'CRM, client and lead records',
        'Services catalog and PDF quotes',
        'Missions, tasks (with attachments) and calendar',
        'Invoicing, deposits, credit notes and payments',
      ],
    },
    featured: false,
  },
  {
    key: 'professional',
    name: 'Professional',
    tagline: {
      fr: 'Pour les professionnels avec une activité régulière.',
      en: 'For professionals with recurring client work.',
    },
    features: {
      fr: [
        'Tout le périmètre Starter',
        'Suivi du temps et rentabilité horaire',
        'Dépenses (avec justificatifs joints) et finances',
        'Contrats, documents joints et Manaja IA',
      ],
      en: [
        'Everything in Starter',
        'Time tracking and hourly profitability',
        'Expenses (with attached receipts) and finances',
        'Contracts, document vault and Manaja AI',
      ],
    },
    featured: true,
  },
  {
    key: 'business',
    name: 'Business',
    tagline: {
      fr: 'Pour évoluer vers un cabinet ou une petite agence.',
      en: 'To scale into a consulting firm or small agency.',
    },
    features: {
      fr: [
        'Tout le périmètre Professional',
        'Gestion des collaborateurs et rôles',
        'Portail client dédié, validation de devis et téléchargements',
        'Rapports complets et export de données',
      ],
      en: [
        'Everything in Professional',
        'Collaborators and roles management',
        'Dedicated client portal, quote approval and downloads',
        'Full reports and data export',
      ],
    },
    featured: false,
  },
];

const FAQS = [
  {
    q: { fr: 'Qu’est-ce que Manaja ?', en: 'What is Manaja?' },
    a: {
      fr: 'Manaja (édité par Kyrosoft) est une plateforme SaaS tout-en-un pensée comme un ERP léger pour les professionnels, consultants, prestataires et petites structures. Elle réunit dans un seul espace bilingue FR/EN le CRM, les devis, les missions, les tâches, le suivi du temps, la facturation, les dépenses, les contrats, les documents avec pièces jointes, le portail client et Manaja IA.',
      en: 'Manaja (published by Kyrosoft) is an all-in-one SaaS platform designed as a lightweight ERP for professionals, consultants, service providers and small teams. It brings together CRM, quotes, missions, tasks, time tracking, invoicing, expenses, contracts, documents with attachments, client portal and Manaja AI in one bilingual FR/EN workspace.',
    },
  },
  {
    q: {
      fr: 'Comment fonctionnent l’inscription et l’activation de mon compte ?',
      en: 'How do sign-up and account activation work?',
    },
    a: {
      fr: 'Vous vous inscrivez en quelques secondes avec votre compte Google. Votre espace professionnel est immédiatement créé avec des données vierges, puis activé par l’administrateur de la plateforme selon votre formule d’abonnement (mensuelle ou annuelle).',
      en: 'You sign up in seconds with your Google account. Your private workspace is created immediately with a clean slate, then activated by the platform administrator according to your monthly or annual subscription plan.',
    },
  },
  {
    q: {
      fr: 'Mes données et celles de mes clients sont-elles confidentielles ?',
      en: 'Are my data and my clients’ data kept confidential?',
    },
    a: {
      fr: 'Oui. Chaque espace professionnel est strictement isolé dans la base de données. Vos clients, devis, factures, missions, contrats, documents et échanges ne sont jamais visibles par les autres utilisateurs ni par le panneau d’administration.',
      en: 'Yes. Every workspace is strictly isolated in the database. Your clients, quotes, invoices, missions, contracts, documents and messages are never visible to other users or to the platform administration panel.',
    },
  },
  {
    q: {
      fr: 'Puis-je changer de langue, devise et paramètres de facturation ?',
      en: 'Can I switch language, currency and invoicing defaults?',
    },
    a: {
      fr: 'Absolument. Chaque utilisateur peut basculer librement entre le français et l’anglais à tout moment. Depuis les paramètres de votre espace, vous configurez également votre raison sociale, vos mentions légales, votre devise, votre taux de taxe et vos préfixes de numérotation.',
      en: 'Absolutely. Each user can freely switch between French and English at any time. From your workspace settings, you also configure your legal name, business details, currency, tax rate and numbering prefixes.',
    },
  },
  {
    q: {
      fr: 'Est-il possible d’imprimer ou télécharger les devis et factures en PDF ?',
      en: 'Can I print or download quotes and invoices as PDF?',
    },
    a: {
      fr: 'Oui. Chaque devis, facture proforma ou facture définitive dispose d’un aperçu professionnel prêt à être imprimé ou téléchargé directement au format PDF A4 dans votre langue, avec vos informations légales et coordonnées de règlement.',
      en: 'Yes. Every quote, deposit invoice or final invoice can be previewed, printed or downloaded directly as an A4 PDF in your active language, complete with your legal and payment details.',
    },
  },
  {
    q: {
      fr: 'Puis-je joindre des fichiers à mes documents, contrats, dépenses et tâches ?',
      en: 'Can I attach files to documents, contracts, expenses and tasks?',
    },
    a: {
      fr: 'Oui. Manaja gère les pièces jointes hybrides sur les documents, contrats, dépenses et tâches : vous pouvez importer un fichier (PDF, image, bureautique jusqu’à 8 Mo) avec aperçu et téléchargement, ajouter un lien externe sécurisé ou conserver un simple libellé.',
      en: 'Yes. Manaja supports hybrid attachments across documents, contracts, expenses and tasks: upload a file (PDF, image or office file up to 8 MB) with built-in preview and download, add a secure external link or keep a simple label.',
    },
  },
  {
    q: {
      fr: 'Comment fonctionne le portail client inclus ?',
      en: 'How does the client portal work?',
    },
    a: {
      fr: 'Avec la formule Business, chaque client peut recevoir un lien de partage dédié lui permettant de consulter ses missions, valider ses devis, télécharger les documents partagés, accéder à ses factures et échanger directement avec vous sans créer de compte.',
      en: 'On the Business plan, each client can receive a dedicated share link to view their missions, approve quotes, download shared documents, access invoices and message you directly without creating an account.',
    },
  },
  {
    q: {
      fr: 'La plateforme accompagne-t-elle la croissance vers une petite équipe ?',
      en: 'Does the platform scale to a small team?',
    },
    a: {
      fr: 'Oui. Manaja évolue avec vous : vous pouvez démarrer seul puis activer la formule Business pour intégrer des collaborateurs, attribuer des rôles et piloter plusieurs missions en parallèle sans changer d’outil.',
      en: 'Yes. Manaja grows with you: start solo and upgrade to the Business plan to add collaborators, assign roles and manage multiple parallel missions without switching tools.',
    },
  },
];

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-4.5 w-4.5 shrink-0" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 5.04c1.66 0 3.15.57 4.32 1.69l3.24-3.24C17.6 1.66 15.05.6 12 .6 7.45.6 3.53 3.21 1.61 7.01l3.77 2.93C6.28 7.2 8.9 5.04 12 5.04z"
      />
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.45c-.28 1.49-1.12 2.75-2.39 3.6l3.67 2.85c2.14-1.98 3.76-4.89 3.76-8.48z"
      />
      <path
        fill="#FBBC05"
        d="M5.38 14.06A7.2 7.2 0 0 1 5 12c0-.72.13-1.42.38-2.06L1.61 7.01A11.4 11.4 0 0 0 .6 12c0 1.84.44 3.58 1.01 4.99l3.77-2.93z"
      />
      <path
        fill="#34A853"
        d="M12 23.4c3.06 0 5.63-1.01 7.51-2.75l-3.67-2.85c-1.01.68-2.31 1.09-3.84 1.09-3.1 0-5.72-2.16-6.62-4.83l-3.77 2.93C3.53 20.79 7.45 23.4 12 23.4z"
      />
    </svg>
  );
}

export function LandingAuth({
  theme,
  onToggleTheme,
}: {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}) {
  const { lang, setLang, t } = useI18n();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [activePillar, setActivePillar] = useState<PillarKey>('commercial');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [previewThemeOverride, setPreviewThemeOverride] = useState<'light' | 'dark' | null>(null);

  const activePreviewTheme = previewThemeOverride ?? theme;
  const currentPillar = PILLARS.find((p) => p.key === activePillar) || PILLARS[0];

  const handleSignIn = async () => {
    setLoading(true);
    setError('');
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('La connexion a échoué.', 'Sign-in failed.');
      if (!msg.includes('popup-closed-by-user')) {
        setError(
          t(
            'Connexion impossible pour le moment. Veuillez réessayer.',
            'Unable to sign in right now. Please try again.',
          ),
        );
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[var(--kp-canvas)] text-[var(--kp-ink)] transition-colors duration-200 scroll-smooth">
      {/* Sticky Minimal Header */}
      <header className="sticky top-0 z-40 w-full border-b border-[var(--kp-border)]/70 bg-[var(--kp-canvas)]/90 backdrop-blur-md">
        <div className="mx-auto flex h-[74px] max-w-[1360px] items-center justify-between gap-4 px-6 sm:px-10">
          <a href="#top" className="flex items-center gap-3 shrink-0">
            <img
              src="/favicon.ico"
              alt="Manaja"
              className="h-9 w-9 rounded-xl object-cover shadow-sm"
            />
            <span className="flex flex-col leading-tight">
              <span className="font-display text-lg font-bold tracking-tight text-[var(--kp-ink)] whitespace-nowrap">
                Manaja
              </span>
              <span className="text-[10px] font-medium text-[var(--kp-ink-muted)] whitespace-nowrap">
                by Kyrosoft
              </span>
            </span>
          </a>

          <nav className="hidden lg:flex items-center gap-7 text-sm font-medium text-[var(--kp-ink-secondary)]">
            <a href="#fonctionnalites" className="hover:text-[var(--kp-ink)] transition-colors">
              {t('Fonctionnalités', 'Features')}
            </a>
            <a href="#parcours" className="hover:text-[var(--kp-ink)] transition-colors">
              {t('Comment ça marche', 'How it works')}
            </a>
            <a href="#publics" className="hover:text-[var(--kp-ink)] transition-colors">
              {t('Pour qui', 'Who it’s for')}
            </a>
            <a href="#formules" className="hover:text-[var(--kp-ink)] transition-colors">
              {t('Formules', 'Plans')}
            </a>
            <a href="#faq" className="hover:text-[var(--kp-ink)] transition-colors">
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <LanguageSwitcher lang={lang} onChange={(next) => setLang(next, false)} compact />

            <div className="hidden sm:flex items-center rounded-2xl border border-[var(--kp-border)] bg-[var(--kp-surface)] p-1">
              <button
                type="button"
                onClick={() => theme !== 'light' && onToggleTheme()}
                aria-label={t('Mode clair', 'Light mode')}
                className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-[11px] font-semibold transition-all whitespace-nowrap ${
                  theme === 'light'
                    ? 'bg-[#6B6BE8] text-white shadow-sm'
                    : 'text-[var(--kp-ink-muted)] hover:text-[var(--kp-ink)]'
                }`}
              >
                <Sun className="h-3 w-3" />
                <span>{t('Clair', 'Light')}</span>
              </button>
              <button
                type="button"
                onClick={() => theme !== 'dark' && onToggleTheme()}
                aria-label={t('Mode sombre', 'Dark mode')}
                className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-[11px] font-semibold transition-all whitespace-nowrap ${
                  theme === 'dark'
                    ? 'bg-[#6B6BE8] text-white shadow-sm'
                    : 'text-[var(--kp-ink-muted)] hover:text-[var(--kp-ink)]'
                }`}
              >
                <Moon className="h-3 w-3" />
                <span>{t('Sombre', 'Dark')}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={t('Changer de thème', 'Toggle theme')}
              className="sm:hidden flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--kp-border)] bg-[var(--kp-surface)] text-[var(--kp-ink-secondary)]"
            >
              {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={handleSignIn}
              disabled={loading}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#1A173B] dark:bg-[#6B6BE8] px-4 text-xs sm:text-[13px] font-semibold text-white transition-colors hover:bg-[#29245A] dark:hover:bg-[#7A7AF2] disabled:opacity-60 whitespace-nowrap"
            >
              <span>{loading ? t('Connexion…', 'Signing in…') : t('S’inscrire', 'Get started')}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* ===== 1. HERO STAGE ===== */}
        <section className="mx-auto max-w-[1360px] px-6 pb-20 pt-10 sm:px-10 lg:pt-14 lg:pb-28">
          <div className="grid gap-12 lg:gap-14 lg:grid-cols-12 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-between py-2 lg:py-4">
              <div className="max-w-2xl">
                <p className="text-xs font-semibold text-[#6B6BE8] dark:text-[#A5A5FF]">
                  {t(
                    'ERP léger pour professionnels',
                    'Lightweight ERP for professionals',
                  )}
                </p>

                <h1 className="mt-4 font-display text-[clamp(2.35rem,4.6vw,4rem)] font-bold leading-[1.06] tracking-tight text-[var(--kp-ink)]">
                  {t(
                    'Votre activité professionnelle, simplement organisée et maîtrisée.',
                    'Your professional business, simply organized and under control.',
                  )}
                </h1>

                <p className="mt-5 max-w-xl text-[15px] sm:text-[17px] leading-relaxed text-[var(--kp-ink-secondary)]">
                  {t(
                    'Remplacez la dispersion entre tableurs, modèles de devis et dossiers épars. Pilotez vos clients, propositions, missions, heures, factures, justificatifs, contrats et portail client dans un seul environnement moderne.',
                    'Replace scattered spreadsheets, quote templates and folders. Manage clients, proposals, missions, hours, invoices, receipts, contracts and your client portal in one modern workspace.',
                  )}
                </p>

                <div className="mt-9 flex flex-wrap items-center gap-3.5">
                  <button
                    type="button"
                    onClick={handleSignIn}
                    disabled={loading}
                    className="group inline-flex w-full sm:w-auto min-h-[54px] items-center justify-center gap-3.5 rounded-2xl bg-[#1A173B] dark:bg-[#6B6BE8] pl-3 pr-6 py-2.5 text-sm font-semibold text-white shadow-[0_14px_30px_-14px_rgba(26,23,59,0.55)] dark:shadow-[0_14px_30px_-14px_rgba(107,107,232,0.55)] transition-all duration-150 hover:bg-[#29245A] dark:hover:bg-[#7A7AF2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6B6BE8]/50 disabled:opacity-60"
                  >
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white shadow-sm">
                      <GoogleMark />
                    </span>
                    <span>
                      {loading
                        ? t('Connexion en cours…', 'Signing in…')
                        : t('Continuer avec Google', 'Continue with Google')}
                    </span>
                    <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
                  </button>

                  <a
                    href="#fonctionnalites"
                    className="inline-flex w-full sm:w-auto min-h-[54px] items-center justify-center rounded-2xl bg-[var(--kp-surface)] px-6 py-2.5 text-sm font-semibold text-[var(--kp-ink)] shadow-[var(--kp-shadow)] transition-colors hover:bg-[var(--kp-subtle)]"
                  >
                    {t('Découvrir la solution', 'Explore features')}
                  </a>
                </div>

                {error && (
                  <p className="mt-3 text-xs font-medium text-[var(--kp-coral-ink)]">{error}</p>
                )}

                <p className="mt-4 text-xs text-[var(--kp-ink-muted)]">
                  {t(
                    'Inscription sécurisée · Espace vierge et strictement isolé pour chaque utilisateur.',
                    'Secure sign-up · Clean, strictly isolated workspace for every user.',
                  )}
                </p>
              </div>

              {/* Interactive editorial pillar strip */}
              <div className="mt-12 lg:mt-16 pt-6 border-t border-[var(--kp-border)] grid gap-3 sm:grid-cols-3">
                {PILLARS.map((pillar) => {
                  const isActive = pillar.key === activePillar;
                  return (
                    <button
                      key={pillar.key}
                      type="button"
                      onClick={() => setActivePillar(pillar.key)}
                      className={`group text-left rounded-2xl px-4 py-3.5 transition-all duration-150 ${
                        isActive
                          ? 'bg-[var(--kp-surface)] shadow-[var(--kp-shadow)]'
                          : 'hover:bg-[var(--kp-subtle)]/70'
                      }`}
                    >
                      <div className="flex items-baseline gap-2">
                        <span
                          className={`font-mono text-[11px] font-semibold tabular-nums transition-colors ${
                            isActive
                              ? 'text-[#6B6BE8] dark:text-[#A5A5FF]'
                              : 'text-[var(--kp-ink-muted)]'
                          }`}
                        >
                          {pillar.index}.
                        </span>
                        <span
                          className={`font-display text-sm font-bold transition-colors ${
                            isActive ? 'text-[var(--kp-ink)]' : 'text-[var(--kp-ink-secondary)]'
                          }`}
                        >
                          {pillar.label[lang]}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[var(--kp-ink-muted)]">
                        {pillar.summary[lang]}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right Showcase Card */}
            <aside className="lg:col-span-5 flex">
              <div className="relative w-full min-h-[400px] sm:min-h-[460px] lg:min-h-[580px] overflow-hidden rounded-[32px] shadow-[var(--kp-shadow-float)]">
                <img
                  src={HERO_IMG}
                  alt={t(
                    'Bureau minimaliste de professionnel Manaja',
                    'Minimalist professional workspace desk',
                  )}
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#1A173B]/90 via-[#1A173B]/25 to-[#6B6BE8]/15" />

                <div className="relative z-10 flex h-full flex-col justify-end p-5 sm:p-7">
                  <div className="rounded-[24px] bg-white/95 dark:bg-[#1C1B33]/92 backdrop-blur-md p-6 shadow-[0_24px_48px_-16px_rgba(16,14,42,0.45)] transition-colors duration-200">
                    <p className="text-[11px] font-semibold text-[#6B6BE8] dark:text-[#A5A5FF]">
                      {currentPillar.index}. {currentPillar.label[lang]}
                    </p>
                    <h2 className="mt-1 font-display text-lg font-bold tracking-tight text-[var(--kp-ink)]">
                      {currentPillar.cardTitle[lang]}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--kp-ink-secondary)]">
                      {currentPillar.cardSubtitle[lang]}
                    </p>

                    <div className="mt-5 space-y-3.5">
                      {currentPillar.rows.map((row) => (
                        <div key={row.label.fr} className="space-y-1.5">
                          <div className="flex items-center justify-between gap-3 text-xs">
                            <span className="font-medium text-[var(--kp-ink)] truncate">
                              {row.label[lang]}
                            </span>
                            <span className="text-[11px] text-[var(--kp-ink-muted)] shrink-0">
                              {row.meta[lang]}
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--kp-subtle)]">
                            <div
                              className="h-full rounded-full bg-[#6B6BE8] transition-all duration-300"
                              style={{ width: `${row.pct}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </aside>
          </div>
        </section>

        {/* ===== 2. PROBLEM -> SOLUTION ===== */}
        <section className="mx-auto max-w-[1360px] px-6 py-16 sm:px-10 border-t border-[var(--kp-border)]">
          <div className="grid gap-10 lg:grid-cols-12 items-start">
            <div className="lg:col-span-5">
              <p className="text-xs font-semibold text-[#6B6BE8] dark:text-[#A5A5FF]">
                {t('Une approche unifiée', 'One unified workflow')}
              </p>
              <h2 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--kp-ink)]">
                {t(
                  'Moins d’outils dispersés, plus de temps pour vos clients.',
                  'Fewer scattered tools, more time for your clients.',
                )}
              </h2>
              <p className="mt-3 text-sm sm:text-[15px] leading-relaxed text-[var(--kp-ink-secondary)]">
                {t(
                  'Jongler entre plusieurs logiciels fragmente vos informations et ralentit votre pilotage. Manaja connecte chaque étape de votre activité pour une lecture immédiate.',
                  'Juggling separate apps fragments your data and slows down delivery. Manaja connects every step of your business for instant clarity.',
                )}
              </p>
            </div>

            <div className="lg:col-span-7 grid gap-5 sm:grid-cols-2">
              <div className="kp-card p-6">
                <div className="text-xs font-semibold text-[var(--kp-ink-muted)]">
                  {t('Gestion dispersée', 'Scattered setup')}
                </div>
                <ul className="mt-4 space-y-2.5 text-sm text-[var(--kp-ink-secondary)]">
                  <li>
                    {t(
                      'Fichiers clients éclatés entre e-mails et tableurs',
                      'Client records split across emails and spreadsheets',
                    )}
                  </li>
                  <li>
                    {t(
                      'Devis et factures créés manuellement sur différents modèles',
                      'Quotes and invoices drafted manually across templates',
                    )}
                  </li>
                  <li>
                    {t(
                      'Heures passées et dépenses difficiles à consolider',
                      'Tracked hours and expenses difficult to consolidate',
                    )}
                  </li>
                  <li>
                    {t(
                      'Manque de visibilité sur les impayés et échéances',
                      'Limited visibility on overdue invoices and deadlines',
                    )}
                  </li>
                </ul>
              </div>

              <div className="kp-card p-6 bg-[var(--kp-accent-soft)]">
                <div className="text-xs font-semibold text-[#6B6BE8] dark:text-[#A5A5FF]">
                  {t('Avec Manaja', 'With Manaja')}
                </div>
                <ul className="mt-4 space-y-2.5 text-sm text-[var(--kp-ink)]">
                  <li>
                    {t(
                      'Fiche client unique avec historique complet des échanges',
                      'Single client profile with complete interaction history',
                    )}
                  </li>
                  <li>
                    {t(
                      'Devis PDF convertibles en mission ou facture en un clic',
                      'PDF quotes convertible to missions or invoices in one click',
                    )}
                  </li>
                  <li>
                    {t(
                      'Suivi du temps, des livrables et de la marge par projet',
                      'Time tracking, deliverables and margin per project',
                    )}
                  </li>
                  <li>
                    {t(
                      'Tableau de bord synthétique et relances maîtrisées',
                      'Clear dashboard overview and structured follow-ups',
                    )}
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* ===== 2B. PRODUCT INTERFACE PREVIEW ===== */}
        <section className="mx-auto max-w-[1360px] px-6 py-16 sm:px-10 border-t border-[var(--kp-border)]">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold text-[#6B6BE8] dark:text-[#A5A5FF]">
                {t('Aperçu de l’interface', 'Interface preview')}
              </p>
              <h2 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--kp-ink)]">
                {t(
                  'Un tableau de bord clair, pensé pour l’action en mode clair ou sombre.',
                  'A clear dashboard built for action in light or dark mode.',
                )}
              </h2>
              <p className="mt-2.5 text-sm sm:text-[15px] leading-relaxed text-[var(--kp-ink-secondary)]">
                {t(
                  'Priorités du jour, devis en attente, suivi des impayés, calendrier, synthèse financière et Manaja IA réunis sur un seul écran.',
                  'Daily priorities, pending quotes, overdue tracking, calendar, financial overview and Manaja AI on one screen.',
                )}
              </p>
            </div>

            <div className="inline-flex items-center rounded-2xl border border-[var(--kp-border)] bg-[var(--kp-surface)] p-1 shadow-sm shrink-0">
              <button
                type="button"
                onClick={() => setPreviewThemeOverride('light')}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap ${
                  activePreviewTheme === 'light'
                    ? 'bg-[#6B6BE8] text-white shadow-sm'
                    : 'text-[var(--kp-ink-secondary)] hover:text-[var(--kp-ink)]'
                }`}
              >
                <Sun className="h-3.5 w-3.5" />
                <span>{t('Mode clair', 'Light mode')}</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewThemeOverride('dark')}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap ${
                  activePreviewTheme === 'dark'
                    ? 'bg-[#6B6BE8] text-white shadow-sm'
                    : 'text-[var(--kp-ink-secondary)] hover:text-[var(--kp-ink)]'
                }`}
              >
                <Moon className="h-3.5 w-3.5" />
                <span>{t('Mode sombre', 'Dark mode')}</span>
              </button>
            </div>
          </div>

          <div className="mt-8 overflow-hidden rounded-[28px] border border-[var(--kp-border)] bg-[var(--kp-surface)] p-2 sm:p-3 shadow-[var(--kp-shadow-float)]">
            <div className="overflow-hidden rounded-[20px] border border-[var(--kp-border)]/70 bg-[var(--kp-canvas)]">
              <img
                src={activePreviewTheme === 'dark' ? DASHBOARD_PREVIEW_DARK : DASHBOARD_PREVIEW_LIGHT}
                alt={
                  activePreviewTheme === 'dark'
                    ? t('Aperçu du tableau de bord Manaja en mode sombre', 'Manaja dashboard preview in dark mode')
                    : t('Aperçu du tableau de bord Manaja en mode clair', 'Manaja dashboard preview in light mode')
                }
                referrerPolicy="no-referrer"
                className="block w-full h-auto object-cover"
              />
            </div>
          </div>
        </section>

        {/* ===== 3. MODULES & FONCTIONNALITÉS ===== */}
        <section
          id="fonctionnalites"
          className="mx-auto max-w-[1360px] px-6 py-20 sm:px-10 scroll-mt-20"
        >
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-[#6B6BE8] dark:text-[#A5A5FF]">
              {t('18 modules interconnectés', '18 interconnected modules')}
            </p>
            <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[var(--kp-ink)]">
              {t(
                'Tout ce dont un professionnel a besoin au quotidien.',
                'Everything a professional needs every day.',
              )}
            </h2>
            <p className="mt-3 text-sm sm:text-base leading-relaxed text-[var(--kp-ink-secondary)]">
              {t(
                'Chaque module communique naturellement avec les autres : vos données ne sont saisies qu’une seule fois.',
                'Every module connects seamlessly with the rest — enter your information once and reuse it everywhere.',
              )}
            </p>
          </div>

          <div className="mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {FEATURE_CARDS.map((card) => {
              const Icon = card.icon;
              return (
                <article key={card.title.fr} className="kp-card p-6 flex flex-col">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--kp-accent-soft)] text-[#6B6BE8] dark:text-[#A5A5FF]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-5 font-display text-lg font-bold text-[var(--kp-ink)]">
                    {card.title[lang]}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--kp-ink-secondary)]">
                    {card.desc[lang]}
                  </p>
                </article>
              );
            })}
          </div>

          {/* Subtle Mid-Page Conversion Banner */}
          <div className="mt-12 rounded-[28px] bg-[#6B6BE8] px-7 py-8 sm:px-10 sm:py-10 text-white shadow-[0_18px_40px_-16px_rgba(107,107,232,0.5)] flex flex-wrap items-center justify-between gap-6">
            <div className="max-w-xl">
              <h3 className="font-display text-xl sm:text-2xl font-bold tracking-tight">
                {t(
                  'Professionnalisez votre gestion dès aujourd’hui.',
                  'Elevate how you run your business today.',
                )}
              </h3>
              <p className="mt-1.5 text-sm text-white/85">
                {t(
                  'Créez votre espace de travail privé avec votre compte Google et configurez vos premières prestations en quelques minutes.',
                  'Create your private workspace with Google and configure your first services in minutes.',
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={handleSignIn}
              disabled={loading}
              className="inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-2xl bg-[#1A173B] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#29245A] disabled:opacity-60 whitespace-nowrap"
            >
              <span>{loading ? t('Connexion…', 'Signing in…') : t('Créer mon espace', 'Create my workspace')}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </section>

        {/* ===== 4. HOW IT WORKS ===== */}
        <section
          id="parcours"
          className="mx-auto max-w-[1360px] px-6 py-20 sm:px-10 border-t border-[var(--kp-border)] scroll-mt-20"
        >
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-[#6B6BE8] dark:text-[#A5A5FF]">
              {t('Prise en main rapide', 'Fast onboarding')}
            </p>
            <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[var(--kp-ink)]">
              {t('Opérationnel en quatre étapes simples.', 'Up and running in four simple steps.')}
            </h2>
          </div>

          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step) => (
              <div key={step.num} className="pt-5 border-t border-[var(--kp-border-strong)]">
                <div className="font-mono text-xs font-semibold text-[#6B6BE8] dark:text-[#A5A5FF] tabular-nums">
                  {step.num}.
                </div>
                <h3 className="mt-2.5 font-display text-lg font-bold text-[var(--kp-ink)]">
                  {step.title[lang]}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[var(--kp-ink-secondary)]">
                  {step.desc[lang]}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* ===== 5. TARGET AUDIENCES ===== */}
        <section
          id="publics"
          className="mx-auto max-w-[1360px] px-6 py-20 sm:px-10 border-t border-[var(--kp-border)] scroll-mt-20"
        >
          <div className="grid gap-10 lg:grid-cols-12 items-start">
            <div className="lg:col-span-4">
              <p className="text-xs font-semibold text-[#6B6BE8] dark:text-[#A5A5FF]">
                {t('Pour qui ?', 'Who is it for?')}
              </p>
              <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-[var(--kp-ink)]">
                {t(
                  'Conçu pour les professionnels exigeants et les petites structures.',
                  'Built for demanding professionals and lean teams.',
                )}
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[var(--kp-ink-secondary)]">
                {t(
                  'Que vous travailliez seul ou que vous dirigiez un cabinet en développement, Manaja s’adapte à votre organisation.',
                  'Whether you work solo or lead a growing practice, Manaja adapts to your workflow.',
                )}
              </p>
            </div>

            <div className="lg:col-span-8 grid gap-x-8 gap-y-8 sm:grid-cols-2">
              {AUDIENCES.map((aud) => (
                <div key={aud.title.fr} className="space-y-2">
                  <h3 className="font-display text-base font-bold text-[var(--kp-ink)]">
                    {aud.title[lang]}
                  </h3>
                  <p className="text-sm leading-relaxed text-[var(--kp-ink-secondary)]">
                    {aud.items[lang]}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Quiet trust row */}
          <div className="mt-14 grid gap-6 sm:grid-cols-3 pt-8 border-t border-[var(--kp-border)] text-sm">
            <div className="flex items-start gap-3">
              <ShieldCheck className="h-5 w-5 text-[#6B6BE8] shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-[var(--kp-ink)]">
                  {t('Espaces strictement isolés', 'Strictly isolated workspaces')}
                </div>
                <p className="mt-0.5 text-xs text-[var(--kp-ink-muted)]">
                  {t(
                    'Confidentialité totale entre comptes et authentification sécurisée Google.',
                    'Full confidentiality across accounts with secure Google authentication.',
                  )}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Layers className="h-5 w-5 text-[#6B6BE8] shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-[var(--kp-ink)]">
                  {t('Modulaire & évolutif', 'Modular & scalable')}
                </div>
                <p className="mt-0.5 text-xs text-[var(--kp-ink-muted)]">
                  {t(
                    'Passez du solo à une petite équipe avec collaborateurs sans migrer vos données.',
                    'Grow from solo to a small team with collaborators without migrating data.',
                  )}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <BarChart3 className="h-5 w-5 text-[#6B6BE8] shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-[var(--kp-ink)]">
                  {t('Pilotage clair', 'Clear visibility')}
                </div>
                <p className="mt-0.5 text-xs text-[var(--kp-ink-muted)]">
                  {t(
                    'Suivez chiffre d’affaires, encaissements, impayés, temps et marges en un coup d’œil.',
                    'Monitor revenue, collected payments, overdue balances, time and margin at a glance.',
                  )}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ===== 6. PLANS OVERVIEW ===== */}
        <section
          id="formules"
          className="mx-auto max-w-[1360px] px-6 py-20 sm:px-10 border-t border-[var(--kp-border)] scroll-mt-20"
        >
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-[#6B6BE8] dark:text-[#A5A5FF]">
              {t('Formules évolutives', 'Flexible plans')}
            </p>
            <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[var(--kp-ink)]">
              {t(
                'Une formule adaptée à chaque étape de croissance.',
                'A plan built for every stage of your growth.',
              )}
            </h2>
            <p className="mt-3 text-sm sm:text-base text-[var(--kp-ink-secondary)]">
              {t(
                'Activation mensuelle ou annuelle selon vos besoins, avec export complet de vos données à tout moment.',
                'Monthly or annual activation to fit your needs, with full data export anytime.',
              )}
            </p>
          </div>

          <div className="mt-12 grid gap-6 lg:grid-cols-3 items-stretch">
            {PLANS.map((plan) => (
              <div
                key={plan.key}
                className={`kp-card p-7 flex flex-col justify-between ${
                  plan.featured ? 'ring-2 ring-[#6B6BE8]' : ''
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-xl font-bold text-[var(--kp-ink)]">
                      {plan.name}
                    </h3>
                    {plan.featured && (
                      <span className="text-xs font-semibold text-[#6B6BE8] dark:text-[#A5A5FF]">
                        {t('Recommandée', 'Recommended')}
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-sm text-[var(--kp-ink-secondary)]">
                    {plan.tagline[lang]}
                  </p>

                  <ul className="mt-6 space-y-3 border-t border-[var(--kp-border)] pt-6 text-sm text-[var(--kp-ink-secondary)]">
                    {plan.features[lang].map((feat) => (
                      <li key={feat} className="flex items-start gap-2.5">
                        <span className="mt-2 h-1.5 w-1.5 rounded-full bg-[#6B6BE8] shrink-0" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={handleSignIn}
                  disabled={loading}
                  className={`mt-8 inline-flex w-full min-h-[46px] items-center justify-center gap-2 rounded-2xl px-5 py-2.5 text-sm font-semibold transition-colors disabled:opacity-60 ${
                    plan.featured
                      ? 'bg-[#6B6BE8] text-white hover:bg-[#5858D6]'
                      : 'bg-[var(--kp-subtle)] text-[var(--kp-ink)] hover:bg-[var(--kp-border)]'
                  }`}
                >
                  <span>{t(`Démarrer avec ${plan.name}`, `Start with ${plan.name}`)}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* ===== 7. FAQ ACCORDION ===== */}
        <section
          id="faq"
          className="mx-auto max-w-[1360px] px-6 py-20 sm:px-10 border-t border-[var(--kp-border)] scroll-mt-20"
        >
          <div className="grid gap-10 lg:grid-cols-12 items-start">
            <div className="lg:col-span-4">
              <p className="text-xs font-semibold text-[#6B6BE8] dark:text-[#A5A5FF]">
                {t('Questions fréquentes', 'Frequently asked questions')}
              </p>
              <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-[var(--kp-ink)]">
                {t(
                  'Tout ce qu’il faut savoir avant de commencer.',
                  'Everything you need to know before getting started.',
                )}
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[var(--kp-ink-secondary)]">
                {t(
                  'Des réponses claires sur la confidentialité, la facturation, les fonctionnalités et l’activation de votre espace.',
                  'Clear answers on privacy, invoicing, features and workspace activation.',
                )}
              </p>
            </div>

            <div className="lg:col-span-8 kp-card divide-y divide-[var(--kp-border)] overflow-hidden">
              {FAQS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q.fr}>
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      aria-expanded={isOpen}
                      className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left transition-colors hover:bg-[var(--kp-subtle)]/50"
                    >
                      <span className="font-display text-[15px] font-bold text-[var(--kp-ink)]">
                        {item.q[lang]}
                      </span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-[var(--kp-ink-muted)] transition-transform duration-200 ${
                          isOpen ? 'rotate-180 text-[#6B6BE8]' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="px-6 pb-5 text-sm leading-relaxed text-[var(--kp-ink-secondary)]">
                        {item.a[lang]}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* ===== 8. FINAL CONVERSION CTA ===== */}
        <section className="mx-auto max-w-[1360px] px-6 pb-20 pt-4 sm:px-10">
          <div className="rounded-[32px] bg-[#1A173B] dark:bg-[#232240] px-8 py-14 sm:px-14 sm:py-16 text-center text-white shadow-[var(--kp-shadow-float)]">
            <h2 className="mx-auto max-w-2xl font-display text-3xl sm:text-4xl font-bold tracking-tight">
              {t(
                'Reprenez le contrôle de votre activité professionnelle.',
                'Take back control of your professional business.',
              )}
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-sm sm:text-base leading-relaxed text-white/75">
              {t(
                'Rejoignez Manaja et rassemblez vos clients, devis, missions, factures et documents dans un espace clair et sécurisé.',
                'Join Manaja and bring clients, quotes, missions, invoices and documents together in one clear, secure workspace.',
              )}
            </p>
            <div className="mt-8 flex flex-col items-center gap-3">
              <button
                type="button"
                onClick={handleSignIn}
                disabled={loading}
                className="group inline-flex min-h-[54px] items-center justify-center gap-3.5 rounded-2xl bg-[#6B6BE8] pl-3 pr-7 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#7A7AF2] disabled:opacity-60"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white shadow-sm">
                  <GoogleMark />
                </span>
                <span>
                  {loading
                    ? t('Connexion en cours…', 'Signing in…')
                    : t('S’inscrire avec Google', 'Sign up with Google')}
                </span>
                <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
              </button>
              {error && <p className="text-xs text-[#F599A1]">{error}</p>}
            </div>
          </div>
        </section>
      </main>

      {/* ===== 9. FOOTER ===== */}
      <footer className="border-t border-[var(--kp-border)] bg-[var(--kp-surface)]/60">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-6 px-6 py-8 sm:px-10 text-xs text-[var(--kp-ink-muted)]">
          <div className="flex items-center gap-3">
            <img
              src="/favicon.ico"
              alt="Manaja"
              className="h-7 w-7 rounded-lg object-cover"
            />
            <div>
              <div className="font-display text-sm font-bold text-[var(--kp-ink)]">
                Manaja by Kyrosoft
              </div>
              <div>
                {t(
                  'Votre activité professionnelle, simplement organisée et maîtrisée.',
                  'Your professional business, simply organized and under control.',
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 font-medium text-[var(--kp-ink-secondary)]">
            <a href="#fonctionnalites" className="hover:text-[var(--kp-ink)] transition-colors">
              {t('Fonctionnalités', 'Features')}
            </a>
            <a href="#parcours" className="hover:text-[var(--kp-ink)] transition-colors">
              {t('Parcours', 'Steps')}
            </a>
            <a href="#publics" className="hover:text-[var(--kp-ink)] transition-colors">
              {t('Pour qui', 'Who it’s for')}
            </a>
            <a href="#formules" className="hover:text-[var(--kp-ink)] transition-colors">
              {t('Formules', 'Plans')}
            </a>
            <a href="#faq" className="hover:text-[var(--kp-ink)] transition-colors">
              FAQ
            </a>
          </div>

          <div>© {new Date().getFullYear()} Kyrosoft · Manaja by Kyrosoft</div>
        </div>
      </footer>
    </div>
  );
}
