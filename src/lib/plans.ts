import type { ModuleKey, SubscriptionPlan } from '../types/app.ts';

export const PLAN_RANK: Record<SubscriptionPlan, number> = {
  starter: 1,
  professional: 2,
  business: 3,
};

export const PLAN_LABELS: Record<SubscriptionPlan, string> = {
  starter: 'Starter',
  professional: 'Professional',
  business: 'Business',
};

export const PLAN_SHORT_LABELS: Record<SubscriptionPlan, string> = {
  starter: 'Starter',
  professional: 'Pro',
  business: 'Business',
};

export const MODULE_REQUIRED_PLAN: Record<Exclude<ModuleKey, 'admin'>, SubscriptionPlan> = {
  // Starter — cœur opérationnel professionnel
  dashboard: 'starter',
  crm: 'starter',
  services: 'starter',
  quotes: 'starter',
  missions: 'starter',
  tasks: 'starter',
  calendar: 'starter',
  invoices: 'starter',
  settings: 'starter',
  // Professional — rentabilité, finances, juridique et IA
  time: 'professional',
  expenses: 'professional',
  finances: 'professional',
  contracts: 'professional',
  documents: 'professional',
  assistant: 'professional',
  // Business — équipe, portail client et pilotage avancé
  collaborators: 'business',
  portal: 'business',
  reports: 'business',
};

export const PLAN_DETAILS: Record<
  SubscriptionPlan,
  { title: string; desc: string; features: string; perks: string[] }
> = {
  starter: {
    title: 'Starter',
    desc: 'Pour structurer le lancement de votre activité.',
    features: 'Clients & prospects, services, devis, missions, tâches, calendrier et factures.',
    perks: [
      'CRM, fiches clients et prospects',
      'Catalogue de services et devis PDF',
      'Missions, tâches et calendrier',
      'Facturation, acomptes, avoirs et paiements',
    ],
  },
  professional: {
    title: 'Professional',
    desc: 'Pour les professionnels avec une activité régulière.',
    features: 'Tout Starter + suivi du temps, dépenses, finances, contrats, documents et Manaja IA.',
    perks: [
      'Suivi du temps et rentabilité horaire',
      'Gestion des dépenses et tableau financier',
      'Contrats et coffre-fort documentaire',
      'Assistant intelligent Manaja IA intégré',
    ],
  },
  business: {
    title: 'Business',
    desc: 'Pour évoluer vers un cabinet ou une petite agence.',
    features: 'Tout Professional + collaborateurs, portail client dédié et rapports complets.',
    perks: [
      'Gestion des collaborateurs, sous-traitants et rôles',
      'Portail client dédié avec validation des devis',
      'Messagerie client et partage sécurisé de livrables',
      'Rapports complets de performance et de rentabilité',
    ],
  },
};

export function normalizePlan(raw: string | null | undefined): SubscriptionPlan {
  if (raw === 'professional' || raw === 'business' || raw === 'starter') {
    return raw;
  }
  return 'starter';
}

export function hasPlanAccess(
  currentPlan: string | null | undefined,
  requiredPlan: SubscriptionPlan,
  isSuperAdmin = false,
): boolean {
  if (isSuperAdmin) return true;
  const plan = normalizePlan(currentPlan);
  return PLAN_RANK[plan] >= PLAN_RANK[requiredPlan];
}

export function getRequiredPlanForModule(mod: ModuleKey): SubscriptionPlan | null {
  if (mod === 'admin') return null;
  return MODULE_REQUIRED_PLAN[mod] ?? 'starter';
}

export function canAccessModule(
  mod: ModuleKey,
  currentPlan: string | null | undefined,
  isSuperAdmin = false,
): boolean {
  if (mod === 'admin') return isSuperAdmin;
  if (isSuperAdmin) return true;
  return hasPlanAccess(currentPlan, MODULE_REQUIRED_PLAN[mod], false);
}
