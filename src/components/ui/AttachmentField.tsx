import { useRef, useState } from 'react';
import { Download, FileText, Link2, Paperclip, Upload } from 'lucide-react';
import type { DocumentAttachmentType } from '../../types/app.ts';
import { useI18n } from '../../lib/i18n.tsx';
import { btnPrimary, btnSecondary, Field, inputCls, Modal } from './Modal.tsx';

export const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024;
export const ACCEPTED_ATTACHMENT_INPUT =
  '.pdf,.png,.jpg,.jpeg,.webp,.gif,.txt,.csv,.rtf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.zip';
export const PREVIEWABLE_ATTACHMENT_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

export function safeExternalUrl(raw?: string): string | null {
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

export function getHostnameLabel(raw?: string): string {
  const safe = safeExternalUrl(raw);
  if (!safe) return '';
  try {
    return new URL(safe).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function formatAttachmentBytes(bytes: number, lang: 'fr' | 'en'): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} ${lang === 'en' ? 'B' : 'o'}`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} ${lang === 'en' ? 'KB' : 'Ko'}`;
  const value = (bytes / (1024 * 1024)).toFixed(1);
  return `${lang === 'en' ? value : value.replace('.', ',')} ${lang === 'en' ? 'MB' : 'Mo'}`;
}

export function readAttachmentAsBase64(file: File): Promise<string> {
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

export function AttachmentField({
  label,
  mode,
  onModeChange,
  selectedFile,
  onSelectFile,
  existingFileName,
  externalUrl,
  onExternalUrlChange,
  fallbackLabel,
  onFallbackLabelChange,
  fallbackLabelTitle,
  fallbackPlaceholder,
  linkPlaceholder,
  onError,
}: {
  label: string;
  mode: DocumentAttachmentType;
  onModeChange: (next: DocumentAttachmentType) => void;
  selectedFile: File | null;
  onSelectFile: (file: File | null) => void;
  existingFileName?: string;
  externalUrl: string;
  onExternalUrlChange: (value: string) => void;
  fallbackLabel: string;
  onFallbackLabelChange: (value: string) => void;
  fallbackLabelTitle: string;
  fallbackPlaceholder: string;
  linkPlaceholder?: string;
  onError: (msg: string) => void;
}) {
  const { lang, t } = useI18n();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const handleFile = (file: File | null) => {
    onError('');
    if (!file) {
      onSelectFile(null);
      return;
    }
    if (file.size === 0) {
      onError(t('Le fichier sélectionné est vide.', 'The selected file is empty.'));
      return;
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      onError(
        t(
          'Ce fichier dépasse la limite de 8 Mo. Utilisez l’onglet « Lien externe ».',
          'This file exceeds the 8 MB limit. Use the "External link" option instead.',
        ),
      );
      return;
    }
    onSelectFile(file);
  };

  return (
    <div className="space-y-2.5">
      <div className="text-xs font-medium text-[var(--kp-ink-secondary)]">{label}</div>
      <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[var(--kp-subtle)] p-1 text-xs">
        {(
          [
            ['file', Paperclip, t('Fichier joint', 'File upload')],
            ['link', Link2, t('Lien externe', 'External link')],
            ['none', FileText, t('Libellé seul', 'Label only')],
          ] as const
        ).map(([m, Icon, txt]) => (
          <button
            key={m}
            type="button"
            onClick={() => {
              onModeChange(m);
              onError('');
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 font-semibold transition-colors ${
              mode === m
                ? 'bg-[var(--kp-surface)] text-[var(--kp-ink)] shadow-xs'
                : 'text-[var(--kp-ink-secondary)] hover:text-[var(--kp-ink)]'
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{txt}</span>
          </button>
        ))}
      </div>

      {mode === 'file' && (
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
              handleFile(e.dataTransfer.files?.[0] ?? null);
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
                  {formatAttachmentBytes(selectedFile.size, lang)} ·{' '}
                  {t('Cliquer pour remplacer', 'Click to replace')}
                </div>
              </>
            ) : existingFileName ? (
              <>
                <div className="mt-1.5 text-xs font-semibold text-[var(--kp-ink)] break-all">
                  {t('Fichier actuel :', 'Current file:')} {existingFileName}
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
                    'Glissez un fichier ici ou cliquez pour parcourir (optionnel)',
                    'Drag a file here or click to browse (optional)',
                  )}
                </div>
                <div className="mt-0.5 text-[11px] text-[var(--kp-ink-muted)]">
                  {t(
                    'PDF, PNG, JPG, Word, Excel, ZIP… · Max 8 Mo',
                    'PDF, PNG, JPG, Word, Excel, ZIP… · Max 8 MB',
                  )}
                </div>
              </>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_ATTACHMENT_INPUT}
              className="hidden"
              onChange={(e) => handleFile(e.target.files?.[0] ?? null)}
            />
          </div>
          {selectedFile && (
            <button
              type="button"
              onClick={() => {
                onSelectFile(null);
                if (fileInputRef.current) fileInputRef.current.value = '';
              }}
              className="text-[11px] font-medium text-[var(--kp-ink-muted)] hover:text-[var(--kp-danger)]"
            >
              {t('Retirer le fichier sélectionné', 'Remove selected file')}
            </button>
          )}
        </div>
      )}

      {mode === 'link' && (
        <Field label={t('URL externe (Drive, Dropbox, Figma, Notion…)', 'External URL (Drive, Dropbox, Figma, Notion…)')}>
          <input
            required
            type="url"
            value={externalUrl}
            onChange={(e) => onExternalUrlChange(e.target.value)}
            className={inputCls}
            placeholder={linkPlaceholder || 'https://...'}
          />
        </Field>
      )}

      {mode === 'none' && (
        <Field label={fallbackLabelTitle}>
          <input
            type="text"
            value={fallbackLabel}
            onChange={(e) => onFallbackLabelChange(e.target.value)}
            className={inputCls}
            placeholder={fallbackPlaceholder}
          />
        </Field>
      )}
    </div>
  );
}

export function AttachmentPreviewModal({
  preview,
  onClose,
}: {
  preview: { url: string; name: string; mimeType: string } | null;
  onClose: () => void;
}) {
  const { t } = useI18n();
  return (
    <Modal
      open={Boolean(preview)}
      onClose={onClose}
      title={preview?.name || t('Aperçu du fichier', 'File preview')}
      size="xl"
    >
      {preview && (
        <div className="space-y-4">
          <div className="overflow-hidden rounded-xl border border-[var(--kp-border)] bg-[var(--kp-canvas)]">
            {preview.mimeType === 'application/pdf' ? (
              <iframe src={preview.url} title={preview.name} className="h-[65vh] w-full" />
            ) : (
              <div className="flex max-h-[65vh] items-center justify-center overflow-auto p-4">
                <img
                  src={preview.url}
                  alt={preview.name}
                  className="max-h-[60vh] max-w-full rounded-lg object-contain"
                />
              </div>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <a href={preview.url} download={preview.name} className={btnPrimary}>
              <Download className="h-3.5 w-3.5" />
              {t('Télécharger', 'Download')}
            </a>
            <button type="button" onClick={onClose} className={btnSecondary}>
              {t('Fermer', 'Close')}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
