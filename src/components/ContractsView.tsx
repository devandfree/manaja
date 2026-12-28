import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  ExternalLink,
  Eye,
  FileText,
  Link2,
  Paperclip,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { Contract, DocumentAttachmentType, WorkspaceSnapshot } from '../types/app.ts';
import {
  formatCurrencyCompact,
  formatDate,
  offsetIso,
  semanticTextColor,
  todayIso,
} from '../lib/format.ts';
import { CONTRACT_STATUS_I18N, translateStatus, useI18n } from '../lib/i18n.tsx';
import { api } from '../lib/api.ts';
import { authFetch } from '../lib/firebase.ts';
import { btnPrimary, btnSecondary, Field, inputCls, Modal } from './ui/Modal.tsx';

const MAX_FILE_BYTES = 8 * 1024 * 1024;
const ACCEPTED_FILE_INPUT =
  '.pdf,.png,.jpg,.jpeg,.webp,.gif,.txt,.csv,.rtf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.zip';
const PREVIEWABLE_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

function safeExternalUrl(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function getHostnameLabel(raw?: string): string {
  const safe = safeExternalUrl(raw);
  if (!safe) return '';
  try {
    return new URL(safe).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function formatBytes(bytes: number, lang: 'fr' | 'en'): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} ${lang === 'en' ? 'B' : 'o'}`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} ${lang === 'en' ? 'KB' : 'Ko'}`;
  const value = (bytes / (1024 * 1024)).toFixed(1);
  return `${lang === 'en' ? value : value.replace('.', ',')} ${lang === 'en' ? 'MB' : 'Mo'}`;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Impossible de lire ce fichier.'));
    reader.readAsDataURL(file);
  });
}

export function ContractsView({
  data,
  onRefresh,
}: {
  data: WorkspaceSnapshot;
  onRefresh: () => Promise<void>;
}) {
  const { lang, t } = useI18n();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingContract, setEditingContract] = useState<Contract | null>(null);
  const [attachmentMode, setAttachmentMode] = useState<DocumentAttachmentType>('file');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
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
    clientId: data.clients[0]?.id ?? 0,
    title: '',
    status: 'actif' as Contract['status'],
    signedDate: todayIso(),
    startDate: todayIso(),
    endDate: offsetIso(180),
    amountEur: '3000000',
    terms: '',
    fileLabel: '',
    externalUrl: '',
  });

  useEffect(() => {
    return () => {
      if (previewState?.url) URL.revokeObjectURL(previewState.url);
    };
  }, [previewState]);

  const clientById = useMemo(
    () => new Map(data.clients.map((c) => [c.id, c.companyName])),
    [data.clients],
  );
  const currency = data.workspace.currency;

  const daysUntil = (dateStr: string) =>
    Math.ceil((new Date(`${dateStr}T00:00:00`).getTime() - Date.now()) / 86400000);

  const openCreateModal = () => {
    setEditingContract(null);
    setAttachmentMode('file');
    setSelectedFile(null);
    setFormError('');
    setForm({
      clientId: data.clients[0]?.id ?? 0,
      title: '',
      status: 'actif',
      signedDate: todayIso(),
      startDate: todayIso(),
      endDate: offsetIso(180),
      amountEur: '3000000',
      terms: '',
      fileLabel: '',
      externalUrl: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (c: Contract) => {
    setEditingContract(c);
    const mode: DocumentAttachmentType =
      c.attachmentType === 'file' || c.attachmentType === 'link'
        ? c.attachmentType
        : 'none';
    setAttachmentMode(mode);
    setSelectedFile(null);
    setFormError('');
    setForm({
      clientId: c.clientId,
      title: c.title,
      status: c.status,
      signedDate: c.signedDate || '',
      startDate: c.startDate,
      endDate: c.endDate,
      amountEur: String(Math.round(c.amountCents / 100)),
      terms: c.terms || '',
      fileLabel: c.fileLabel || '',
      externalUrl: c.externalUrl || '',
    });
    setModalOpen(true);
  };

  const applySelectedFile = (file: File | null) => {
    setFormError('');
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (file.size === 0) {
      setFormError(t('Le fichier sélectionné est vide.', 'The selected file is empty.'));
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setFormError(
        t(
          'Ce fichier dépasse la limite de 8 Mo. Utilisez l’onglet « Lien externe » (DocuSign, Yousign, Drive…).',
          'This file exceeds the 8 MB limit. Use the "External link" option instead (DocuSign, Drive…).',
        ),
      );
      return;
    }
    setSelectedFile(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!form.clientId || !form.title.trim()) {
      setFormError(
        t(
          'Veuillez sélectionner un client et saisir un intitulé.',
          'Please select a client and enter a title.',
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
      const amountCents = Math.max(0, Math.round((Number(form.amountEur) || 0) * 100));

      if (!editingContract) {
        if (attachmentMode === 'file' && selectedFile) {
          const contentBase64 = await readFileAsBase64(selectedFile);
          await api.post('/api/contracts/upload', {
            clientId: Number(form.clientId),
            title: form.title.trim(),
            status: form.status,
            signedDate: form.signedDate,
            startDate: form.startDate,
            endDate: form.endDate,
            amountCents,
            terms: form.terms.trim(),
            fileName: selectedFile.name,
            mimeType: selectedFile.type || 'application/octet-stream',
            contentBase64,
          });
        } else {
          await api.post('/api/contracts', {
            clientId: Number(form.clientId),
            title: form.title.trim(),
            status: form.status,
            signedDate: form.signedDate,
            startDate: form.startDate,
            endDate: form.endDate,
            amountCents,
            terms: form.terms.trim(),
            fileLabel:
              attachmentMode === 'link' ? 'Lien externe' : form.fileLabel.trim(),
            attachmentType: attachmentMode === 'link' ? 'link' : 'none',
            externalUrl: attachmentMode === 'link' ? form.externalUrl.trim() : '',
          });
        }
      } else {
        if (attachmentMode === 'file' && selectedFile) {
          const contentBase64 = await readFileAsBase64(selectedFile);
          await api.put(`/api/contracts/${editingContract.id}/attachment`, {
            fileName: selectedFile.name,
            mimeType: selectedFile.type || 'application/octet-stream',
            contentBase64,
          });
          await api.patch(`/api/contracts/${editingContract.id}`, {
            clientId: Number(form.clientId),
            title: form.title.trim(),
            status: form.status,
            signedDate: form.signedDate,
            startDate: form.startDate,
            endDate: form.endDate,
            amountCents,
            terms: form.terms.trim(),
          });
        } else {
          await api.patch(`/api/contracts/${editingContract.id}`, {
            clientId: Number(form.clientId),
            title: form.title.trim(),
            status: form.status,
            signedDate: form.signedDate,
            startDate: form.startDate,
            endDate: form.endDate,
            amountCents,
            terms: form.terms.trim(),
            attachmentType:
              attachmentMode === 'file' && editingContract.attachmentType === 'file'
                ? undefined
                : attachmentMode,
            externalUrl: attachmentMode === 'link' ? form.externalUrl.trim() : '',
            fileLabel:
              attachmentMode === 'none'
                ? form.fileLabel.trim()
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
          : t('Impossible d’enregistrer ce contrat.', 'Unable to save this contract.'),
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDownload = async (c: Contract) => {
    setBusyId(c.id);
    setActionError('');
    try {
      const res = await authFetch(`/api/contracts/${c.id}/download`);
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(
          (json && json.error) ||
            t('Téléchargement impossible.', 'Unable to download file.'),
        );
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = c.fileName || c.fileLabel || `${c.reference}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err: unknown) {
      setActionError(
        err instanceof Error
          ? err.message
          : t('Téléchargement impossible.', 'Unable to download file.'),
      );
    } finally {
      setBusyId(null);
    }
  };

  const handlePreview = async (c: Contract) => {
    setBusyId(c.id);
    setActionError('');
    try {
      const res = await authFetch(`/api/contracts/${c.id}/download?inline=1`);
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(
          (json && json.error) ||
            t('Aperçu indisponible.', 'Preview unavailable.'),
        );
      }
      const blob = await res.blob();
      const mimeType = c.mimeType || blob.type || 'application/octet-stream';
      const url = URL.createObjectURL(blob);
      setPreviewState((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return { url, name: c.fileName || c.title, mimeType };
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
            {t('Contrats', 'Contracts')}
          </h1>
          <p className="mt-1 text-sm text-[var(--kp-ink-muted)]">
            {t(
              'Centralisez vos engagements contractuels, copies signées (max 8 Mo), liens externes et alertes d’échéance.',
              'Centralize your contracts, signed copies (max 8 MB), external links, and renewal alerts.',
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          disabled={data.clients.length === 0}
          className={btnPrimary}
        >
          <Plus className="h-4 w-4" />
          {t('Nouveau contrat', 'New contract')}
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

      <div className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[var(--kp-border)] text-left text-xs font-medium text-[var(--kp-ink-muted)]">
              <th className="px-5 py-3">{t('Référence', 'Reference')}</th>
              <th className="px-3 py-3">{t('Contrat / Client', 'Contract / Client')}</th>
              <th className="px-3 py-3">{t('Période', 'Period')}</th>
              <th className="px-3 py-3">{t('Statut', 'Status')}</th>
              <th className="px-3 py-3 text-right">{t('Montant', 'Amount')}</th>
              <th className="px-5 py-3 text-right">{t('Actions', 'Actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--kp-border)]">
            {data.contracts.map((c) => {
              const days = daysUntil(c.endDate);
              const expiringSoon = days >= 0 && days <= 30 && c.status !== 'archive';
              const isFile = c.attachmentType === 'file';
              const safeLink = c.attachmentType === 'link' ? safeExternalUrl(c.externalUrl) : null;
              const canPreview = isFile && PREVIEWABLE_MIMES.has(c.mimeType || '');
              const hostLabel = safeLink ? getHostnameLabel(safeLink) : '';
              const isBusy = busyId === c.id;

              return (
                <tr key={c.id}>
                  <td className="px-5 py-3 font-mono text-xs font-medium text-[var(--kp-ink)] whitespace-nowrap">
                    {c.reference}
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex items-start gap-2">
                      {isFile ? (
                        <Paperclip className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#6B6BE8] dark:text-[#A5A5FF]" />
                      ) : safeLink ? (
                        <Link2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--kp-teal-ink)]" />
                      ) : null}
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[var(--kp-ink)]">{c.title}</div>
                        <div className="text-xs text-[var(--kp-ink-muted)] tabular-nums">
                          {clientById.get(c.clientId) ?? t('Client', 'Client')}
                          {isFile
                            ? ` · ${c.fileName || c.fileLabel}${c.fileSizeBytes ? ` (${formatBytes(c.fileSizeBytes, lang)})` : ''}`
                            : safeLink
                              ? ` · ${t('Lien externe', 'External link')}${hostLabel ? ` (${hostLabel})` : ''}`
                              : c.fileLabel
                                ? ` · ${c.fileLabel}`
                                : ''}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3 text-xs text-[var(--kp-ink-secondary)] whitespace-nowrap">
                    <div>
                      {formatDate(c.startDate)} → {formatDate(c.endDate)}
                    </div>
                    {expiringSoon && (
                      <div className="font-medium text-amber-700 dark:text-amber-300">
                        {lang === 'en'
                          ? `Expires in ${days} day${days > 1 ? 's' : ''}`
                          : `Expire dans ${days} jour${days > 1 ? 's' : ''}`}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    <select
                      value={c.status}
                      onChange={async (e) => {
                        await api.patch(`/api/contracts/${c.id}`, { status: e.target.value });
                        await onRefresh();
                      }}
                      className={`rounded border border-[var(--kp-border)] bg-transparent px-2 py-1 text-xs font-medium ${semanticTextColor(c.status)}`}
                    >
                      {Object.keys(CONTRACT_STATUS_I18N).map((k) => (
                        <option key={k} value={k}>
                          {translateStatus(CONTRACT_STATUS_I18N, k, lang)}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-xs font-semibold text-[var(--kp-ink)] tabular-nums whitespace-nowrap">
                    {formatCurrencyCompact(c.amountCents, currency)}
                  </td>
                  <td className="px-5 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2.5 text-xs">
                      {canPreview && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handlePreview(c)}
                          title={t('Aperçu', 'Preview')}
                          aria-label={t('Aperçu', 'Preview')}
                          className="inline-flex items-center gap-1 text-[#6B6BE8] dark:text-[#A5A5FF] hover:opacity-80 disabled:opacity-50"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {isFile && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDownload(c)}
                          title={t('Télécharger', 'Download')}
                          aria-label={t('Télécharger', 'Download')}
                          className="inline-flex items-center gap-1 text-[var(--kp-ink-secondary)] hover:text-[var(--kp-ink)] disabled:opacity-50"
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
                          className="inline-flex items-center gap-1 text-[var(--kp-teal-ink)] hover:opacity-80"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditModal(c)}
                        title={t('Modifier / joindre', 'Edit / attach')}
                        aria-label={t('Modifier', 'Edit')}
                        className="text-[var(--kp-ink-muted)] hover:text-[var(--kp-ink)]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.del(`/api/contracts/${c.id}`);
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
            {data.contracts.length === 0 && (
              <tr>
                <td colSpan={6} className="px-5 py-10 text-center text-xs text-[var(--kp-ink-muted)]">
                  {t('Aucun contrat enregistré pour le moment.', 'No contracts recorded yet.')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Create / Edit Contract Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editingContract
            ? t('Modifier le contrat', 'Edit contract')
            : t('Nouveau contrat', 'New contract')
        }
        subtitle={t(
          'Joignez la copie signée (PDF/scan jusqu’à 8 Mo) ou un lien DocuSign, Yousign, Drive…',
          'Attach the signed copy (PDF/scan up to 8 MB) or a DocuSign, Drive, or external link…',
        )}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="rounded-xl bg-[var(--kp-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--kp-danger)]">
              {formError}
            </div>
          )}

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
            <Field label={`${t('Montant contractuel', 'Contract value')} (${currency})`}>
              <input
                type="number"
                value={form.amountEur}
                onChange={(e) => setForm({ ...form, amountEur: e.target.value })}
                className={`${inputCls} font-mono`}
              />
            </Field>
          </div>
          <Field label={t('Intitulé', 'Title')}>
            <input
              required
              type="text"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className={inputCls}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={t('Date signature', 'Signed date')}>
              <input
                type="date"
                value={form.signedDate}
                onChange={(e) => setForm({ ...form, signedDate: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label={t('Début', 'Start')}>
              <input
                type="date"
                value={form.startDate}
                onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label={t('Fin', 'End')}>
              <input
                type="date"
                value={form.endDate}
                onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                className={inputCls}
              />
            </Field>
          </div>

          {/* Signed Copy Source Selector */}
          <div className="space-y-2.5 pt-1">
            <div className="text-xs font-medium text-[var(--kp-ink-secondary)]">
              {t('Copie du contrat signé', 'Signed contract copy')}
            </div>
            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[var(--kp-subtle)] p-1 text-xs">
              {(
                [
                  ['file', Paperclip, t('Fichier signé', 'File upload')],
                  ['link', Link2, t('Lien externe', 'External link')],
                  ['none', FileText, t('Sans fichier', 'No file')],
                ] as const
              ).map(([mode, Icon, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setAttachmentMode(mode);
                    setFormError('');
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 font-semibold transition-colors ${
                    attachmentMode === mode
                      ? 'bg-[var(--kp-surface)] text-[var(--kp-ink)] shadow-xs'
                      : 'text-[var(--kp-ink-secondary)] hover:text-[var(--kp-ink)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              ))}
            </div>

            {attachmentMode === 'file' && (
              <div className="space-y-1.5">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragActive(false);
                    applySelectedFile(e.dataTransfer.files?.[0] ?? null);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-5 text-center transition-colors ${
                    dragActive
                      ? 'border-[#6B6BE8] bg-[#6B6BE8]/5'
                      : 'border-[var(--kp-border)] bg-[var(--kp-canvas)]/60 hover:border-[#6B6BE8]/60'
                  }`}
                >
                  <Upload className="h-5 w-5 text-[#6B6BE8] dark:text-[#A5A5FF]" />
                  {selectedFile ? (
                    <>
                      <div className="mt-1.5 text-xs font-semibold text-[var(--kp-ink)] break-all">
                        {selectedFile.name}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[var(--kp-ink-muted)] tabular-nums">
                        {formatBytes(selectedFile.size, lang)} ·{' '}
                        {t('Cliquer pour remplacer', 'Click to replace')}
                      </div>
                    </>
                  ) : editingContract?.attachmentType === 'file' ? (
                    <>
                      <div className="mt-1.5 text-xs font-semibold text-[var(--kp-ink)] break-all">
                        {t('Fichier actuel :', 'Current file:')}{' '}
                        {editingContract.fileName || editingContract.fileLabel}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[var(--kp-ink-muted)]">
                        {t(
                          'Glissez un nouveau fichier pour le remplacer (max 8 Mo)',
                          'Drop a new file to replace it (max 8 MB)',
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="mt-1.5 text-xs font-semibold text-[var(--kp-ink)]">
                        {t(
                          'Glissez le contrat signé ici ou cliquez (optionnel)',
                          'Drop the signed contract here or click (optional)',
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[var(--kp-ink-muted)]">
                        {t(
                          'PDF, PNG, JPG, Word, ZIP… · Max 8 Mo',
                          'PDF, PNG, JPG, Word, ZIP… · Max 8 MB',
                        )}
                      </div>
                    </>
                  )}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={ACCEPTED_FILE_INPUT}
                    className="hidden"
                    onChange={(e) => applySelectedFile(e.target.files?.[0] ?? null)}
                  />
                </div>
                {selectedFile && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFile(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    className="text-[11px] font-medium text-[var(--kp-ink-muted)] hover:text-[var(--kp-danger)]"
                  >
                    {t('Retirer le fichier sélectionné', 'Remove selected file')}
                  </button>
                )}
              </div>
            )}

            {attachmentMode === 'link' && (
              <Field label={t('URL du contrat (DocuSign, Yousign, Drive…)', 'Contract URL (DocuSign, Drive, etc.)')}>
                <input
                  required
                  type="url"
                  value={form.externalUrl}
                  onChange={(e) => setForm({ ...form, externalUrl: e.target.value })}
                  className={inputCls}
                  placeholder="https://..."
                />
              </Field>
            )}

            {attachmentMode === 'none' && (
              <Field label={t('Libellé indicatif (optionnel)', 'File reference label (optional)')}>
                <input
                  type="text"
                  value={form.fileLabel}
                  onChange={(e) => setForm({ ...form, fileLabel: e.target.value })}
                  className={inputCls}
                  placeholder={t('Ex. Contrat_signe.pdf', 'e.g. Signed_contract.pdf')}
                />
              </Field>
            )}
          </div>

          <Field label={t('Conditions particulières', 'Special terms')}>
            <textarea
              rows={2}
              value={form.terms}
              onChange={(e) => setForm({ ...form, terms: e.target.value })}
              className={inputCls}
            />
          </Field>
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
                : editingContract
                  ? t('Mettre à jour', 'Update')
                  : t('Enregistrer', 'Save')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Safe In-App Preview Modal for Signed PDF / Scan Images */}
      <Modal
        open={Boolean(previewState)}
        onClose={closePreview}
        title={previewState?.name || t('Aperçu du contrat', 'Contract preview')}
        size="xl"
      >
        {previewState && (
          <div className="space-y-4">
            <div className="overflow-hidden rounded-xl border border-[var(--kp-border)] bg-[var(--kp-canvas)]">
              {previewState.mimeType === 'application/pdf' ? (
                <iframe
                  src={previewState.url}
                  title={previewState.name}
                  className="h-[65vh] w-full"
                />
              ) : (
                <div className="flex max-h-[65vh] items-center justify-center overflow-auto p-4">
                  <img
                    src={previewState.url}
                    alt={previewState.name}
                    className="max-h-[60vh] max-w-full rounded-lg object-contain"
                  />
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <a
                href={previewState.url}
                download={previewState.name}
                className={btnPrimary}
              >
                <Download className="h-3.5 w-3.5" />
                {t('Télécharger', 'Download')}
              </a>
              <button type="button" onClick={closePreview} className={btnSecondary}>
                {t('Fermer', 'Close')}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
