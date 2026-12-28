import { ArrowLeft, Check, Lock, Settings } from 'lucide-react';
import type { ModuleKey, SubscriptionPlan } from '../types/app.ts';
import { normalizePlan, PLAN_LABELS } from '../lib/plans.ts';
import { PLAN_DETAILS_I18N, useI18n } from '../lib/i18n.tsx';

interface PlanUpgradeGateProps {
  moduleKey: ModuleKey;
  moduleLabel: string;
  currentPlan: string;
  requiredPlan: SubscriptionPlan;
  onNavigate: (mod: ModuleKey) => void;
}

export function PlanUpgradeGate({
  moduleLabel,
  currentPlan,
  requiredPlan,
  onNavigate,
}: PlanUpgradeGateProps) {
  const { lang, t } = useI18n();
  const safeCurrent = normalizePlan(currentPlan);
  const details = PLAN_DETAILS_I18N[requiredPlan];

  return (
    <div className="flex min-h-[60vh] items-center justify-center py-6">
      <div className="kp-card w-full max-w-xl p-8 sm:p-10">
        <div className="flex items-start gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--kp-accent-soft)] text-[#6B6BE8] dark:text-[#A5A5FF]">
            <Lock className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#6B6BE8] dark:text-[#A5A5FF]">
              {t(
                `Formule ${PLAN_LABELS[requiredPlan]} requise`,
                `${PLAN_LABELS[requiredPlan]} plan required`,
              )}
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[var(--kp-ink)]">
              {t(
                `${moduleLabel} n’est pas inclus dans votre offre actuelle`,
                `${moduleLabel} is not included in your current plan`,
              )}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[var(--kp-ink-secondary)]">
              {t('Votre espace est actuellement sur la formule ', 'Your workspace is currently on the ')}
              <strong className="font-semibold text-[var(--kp-ink)]">
                {PLAN_LABELS[safeCurrent]}
              </strong>
              {t('. Ce module est activé dès la formule ', ' plan. This module unlocks with the ')}
              <strong className="font-semibold text-[var(--kp-ink)]">
                {PLAN_LABELS[requiredPlan]}
              </strong>
              {t('.', ' plan.')}
            </p>
          </div>
        </div>

        <div className="mt-7 rounded-2xl bg-[var(--kp-subtle)] p-5">
          <div className="text-xs font-semibold text-[var(--kp-ink)]">
            {t(
              `Ce que débloque la formule ${details.title}`,
              `What the ${details.title} plan unlocks`,
            )}
          </div>
          <p className="mt-1 text-xs text-[var(--kp-ink-muted)]">{details.desc[lang]}</p>
          <ul className="mt-4 space-y-2.5 text-sm text-[var(--kp-ink-secondary)]">
            {details.perks[lang].map((perk) => (
              <li key={perk} className="flex items-start gap-2.5">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#6B6BE8] dark:text-[#A5A5FF]" />
                <span>{perk}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="mt-5 text-xs leading-relaxed text-[var(--kp-ink-muted)]">
          {t(
            'Contactez l’administrateur de la plateforme pour faire évoluer votre abonnement. Vos données existantes restent conservées et accessibles à l’export JSON.',
            'Contact the platform administrator to upgrade your subscription. Your existing data remains preserved and accessible via JSON export.',
          )}
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="inline-flex items-center gap-2 rounded-xl bg-[#1A173B] dark:bg-[#6B6BE8] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#2B265C] dark:hover:bg-[#7A7AF2]"
          >
            <Settings className="h-3.5 w-3.5" />
            <span>{t('Voir ma formule', 'View my plan')}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--kp-border)] bg-[var(--kp-canvas)] px-5 py-2.5 text-xs font-semibold text-[var(--kp-ink-secondary)] transition-colors hover:bg-[var(--kp-subtle)] hover:text-[var(--kp-ink)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{t('Retour au tableau de bord', 'Back to dashboard')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
