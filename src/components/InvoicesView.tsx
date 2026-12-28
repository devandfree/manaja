import { useMemo, useState } from 'react';
import { Banknote, Eye, FileMinus, Plus, Trash2 } from 'lucide-react';
import type { Invoice, LineItem, WorkspaceSnapshot } from '../types/app.ts';
import {
  formatCurrency,
  formatDate,
  offsetIso,
  semanticTextColor,
  todayIso,
} from '../lib/format.ts';
import { INVOICE_STATUS_I18N, translateStatus, useI18n } from '../lib/i18n.tsx';
import { api } from '../lib/api.ts';
import { btnPrimary, btnSecondary, Field, inputCls, Modal } from './ui/Modal.tsx';
import { DocumentPreview } from './ui/DocumentPreview.tsx';

export function InvoicesView({
  data,
  onRefresh,
}: {
  data: WorkspaceSnapshot;
  onRefresh: () => Promise<void>;
}) {
  const { lang, t } = useI18n();
  const [statusFilter, setStatusFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [paymentModal, setPaymentModal] = useState<Invoice | null>(null);
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);

  const [form, setForm] = useState({
    clientId: data.clients[0]?.id ?? 0,
    type: 'facture' as Invoice['type'],
    title: '',
    issueDate: todayIso(),
    dueDate: offsetIso(30),
    discountPercent: '0',
    taxRate: String(data.workspace.taxRate),
    terms:
      data.workspace.defaultInvoiceTerms?.trim() ||
      t('Règlement par virement bancaire à 30 jours.', 'Payment by bank transfer within 30 days.'),
    notes: '',
    items: [
      { id: crypto.randomUUID(), description: t('Prestation de conseil', 'Consulting service'), quantity: 1, unitPriceCents: 75000000, billingUnit: 'forfait' },
    ] as LineItem[],
  });

  const [payForm, setPayForm] = useState({
    amountEur: '',
    paymentDate: todayIso(),
    method: 'virement' as 'virement' | 'carte' | 'cheque' | 'especes' | 'prelevement',
    reference: '',
    notes: '',
  });

  const clientById = useMemo(
    () => new Map(data.clients.map((c) => [c.id, c])),
    [data.clients],
  );
  const currency = data.workspace.currency;

  const filtered = data.invoices.filter(
    (inv) => statusFilter === 'all' || inv.status === statusFilter,
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.clientId || !form.title.trim()) return;
    await api.post('/api/invoices', {
      clientId: Number(form.clientId),
      type: form.type,
      title: form.title.trim(),
      status: 'emise',
      issueDate: form.issueDate,
      dueDate: form.dueDate,
      discountPercent: Number(form.discountPercent) || 0,
      taxRate: Number(form.taxRate) || 0,
      terms: form.terms,
      notes: form.notes,
      items: form.items.filter((i) => i.description.trim()),
    });
    setModalOpen(false);
    await onRefresh();
  };

  const openPayment = (inv: Invoice) => {
    const remaining = Math.max(0, inv.totalCents - inv.paidCents);
    setPayForm({
      amountEur: (remaining / 100).toFixed(2),
      paymentDate: todayIso(),
      method: 'virement',
      reference: `VIR-${inv.reference}`,
      notes: '',
    });
    setPaymentModal(inv);
  };

  const submitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentModal) return;
    const cents = Math.round((Number(payForm.amountEur) || 0) * 100);
    if (cents <= 0) return;
    await api.post(`/api/invoices/${paymentModal.id}/payments`, {
      amountCents: cents,
      paymentDate: payForm.paymentDate,
      method: payForm.method,
      reference: payForm.reference,
      notes: payForm.notes,
    });
    setPaymentModal(null);
    await onRefresh();
  };

  const createCreditNote = async (inv: Invoice) => {
    await api.post(`/api/invoices/${inv.id}/credit-note`);
    await onRefresh();
  };

  const invoiceTypeLabel = (type: Invoice['type']) => {
    if (type === 'acompte') return t('Acompte', 'Deposit');
    if (type === 'avoir') return t('Avoir', 'Credit note');
    return t('Facture', 'Invoice');
  };

  const paymentMethodLabel = (method: string) => {
    switch (method) {
      case 'virement': return t('Virement', 'Bank transfer');
      case 'carte': return t('Carte', 'Card');
      case 'prelevement': return t('Prélèvement', 'Direct debit');
      case 'cheque': return t('Chèque', 'Check');
      case 'especes': return t('Espèces', 'Cash');
      default: return method;
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--kp-ink)]">
            {t('Factures & paiements', 'Invoices & payments')}
          </h1>
          <p className="mt-1 text-sm text-[var(--kp-ink-muted)]">
            {t(
              'Numérotation automatique, acomptes, paiements partiels, avoirs et export PDF.',
              'Automatic numbering, deposits, partial payments, credit notes and PDF export.',
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setForm({
              ...form,
              clientId: data.clients[0]?.id ?? 0,
              title: '',
              issueDate: todayIso(),
              dueDate: offsetIso(30),
              taxRate: String(data.workspace.taxRate),
              terms:
                data.workspace.defaultInvoiceTerms?.trim() ||
                t(
                  'Règlement par virement bancaire à 30 jours.',
                  'Payment by bank transfer within 30 days.',
                ),
            });
            setModalOpen(true);
          }}
          disabled={data.clients.length === 0}
          className={btnPrimary}
        >
          <Plus className="h-4 w-4" />
          {t('Nouvelle facture', 'New invoice')}
        </button>
      </div>

      <div className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)]">
        <div className="flex flex-wrap items-center gap-1 border-b border-[var(--kp-border)] px-5 py-3 text-xs">
          {[
            ['all', t('Toutes', 'All')],
            ['en_retard', t('En retard', 'Overdue')],
            ['partiellement_payee', t('Partielles', 'Partial')],
            ['envoyee', t('Envoyées', 'Sent')],
            ['payee', t('Payées', 'Paid')],
            ['emise', t('Émises', 'Issued')],
          ].map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setStatusFilter(k)}
              className={`rounded-xl px-3 py-1.5 font-medium transition-colors ${statusFilter === k ? 'bg-[#6B6BE8] text-white' : 'text-[var(--kp-ink-secondary)] hover:bg-[var(--kp-subtle)]'}`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--kp-border)] text-left text-xs font-medium text-[var(--kp-ink-muted)]">
                <th className="px-5 py-3">{t('Réf.', 'Ref.')}</th>
                <th className="px-3 py-3">{t('Client / Objet', 'Client / Subject')}</th>
                <th className="px-3 py-3">{t('Échéance', 'Due date')}</th>
                <th className="px-3 py-3">{t('Statut', 'Status')}</th>
                <th className="px-3 py-3 text-right">{t('TTC / Payé', 'Total / Paid')}</th>
                <th className="px-5 py-3 text-right">{t('Actions', 'Actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--kp-border)]">
              {filtered.map((inv) => {
                const remaining = Math.max(0, inv.totalCents - inv.paidCents);
                return (
                  <tr key={inv.id} className="hover:bg-[var(--kp-canvas)]/70">
                    <td className="px-5 py-3">
                      <div className="font-mono text-xs font-medium text-[var(--kp-ink)]">
                        {inv.reference}
                      </div>
                      <div className="text-[11px] text-[var(--kp-ink-muted)]">{invoiceTypeLabel(inv.type)}</div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="text-sm font-medium text-[var(--kp-ink)]">{inv.title}</div>
                      <div className="text-xs text-[var(--kp-ink-muted)]">
                        {clientById.get(inv.clientId)?.companyName ?? t('Client', 'Client')}
                      </div>
                    </td>
                    <td className="px-3 py-3 font-mono text-xs text-[var(--kp-ink-secondary)] tabular-nums">
                      {formatDate(inv.dueDate)}
                    </td>
                    <td className={`px-3 py-3 text-xs font-medium ${semanticTextColor(inv.status)}`}>
                      {translateStatus(INVOICE_STATUS_I18N, inv.status, lang)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs tabular-nums">
                      <div className="font-semibold text-[var(--kp-ink)]">
                        {formatCurrency(inv.totalCents, currency)}
                      </div>
                      {inv.paidCents > 0 && (
                        <div className="text-[11px] text-[var(--kp-teal-ink)]">
                          {t('Réglé', 'Paid')} : {formatCurrency(inv.paidCents, currency)}
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex items-center gap-2.5 text-xs">
                        <button
                          type="button"
                          onClick={() => setPreviewInvoice(inv)}
                          className="inline-flex items-center gap-1 text-[var(--kp-ink-secondary)] hover:text-[#6B6BE8] dark:text-[#A5A5FF]"
                        >
                          <Eye className="h-3.5 w-3.5" /> PDF
                        </button>
                        {remaining > 0 && inv.type !== 'avoir' && (
                          <button
                            type="button"
                            onClick={() => openPayment(inv)}
                            className="inline-flex items-center gap-1 font-medium text-[var(--kp-teal-ink)] hover:underline"
                          >
                            <Banknote className="h-3.5 w-3.5" /> {t('Encaisser', 'Record payment')}
                          </button>
                        )}
                        {inv.type !== 'avoir' && (
                          <button
                            type="button"
                            onClick={() => createCreditNote(inv)}
                            title={t('Créer un avoir', 'Create credit note')}
                            className="inline-flex items-center gap-1 text-[var(--kp-ink-muted)] hover:text-[var(--kp-ink)]"
                          >
                            <FileMinus className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            await api.del(`/api/invoices/${inv.id}`);
                            await onRefresh();
                          }}
                          aria-label={t('Supprimer', 'Delete')}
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
        </div>
      </div>

      {/* Payment History */}
      <div className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-5">
        <h2 className="text-sm font-semibold text-[var(--kp-ink)] mb-3">
          {t('Historique des règlements', 'Payment history')}
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[var(--kp-border)] text-left text-[var(--kp-ink-muted)]">
                <th className="py-2 pr-3 font-medium">{t('Date', 'Date')}</th>
                <th className="py-2 px-3 font-medium">{t('Référence', 'Reference')}</th>
                <th className="py-2 px-3 font-medium">{t('Mode', 'Method')}</th>
                <th className="py-2 pl-3 text-right font-medium">{t('Montant', 'Amount')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--kp-border)]">
              {data.payments.map((p) => (
                <tr key={p.id}>
                  <td className="py-2.5 pr-3 font-mono text-[var(--kp-ink-secondary)] tabular-nums">
                    {formatDate(p.paymentDate)}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[var(--kp-ink)]">{p.reference || '—'}</td>
                  <td className="py-2.5 px-3 text-[var(--kp-ink-secondary)]">{paymentMethodLabel(p.method)}</td>
                  <td className="py-2.5 pl-3 text-right font-mono font-medium text-[var(--kp-teal-ink)] tabular-nums">
                    {formatCurrency(p.amountCents, currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Invoice Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={t('Nouvelle facture', 'New invoice')} size="lg">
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
            <Field label={t('Type de document', 'Document type')}>
              <select
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value as Invoice['type'] })}
                className={inputCls}
              >
                <option value="facture">{t('Facture', 'Invoice')}</option>
                <option value="acompte">{t('Facture d’acompte', 'Deposit invoice')}</option>
                <option value="avoir">{t('Avoir', 'Credit note')}</option>
              </select>
            </Field>
            <Field label={t('Objet', 'Subject')}>
              <input
                required
                type="text"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label={t('Échéance', 'Due date')}>
              <input
                type="date"
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                className={inputCls}
              />
            </Field>
          </div>
          <div className="space-y-2 border-t border-[var(--kp-border)] pt-3">
            {form.items.map((it, idx) => (
              <div key={it.id} className="grid grid-cols-12 gap-2">
                <input
                  required
                  placeholder={t('Désignation', 'Description')}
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
                  min="1"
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
                  className={`${inputCls} col-span-4 font-mono`}
                />
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondary}>
              {t('Annuler', 'Cancel')}
            </button>
            <button type="submit" className={btnPrimary}>
              {t('Émettre la facture', 'Issue invoice')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Record Payment Modal */}
      <Modal
        open={!!paymentModal}
        onClose={() => setPaymentModal(null)}
        title={`${t('Enregistrer un paiement', 'Record payment')} · ${paymentModal?.reference ?? ''}`}
      >
        <form onSubmit={submitPayment} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={`${t('Montant reçu', 'Amount received')} (${currency})`}>
              <input
                required
                type="number"
                step="0.01"
                min="0.01"
                value={payForm.amountEur}
                onChange={(e) => setPayForm({ ...payForm, amountEur: e.target.value })}
                className={`${inputCls} font-mono`}
              />
            </Field>
            <Field label={t('Date de paiement', 'Payment date')}>
              <input
                type="date"
                value={payForm.paymentDate}
                onChange={(e) => setPayForm({ ...payForm, paymentDate: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label={t('Moyen de paiement', 'Payment method')}>
              <select
                value={payForm.method}
                onChange={(e) =>
                  setPayForm({ ...payForm, method: e.target.value as typeof payForm.method })
                }
                className={inputCls}
              >
                <option value="virement">{t('Virement bancaire', 'Bank transfer')}</option>
                <option value="carte">{t('Carte bancaire', 'Credit card')}</option>
                <option value="prelevement">{t('Prélèvement', 'Direct debit')}</option>
                <option value="cheque">{t('Chèque', 'Check')}</option>
                <option value="especes">{t('Espèces', 'Cash')}</option>
              </select>
            </Field>
            <Field label={t('Référence', 'Reference')}>
              <input
                type="text"
                value={payForm.reference}
                onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })}
                className={inputCls}
              />
            </Field>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPaymentModal(null)} className={btnSecondary}>
              {t('Annuler', 'Cancel')}
            </button>
            <button type="submit" className={btnPrimary}>
              {t('Valider le règlement', 'Save payment')}
            </button>
          </div>
        </form>
      </Modal>

      {previewInvoice && (
        <DocumentPreview
          kind="invoice"
          doc={previewInvoice}
          client={clientById.get(previewInvoice.clientId)}
          workspace={data.workspace}
          onClose={() => setPreviewInvoice(null)}
        />
      )}
    </div>
  );
}
