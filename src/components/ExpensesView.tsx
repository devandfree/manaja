import { useEffect, useMemo, useState } from 'react';
import {
  Download,
  ExternalLink,
  Eye,
  Link2,
  Paperclip,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { DocumentAttachmentType, Expense, WorkspaceSnapshot } from '../types/app.ts';
import { EXPENSE_CATEGORIES, formatCurrency, formatDate, todayIso } from '../lib/format.ts';
import { api } from '../lib/api.ts';
import { authFetch } from '../lib/firebase.ts';
import { useI18n } from '../lib/i18n.tsx';
import { btnPrimary, btnSecondary, Field, inputCls, Modal } from './ui/Modal.tsx';
import {
  AttachmentField,
  AttachmentPreviewModal,
  formatAttachmentBytes,
  getHostnameLabel,
  PREVIEWABLE_ATTACHMENT_MIMES,
  readAttachmentAsBase64,
  safeExternalUrl,
} from './ui/AttachmentField.tsx';

export function ExpensesView({
  data,
  onRefresh,
}: {
  data: WorkspaceSnapshot;
  onRefresh: () => Promise<void>;
}) {
  const { lang, t } = useI18n();
  const [catFilter, setCatFilter] = useState('Toutes');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [attachmentMode, setAttachmentMode] = useState<DocumentAttachmentType>('file');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [previewState, setPreviewState] = useState<{
    url: string;
    name: string;
    mimeType: string;
  } | null>(null);

  const [form, setForm] = useState({
    category: EXPENSE_CATEGORIES[3],
    supplier: '',
    description: '',
    amountEur: '',
    expenseDate: todayIso(),
    paymentMethod: 'Carte bancaire',
    missionId: '',
    isRecurring: false,
    receiptName: '',
    externalUrl: '',
  });

  useEffect(() => {
    return () => {
      if (previewState?.url) URL.revokeObjectURL(previewState.url);
    };
  }, [previewState]);

  const missionById = useMemo(
    () => new Map(data.missions.map((m) => [m.id, m.title])),
    [data.missions],
  );
  const currency = data.workspace.currency;

  const filtered = data.expenses.filter(
    (e) => catFilter === 'Toutes' || e.category === catFilter,
  );
  const totalCents = filtered.reduce((s, e) => s + e.amountCents, 0);
  const recurringCents = data.expenses
    .filter((e) => e.isRecurring)
    .reduce((s, e) => s + e.amountCents, 0);

  const openCreateModal = () => {
    setEditingExpense(null);
    setAttachmentMode('file');
    setSelectedFile(null);
    setFormError('');
    setForm({
      category: EXPENSE_CATEGORIES[3],
      supplier: '',
      description: '',
      amountEur: '',
      expenseDate: todayIso(),
      paymentMethod: 'Carte bancaire',
      missionId: '',
      isRecurring: false,
      receiptName: '',
      externalUrl: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (exp: Expense) => {
    setEditingExpense(exp);
    const mode: DocumentAttachmentType =
      exp.attachmentType === 'file' || exp.attachmentType === 'link'
        ? exp.attachmentType
        : 'none';
    setAttachmentMode(mode);
    setSelectedFile(null);
    setFormError('');
    setForm({
      category: exp.category,
      supplier: exp.supplier,
      description: exp.description,
      amountEur: String((exp.amountCents / 100).toFixed(2)).replace(/\.00$/, ''),
      expenseDate: exp.expenseDate,
      paymentMethod: exp.paymentMethod || 'Carte bancaire',
      missionId: exp.missionId ? String(exp.missionId) : '',
      isRecurring: exp.isRecurring,
      receiptName: exp.receiptName || '',
      externalUrl: exp.externalUrl || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const amountCents = Math.round((Number(form.amountEur) || 0) * 100);
    if (!form.supplier.trim() || amountCents <= 0) {
      setFormError(
        t(
          'Veuillez saisir un fournisseur et un montant valide.',
          'Please enter a vendor and a valid amount.',
        ),
      );
      return;
    }

    if (attachmentMode === 'link' && !safeExternalUrl(form.externalUrl)) {
      setFormError(
        t(
          'Veuillez saisir un lien valide commençant par https:// ou http://.',
          'Please enter a valid URL starting with https:// or http://.',
        ),
      );
      return;
    }

    setSaving(true);
    try {
      const payload = {
        category: form.category,
        supplier: form.supplier.trim(),
        description: form.description.trim() || form.supplier.trim(),
        amountCents,
        expenseDate: form.expenseDate,
        paymentMethod: form.paymentMethod,
        missionId: form.missionId ? Number(form.missionId) : null,
        isRecurring: form.isRecurring,
      };

      if (!editingExpense) {
        if (attachmentMode === 'file' && selectedFile) {
          const contentBase64 = await readAttachmentAsBase64(selectedFile);
          await api.post('/api/expenses/upload', {
            ...payload,
            fileName: selectedFile.name,
            mimeType: selectedFile.type || 'application/octet-stream',
            contentBase64,
          });
        } else {
          await api.post('/api/expenses', {
            ...payload,
            receiptName:
              attachmentMode === 'link' ? 'Lien externe' : form.receiptName.trim(),
            attachmentType: attachmentMode === 'link' ? 'link' : 'none',
            externalUrl: attachmentMode === 'link' ? form.externalUrl.trim() : '',
          });
        }
      } else {
        if (attachmentMode === 'file' && selectedFile) {
          const contentBase64 = await readAttachmentAsBase64(selectedFile);
          await api.put(`/api/expenses/${editingExpense.id}/attachment`, {
            fileName: selectedFile.name,
            mimeType: selectedFile.type || 'application/octet-stream',
            contentBase64,
          });
          await api.patch(`/api/expenses/${editingExpense.id}`, payload);
        } else {
          await api.patch(`/api/expenses/${editingExpense.id}`, {
            ...payload,
            attachmentType:
              attachmentMode === 'file' && editingExpense.attachmentType === 'file'
                ? undefined
                : attachmentMode,
            externalUrl: attachmentMode === 'link' ? form.externalUrl.trim() : '',
            receiptName:
              attachmentMode === 'none'
                ? form.receiptName.trim()
                : attachmentMode === 'link'
                  ? 'Lien externe'
                  : undefined,
          });
        }
      }

      setModalOpen(false);
      setSelectedFile(null);
      await onRefresh();
    } catch (err: unknown) {
      setFormError(
        err instanceof Error
          ? err.message
          : t('Impossible d’enregistrer cette dépense.', 'Unable to save this expense.'),
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDownload = async (exp: Expense) => {
    setBusyId(exp.id);
    setActionError('');
    try {
      const res = await authFetch(`/api/expenses/${exp.id}/download`);
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(
          (json && json.error) ||
            t('Téléchargement impossible.', 'Unable to download receipt.'),
        );
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = exp.fileName || exp.receiptName || `justificatif-${exp.id}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err: unknown) {
      setActionError(
        err instanceof Error
          ? err.message
          : t('Téléchargement impossible.', 'Unable to download receipt.'),
      );
    } finally {
      setBusyId(null);
    }
  };

  const handlePreview = async (exp: Expense) => {
    setBusyId(exp.id);
    setActionError('');
    try {
      const res = await authFetch(`/api/expenses/${exp.id}/download?inline=1`);
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(
          (json && json.error) || t('Aperçu indisponible.', 'Preview unavailable.'),
        );
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      setPreviewState((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return {
          url,
          name: exp.fileName || exp.receiptName || exp.supplier,
          mimeType: exp.mimeType || blob.type || 'application/octet-stream',
        };
      });
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : t('Aperçu indisponible.', 'Preview unavailable.'),
      );
    } finally {
      setBusyId(null);
    }
  };

  const closePreview = () => {
    setPreviewState((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--kp-ink)]">
            {t('Dépenses professionnelles', 'Business expenses')}
          </h1>
          <p className="mt-1 text-sm text-[var(--kp-ink-muted)]">
            {t('Total affiché', 'Displayed total')} :{' '}
            <span className="font-mono font-semibold text-[var(--kp-ink)] tabular-nums">
              {formatCurrency(totalCents, currency)}
            </span>{' '}
            · {t('Abonnements récurrents', 'Recurring subscriptions')} :{' '}
            <span className="font-mono font-medium text-[var(--kp-ink-secondary)] tabular-nums">
              {formatCurrency(recurringCents, currency)}
            </span>
          </p>
        </div>
        <button type="button" onClick={openCreateModal} className={btnPrimary}>
          <Plus className="h-4 w-4" />
          {t('Nouvelle dépense', 'New expense')}
        </button>
      </div>

      {actionError && (
        <div className="rounded-2xl bg-[var(--kp-danger-soft)] px-4 py-3 text-xs font-medium text-[var(--kp-danger)] flex items-center justify-between gap-3">
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError('')}
            aria-label={t('Fermer', 'Close')}
            className="opacity-70 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1 rounded-xl bg-[var(--kp-subtle)] p-0.5 text-xs w-fit">
        {['Toutes', ...EXPENSE_CATEGORIES.slice(0, 5)].map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCatFilter(cat)}
            className={`rounded px-2.5 py-1 font-medium ${catFilter === cat ? 'bg-[var(--kp-surface)] text-[var(--kp-ink)] shadow-xs' : 'text-[var(--kp-ink-secondary)] hover:text-[var(--kp-ink)]'}`}
          >
            {cat === 'Toutes' ? t('Toutes', 'All') : cat}
          </button>
        ))}
      </div>

      <div className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[var(--kp-border)] text-left text-xs font-medium text-[var(--kp-ink-muted)]">
              <th className="px-5 py-3">{t('Date', 'Date')}</th>
              <th className="px-3 py-3">{t('Fournisseur / Description', 'Vendor / Description')}</th>
              <th className="px-3 py-3">{t('Catégorie', 'Category')}</th>
              <th className="px-3 py-3">{t('Mission', 'Mission')}</th>
              <th className="px-3 py-3">{t('Justificatif', 'Receipt')}</th>
              <th className="px-3 py-3 text-right">{t('Montant', 'Amount')}</th>
              <th className="px-5 py-3 text-right">{t('Actions', 'Actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--kp-border)]">
            {filtered.map((exp) => {
              const isFile = exp.attachmentType === 'file';
              const safeLink =
                exp.attachmentType === 'link' ? safeExternalUrl(exp.externalUrl) : null;
              const canPreview = isFile && PREVIEWABLE_ATTACHMENT_MIMES.has(exp.mimeType || '');
              const hostLabel = safeLink ? getHostnameLabel(safeLink) : '';
              const isBusy = busyId === exp.id;

              return (
                <tr key={exp.id}>
                  <td className="px-5 py-3 font-mono text-xs text-[var(--kp-ink-secondary)] tabular-nums whitespace-nowrap">
                    {formatDate(exp.expenseDate)}
                  </td>
                  <td className="px-3 py-3">
                    <div className="text-xs font-medium text-[var(--kp-ink)]">
                      {exp.supplier}
                      {exp.isRecurring && (
                        <span className="ml-2 text-[11px] text-[#6B6BE8] dark:text-[#A5A5FF]">
                          · {t('Récurrent', 'Recurring')}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[var(--kp-ink-muted)]">{exp.description}</div>
                  </td>
                  <td className="px-3 py-3 text-xs text-[var(--kp-ink-secondary)] whitespace-nowrap">
                    {exp.category}
                  </td>
                  <td className="px-3 py-3 text-xs text-[var(--kp-ink-secondary)] whitespace-nowrap">
                    {exp.missionId ? missionById.get(exp.missionId) : t('Frais généraux', 'Overhead')}
                  </td>
                  <td className="px-3 py-3 text-xs">
                    {isFile ? (
                      <div className="inline-flex items-center gap-1.5 text-[var(--kp-ink)]">
                        <Paperclip className="h-3.5 w-3.5 shrink-0 text-[#6B6BE8] dark:text-[#A5A5FF]" />
                        <span className="truncate max-w-[160px]">{exp.fileName || exp.receiptName}</span>
                        {exp.fileSizeBytes ? (
                          <span className="text-[11px] text-[var(--kp-ink-muted)] tabular-nums">
                            ({formatAttachmentBytes(exp.fileSizeBytes, lang)})
                          </span>
                        ) : null}
                      </div>
                    ) : safeLink ? (
                      <a
                        href={safeLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[var(--kp-teal-ink)] hover:underline"
                      >
                        <Link2 className="h-3.5 w-3.5 shrink-0" />
                        <span>{hostLabel || t('Lien externe', 'External link')}</span>
                      </a>
                    ) : (
                      <span className="text-[var(--kp-ink-muted)]">{exp.receiptName || '—'}</span>
                    )}
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-xs font-semibold text-[var(--kp-ink)] tabular-nums whitespace-nowrap">
                    {formatCurrency(exp.amountCents, currency)}
                  </td>
                  <td className="px-5 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2.5 text-xs">
                      {canPreview && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handlePreview(exp)}
                          title={t('Aperçu', 'Preview')}
                          aria-label={t('Aperçu', 'Preview')}
                          className="text-[#6B6BE8] dark:text-[#A5A5FF] hover:opacity-80 disabled:opacity-50"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {isFile && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDownload(exp)}
                          title={t('Télécharger', 'Download')}
                          aria-label={t('Télécharger', 'Download')}
                          className="text-[var(--kp-ink-secondary)] hover:text-[var(--kp-ink)] disabled:opacity-50"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {safeLink && (
                        <a
                          href={safeLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={t('Ouvrir le lien', 'Open link')}
                          aria-label={t('Ouvrir le lien', 'Open link')}
                          className="text-[var(--kp-teal-ink)] hover:opacity-80"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditModal(exp)}
                        title={t('Modifier / joindre', 'Edit / attach')}
                        aria-label={t('Modifier', 'Edit')}
                        className="text-[var(--kp-ink-muted)] hover:text-[var(--kp-ink)]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.del(`/api/expenses/${exp.id}`);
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
            {filtered.length === 0 && (
              <tr>
                <td colSpan={7} className="px-5 py-10 text-center text-xs text-[var(--kp-ink-muted)]">
                  {t('Aucune dépense trouvée.', 'No expenses found.')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editingExpense
            ? t('Modifier la dépense', 'Edit expense')
            : t('Nouvelle dépense', 'New expense')
        }
        subtitle={t(
          'Joignez le reçu/facture (PDF ou photo jusqu’à 8 Mo) ou un lien externe.',
          'Attach the receipt/invoice (PDF or photo up to 8 MB) or an external link.',
        )}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div className="rounded-xl bg-[var(--kp-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--kp-danger)]">
              {formError}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('Fournisseur', 'Vendor')}>
              <input
                required
                type="text"
                value={form.supplier}
                onChange={(e) => setForm({ ...form, supplier: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label={`${t('Montant', 'Amount')} (${currency})`}>
              <input
                required
                type="number"
                step="0.01"
                min="0.01"
                value={form.amountEur}
                onChange={(e) => setForm({ ...form, amountEur: e.target.value })}
                className={`${inputCls} font-mono`}
              />
            </Field>
            <Field label={t('Catégorie', 'Category')}>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className={inputCls}
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
            <Field label={t('Date', 'Date')}>
              <input
                type="date"
                value={form.expenseDate}
                onChange={(e) => setForm({ ...form, expenseDate: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label={t('Mission liée (optionnel)', 'Linked mission (optional)')}>
              <select
                value={form.missionId}
                onChange={(e) => setForm({ ...form, missionId: e.target.value })}
                className={inputCls}
              >
                <option value="">{t('Frais généraux', 'Overhead')}</option>
                {data.missions.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('Description', 'Description')}>
              <input
                type="text"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className={inputCls}
              />
            </Field>
          </div>

          <AttachmentField
            label={t('Justificatif / reçu', 'Receipt / invoice proof')}
            mode={attachmentMode}
            onModeChange={setAttachmentMode}
            selectedFile={selectedFile}
            onSelectFile={setSelectedFile}
            existingFileName={
              editingExpense?.attachmentType === 'file'
                ? editingExpense.fileName || editingExpense.receiptName
                : undefined
            }
            externalUrl={form.externalUrl}
            onExternalUrlChange={(val) => setForm({ ...form, externalUrl: val })}
            fallbackLabel={form.receiptName}
            onFallbackLabelChange={(val) => setForm({ ...form, receiptName: val })}
            fallbackLabelTitle={t('Nom du justificatif (optionnel)', 'Receipt label (optional)')}
            fallbackPlaceholder={t('Ex. Recu_2026.pdf', 'e.g. Receipt_2026.pdf')}
            onError={setFormError}
          />

          <label className="inline-flex items-center gap-2 text-xs text-[var(--kp-ink-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={form.isRecurring}
              onChange={(e) => setForm({ ...form, isRecurring: e.target.checked })}
              className="rounded border-[var(--kp-border-strong)] text-[#6B6BE8] dark:text-[#A5A5FF]"
            />
            {t(
              'Dépense récurrente (abonnement mensuel / annuel)',
              'Recurring expense (monthly / annual subscription)',
            )}
          </label>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => setModalOpen(false)}
              className={btnSecondary}
            >
              {t('Annuler', 'Cancel')}
            </button>
            <button type="submit" disabled={saving} className={btnPrimary}>
              {saving
                ? t('Enregistrement…', 'Saving…')
                : editingExpense
                  ? t('Mettre à jour', 'Update')
                  : t('Enregistrer', 'Save')}
            </button>
          </div>
        </form>
      </Modal>

      <AttachmentPreviewModal preview={previewState} onClose={closePreview} />
    </div>
  );
}
