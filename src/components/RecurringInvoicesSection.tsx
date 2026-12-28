import { useMemo, useState } from 'react';
import {
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type {
  LineItem,
  RecurringInvoice,
  RecurringInvoiceFrequency,
  WorkspaceSnapshot,
} from '../types/app.ts';
import { formatCurrency, formatDate, todayIso } from '../lib/format.ts';
import { useI18n } from '../lib/i18n.tsx';
import { api } from '../lib/api.ts';
import { btnPrimary, btnSecondary, Field, inputCls, Modal } from './ui/Modal.tsx';

function getFreqLabel(freq: RecurringInvoiceFrequency, t: (fr: string, en: string) => string): string {
  if (freq === 'annual') return t('Annuelle', 'Annual');
  if (freq === 'quarterly') return t('Trimestrielle', 'Quarterly');
  return t('Mensuelle', 'Monthly');
}

function normalizeToMonthlyCents(totalCents: number, freq: RecurringInvoiceFrequency): number {
  if (freq === 'annual') return Math.round(totalCents / 12);
  if (freq === 'quarterly') return Math.round(totalCents / 3);
  return totalCents;
}

export function RecurringInvoicesSection({
  data,
  onRefresh,
  onDraftsGenerated,
}: {
  data: WorkspaceSnapshot;
  onRefresh: () => Promise<void>;
  onDraftsGenerated: (count: number) => void;
}) {
  const { t } = useI18n();
  const schedules = data.recurringInvoices ?? [];
  const currency = data.workspace.currency;
  const today = todayIso();

  const clientById = useMemo(
    () => new Map(data.clients.map((c) => [c.id, c])),
    [data.clients],
  );
  const missionById = useMemo(
    () => new Map(data.missions.map((m) => [m.id, m])),
    [data.missions],
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<RecurringInvoice | null>(null);
  const [saving, setSaving] = useState(false);
  const [generatingId, setGeneratingId] = useState<number | null>(null);
  const [generatingDue, setGeneratingDue] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const defaultTerms = () =>
    data.workspace.defaultInvoiceTerms?.trim() ||
    t('Règlement par virement bancaire à 30 jours.', 'Payment by bank transfer within 30 days.');

  const makeEmptyForm = () => ({
    clientId: data.clients[0]?.id ?? 0,
    missionId: 0,
    title: '',
    frequency: 'monthly' as RecurringInvoiceFrequency,
    startDate: todayIso(),
    nextRunDate: todayIso(),
    endDate: '',
    paymentTermsDays: '30',
    isActive: true,
    discountPercent: '0',
    taxRate: String(data.workspace.taxRate),
    terms: defaultTerms(),
    notes: '',
    items: [
      {
        id: crypto.randomUUID(),
        description:
          data.services[0]?.name ??
          t('Forfait maintenance & accompagnement', 'Maintenance & support retainer'),
        quantity: 1,
        unitPriceCents: data.services[0]?.unitPriceCents ?? 15000000,
        billingUnit: data.services[0]?.billingUnit ?? 'mois',
        serviceId: data.services[0]?.id ?? null,
      },
    ] as LineItem[],
  });

  const [form, setForm] = useState(makeEmptyForm);

  const liveTotals = useMemo(() => {
    const raw = form.items.reduce(
      (s, it) => s + Math.round((Number(it.quantity) || 0) * (Number(it.unitPriceCents) || 0)),
      0,
    );
    const sub = Math.round(raw * (1 - (Number(form.discountPercent) || 0) / 100));
    const tax = Math.round(sub * ((Number(form.taxRate) || 0) / 100));
    return { sub, tax, total: sub + tax };
  }, [form.items, form.discountPercent, form.taxRate]);

  const stats = useMemo(() => {
    const active = schedules.filter((s) => s.isActive);
    const due = active.filter((s) => s.nextRunDate <= today);
    const mrrCents = active.reduce(
      (sum, s) => sum + normalizeToMonthlyCents(s.totalCents, s.frequency),
      0,
    );
    return { activeCount: active.length, dueCount: due.length, mrrCents };
  }, [schedules, today]);

  const openCreate = () => {
    setEditing(null);
    setErrorMsg('');
    setForm(makeEmptyForm());
    setModalOpen(true);
  };

  const openEdit = (sched: RecurringInvoice) => {
    setEditing(sched);
    setErrorMsg('');
    setForm({
      clientId: sched.clientId,
      missionId: sched.missionId ?? 0,
      title: sched.title,
      frequency: sched.frequency,
      startDate: sched.startDate,
      nextRunDate: sched.nextRunDate,
      endDate: sched.endDate ?? '',
      paymentTermsDays: String(sched.paymentTermsDays),
      isActive: sched.isActive,
      discountPercent: String(sched.discountPercent),
      taxRate: String(sched.taxRate),
      terms: sched.terms || defaultTerms(),
      notes: sched.notes ?? '',
      items:
        sched.items.length > 0
          ? sched.items.map((it) => ({ ...it }))
          : makeEmptyForm().items,
    });
    setModalOpen(true);
  };

  const addServiceLine = (serviceId: number) => {
    const svc = data.services.find((s) => s.id === serviceId);
    if (!svc) return;
    setForm((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          id: crypto.randomUUID(),
          description: svc.name,
          quantity: 1,
          unitPriceCents: svc.unitPriceCents,
          billingUnit: svc.billingUnit,
          serviceId: svc.id,
        },
      ],
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const validItems = form.items.filter((it) => it.description.trim());
    if (!form.clientId || !form.title.trim() || validItems.length === 0) {
      setErrorMsg(
        t(
          'Veuillez renseigner un client, un intitulé et au moins une ligne de prestation.',
          'Please enter a client, a title, and at least one line item.',
        ),
      );
      return;
    }

    setSaving(true);
    try {
      const payload = {
        clientId: Number(form.clientId),
        missionId: form.missionId ? Number(form.missionId) : null,
        title: form.title.trim(),
        frequency: form.frequency,
        startDate: form.startDate,
        nextRunDate: editing ? form.nextRunDate : form.startDate,
        endDate: form.endDate.trim(),
        paymentTermsDays: Math.min(180, Math.max(0, Math.round(Number(form.paymentTermsDays) || 0))),
        isActive: form.isActive,
        discountPercent: Math.min(100, Math.max(0, Number(form.discountPercent) || 0)),
        taxRate: Math.min(50, Math.max(0, Number(form.taxRate) || 0)),
        terms: form.terms,
        notes: form.notes,
        items: validItems,
      };
      if (editing) {
        await api.patch(`/api/recurring-invoices/${editing.id}`, payload);
      } else {
        await api.post('/api/recurring-invoices', payload);
      }
      setModalOpen(false);
      await onRefresh();
      setFeedback(
        editing
          ? t('Facture récurrente mise à jour.', 'Recurring invoice updated.')
          : t('Facture récurrente programmée.', 'Recurring invoice scheduled.'),
      );
      setTimeout(() => setFeedback(''), 3500);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : t('Impossible d’enregistrer la récurrence.', 'Unable to save schedule.'),
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (sched: RecurringInvoice) => {
    setErrorMsg('');
    try {
      await api.patch(`/api/recurring-invoices/${sched.id}`, { isActive: !sched.isActive });
      await onRefresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : t('Impossible de modifier le statut.', 'Unable to update status.'),
      );
    }
  };

  const handleGenerateOne = async (sched: RecurringInvoice) => {
    setGeneratingId(sched.id);
    setErrorMsg('');
    try {
      const res = await api.post<{ invoice: { reference: string } }>(
        `/api/recurring-invoices/${sched.id}/generate`,
      );
      await onRefresh();
      setFeedback(
        t(
          `Brouillon ${res.invoice.reference} créé et prêt à valider.`,
          `Draft ${res.invoice.reference} created and ready to review.`,
        ),
      );
      onDraftsGenerated(1);
      setTimeout(() => setFeedback(''), 5000);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : t('Impossible de générer le brouillon.', 'Unable to generate draft.'),
      );
    } finally {
      setGeneratingId(null);
    }
  };

  const handleGenerateDue = async () => {
    setGeneratingDue(true);
    setErrorMsg('');
    try {
      const res = await api.post<{ createdCount: number }>(
        '/api/recurring-invoices/generate-due',
      );
      await onRefresh();
      if (res.createdCount > 0) {
        setFeedback(
          res.createdCount === 1
            ? t(
                '1 facture brouillon générée et prête à valider.',
                '1 draft invoice generated and ready to review.',
              )
            : t(
                `${res.createdCount} factures brouillons générées et prêtes à valider.`,
                `${res.createdCount} draft invoices generated and ready to review.`,
              ),
        );
        onDraftsGenerated(res.createdCount);
      } else {
        setFeedback(
          t('Aucune échéance à générer pour le moment.', 'No due invoices to generate right now.'),
        );
      }
      setTimeout(() => setFeedback(''), 5000);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : t('Impossible de générer les brouillons dus.', 'Unable to generate due drafts.'),
      );
    } finally {
      setGeneratingDue(false);
    }
  };

  const handleDelete = async (sched: RecurringInvoice) => {
    setErrorMsg('');
    try {
      await api.del(`/api/recurring-invoices/${sched.id}`);
      await onRefresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : t('Impossible de supprimer la récurrence.', 'Unable to delete schedule.'),
      );
    }
  };

  return (
    <div className="space-y-5">
      {feedback && (
        <div className="rounded-xl border border-[var(--kp-teal)]/30 bg-[var(--kp-teal-soft)] px-4 py-2.5 text-xs font-medium text-[var(--kp-teal-ink)]">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-[var(--kp-coral)]/30 bg-[var(--kp-coral-soft)] px-4 py-2.5 text-xs font-medium text-[var(--kp-coral-ink)]">
          {errorMsg}
        </div>
      )}

      {/* Summary & Primary Actions */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-5">
          <div className="text-xs font-medium text-[var(--kp-ink-muted)]">
            {t('Abonnements actifs', 'Active schedules')}
          </div>
          <div className="mt-1 font-display text-2xl font-bold tabular-nums text-[var(--kp-ink)]">
            {stats.activeCount}
          </div>
        </div>
        <div className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-5">
          <div className="text-xs font-medium text-[var(--kp-ink-muted)]">
            {t('Revenu récurrent mensuel estimé', 'Estimated monthly recurring revenue')}
          </div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-[#6B6BE8] dark:text-[#A5A5FF]">
            {formatCurrency(stats.mrrCents, currency)}
          </div>
        </div>
        <div className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-5">
          <div className="text-xs font-medium text-[var(--kp-ink-muted)]">
            {t('Échéances prêtes à générer', 'Due schedules ready')}
          </div>
          <div
            className={`mt-1 font-display text-2xl font-bold tabular-nums ${
              stats.dueCount > 0 ? 'text-[var(--kp-teal-ink)]' : 'text-[var(--kp-ink)]'
            }`}
          >
            {stats.dueCount}
          </div>
        </div>
      </div>

      {/* Table card */}
      <div className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--kp-border)] px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-[var(--kp-ink)]">
              {t('Factures récurrentes (abonnements clients)', 'Recurring invoices (client retainers)')}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--kp-ink-muted)]">
              {t(
                'Chaque échéance crée un brouillon prêt à vérifier avant validation.',
                'Each due cycle creates a draft invoice ready for review before issuing.',
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {stats.dueCount > 0 && (
              <button
                type="button"
                onClick={handleGenerateDue}
                disabled={generatingDue}
                className={btnSecondary}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${generatingDue ? 'animate-spin' : ''}`} />
                {t(
                  `Générer les ${stats.dueCount} brouillons dus`,
                  `Generate ${stats.dueCount} due draft(s)`,
                )}
              </button>
            )}
            <button
              type="button"
              onClick={openCreate}
              disabled={data.clients.length === 0}
              className={btnPrimary}
            >
              <Plus className="h-4 w-4" />
              {t('Programmer', 'Schedule')}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          {schedules.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-medium text-[var(--kp-ink)]">
                {t('Aucune facture récurrente programmée.', 'No recurring invoices scheduled yet.')}
              </p>
              <p className="mt-1 text-xs text-[var(--kp-ink-muted)]">
                {t(
                  'Programmez vos contrats de maintenance, accompagnements mensuels ou forfaits annuels.',
                  'Schedule maintenance contracts, monthly retainers, or annual service packages.',
                )}
              </p>
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--kp-border)] text-left text-xs font-medium text-[var(--kp-ink-muted)]">
                  <th className="px-5 py-3">{t('Client / Abonnement', 'Client / Retainer')}</th>
                  <th className="px-3 py-3">{t('Fréquence', 'Frequency')}</th>
                  <th className="px-3 py-3">{t('Prochaine échéance', 'Next draft date')}</th>
                  <th className="px-3 py-3">{t('Statut', 'Status')}</th>
                  <th className="px-3 py-3 text-right">{t('Montant TTC', 'Total')}</th>
                  <th className="px-5 py-3 text-right">{t('Actions', 'Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--kp-border)]">
                {schedules.map((sched) => {
                  const isDue = sched.isActive && sched.nextRunDate <= today;
                  const missionName = sched.missionId
                    ? missionById.get(sched.missionId)?.title
                    : null;
                  return (
                    <tr key={sched.id} className="hover:bg-[var(--kp-canvas)]/70">
                      <td className="px-5 py-3">
                        <div className="text-sm font-medium text-[var(--kp-ink)]">
                          {sched.title}
                        </div>
                        <div className="text-xs text-[var(--kp-ink-muted)]">
                          {clientById.get(sched.clientId)?.companyName ?? t('Client', 'Client')}
                          {missionName ? ` · ${missionName}` : ''}
                          {sched.generatedCount > 0
                            ? ` · ${sched.generatedCount} ${t('générée(s)', 'generated')}`
                            : ''}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-xs text-[var(--kp-ink-secondary)]">
                        <div>{getFreqLabel(sched.frequency, t)}</div>
                        <div className="text-[11px] text-[var(--kp-ink-muted)]">
                          {t(`Échéance +${sched.paymentTermsDays} j`, `Due +${sched.paymentTermsDays}d`)}
                        </div>
                      </td>
                      <td className="px-3 py-3 font-mono text-xs tabular-nums">
                        <div
                          className={
                            isDue
                              ? 'font-semibold text-[var(--kp-teal-ink)]'
                              : 'text-[var(--kp-ink-secondary)]'
                          }
                        >
                          {formatDate(sched.nextRunDate)}
                        </div>
                        {isDue && (
                          <div className="font-sans text-[11px] font-medium text-[var(--kp-teal-ink)]">
                            {t('À générer', 'Ready now')}
                          </div>
                        )}
                        {sched.endDate && (
                          <div className="font-sans text-[10px] text-[var(--kp-ink-muted)]">
                            {t('Fin', 'Ends')} : {formatDate(sched.endDate)}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-xs font-medium">
                        <span
                          className={
                            sched.isActive
                              ? 'text-[var(--kp-teal-ink)]'
                              : 'text-[var(--kp-ink-muted)]'
                          }
                        >
                          {sched.isActive ? t('Active', 'Active') : t('En pause', 'Paused')}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs font-semibold tabular-nums text-[var(--kp-ink)]">
                        {formatCurrency(sched.totalCents, currency)}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-2.5 text-xs">
                          <button
                            type="button"
                            onClick={() => handleGenerateOne(sched)}
                            disabled={generatingId === sched.id}
                            className="inline-flex items-center gap-1 font-medium text-[#6B6BE8] dark:text-[#A5A5FF] hover:underline disabled:opacity-50"
                            title={t('Générer un brouillon maintenant', 'Generate draft now')}
                          >
                            <RefreshCw
                              className={`h-3.5 w-3.5 ${generatingId === sched.id ? 'animate-spin' : ''}`}
                            />
                            {t('Brouillon', 'Draft')}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleActive(sched)}
                            title={sched.isActive ? t('Mettre en pause', 'Pause') : t('Reprendre', 'Resume')}
                            className="text-[var(--kp-ink-muted)] hover:text-[var(--kp-ink)]"
                          >
                            {sched.isActive ? (
                              <Pause className="h-3.5 w-3.5" />
                            ) : (
                              <Play className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(sched)}
                            title={t('Modifier', 'Edit')}
                            className="text-[var(--kp-ink-muted)] hover:text-[var(--kp-ink)]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(sched)}
                            title={t('Supprimer', 'Delete')}
                            className="text-[var(--kp-ink-muted)] hover:text-[var(--kp-coral-ink)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Create / Edit Recurring Schedule Modal */}
      <Modal
        open={modalOpen}
        title={
          editing
            ? t('Modifier la facture récurrente', 'Edit recurring invoice')
            : t('Programmer une facture récurrente', 'Schedule recurring invoice')
        }
        onClose={() => setModalOpen(false)}
        size="lg"
      >
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('Client', 'Client')}>
                <select
                  required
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
              <Field label={t('Mission associée (optionnel)', 'Linked mission (optional)')}>
                <select
                  value={form.missionId}
                  onChange={(e) => setForm({ ...form, missionId: Number(e.target.value) })}
                  className={inputCls}
                >
                  <option value={0}>{t('Aucune', 'None')}</option>
                  {data.missions.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.title}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            <Field label={t('Intitulé de l’abonnement / forfait', 'Retainer / package title')}>
              <input
                required
                type="text"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder={t(
                  'Ex. : Maintenance site web & support',
                  'E.g. Website maintenance & support',
                )}
                className={inputCls}
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-4">
              <Field label={t('Fréquence', 'Frequency')}>
                <select
                  value={form.frequency}
                  onChange={(e) =>
                    setForm({ ...form, frequency: e.target.value as RecurringInvoiceFrequency })
                  }
                  className={inputCls}
                >
                  <option value="monthly">{t('Mensuelle', 'Monthly')}</option>
                  <option value="quarterly">{t('Trimestrielle', 'Quarterly')}</option>
                  <option value="annual">{t('Annuelle', 'Annual')}</option>
                </select>
              </Field>
              <Field
                label={
                  editing
                    ? t('Prochaine échéance', 'Next draft date')
                    : t('Première échéance', 'First draft date')
                }
              >
                <input
                  required
                  type="date"
                  value={editing ? form.nextRunDate : form.startDate}
                  onChange={(e) =>
                    editing
                      ? setForm({ ...form, nextRunDate: e.target.value })
                      : setForm({ ...form, startDate: e.target.value, nextRunDate: e.target.value })
                  }
                  className={`${inputCls} font-mono`}
                />
              </Field>
              <Field label={t('Date de fin (optionnel)', 'End date (optional)')}>
                <input
                  type="date"
                  value={form.endDate}
                  onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                  className={`${inputCls} font-mono`}
                />
              </Field>
              <Field label={t('Délai paiement (jours)', 'Payment terms (days)')}>
                <input
                  type="number"
                  min={0}
                  max={180}
                  value={form.paymentTermsDays}
                  onChange={(e) => setForm({ ...form, paymentTermsDays: e.target.value })}
                  className={`${inputCls} font-mono`}
                />
              </Field>
            </div>

            {/* Line items */}
            <div className="space-y-2 border-t border-[var(--kp-border)] pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--kp-ink)]">
                  {t('Lignes de facturation', 'Invoice line items')}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {data.services.length > 0 && (
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        const id = Number(e.target.value);
                        if (id) addServiceLine(id);
                        e.target.value = '';
                      }}
                      className="rounded-xl border border-[var(--kp-border)] bg-[var(--kp-canvas)] px-2.5 py-1.5 text-xs text-[var(--kp-ink)]"
                    >
                      <option value="">{t('+ Depuis le catalogue…', '+ From catalog…')}</option>
                      {data.services.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({formatCurrency(s.unitPriceCents, currency)})
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        items: [
                          ...prev.items,
                          {
                            id: crypto.randomUUID(),
                            description: '',
                            quantity: 1,
                            unitPriceCents: 10000000,
                            billingUnit: 'mois',
                          },
                        ],
                      }))
                    }
                    className={btnSecondary}
                  >
                    <Plus className="h-3.5 w-3.5" /> {t('Ligne', 'Line')}
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {form.items.map((item, idx) => (
                  <div key={item.id} className="grid gap-2 sm:grid-cols-12 items-center">
                    <input
                      type="text"
                      required
                      placeholder={t('Description de la prestation', 'Service description')}
                      value={item.description}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          items: prev.items.map((it, i) =>
                            i === idx ? { ...it, description: e.target.value } : it,
                          ),
                        }))
                      }
                      className={`${inputCls} sm:col-span-5`}
                    />
                    <input
                      type="number"
                      min={0.1}
                      step="0.1"
                      value={item.quantity}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          items: prev.items.map((it, i) =>
                            i === idx ? { ...it, quantity: Number(e.target.value) || 0 } : it,
                          ),
                        }))
                      }
                      className={`${inputCls} font-mono sm:col-span-2`}
                    />
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={(item.unitPriceCents / 100).toFixed(2)}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          items: prev.items.map((it, i) =>
                            i === idx
                              ? { ...it, unitPriceCents: Math.round((Number(e.target.value) || 0) * 100) }
                              : it,
                          ),
                        }))
                      }
                      className={`${inputCls} font-mono sm:col-span-2`}
                    />
                    <select
                      value={item.billingUnit}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          items: prev.items.map((it, i) =>
                            i === idx ? { ...it, billingUnit: e.target.value } : it,
                          ),
                        }))
                      }
                      className={`${inputCls} sm:col-span-2`}
                    >
                      <option value="mois">{t('Mois', 'Month')}</option>
                      <option value="forfait">{t('Forfait', 'Flat')}</option>
                      <option value="jour">{t('Jour', 'Day')}</option>
                      <option value="heure">{t('Heure', 'Hour')}</option>
                      <option value="unite">{t('Unité', 'Unit')}</option>
                    </select>
                    <button
                      type="button"
                      disabled={form.items.length === 1}
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          items: prev.items.filter((_, i) => i !== idx),
                        }))
                      }
                      className="justify-self-end text-[var(--kp-ink-muted)] hover:text-[var(--kp-coral-ink)] disabled:opacity-30 sm:col-span-1"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3 border-t border-[var(--kp-border)] pt-4">
              <Field label={t('Remise (%)', 'Discount (%)')}>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.1"
                  value={form.discountPercent}
                  onChange={(e) => setForm({ ...form, discountPercent: e.target.value })}
                  className={`${inputCls} font-mono`}
                />
              </Field>
              <Field label={t('TVA (%)', 'Tax (%)')}>
                <input
                  type="number"
                  min={0}
                  max={50}
                  step="0.01"
                  value={form.taxRate}
                  onChange={(e) => setForm({ ...form, taxRate: e.target.value })}
                  className={`${inputCls} font-mono`}
                />
              </Field>
              <div className="rounded-2xl bg-[var(--kp-canvas)] px-4 py-2.5 text-right text-xs">
                <div className="text-[var(--kp-ink-muted)]">
                  {t('Total HT', 'Subtotal')} :{' '}
                  <span className="font-mono tabular-nums">{formatCurrency(liveTotals.sub, currency)}</span>
                </div>
                <div className="mt-1 text-sm font-bold text-[var(--kp-ink)] font-mono tabular-nums">
                  {formatCurrency(liveTotals.total, currency)}
                </div>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('Conditions de règlement', 'Payment terms')}>
                <textarea
                  rows={2}
                  value={form.terms}
                  onChange={(e) => setForm({ ...form, terms: e.target.value })}
                  className={inputCls}
                />
              </Field>
              <Field label={t('Notes internes (optionnel)', 'Notes (optional)')}>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className={inputCls}
                />
              </Field>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-[var(--kp-ink-secondary)]">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                className="rounded border-[var(--kp-border)]"
              />
              {t(
                'Programmation active (génère automatiquement des brouillons à chaque échéance)',
                'Schedule active (automatically creates drafts on each due date)',
              )}
            </label>

            <div className="flex justify-end gap-2 border-t border-[var(--kp-border)] pt-4">
              <button type="button" onClick={() => setModalOpen(false)} className={btnSecondary}>
                {t('Annuler', 'Cancel')}
              </button>
              <button type="submit" disabled={saving} className={btnPrimary}>
                {saving
                  ? t('Enregistrement…', 'Saving…')
                  : editing
                    ? t('Mettre à jour', 'Save changes')
                    : t('Programmer', 'Schedule')}
              </button>
            </div>
          </form>
      </Modal>
    </div>
  );
}
