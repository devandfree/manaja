import { useMemo, useState } from 'react';
import { Plus, Trash2, Wand2 } from 'lucide-react';
import type { DeliverableItem, Mission, WorkspaceSnapshot } from '../types/app.ts';
import {
  formatCurrencyCompact,
  formatDate,
  offsetIso,
  semanticTextColor,
  todayIso,
} from '../lib/format.ts';
import { MISSION_STATUS_I18N, translateStatus, useI18n } from '../lib/i18n.tsx';
import { api } from '../lib/api.ts';
import { btnPrimary, btnSecondary, Field, inputCls, Modal } from './ui/Modal.tsx';

export function MissionsView({
  data,
  onRefresh,
}: {
  data: WorkspaceSnapshot;
  onRefresh: () => Promise<void>;
}) {
  const { lang, t } = useI18n();
  const [statusFilter, setStatusFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [selected, setSelected] = useState<Mission | null>(null);
  const [newDelivLabel, setNewDelivLabel] = useState('');
  const [generatingFor, setGeneratingFor] = useState<number | null>(null);
  const [aiFeedback, setAiFeedback] = useState('');
  const [form, setForm] = useState({
    clientId: data.clients[0]?.id ?? 0,
    title: '',
    objectives: '',
    scope: '',
    status: 'a_planifier' as Mission['status'],
    startDate: todayIso(),
    endDate: offsetIso(30),
    budgetEur: '2500000',
    costEur: '0',
    notes: '',
  });

  const clientById = useMemo(
    () => new Map(data.clients.map((c) => [c.id, c.companyName])),
    [data.clients],
  );
  const currency = data.workspace.currency;

  const filtered = data.missions.filter(
    (m) => statusFilter === 'all' || m.status === statusFilter,
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.clientId || !form.title.trim()) return;
    await api.post('/api/missions', {
      clientId: Number(form.clientId),
      title: form.title.trim(),
      objectives: form.objectives.trim(),
      scope: form.scope.trim(),
      status: form.status,
      progress: 0,
      startDate: form.startDate,
      endDate: form.endDate,
      budgetCents: Math.max(0, Math.round((Number(form.budgetEur) || 0) * 100)),
      costCents: Math.max(0, Math.round((Number(form.costEur) || 0) * 100)),
      deliverables: [],
      notes: form.notes.trim(),
    });
    setModalOpen(false);
    await onRefresh();
  };

  const updateMission = async (id: number, patch: Partial<Mission>) => {
    const res = await api.patch<{ mission: Mission }>(`/api/missions/${id}`, patch);
    if (selected?.id === id) setSelected(res.mission);
    await onRefresh();
  };

  const toggleDeliverable = async (m: Mission, delivId: string) => {
    const next: DeliverableItem[] = m.deliverables.map((d) =>
      d.id === delivId ? { ...d, completed: !d.completed } : d,
    );
    await updateMission(m.id, { deliverables: next });
  };

  const addDeliverable = async (m: Mission) => {
    if (!newDelivLabel.trim()) return;
    const next: DeliverableItem[] = [
      ...m.deliverables,
      { id: crypto.randomUUID(), label: newDelivLabel.trim(), completed: false, sharedWithClient: true },
    ];
    setNewDelivLabel('');
    await updateMission(m.id, { deliverables: next });
  };

  const generateAiTasks = async (m: Mission) => {
    setGeneratingFor(m.id);
    setAiFeedback('');
    try {
      const res = await api.post<{ tasks: unknown[] }>('/api/ai/generate-tasks', { missionId: m.id });
      setAiFeedback(
        lang === 'en'
          ? `${res.tasks.length} operational tasks were added to the Tasks module for "${m.title}".`
          : `${res.tasks.length} tâches opérationnelles ont été ajoutées dans le module Tâches pour « ${m.title} ».`,
      );
      await onRefresh();
    } catch (err: unknown) {
      setAiFeedback(err instanceof Error ? err.message : t('Erreur lors de la génération IA.', 'Error generating AI tasks.'));
    } finally {
      setGeneratingFor(null);
    }
  };

  const handleDelete = async (m: Mission) => {
    await api.del(`/api/missions/${m.id}`);
    setSelected(null);
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--kp-ink)]">
            {t('Missions & Projets', 'Missions & Projects')}
          </h1>
          <p className="mt-1 text-sm text-[var(--kp-ink-muted)]">
            {t(
              'Suivez l’avancement opérationnel, les livrables clients et la marge par mission.',
              'Track operational progress, client deliverables and margin per mission.',
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setForm({
              clientId: data.clients[0]?.id ?? 0,
              title: '',
              objectives: '',
              scope: '',
              status: 'a_planifier',
              startDate: todayIso(),
              endDate: offsetIso(30),
              budgetEur: '5000',
              costEur: '0',
              notes: '',
            });
            setModalOpen(true);
          }}
          className={btnPrimary}
        >
          <Plus className="h-4 w-4" />
          {t('Nouvelle mission', 'New mission')}
        </button>
      </div>

      {aiFeedback && (
        <div className="rounded-md border border-[#6B6BE8]/30 bg-[var(--kp-subtle)] px-4 py-2.5 text-xs font-medium text-[#6B6BE8] dark:text-[#A5A5FF]">
          {aiFeedback}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1 rounded-xl bg-[var(--kp-subtle)] p-0.5 text-xs w-fit">
        {[
          ['all', t('Toutes', 'All')],
          ['a_planifier', t('À planifier', 'To schedule')],
          ['en_cours', t('En cours', 'In progress')],
          ['en_revision', t('En révision', 'In review')],
          ['terminee', t('Terminées', 'Completed')],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setStatusFilter(key)}
            className={`rounded px-3 py-1.5 font-medium transition-colors ${statusFilter === key ? 'bg-[var(--kp-surface)] text-[var(--kp-ink)] shadow-xs' : 'text-[var(--kp-ink-secondary)] hover:text-[var(--kp-ink)]'}`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {filtered.map((m) => {
          const margin = m.budgetCents - m.costCents;
          const loggedMinutes = data.timeEntries
            .filter((t) => t.missionId === m.id)
            .reduce((s, t) => s + t.durationMinutes, 0);
          return (
            <div
              key={m.id}
              className="flex flex-col justify-between rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-5"
            >
              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--kp-ink-muted)]">{clientById.get(m.clientId) ?? t('Client', 'Client')}</span>
                  <span className={`font-medium ${semanticTextColor(m.status)}`}>
                    {translateStatus(MISSION_STATUS_I18N, m.status, lang)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSelected(m)}
                  className="mt-2 text-left font-display text-base font-semibold text-[var(--kp-ink)] hover:text-[#6B6BE8] dark:text-[#A5A5FF]"
                >
                  {m.title}
                </button>
                <p className="mt-1.5 line-clamp-2 text-xs text-[var(--kp-ink-secondary)]">{m.objectives}</p>

                <div className="mt-4">
                  <div className="flex justify-between text-xs text-[var(--kp-ink-muted)]">
                    <span>{t('Avancement', 'Progress')}</span>
                    <span className="font-mono font-medium text-[var(--kp-ink)] tabular-nums">
                      {m.progress} %
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full rounded bg-[var(--kp-subtle)]">
                    <div
                      className="h-1.5 rounded bg-[#6B6BE8] transition-all"
                      style={{ width: `${m.progress}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="mt-5 border-t border-[var(--kp-border)] pt-3 text-xs">
                <div className="flex items-center justify-between text-[var(--kp-ink-secondary)]">
                  <span>{t('Budget', 'Budget')} : {formatCurrencyCompact(m.budgetCents, currency)}</span>
                  <span className="font-mono text-[var(--kp-teal-ink)] tabular-nums">
                    {t('Marge', 'Margin')} {formatCurrencyCompact(margin, currency)}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between text-[var(--kp-ink-muted)]">
                  <span>{t('Échéance', 'Due')} {formatDate(m.endDate)}</span>
                  <span className="font-mono tabular-nums">
                    {(loggedMinutes / 60).toFixed(1)} h {t('suivies', 'logged')}
                  </span>
                </div>
                <div className="mt-3 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setSelected(m)}
                    className="font-medium text-[#6B6BE8] dark:text-[#A5A5FF] hover:underline"
                  >
                    {t('Ouvrir les livrables', 'Open deliverables')}
                  </button>
                  <button
                    type="button"
                    onClick={() => generateAiTasks(m)}
                    disabled={generatingFor === m.id}
                    className="inline-flex items-center gap-1 text-[var(--kp-ink-secondary)] hover:text-[#6B6BE8] dark:text-[#A5A5FF] disabled:opacity-50"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    {generatingFor === m.id ? t('Génération…', 'Generating…') : t('Plan IA', 'AI plan')}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Mission Detail Modal */}
      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected?.title ?? ''}
        subtitle={
          selected
            ? `${clientById.get(selected.clientId) ?? t('Client', 'Client')} · ${t('Du', 'From')} ${formatDate(selected.startDate)} ${t('au', 'to')} ${formatDate(selected.endDate)}`
            : ''
        }
        size="lg"
      >
        {selected && (
          <div className="space-y-5 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 text-xs">
                <span className="text-[var(--kp-ink-muted)]">{t('Statut', 'Status')} :</span>
                <select
                  value={selected.status}
                  onChange={(e) =>
                    updateMission(selected.id, { status: e.target.value as Mission['status'] })
                  }
                  className="rounded border border-[var(--kp-border)] px-2.5 py-1 text-xs font-medium"
                >
                  {Object.keys(MISSION_STATUS_I18N).map((k) => (
                    <option key={k} value={k}>
                      {translateStatus(MISSION_STATUS_I18N, k, lang)}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => generateAiTasks(selected)}
                disabled={generatingFor === selected.id}
                className={btnSecondary}
              >
                <Wand2 className="h-3.5 w-3.5" />
                {generatingFor === selected.id ? t('Génération IA…', 'Generating AI tasks…') : t('Générer des tâches (IA)', 'Generate tasks (AI)')}
              </button>
            </div>

            {selected.scope && (
              <div className="rounded-xl border border-[var(--kp-border)] bg-[var(--kp-subtle)] p-3 text-xs text-[var(--kp-ink-secondary)] whitespace-pre-line">
                {selected.scope}
              </div>
            )}

            <div>
              <h3 className="text-xs font-semibold text-[var(--kp-ink)] mb-2">
                {t('Livrables', 'Deliverables')} ({selected.deliverables.filter((d) => d.completed).length}/{selected.deliverables.length})
              </h3>
              <div className="space-y-2">
                {selected.deliverables.map((d) => (
                  <label
                    key={d.id}
                    className="flex items-center justify-between gap-3 rounded-md border border-[var(--kp-border)] px-3 py-2 text-xs cursor-pointer hover:bg-[var(--kp-canvas)]"
                  >
                    <span className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={d.completed}
                        onChange={() => toggleDeliverable(selected, d.id)}
                        className="rounded border-[var(--kp-border-strong)] text-[#6B6BE8] dark:text-[#A5A5FF]"
                      />
                      <span className={d.completed ? 'line-through text-[var(--kp-ink-muted)]' : 'text-[var(--kp-ink)]'}>
                        {d.label}
                      </span>
                    </span>
                    <span className="text-[11px] text-[var(--kp-ink-muted)]">
                      {d.sharedWithClient ? t('Visible portail', 'Shared on portal') : t('Interne', 'Internal')}
                    </span>
                  </label>
                ))}
              </div>
              <div className="mt-3 flex gap-2">
                <input
                  type="text"
                  value={newDelivLabel}
                  onChange={(e) => setNewDelivLabel(e.target.value)}
                  placeholder={t('Ajouter un livrable…', 'Add a deliverable…')}
                  className={inputCls}
                />
                <button
                  type="button"
                  onClick={() => addDeliverable(selected)}
                  className={btnSecondary}
                >
                  {t('Ajouter', 'Add')}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-[var(--kp-border)] pt-4">
              <button
                type="button"
                onClick={() => handleDelete(selected)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--kp-coral-ink)] hover:underline"
              >
                <Trash2 className="h-3.5 w-3.5" /> {t('Supprimer la mission', 'Delete mission')}
              </button>
              <button type="button" onClick={() => setSelected(null)} className={btnPrimary}>
                {t('Fermer', 'Close')}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Create Mission Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={t('Nouvelle mission', 'New mission')} size="lg">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('Client', 'Client')}>
              <select
                value={form.clientId}
                onChange={(e) => setForm({ ...form, clientId: Number(e.target.value) })}
                className={inputCls}
              >
                {data.clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.companyName}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('Titre de la mission', 'Mission title')}>
              <input
                required
                type="text"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label={t('Date de début', 'Start date')}>
              <input
                type="date"
                value={form.startDate}
                onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label={t('Date de fin', 'End date')}>
              <input
                type="date"
                value={form.endDate}
                onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label={`${t('Budget HT', 'Budget excl. tax')} (${currency})`}>
              <input
                type="number"
                value={form.budgetEur}
                onChange={(e) => setForm({ ...form, budgetEur: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label={`${t('Coûts prévus', 'Estimated cost')} (${currency})`}>
              <input
                type="number"
                value={form.costEur}
                onChange={(e) => setForm({ ...form, costEur: e.target.value })}
                className={inputCls}
              />
            </Field>
          </div>
          <Field label={t('Objectifs', 'Objectives')}>
            <textarea
              rows={2}
              value={form.objectives}
              onChange={(e) => setForm({ ...form, objectives: e.target.value })}
              className={inputCls}
            />
          </Field>
          <Field label={t('Périmètre', 'Scope')}>
            <textarea
              rows={2}
              value={form.scope}
              onChange={(e) => setForm({ ...form, scope: e.target.value })}
              className={inputCls}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondary}>
              {t('Annuler', 'Cancel')}
            </button>
            <button type="submit" className={btnPrimary}>
              {t('Créer la mission', 'Create mission')}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
