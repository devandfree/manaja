import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useI18n } from '../../lib/i18n.tsx';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: 'md' | 'lg' | 'xl';
  children: ReactNode;
}

export function Modal({ open, onClose, title, subtitle, size = 'md', children }: ModalProps) {
  const { t } = useI18n();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const widthClass =
    size === 'xl' ? 'max-w-4xl' : size === 'lg' ? 'max-w-2xl' : 'max-w-lg';

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#1A173B]/40 dark:bg-black/60 p-4 pt-12 pb-12 backdrop-blur-[3px] no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${widthClass} rounded-[26px] border border-[var(--kp-border)] bg-[var(--kp-surface)] text-[var(--kp-ink)] shadow-[var(--kp-shadow-float)] transition-transform duration-150`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[var(--kp-border)] px-6 py-5">
          <div className="min-w-0">
            <h2 id="modal-title" className="font-display text-base font-bold text-[var(--kp-ink)]">
              {title}
            </h2>
            {subtitle && <p className="mt-0.5 text-xs text-[var(--kp-ink-muted)]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Fermer', 'Close')}
            className="rounded-xl p-1.5 text-[var(--kp-ink-muted)] transition-colors hover:bg-[var(--kp-subtle)] hover:text-[var(--kp-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-[var(--kp-ink-secondary)]">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-[var(--kp-ink-muted)]">{hint}</span>}
    </label>
  );
}

export const inputCls =
  'w-full rounded-xl border border-[var(--kp-border)] bg-[var(--kp-input)] px-3.5 py-2 text-sm text-[var(--kp-ink)] placeholder:text-[var(--kp-ink-muted)] transition-colors focus:border-[#6B6BE8] focus:outline-none focus:ring-2 focus:ring-[#6B6BE8]/20';

export const btnPrimary =
  'inline-flex items-center justify-center gap-2 rounded-xl bg-[#1A173B] dark:bg-[#6B6BE8] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#2A265C] dark:hover:bg-[#7A7AF2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6B6BE8]/40 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0';

export const btnAccent =
  'inline-flex items-center justify-center gap-2 rounded-xl bg-[#6B6BE8] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#5858D6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6B6BE8]/40 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0';

export const btnSecondary =
  'inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--kp-border)] bg-[var(--kp-surface)] px-3.5 py-2 text-sm font-medium text-[var(--kp-ink-secondary)] transition-colors hover:bg-[var(--kp-subtle)] hover:text-[var(--kp-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6B6BE8]/25 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0';

export const btnDanger =
  'inline-flex items-center justify-center gap-2 rounded-xl bg-[#B33B46] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#962E38] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B33B46]/40 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0';
