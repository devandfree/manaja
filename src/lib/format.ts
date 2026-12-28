type FormatLang = 'fr' | 'en';

let activeFormatLang: FormatLang = 'fr';

export function setActiveFormatLang(lang: FormatLang): void {
  activeFormatLang = lang === 'en' ? 'en' : 'fr';
}

export function getActiveFormatLang(): FormatLang {
  return activeFormatLang;
}

export function getActiveLocale(): string {
  return activeFormatLang === 'en' ? 'en-US' : 'fr-FR';
}

export function currencySymbol(currency = 'XAF'): string {
  switch ((currency || 'XAF').toUpperCase()) {
    case 'XAF':
    case 'XOF':
      return 'FCFA';
    case 'EUR':
      return '€';
    case 'USD':
      return '$';
    case 'GBP':
      return '£';
    default:
      return currency.toUpperCase();
  }
}

export function formatAmountNumber(amount: number, currency = 'XAF'): string {
  const code = (currency || 'XAF').toUpperCase();
  const isCfa = code === 'XAF' || code === 'XOF';
  const formatted = new Intl.NumberFormat(getActiveLocale(), {
    minimumFractionDigits: 0,
    maximumFractionDigits: isCfa ? 0 : 2,
  }).format(amount);
  return `${formatted} ${currencySymbol(code)}`;
}

export function formatCurrency(cents: number, currency = 'XAF'): string {
  const code = (currency || 'XAF').toUpperCase();
  const amount = (cents || 0) / 100;
  if (code === 'XAF' || code === 'XOF') {
    const formatted = new Intl.NumberFormat(getActiveLocale(), {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(Math.round(amount));
    return `${formatted} FCFA`;
  }
  return new Intl.NumberFormat(getActiveLocale(), {
    style: 'currency',
    currency: code,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatCurrencyCompact(cents: number, currency = 'XAF'): string {
  const code = (currency || 'XAF').toUpperCase();
  const amount = (cents || 0) / 100;
  if (code === 'XAF' || code === 'XOF') {
    const formatted = new Intl.NumberFormat(getActiveLocale(), {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(Math.round(amount));
    return `${formatted} FCFA`;
  }
  return new Intl.NumberFormat(getActiveLocale(), {
    style: 'currency',
    currency: code,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDate(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr.length === 10 ? `${dateStr}T00:00:00` : dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return new Intl.DateTimeFormat(getActiveLocale(), {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export function formatDuration(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')}`;
}

export const PIPELINE_STAGES: { key: string; label: string }[] = [
  { key: 'nouveau', label: 'Nouveau prospect' },
  { key: 'premier_contact', label: 'Premier contact' },
  { key: 'besoin_identifie', label: 'Besoin identifié' },
  { key: 'proposition', label: 'Proposition' },
  { key: 'devis_envoye', label: 'Devis envoyé' },
  { key: 'negociation', label: 'Négociation' },
  { key: 'gagne', label: 'Gagné' },
  { key: 'perdu', label: 'Perdu' },
];

export const PIPELINE_LABEL: Record<string, string> = Object.fromEntries(
  PIPELINE_STAGES.map((s) => [s.key, s.label]),
);

export const QUOTE_STATUS_LABEL: Record<string, string> = {
  brouillon: 'Brouillon',
  envoye: 'Envoyé',
  en_attente: 'En attente',
  accepte: 'Accepté',
  refuse: 'Refusé',
  expire: 'Expiré',
};

export const INVOICE_STATUS_LABEL: Record<string, string> = {
  brouillon: 'Brouillon',
  emise: 'Émise',
  envoyee: 'Envoyée',
  partiellement_payee: 'Partiellement payée',
  payee: 'Payée',
  en_retard: 'En retard',
  annulee: 'Annulée',
};

export const MISSION_STATUS_LABEL: Record<string, string> = {
  a_planifier: 'À planifier',
  en_attente: 'En attente',
  en_cours: 'En cours',
  en_revision: 'En révision',
  en_pause: 'En pause',
  terminee: 'Terminée',
  annulee: 'Annulée',
};

export const TASK_STATUS_LABEL: Record<string, string> = {
  a_faire: 'À faire',
  en_cours: 'En cours',
  en_revision: 'En révision',
  terminee: 'Terminée',
};

export const PRIORITY_LABEL: Record<string, string> = {
  faible: 'Faible',
  normale: 'Normale',
  elevee: 'Élevée',
  urgente: 'Urgente',
};

export const CONTRACT_STATUS_LABEL: Record<string, string> = {
  brouillon: 'Brouillon',
  actif: 'Actif',
  a_renouveler: 'À renouveler',
  expire: 'Expiré',
  archive: 'Archivé',
};

export const BILLING_UNIT_LABEL: Record<string, string> = {
  heure: 'heure',
  jour: 'jour',
  forfait: 'forfait',
  mois: 'mois',
  unite: 'unité',
};

export const EXPENSE_CATEGORIES = [
  'Transport',
  'Communication',
  'Hébergement',
  'Logiciels et abonnements',
  'Matériel informatique',
  'Sous-traitance',
  'Fournitures',
  'Frais administratifs',
];

export const DOC_CATEGORIES = [
  'Contrats',
  'Devis',
  'Factures',
  'Rapports',
  'Livrables',
  'Cahiers des charges',
  'Documents administratifs',
  'Justificatifs de dépenses',
];

export const semanticTextColor = (status: string): string => {
  if (['payee', 'accepte', 'gagne', 'terminee', 'actif', 'active'].includes(status)) {
    return 'text-[var(--kp-teal-ink)]';
  }
  if (['en_retard', 'refuse', 'perdu', 'urgente', 'expire', 'annulee'].includes(status)) {
    return 'text-[var(--kp-coral-ink)]';
  }
  if (['en_attente', 'en_revision', 'partiellement_payee', 'a_renouveler', 'elevee', 'en_pause'].includes(status)) {
    return 'text-amber-700 dark:text-amber-300';
  }
  if (['en_cours', 'envoye', 'envoyee', 'emise', 'negociation', 'devis_envoye'].includes(status)) {
    return 'text-[#6B6BE8] dark:text-[#A5A5FF]';
  }
  return 'text-[var(--kp-ink-secondary)]';
};

export const todayIso = () => new Date().toISOString().slice(0, 10);

export const offsetIso = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};
