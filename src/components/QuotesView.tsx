import { useMemo, useState } from 'react';
import { Briefcase, Eye, Plus, Receipt, Trash2 } from 'lucide-react';
import type { LineItem, Quote, WorkspaceSnapshot } from '../types/app.ts';
import {
  formatCurrency,
  formatDate,
  offsetIso,
  semanticTextColor,
  todayIso,
} from '../lib/format.ts';
import { QUOTE_STATUS_I18N, translateStatus, useI18n } from '../lib/i18n.tsx';
import { api } from '../lib/api.ts';
import { btnPrimary, btnSecondary, Field, inputCls, Modal } from './ui/Modal.tsx';
import { DocumentPreview } from './ui/DocumentPreview.tsx';

export function QuotesView({
  data,
  onRefresh,
}: {
  data: WorkspaceSnapshot;
  onRefresh: () => Promise<void>;
}) {
  const { lang, t } = useI18n();
  const [statusFilter, setStatusFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [previewQuote, setPreviewQuote] = useState<Quote | null>(null);
  const [feedback, setFeedback] = useState('');
  const [form, setForm] = useState({
    clientId: data.clients[0]?.id ?? 0,
    title: '',
    status: 'brouillon' as Quote['status'],
    issueDate: todayIso(),
    validUntil: offsetIso(30),
    discountPercent: '0',
    taxRate: String(data.workspace.taxRate),
    terms:
      data.workspace.defaultQuoteTerms?.trim() ||
      'Acompte de 30 % à la signature. Validité 30 jours.',
    notes: '',
    items: [
      { id: crypto.randomUUID(), description: '', quantity: 1, unitPriceCents: 45000000, billingUnit: 'jour' },
    ] as LineItem[],
  });
  const [saving, setSaving] = useState(false);

  const clientById = useMemo(
    () => new Map(data.clients.map((c) => [c.id, c])),
    [data.clients],
  );
  const currency = data.workspace.currency;

  const filtered = data.quotes.filter(
    (q) => statusFilter === 'all' || q.status === statusFilter,
  );

  const liveTotals = useMemo(() => {
    const raw = form.items.reduce((s, it) => s + Math.round(it.quantity * it.unitPriceCents), 0);
    const sub = Math.round(raw * (1 - (Number(form.discountPercent) || 0) / 100));
    const tax = Math.round(sub * ((Number(form.taxRate) || 0) / 100));
    return { sub, tax, total: sub + tax };
  }, [form.items, form.discountPercent, form.taxRate]);

  const openCreate = () => {
    setForm({
      clientId: data.clients[0]?.id ?? 0,
      title: '',
      status: 'brouillon',
      issueDate: todayIso(),
      validUntil: offsetIso(30),
      discountPercent: '0',
      taxRate: String(data.workspace.taxRate),
      terms:
        data.workspace.defaultQuoteTerms?.trim() ||
        t(
          'Acompte de 30 % à la signature. Validité 30 jours.',
          '30% deposit upon signature. Valid for 30 days.',
        ),
      notes: '',
      items: [
        {
          id: crypto.randomUUID(),
          description: data.services[0]?.name ?? t('Prestation de conseil', 'Consulting service'),
          quantity: 1,
          unitPriceCents: data.services[0]?.unitPriceCents ?? 45000000,
          billingUnit: data.services[0]?.billingUnit ?? 'jour',
          serviceId: data.services[0]?.id ?? null,
        },
      ],
    });
    setModalOpen(true);
  };

  const addServiceLine = (serviceId: number) => {
    const svc = data.services.find((s) => s.id === serviceId);
    if (!svc) return;
    setForm((f) => ({
      ...f,
      items: [
        ...f.items,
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
    if (!form.clientId || !form.title.trim()) return;
    setSaving(true);
    try {
      await api.post('/api/quotes', {
        clientId: Number(form.clientId),
        title: form.title.trim(),
        status: form.status,
        issueDate: form.issueDate,
        validUntil: form.validUntil,
        discountPercent: Number(form.discountPercent) || 0,
        taxRate: Number(form.taxRate) || 0,
        terms: form.terms,
        notes: form.notes,
        items: form.items.filter((i) => i.description.trim()),
      });
      setModalOpen(false);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (q: Quote, status: Quote['status']) => {
    await api.patch(`/api/quotes/${q.id}`, { status });
    await onRefresh();
  };

  const convertToMission = async (q: Quote) => {
    await api.post(`/api/quotes/${q.id}/convert-to-mission`);
    setFeedback(
      lang === 'en'
        ? `Quote ${q.reference} has been converted into a mission.`
        : `Le devis ${q.reference} a été converti en mission.`,
    );
    await onRefresh();
    setTimeout(() => setFeedback(''), 4000);
  };

  const convertToInvoice = async (q: Quote) => {
    await api.post(`/api/quotes/${q.id}/convert-to-invoice`);
    setFeedback(
      lang === 'en'
        ? `An invoice was generated from ${q.reference}.`
        : `Une facture a été générée depuis ${q.reference}.`,
    );
    await onRefresh();
    setTimeout(() => setFeedback(''), 4000);
  };

  const handleDelete = async (q: Quote) => {
    await api.del(`/api/quotes/${q.id}`);
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--kp-ink)]">
            {t('Devis & propositions', 'Quotes & proposals')}
          </h1>
          <p className="mt-1 text-sm text-[var(--kp-ink-muted)]">
            {t(
              'Créez des propositions PDF et convertissez les devis acceptés en mission ou facture.',
              'Create PDF proposals and convert accepted quotes into missions or invoices.',
            )}
          </p>
        </div>
        <button type="button" onClick={openCreate} disabled={data.clients.length === 0} className={btnPrimary}>
          <Plus className="h-4 w-4" />
          {t('Nouveau devis', 'New quote')}
        </button>
      </div>

      {feedback && (
        <div className="rounded-md border border-[var(--kp-teal)]/30 bg-[var(--kp-teal-soft)] px-4 py-2.5 text-xs font-medium text-[var(--kp-teal-ink)]">
          {feedback}
        </div>
      )}

      <div className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)]">
        <div className="flex flex-wrap items-center gap-1 border-b border-[var(--kp-border)] px-5 py-3 text-xs">
          {[
            ['all', t('Tous', 'All')],
            ['brouillon', t('Brouillons', 'Drafts')],
            ['envoye', t('Envoyés', 'Sent')],
            ['en_attente', t('En attente', 'Pending')],
            ['accepte', t('Acceptés', 'Accepted')],
            ['refuse', t('Refusés', 'Declined')],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`rounded-xl px-3 py-1.5 font-medium transition-colors ${statusFilter === key ? 'bg-[#6B6BE8] text-white' : 'text-[var(--kp-ink-secondary)] hover:bg-[var(--kp-subtle)]'}`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--kp-border)] text-left text-xs font-medium text-[var(--kp-ink-muted)]">
                <th className="px-5 py-3">{t('Référence', 'Reference')}</th>
                <th className="px-3 py-3">{t('Client / Objet', 'Client / Subject')}</th>
                <th className="px-3 py-3">{t('Validité', 'Valid until')}</th>
                <th className="px-3 py-3">{t('Statut', 'Status')}</th>
                <th className="px-3 py-3 text-right">{t('Total TTC', 'Total incl. tax')}</th>
                <th className="px-5 py-3 text-right">{t('Actions', 'Actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--kp-border)]">
              {filtered.map((q) => (
                <tr key={q.id} className="hover:bg-[var(--kp-canvas)]/70">
                  <td className="px-5 py-3 font-mono text-xs font-medium text-[var(--kp-ink)]">
                    {q.reference}
                  </td>
                  <td className="px-3 py-3">
                    <div className="text-sm font-medium text-[var(--kp-ink)]">{q.title}</div>
                    <div className="text-xs text-[var(--kp-ink-muted)]">
                      {clientById.get(q.clientId)?.companyName ?? t('Client', 'Client')}
                    </div>
                  </td>
                  <td className="px-3 py-3 text-xs font-mono text-[var(--kp-ink-secondary)] tabular-nums">
                    {formatDate(q.validUntil)}
                  </td>
                  <td className="px-3 py-3">
                    <select
                      value={q.status}
                      onChange={(e) => handleStatusChange(q, e.target.value as Quote['status'])}
                      className={`rounded border border-[var(--kp-border)] bg-[var(--kp-surface)] px-2 py-1 text-xs font-medium ${semanticTextColor(q.status)}`}
                    >
                      {Object.keys(QUOTE_STATUS_I18N).map((k) => (
                        <option key={k} value={k}>
                          {translateStatus(QUOTE_STATUS_I18N, k, lang)}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-xs font-semibold text-[var(--kp-ink)] tabular-nums">
                    {formatCurrency(q.totalCents, currency)}
                  </td>
                  <td className="px-5 py-3 text-right">
                    <div className="inline-flex items-center gap-2.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setPreviewQuote(q)}
                        className="inline-flex items-center gap-1 text-[var(--kp-ink-secondary)] hover:text-[#6B6BE8] dark:text-[#A5A5FF]"
                        title={t('Aperçu PDF', 'PDF Preview')}
                      >
                        <Eye className="h-3.5 w-3.5" /> PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => convertToMission(q)}
                        className="inline-flex items-center gap-1 text-[#6B6BE8] dark:text-[#A5A5FF] hover:underline"
                        title={t('Convertir en mission', 'Convert to mission')}
                      >
                        <Briefcase className="h-3.5 w-3.5" /> {t('Mission', 'Mission')}
                      </button>
                      <button
                        type="button"
                        onClick={() => convertToInvoice(q)}
                        className="inline-flex items-center gap-1 text-[var(--kp-teal-ink)] hover:underline"
                        title={t('Convertir en facture', 'Convert to invoice')}
                      >
                        <Receipt className="h-3.5 w-3.5" /> {t('Facturer', 'Invoice')}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(q)}
                        aria-label={t('Supprimer le devis', 'Delete quote')}
                        className="text-[var(--kp-ink-muted)] hover:text-[var(--kp-coral-ink)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-xs text-[var(--kp-ink-muted)]">
                    {t('Aucun devis dans cette catégorie.', 'No quotes in this category.')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Quote Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={t('Nouveau devis', 'New quote')} size="xl">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('Client ou prospect', 'Client or lead')}>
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
            <Field label={t('Objet du devis', 'Quote subject')}>
              <input
                required
                type="text"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className={inputCls}
                placeholder={t('Ex. Accompagnement stratégie digitale', 'e.g. Digital strategy consulting')}
              />
            </Field>
            <Field label={t('Date d’émission', 'Issue date')}>
              <input
                type="date"
                value={form.issueDate}
                onChange={(e) => setForm({ ...form, issueDate: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label={t('Valable jusqu’au', 'Valid until')}>
              <input
                type="date"
                value={form.validUntil}
                onChange={(e) => setForm({ ...form, validUntil: e.target.value })}
                className={inputCls}
              />
            </Field>
          </div>

          <div className="border-t border-[var(--kp-border)] pt-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--kp-ink)]">{t('Lignes de prestation', 'Line items')}</span>
              <div className="flex items-center gap-2">
                {data.services.filter((s) => s.isActive).length > 0 && (
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) addServiceLine(Number(e.target.value));
                      e.target.value = '';
                    }}
                    className="rounded-xl border border-[var(--kp-border)] bg-[var(--kp-surface)] px-2.5 py-1 text-xs text-[var(--kp-ink-secondary)]"
                  >
                    <option value="">{t('+ Ajouter depuis le catalogue', '+ Add from catalog')}</option>
                    {data.services
                      .filter((s) => s.isActive)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({formatCurrency(s.unitPriceCents, currency)})
                        </option>
                      ))}
                  </select>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setForm((f) => ({
                      ...f,
                      items: [
                        ...f.items,
                        { id: crypto.randomUUID(), description: '', quantity: 1, unitPriceCents: 0, billingUnit: 'forfait' },
                      ],
                    }))
                  }
                  className="text-xs font-medium text-[#6B6BE8] dark:text-[#A5A5FF] hover:underline"
                >
                  {t('+ Ligne personnalisée', '+ Custom line')}
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {form.items.map((it, idx) => (
                <div key={it.id} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    required
                    placeholder={t('Description', 'Description')}
                    value={it.description}
                    onChange={(e) => {
                      const next = [...form.items];
                      next[idx] = { ...it, description: e.target.value };
                      setForm({ ...form, items: next });
                    }}
                    className={`${inputCls} col-span-6`}
                  />
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    value={it.quantity}
                    onChange={(e) => {
                      const next = [...form.items];
                      next[idx] = { ...it, quantity: Number(e.target.value) || 1 };
                      setForm({ ...form, items: next });
                    }}
                    className={`${inputCls} col-span-2 font-mono`}
                  />
                  <input
                    type="number"
                    step="0.01"
                    value={it.unitPriceCents / 100}
                    onChange={(e) => {
                      const next = [...form.items];
                      next[idx] = { ...it, unitPriceCents: Math.round((Number(e.target.value) || 0) * 100) };
                      setForm({ ...form, items: next });
                    }}
                    className={`${inputCls} col-span-3 font-mono`}
                  />
                  <button
                    type="button"
                    disabled={form.items.length === 1}
                    onClick={() =>
                      setForm({ ...form, items: form.items.filter((_, i) => i !== idx) })
                    }
                    className="col-span-1 flex justify-center text-[var(--kp-ink-muted)] hover:text-[var(--kp-coral-ink)] disabled:opacity-30"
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
                min="0"
                max="100"
                step="0.5"
                value={form.discountPercent}
                onChange={(e) => setForm({ ...form, discountPercent: e.target.value })}
                className={`${inputCls} font-mono`}
              />
            </Field>
            <Field label={t('TVA (%)', 'Tax (%)')}>
              <input
                type="number"
                min="0"
                max="50"
                step="0.01"
                value={form.taxRate}
                onChange={(e) => setForm({ ...form, taxRate: e.target.value })}
                className={`${inputCls} font-mono`}
              />
            </Field>
            <div className="flex flex-col justify-end text-right font-mono text-xs space-y-1">
              <div className="text-[var(--kp-ink-muted)]">{t('HT', 'Subtotal')} : {formatCurrency(liveTotals.sub, currency)}</div>
              <div className="text-[var(--kp-ink-muted)]">{t('TVA', 'Tax')} : {formatCurrency(liveTotals.tax, currency)}</div>
              <div className="text-sm font-semibold text-[var(--kp-ink)]">
                {t('TTC', 'Total')} : {formatCurrency(liveTotals.total, currency)}
              </div>
            </div>
          </div>

          <Field label={t('Conditions commerciales', 'Commercial terms')}>
            <textarea
              rows={2}
              value={form.terms}
              onChange={(e) => setForm({ ...form, terms: e.target.value })}
              className={inputCls}
            />
          </Field>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondary}>
              {t('Annuler', 'Cancel')}
            </button>
            <button type="submit" disabled={saving} className={btnPrimary}>
              {saving ? t('Création…', 'Creating…') : t('Créer le devis', 'Create quote')}
            </button>
          </div>
        </form>
      </Modal>

      {previewQuote && (
        <DocumentPreview
          kind="quote"
          doc={previewQuote}
          client={clientById.get(previewQuote.clientId)}
          workspace={data.workspace}
          onClose={() => setPreviewQuote(null)}
        />
      )}
    </div>
  );
}
