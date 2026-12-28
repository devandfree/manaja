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
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { DocumentAttachmentType, DocumentItem, WorkspaceSnapshot } from '../types/app.ts';
import { DOC_CATEGORIES, formatDate } from '../lib/format.ts';
import { api } from '../lib/api.ts';
import { authFetch } from '../lib/firebase.ts';
import { useI18n } from '../lib/i18n.tsx';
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

export function DocumentsView({
  data,
  onRefresh,
}: {
  data: WorkspaceSnapshot;
  onRefresh: () => Promise<void>;
}) {
  const { lang, t } = useI18n();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [search, setSearch] = useState('');
  const [folder, setFolder] = useState('Tous');
  const [showArchived, setShowArchived] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingDoc, setEditingDoc] = useState<DocumentItem | null>(null);
  const [attachmentMode, setAttachmentMode] = useState<DocumentAttachmentType>('file');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busyDocId, setBusyDocId] = useState<number | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [previewState, setPreviewState] = useState<{
    url: string;
    name: string;
    mimeType: string;
    docId: number;
  } | null>(null);

  const [form, setForm] = useState({
    name: '',
    folder: 'Général',
    category: DOC_CATEGORIES[3],
    clientId: '',
    missionId: '',
    externalUrl: '',
    fileSizeLabel: '',
    sharedWithClient: false,
    contentNote: '',
  });

  useEffect(() => {
    return () => {
      if (previewState?.url) URL.revokeObjectURL(previewState.url);
    };
  }, [previewState]);

  const folders = useMemo(
    () => ['Tous', ...Array.from(new Set(data.documents.map((d) => d.folder)))],
    [data.documents],
  );
  const clientById = useMemo(
    () => new Map(data.clients.map((c) => [c.id, c.companyName])),
    [data.clients],
  );

  const filtered = data.documents.filter((d) => {
    if (d.archived !== showArchived) return false;
    if (folder !== 'Tous' && d.folder !== folder) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      d.name.toLowerCase().includes(q) ||
      d.category.toLowerCase().includes(q) ||
      d.folder.toLowerCase().includes(q) ||
      (d.fileName || '').toLowerCase().includes(q)
    );
  });

  const openCreateModal = () => {
    setEditingDoc(null);
    setAttachmentMode('file');
    setSelectedFile(null);
    setFormError('');
    setForm({
      name: '',
      folder: 'Général',
      category: DOC_CATEGORIES[3],
      clientId: '',
      missionId: '',
      externalUrl: '',
      fileSizeLabel: '',
      sharedWithClient: false,
      contentNote: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (doc: DocumentItem) => {
    setEditingDoc(doc);
    const mode: DocumentAttachmentType =
      doc.attachmentType === 'file' || doc.attachmentType === 'link'
        ? doc.attachmentType
        : 'none';
    setAttachmentMode(mode);
    setSelectedFile(null);
    setFormError('');
    setForm({
      name: doc.name,
      folder: doc.folder,
      category: doc.category,
      clientId: doc.clientId ? String(doc.clientId) : '',
      missionId: doc.missionId ? String(doc.missionId) : '',
      externalUrl: doc.externalUrl || '',
      fileSizeLabel: doc.fileSizeLabel === '—' ? '' : doc.fileSizeLabel,
      sharedWithClient: doc.sharedWithClient,
      contentNote: doc.contentNote || '',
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
          'Ce fichier dépasse la limite de 8 Mo. Utilisez l’onglet « Lien externe » (Google Drive, Dropbox, OneDrive…).',
          'This file exceeds the 8 MB limit. Use the "External link" option instead (Google Drive, Dropbox, OneDrive…).',
        ),
      );
      return;
    }
    setSelectedFile(file);
    setForm((prev) => ({
      ...prev,
      name: prev.name.trim() ? prev.name : file.name,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const trimmedName = form.name.trim();
    const trimmedFolder = form.folder.trim() || 'Général';
    const clientId = form.clientId ? Number(form.clientId) : null;
    const missionId = form.missionId ? Number(form.missionId) : null;

    if (attachmentMode === 'link' && !safeExternalUrl(form.externalUrl)) {
      setFormError(
        t(
          'Veuillez saisir un lien valide commençant par https:// ou http://.',
          'Please enter a valid URL starting with https:// or http://.',
        ),
      );
      return;
    }

    if (!editingDoc && attachmentMode === 'file' && !selectedFile) {
      setFormError(
        t(
          'Sélectionnez un fichier à joindre ou choisissez « Lien externe » / « Fiche seule ».',
          'Select a file to attach, or switch to "External link" / "Metadata only".',
        ),
      );
      return;
    }

    if (!trimmedName && !selectedFile) {
      setFormError(t('Veuillez indiquer un nom de document.', 'Please provide a document name.'));
      return;
    }

    setSaving(true);
    try {
      if (!editingDoc) {
        if (attachmentMode === 'file' && selectedFile) {
          const contentBase64 = await readFileAsBase64(selectedFile);
          await api.post('/api/documents/upload', {
            name: trimmedName || selectedFile.name,
            folder: trimmedFolder,
            category: form.category,
            clientId,
            missionId,
            sharedWithClient: form.sharedWithClient,
            contentNote: form.contentNote.trim(),
            fileName: selectedFile.name,
            mimeType: selectedFile.type || 'application/octet-stream',
            contentBase64,
          });
        } else {
          await api.post('/api/documents', {
            name: trimmedName,
            folder: trimmedFolder,
            category: form.category,
            clientId,
            missionId,
            attachmentType: attachmentMode,
            externalUrl: attachmentMode === 'link' ? form.externalUrl.trim() : '',
            fileSizeLabel:
              attachmentMode === 'link'
                ? 'Lien externe'
                : form.fileSizeLabel.trim() || '—',
            sharedWithClient: form.sharedWithClient,
            contentNote: form.contentNote.trim(),
          });
        }
      } else {
        if (attachmentMode === 'file' && selectedFile) {
          const contentBase64 = await readFileAsBase64(selectedFile);
          await api.put(`/api/documents/${editingDoc.id}/attachment`, {
            fileName: selectedFile.name,
            mimeType: selectedFile.type || 'application/octet-stream',
            contentBase64,
          });
          await api.patch(`/api/documents/${editingDoc.id}`, {
            name: trimmedName || selectedFile.name,
            folder: trimmedFolder,
            category: form.category,
            clientId,
            missionId,
            sharedWithClient: form.sharedWithClient,
            contentNote: form.contentNote.trim(),
          });
        } else {
          await api.patch(`/api/documents/${editingDoc.id}`, {
            name: trimmedName,
            folder: trimmedFolder,
            category: form.category,
            clientId,
            missionId,
            attachmentType:
              attachmentMode === 'file' && editingDoc.attachmentType === 'file'
                ? undefined
                : attachmentMode,
            externalUrl: attachmentMode === 'link' ? form.externalUrl.trim() : '',
            fileSizeLabel:
              attachmentMode === 'none'
                ? form.fileSizeLabel.trim() || '—'
                : attachmentMode === 'link'
                  ? 'Lien externe'
                  : undefined,
            sharedWithClient: form.sharedWithClient,
            contentNote: form.contentNote.trim(),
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
          : t('Impossible d’enregistrer ce document.', 'Unable to save this document.'),
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDownload = async (doc: DocumentItem) => {
    setBusyDocId(doc.id);
    setActionError('');
    try {
      const res = await authFetch(`/api/documents/${doc.id}/download`);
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
      a.download = doc.fileName || doc.name || 'document';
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
      setBusyDocId(null);
    }
  };

  const handlePreview = async (doc: DocumentItem) => {
    setBusyDocId(doc.id);
    setActionError('');
    try {
      const res = await authFetch(`/api/documents/${doc.id}/download?inline=1`);
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(
          (json && json.error) ||
            t('Aperçu indisponible.', 'Preview unavailable.'),
        );
      }
      const blob = await res.blob();
      const mimeType = doc.mimeType || blob.type || 'application/octet-stream';
      const url = URL.createObjectURL(blob);
      setPreviewState((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return { url, name: doc.fileName || doc.name, mimeType, docId: doc.id };
      });
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : t('Aperçu indisponible.', 'Preview unavailable.'),
      );
    } finally {
      setBusyDocId(null);
    }
  };

  const toggleShare = async (d: DocumentItem) => {
    await api.patch(`/api/documents/${d.id}`, { sharedWithClient: !d.sharedWithClient });
    await onRefresh();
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
            {t('Gestion documentaire', 'Document vault')}
          </h1>
          <p className="mt-1 text-sm text-[var(--kp-ink-muted)]">
            {t(
              'Ajoutez vos pièces jointes (jusqu’à 8 Mo) ou liens externes, classez-les et partagez-les dans le portail client.',
              'Attach files (up to 8 MB) or external links, organize them, and share them on the client portal.',
            )}
          </p>
        </div>
        <button type="button" onClick={openCreateModal} className={btnPrimary}>
          <Plus className="h-4 w-4" />
          {t('Ajouter un document', 'Add document')}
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

      <div className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--kp-border)] px-5 py-3">
          <div className="flex flex-wrap items-center gap-1 rounded-xl bg-[var(--kp-subtle)] p-0.5 text-xs">
            {folders.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFolder(f)}
                className={`rounded px-2.5 py-1 font-medium ${folder === f ? 'bg-[var(--kp-surface)] text-[var(--kp-ink)] shadow-xs' : 'text-[var(--kp-ink-secondary)] hover:text-[var(--kp-ink)]'}`}
              >
                {f === 'Tous' ? t('Tous', 'All') : f}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-1.5 text-xs text-[var(--kp-ink-secondary)]">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(e) => setShowArchived(e.target.checked)}
                className="rounded border-[var(--kp-border-strong)] text-[#6B6BE8] dark:text-[#A5A5FF]"
              />
              {t('Archives', 'Archived')}
            </label>
            <div className="relative w-52">
              <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--kp-ink-muted)]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('Rechercher…', 'Search…')}
                className="w-full rounded-md border border-[var(--kp-border)] bg-transparent py-1.5 pl-8 pr-2 text-xs text-[var(--kp-ink)]"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--kp-border)] text-left text-xs font-medium text-[var(--kp-ink-muted)]">
                <th className="px-5 py-3">{t('Document', 'Document')}</th>
                <th className="px-3 py-3">{t('Dossier / Catégorie', 'Folder / Category')}</th>
                <th className="px-3 py-3">{t('Client', 'Client')}</th>
                <th className="px-3 py-3">{t('Accès client', 'Client access')}</th>
                <th className="px-3 py-3">{t('Ajouté le', 'Added on')}</th>
                <th className="px-5 py-3 text-right">{t('Actions', 'Actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--kp-border)]">
              {filtered.map((d) => {
                const isFile = d.attachmentType === 'file';
                const safeLink = d.attachmentType === 'link' ? safeExternalUrl(d.externalUrl) : null;
                const canPreview = isFile && PREVIEWABLE_MIMES.has(d.mimeType);
                const hostLabel = safeLink ? getHostnameLabel(safeLink) : '';
                const isBusy = busyDocId === d.id;

                return (
                  <tr key={d.id}>
                    <td className="px-5 py-3">
                      <div className="flex items-start gap-2.5">
                        {isFile ? (
                          <Paperclip className="mt-0.5 h-4 w-4 shrink-0 text-[#6B6BE8] dark:text-[#A5A5FF]" />
                        ) : safeLink ? (
                          <Link2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--kp-teal-ink)]" />
                        ) : (
                          <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[var(--kp-ink-muted)]" />
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-[var(--kp-ink)] truncate max-w-[260px]">
                            {d.name}
                          </div>
                          <div className="text-[11px] text-[var(--kp-ink-muted)] tabular-nums">
                            {isFile
                              ? `${d.fileSizeBytes ? formatBytes(d.fileSizeBytes, lang) : d.fileSizeLabel}${d.fileName && d.fileName !== d.name ? ` · ${d.fileName}` : ''}`
                              : safeLink
                                ? `${t('Lien externe', 'External link')}${hostLabel ? ` · ${hostLabel}` : ''}`
                                : d.fileSizeLabel || '—'}
                          </div>
                          {d.contentNote && (
                            <div className="mt-0.5 text-[11px] text-[var(--kp-ink-secondary)] line-clamp-1 max-w-[280px]">
                              {d.contentNote}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-xs text-[var(--kp-ink-secondary)] whitespace-nowrap">
                      {d.folder} · {d.category}
                    </td>
                    <td className="px-3 py-3 text-xs text-[var(--kp-ink-secondary)] whitespace-nowrap">
                      {d.clientId ? clientById.get(d.clientId) : '—'}
                    </td>
                    <td className="px-3 py-3 text-xs whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => toggleShare(d)}
                        className={`font-medium hover:underline ${d.sharedWithClient ? 'text-[var(--kp-teal-ink)]' : 'text-[var(--kp-ink-muted)]'}`}
                      >
                        {d.sharedWithClient
                          ? t('Partagé portail', 'Shared on portal')
                          : t('Privé', 'Private')}
                      </button>
                    </td>
                    <td className="px-3 py-3 font-mono text-xs text-[var(--kp-ink-muted)] tabular-nums whitespace-nowrap">
                      {formatDate(d.createdAt)}
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2.5 text-xs">
                        {canPreview && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handlePreview(d)}
                            title={t('Aperçu', 'Preview')}
                            aria-label={t('Aperçu', 'Preview')}
                            className="inline-flex items-center gap-1 text-[#6B6BE8] dark:text-[#A5A5FF] hover:opacity-80 disabled:opacity-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span className="hidden xl:inline">{t('Aperçu', 'Preview')}</span>
                          </button>
                        )}
                        {isFile && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDownload(d)}
                            title={t('Télécharger', 'Download')}
                            aria-label={t('Télécharger', 'Download')}
                            className="inline-flex items-center gap-1 text-[var(--kp-ink-secondary)] hover:text-[var(--kp-ink)] disabled:opacity-50"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span className="hidden xl:inline">{t('Télécharger', 'Download')}</span>
                          </button>
                        )}
                        {safeLink && (
                          <a
                            href={safeLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[var(--kp-teal-ink)] hover:opacity-80"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            <span className="hidden xl:inline">{t('Ouvrir', 'Open')}</span>
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditModal(d)}
                          title={t('Modifier / joindre', 'Edit / attach')}
                          aria-label={t('Modifier', 'Edit')}
                          className="text-[var(--kp-ink-muted)] hover:text-[var(--kp-ink)]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await api.patch(`/api/documents/${d.id}`, { archived: !d.archived });
                            await onRefresh();
                          }}
                          className="text-[var(--kp-ink-secondary)] hover:text-[var(--kp-ink)]"
                        >
                          {d.archived ? t('Restaurer', 'Restore') : t('Archiver', 'Archive')}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await api.del(`/api/documents/${d.id}`);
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
                  <td colSpan={6} className="px-5 py-10 text-center text-xs text-[var(--kp-ink-muted)]">
                    {t('Aucun document trouvé.', 'No documents found.')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Document Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editingDoc
            ? t('Modifier le document', 'Edit document')
            : t('Ajouter un document', 'Add document')
        }
        subtitle={t(
          'Importez un fichier (max 8 Mo) ou associez un lien Google Drive, Dropbox, OneDrive…',
          'Upload a file (max 8 MB) or link to Google Drive, Dropbox, OneDrive…',
        )}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="rounded-xl bg-[var(--kp-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--kp-danger)]">
              {formError}
            </div>
          )}

          {/* Segmented Source Selector */}
          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[var(--kp-subtle)] p-1 text-xs">
            {(
              [
                ['file', Paperclip, t('Fichier joint', 'File upload')],
                ['link', Link2, t('Lien externe', 'External link')],
                ['none', FileText, t('Fiche seule', 'Metadata only')],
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
            <div className="space-y-2">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  const dropped = e.dataTransfer.files?.[0] ?? null;
                  applySelectedFile(dropped);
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
                className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-6 text-center transition-colors ${
                  dragActive
                    ? 'border-[#6B6BE8] bg-[#6B6BE8]/5'
                    : 'border-[var(--kp-border)] bg-[var(--kp-canvas)]/60 hover:border-[#6B6BE8]/60'
                }`}
              >
                <Upload className="h-5 w-5 text-[#6B6BE8] dark:text-[#A5A5FF]" />
                {selectedFile ? (
                  <>
                    <div className="mt-2 text-xs font-semibold text-[var(--kp-ink)] break-all">
                      {selectedFile.name}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[var(--kp-ink-muted)] tabular-nums">
                      {formatBytes(selectedFile.size, lang)} ·{' '}
                      {t('Cliquer pour remplacer', 'Click to replace')}
                    </div>
                  </>
                ) : editingDoc?.attachmentType === 'file' ? (
                  <>
                    <div className="mt-2 text-xs font-semibold text-[var(--kp-ink)] break-all">
                      {t('Fichier actuel :', 'Current file:')}{' '}
                      {editingDoc.fileName || editingDoc.name}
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
                    <div className="mt-2 text-xs font-semibold text-[var(--kp-ink)]">
                      {t(
                        'Glissez un fichier ici ou cliquez pour parcourir',
                        'Drag a file here or click to browse',
                      )}
                    </div>
                    <div className="mt-1 text-[11px] text-[var(--kp-ink-muted)]">
                      {t(
                        'PDF, PNG, JPG, Word, Excel, PowerPoint, TXT, CSV, ZIP · Max 8 Mo',
                        'PDF, PNG, JPG, Word, Excel, PowerPoint, TXT, CSV, ZIP · Max 8 MB',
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
            <Field label={t('URL du document (Drive, Dropbox, OneDrive, Notion…)', 'Document URL (Drive, Dropbox, OneDrive, Notion…)')}>
              <input
                required
                type="url"
                value={form.externalUrl}
                onChange={(e) => setForm({ ...form, externalUrl: e.target.value })}
                className={inputCls}
                placeholder="https://drive.google.com/..."
              />
            </Field>
          )}

          <Field label={t('Nom du document', 'Document name')}>
            <input
              required={attachmentMode !== 'file' || !selectedFile}
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className={inputCls}
              placeholder={t('Ex. Rapport_Final_2026.pdf', 'e.g. Final_Report_2026.pdf')}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('Dossier', 'Folder')}>
              <input
                type="text"
                value={form.folder}
                onChange={(e) => setForm({ ...form, folder: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label={t('Catégorie', 'Category')}>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className={inputCls}
              >
                {DOC_CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
            <Field label={t('Client associé', 'Linked client')}>
              <select
                value={form.clientId}
                onChange={(e) => setForm({ ...form, clientId: e.target.value })}
                className={inputCls}
              >
                <option value="">{t('Interne / Aucun client', 'Internal / No client')}</option>
                {data.clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.companyName}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('Mission associée', 'Linked mission')}>
              <select
                value={form.missionId}
                onChange={(e) => setForm({ ...form, missionId: e.target.value })}
                className={inputCls}
              >
                <option value="">{t('Aucune mission', 'No mission')}</option>
                {data.missions.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          {attachmentMode === 'none' && (
            <Field label={t('Taille indicative', 'Estimated size')}>
              <input
                type="text"
                value={form.fileSizeLabel}
                onChange={(e) => setForm({ ...form, fileSizeLabel: e.target.value })}
                placeholder={t('Ex. 450 Ko', 'e.g. 450 KB')}
                className={inputCls}
              />
            </Field>
          )}

          <Field label={t('Synthèse / note', 'Summary / note')}>
            <textarea
              rows={2}
              value={form.contentNote}
              onChange={(e) => setForm({ ...form, contentNote: e.target.value })}
              className={inputCls}
            />
          </Field>

          <label className="inline-flex items-center gap-2 text-xs text-[var(--kp-ink-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={form.sharedWithClient}
              onChange={(e) => setForm({ ...form, sharedWithClient: e.target.checked })}
              className="rounded border-[var(--kp-border-strong)] text-[#6B6BE8] dark:text-[#A5A5FF]"
            />
            {t(
              'Partager ce document dans le portail client',
              'Share this document on the client portal',
            )}
          </label>

          <div className="flex justify-end gap-2 pt-1">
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
                : editingDoc
                  ? t('Mettre à jour', 'Update')
                  : t('Enregistrer', 'Save')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Safe In-App Preview Modal for PDF & Raster Images */}
      <Modal
        open={Boolean(previewState)}
        onClose={closePreview}
        title={previewState?.name || t('Aperçu du document', 'Document preview')}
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
