import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { Collaborator, WorkspaceSnapshot } from '../types/app.ts';
import { formatCurrencyCompact } from '../lib/format.ts';
import { api } from '../lib/api.ts';
import { translateStatus, useI18n } from '../lib/i18n.tsx';
import { btnPrimary, btnSecondary, Field, inputCls, Modal } from './ui/Modal.tsx';

const ACCESS_LABEL_I18N: Record<string, { fr: string; en: string }> = {
  missions_taches: { fr: 'Missions & tâches', en: 'Missions & tasks' },
  lecture_seule: { fr: 'Lecture seule', en: 'Read-only' },
  operationnel_complet: { fr: 'Opérationnel complet', en: 'Full operations' },
};

const ROLE_LABEL_I18N: Record<string, { fr: string; en: string }> = {
  collaborateur: { fr: 'Collaborateur', en: 'Collaborator' },
  sous_traitant: { fr: 'Sous-traitant', en: 'Subcontractor' },
  partenaire: { fr: 'Partenaire', en: 'Partner' },
};

export function CollaboratorsView({
  data,
  onRefresh,
}: {
  data: WorkspaceSnapshot;
  onRefresh: () => Promise<void>;
}) {
  const { lang, t } = useI18n();
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    fullName: '',
    role: 'sous_traitant' as Collaborator['role'],
    specialty: '',
    email: '',
    phone: '',
    dailyRateEur: '250000',
    accessLevel: 'missions_taches' as Collaborator['accessLevel'],
    notes: '',
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.fullName.trim()) return;
    await api.post('/api/collaborators', {
      fullName: form.fullName.trim(),
      role: form.role,
      specialty: form.specialty.trim(),
      email: form.email.trim(),
      phone: form.phone.trim(),
      dailyRateCents: Math.max(0, Math.round((Number(form.dailyRateEur) || 0) * 100)),
      accessLevel: form.accessLevel,
      notes: form.notes.trim(),
    });
    setModalOpen(false);
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--kp-ink)]">
            {t('Collaborateurs & sous-traitants', 'Collaborators & subcontractors')}
          </h1>
          <p className="mt-1 text-sm text-[var(--kp-ink-muted)]">
            {t(
              'Structurez vos partenaires ponctuels, leurs tarifs journaliers et leurs niveaux d’accès.',
              'Manage your partners, daily rates and access levels.',
            )}
          </p>
        </div>
        <button type="button" onClick={() => setModalOpen(true)} className={btnPrimary}>
          <Plus className="h-4 w-4" />
          {t('Ajouter un collaborateur', 'Add collaborator')}
        </button>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {data.collaborators.map((c) => {
          const assignedTasks = data.tasks.filter((task) => task.assigneeId === c.id).length;
          return (
            <div key={c.id} className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {c.avatarUrl ? (
                      <img
                        src={c.avatarUrl}
                        alt={c.fullName}
                        referrerPolicy="no-referrer"
                        className="h-11 w-11 rounded-full object-cover border border-[var(--kp-border)]"
                      />
                    ) : (
                      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--kp-subtle)] text-xs font-semibold text-[#6B6BE8] dark:text-[#A5A5FF]">
                        {c.fullName
                          .split(' ')
                          .map((n) => n[0])
                          .join('')
                          .slice(0, 2)
                          .toUpperCase()}
                      </div>
                    )}
                    <div>
                      <div className="font-semibold text-[var(--kp-ink)] text-sm">{c.fullName}</div>
                      <div className="text-xs text-[var(--kp-ink-muted)]">
                        {translateStatus(ROLE_LABEL_I18N, c.role, lang)}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.del(`/api/collaborators/${c.id}`);
                      await onRefresh();
                    }}
                    aria-label={t('Supprimer', 'Delete')}
                    className="text-slate-300 hover:text-[var(--kp-coral-ink)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="mt-4 space-y-1 text-xs text-[var(--kp-ink-secondary)]">
                  <div className="font-medium text-[var(--kp-ink)]">
                    {c.specialty || t('Prestation externe', 'External service')}
                  </div>
                  <div>{c.email}</div>
                  <div>{c.phone}</div>
                </div>
              </div>

              <div className="mt-5 border-t border-[var(--kp-border)] pt-3 flex items-center justify-between text-xs">
                <div>
                  <span className="font-mono font-semibold text-[var(--kp-ink)] tabular-nums">
                    {formatCurrencyCompact(c.dailyRateCents, data.workspace.currency)}
                  </span>
                  <span className="text-[var(--kp-ink-muted)]"> / {t('jour', 'day')}</span>
                </div>
                <span className="text-[var(--kp-ink-muted)]">
                  {translateStatus(ACCESS_LABEL_I18N, c.accessLevel, lang)} · {assignedTasks}{' '}
                  {lang === 'en'
                    ? assignedTasks > 1 ? 'tasks' : 'task'
                    : assignedTasks > 1 ? 'tâches' : 'tâche'}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={t('Nouveau collaborateur', 'New collaborator')}>
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('Nom complet', 'Full name')}>
              <input
                required
                type="text"
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label={t('Rôle', 'Role')}>
              <select
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value as Collaborator['role'] })}
                className={inputCls}
              >
                <option value="collaborateur">{t('Collaborateur', 'Collaborator')}</option>
                <option value="sous_traitant">{t('Sous-traitant', 'Subcontractor')}</option>
                <option value="partenaire">{t('Partenaire', 'Partner')}</option>
              </select>
            </Field>
            <Field label={t('Spécialité', 'Specialty')}>
              <input
                type="text"
                value={form.specialty}
                onChange={(e) => setForm({ ...form, specialty: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label={`${t('TJM', 'Daily rate')} (${data.workspace.currency})`}>
              <input
                type="number"
                value={form.dailyRateEur}
                onChange={(e) => setForm({ ...form, dailyRateEur: e.target.value })}
                className={`${inputCls} font-mono`}
              />
            </Field>
            <Field label={t('E-mail', 'Email')}>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label={t('Téléphone', 'Phone')}>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className={inputCls}
              />
            </Field>
          </div>
          <Field label={t('Niveau d’accès', 'Access level')}>
            <select
              value={form.accessLevel}
              onChange={(e) =>
                setForm({ ...form, accessLevel: e.target.value as Collaborator['accessLevel'] })
              }
              className={inputCls}
            >
              <option value="missions_taches">{t('Missions & tâches', 'Missions & tasks')}</option>
              <option value="lecture_seule">{t('Lecture seule', 'Read-only')}</option>
              <option value="operationnel_complet">{t('Opérationnel complet', 'Full operations')}</option>
            </select>
          </Field>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondary}>
              {t('Annuler', 'Cancel')}
            </button>
            <button type="submit" className={btnPrimary}>
              {t('Ajouter', 'Add')}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
