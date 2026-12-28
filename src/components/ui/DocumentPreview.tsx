import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Printer, X } from 'lucide-react';
import type { Client, Invoice, Quote, Workspace } from '../../types/app.ts';
import { formatCurrency, formatDate } from '../../lib/format.ts';
import {
  BILLING_UNIT_I18N,
  INVOICE_STATUS_I18N,
  QUOTE_STATUS_I18N,
  translateStatus,
  useI18n,
} from '../../lib/i18n.tsx';
import { downloadDocumentPdf } from '../../lib/pdf.ts';
import { safeHexColor, safeLogoDataUrl } from '../../lib/branding.ts';

interface DocumentPreviewProps {
  kind: 'quote' | 'invoice';
  doc: Quote | Invoice;
  client: Client | undefined;
  workspace: Workspace;
  onClose: () => void;
}

export function DocumentPreview({
  kind,
  doc,
  client,
  workspace,
  onClose,
}: DocumentPreviewProps) {
  const { lang, t } = useI18n();
  const [pdfMessage, setPdfMessage] = useState('');
  const isQuote = kind === 'quote';
  const invoice = isQuote ? null : (doc as Invoice);
  const quote = isQuote ? (doc as Quote) : null;
  const accentColor = safeHexColor(workspace.pdfAccentColor);
  const logoSrc = safeLogoDataUrl(workspace.logoDataUrl);
  const defaultTermsFallback = isQuote
    ? workspace.defaultQuoteTerms?.trim() ||
      t(
        'Acompte de 30 % à la signature. Validité 30 jours.',
        '30% deposit upon signature. Valid for 30 days.',
      )
    : workspace.defaultInvoiceTerms?.trim() ||
      t(
        'Règlement par virement bancaire à 30 jours date de facture.',
        'Payment by bank transfer within 30 days of invoice date.',
      );

  useEffect(() => {
    document.body.classList.add('printing-document-open');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.classList.remove('printing-document-open');
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const docTypeLabel = isQuote
    ? t('Devis commercial', 'Commercial quote')
    : invoice?.type === 'avoir'
      ? t('Avoir', 'Credit note')
      : invoice?.type === 'acompte'
        ? t('Facture d’acompte', 'Deposit invoice')
        : t('Facture', 'Invoice');

  const statusLabel = isQuote
    ? translateStatus(QUOTE_STATUS_I18N, doc.status, lang)
    : translateStatus(INVOICE_STATUS_I18N, doc.status, lang);

  const handleDownloadPdf = () => {
    try {
      downloadDocumentPdf(kind, doc, client, workspace);
      setPdfMessage(
        lang === 'en'
          ? `PDF ${doc.reference}.pdf downloaded.`
          : `PDF ${doc.reference}.pdf téléchargé.`,
      );
      setTimeout(() => setPdfMessage(''), 3500);
    } catch (err) {
      console.error('PDF export failed:', err);
      setPdfMessage(
        t(
          'Impossible de générer le PDF. Essayez le bouton Imprimer.',
          'Unable to generate PDF. Try the Print button.',
        ),
      );
    }
  };

  const handlePrint = () => {
    try {
      window.print();
    } catch {
      downloadDocumentPdf(kind, doc, client, workspace);
    }
  };

  return createPortal(
    <div
      className="print-portal-overlay fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-[#1A173B]/55 p-4 pt-8 pb-12 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="print-only-sheet w-full max-w-3xl overflow-hidden rounded-[26px] border border-[var(--kp-border)] bg-white shadow-2xl">
        {/* Toolbar hidden when printing */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--kp-border)] bg-[var(--kp-surface)] px-6 py-3.5 no-print">
          <div className="text-xs font-medium text-[var(--kp-ink-secondary)]">
            {t('Aperçu', 'Preview')} · {doc.reference} · {statusLabel}
            {pdfMessage && (
              <span className="ml-2 font-semibold text-[var(--kp-teal-ink)]">{pdfMessage}</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-2 rounded-xl bg-[#6B6BE8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5858D6] transition-colors whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              {t('Télécharger PDF', 'Download PDF')}
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--kp-border)] bg-[var(--kp-canvas)] px-3.5 py-2 text-xs font-semibold text-[var(--kp-ink-secondary)] hover:bg-[var(--kp-subtle)] transition-colors whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5" />
              {t('Imprimer', 'Print')}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('Fermer l’aperçu', 'Close preview')}
              className="rounded-xl p-1.5 text-[var(--kp-ink-muted)] hover:bg-[var(--kp-subtle)] hover:text-[var(--kp-ink)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Printable Document Sheet — always white background */}
        <div className="bg-white text-slate-900">
          <div className="h-1.5 w-full" style={{ backgroundColor: accentColor }} />
          <div className="p-8 sm:p-12">
          <div className="flex flex-col justify-between gap-6 border-b border-slate-200 pb-8 sm:flex-row">
            <div>
              {logoSrc && (
                <img
                  src={logoSrc}
                  alt={workspace.name}
                  className="mb-3 h-12 max-w-[180px] object-contain object-left"
                />
              )}
              <div
                className="font-display text-xl font-bold tracking-tight"
                style={{ color: accentColor }}
              >
                {workspace.name}
              </div>
              <div className="mt-1 text-xs text-slate-600 space-y-0.5">
                {workspace.legalName && <div>{workspace.legalName}</div>}
                {workspace.address && <div>{workspace.address}</div>}
                {(workspace.email || workspace.phone) && (
                  <div>
                    {[workspace.email, workspace.phone].filter(Boolean).join(' · ')}
                  </div>
                )}
                {workspace.siret && (
                  <div className="font-mono text-[11px] text-slate-500">
                    {t('RCCM / ID', 'Reg. ID')} : {workspace.siret}
                    {workspace.vatNumber ? ` · ${t('NIU / TVA', 'Tax / VAT ID')} : ${workspace.vatNumber}` : ''}
                  </div>
                )}
              </div>
            </div>

            <div className="sm:text-right">
              <div className="text-xs font-semibold uppercase tracking-wide" style={{ color: accentColor }}>
                {docTypeLabel}
              </div>
              <div className="mt-1 font-mono text-xl font-semibold tracking-tight text-slate-900 tabular-nums">
                {doc.reference}
              </div>
              <div className="mt-2 space-y-0.5 text-xs text-slate-600">
                <div>{t('Émis le', 'Issued on')} {formatDate(doc.issueDate)}</div>
                <div>
                  {isQuote
                    ? `${t('Valable jusqu’au', 'Valid until')} ${formatDate(quote?.validUntil)}`
                    : `${t('Échéance le', 'Due on')} ${formatDate(invoice?.dueDate)}`}
                </div>
                <div className="pt-1 font-medium text-slate-800">{t('Statut', 'Status')} : {statusLabel}</div>
              </div>
            </div>
          </div>

          <div className="mt-8 grid gap-6 sm:grid-cols-2">
            <div>
              <div className="text-xs font-medium text-slate-500">{t('Destinataire', 'Bill to')}</div>
              <div className="mt-1.5 text-sm font-semibold text-slate-900">
                {client?.companyName ?? t('Client', 'Client')}
              </div>
              <div className="mt-0.5 text-xs text-slate-600 space-y-0.5">
                {client?.contactName && <div>{t('À l’attention de', 'Attn:')} {client.contactName}</div>}
                {client?.address && <div>{client.address}</div>}
                {(client?.city || client?.country) && (
                  <div>{[client?.city, client?.country].filter(Boolean).join(', ')}</div>
                )}
                {client?.email && <div>{client.email}</div>}
              </div>
            </div>
            <div>
              <div className="text-xs font-medium text-slate-500">{t('Objet', 'Subject')}</div>
              <div className="mt-1.5 text-sm font-semibold text-slate-900">{doc.title}</div>
            </div>
          </div>

          {/* Line items */}
          <div className="mt-8 overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-300 text-left text-xs font-medium text-slate-500">
                  <th className="py-2.5 pr-4">{t('Désignation', 'Description')}</th>
                  <th className="py-2.5 px-3 text-right">{t('Qté', 'Qty')}</th>
                  <th className="py-2.5 px-3 text-right">{t('Unité', 'Unit')}</th>
                  <th className="py-2.5 px-3 text-right">{t('Prix unitaire HT', 'Unit price')}</th>
                  <th className="py-2.5 pl-3 text-right">{t('Total HT', 'Subtotal')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {doc.items.map((it) => (
                  <tr key={it.id}>
                    <td className="py-3 pr-4 text-slate-800">{it.description}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                      {it.quantity}
                    </td>
                    <td className="py-3 px-3 text-right text-xs text-slate-500">
                      {translateStatus(BILLING_UNIT_I18N, it.billingUnit, lang)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                      {formatCurrency(it.unitPriceCents, workspace.currency)}
                    </td>
                    <td className="py-3 pl-3 text-right font-mono font-medium tabular-nums text-slate-900">
                      {formatCurrency(Math.round(it.quantity * it.unitPriceCents), workspace.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Totals */}
          <div className="mt-6 flex justify-end border-t border-slate-200 pt-5">
            <div className="w-full max-w-xs space-y-2 text-sm">
              {doc.discountPercent > 0 && (
                <div className="flex justify-between text-xs text-slate-600">
                  <span>{t('Remise commerciale', 'Discount')}</span>
                  <span className="font-mono tabular-nums">− {doc.discountPercent} %</span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>{t('Total HT', 'Subtotal')}</span>
                <span className="font-mono tabular-nums">
                  {formatCurrency(doc.subtotalCents, workspace.currency)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>{t('TVA', 'Tax')} ({doc.taxRate} %)</span>
                <span className="font-mono tabular-nums">
                  {formatCurrency(doc.taxCents, workspace.currency)}
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-300 pt-2 text-base font-semibold text-slate-900">
                <span>{t('Total TTC', 'Total')}</span>
                <span className="font-mono tabular-nums">
                  {formatCurrency(doc.totalCents, workspace.currency)}
                </span>
              </div>
              {invoice && invoice.paidCents > 0 && (
                <>
                  <div className="flex justify-between text-xs text-emerald-700">
                    <span>{t('Déjà réglé', 'Amount paid')}</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(invoice.paidCents, workspace.currency)}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs font-semibold text-slate-900">
                    <span>{t('Solde restant dû', 'Balance due')}</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(Math.max(0, invoice.totalCents - invoice.paidCents), workspace.currency)}
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Terms & bank details */}
          <div className="mt-10 grid gap-6 border-t border-slate-200 pt-6 text-xs text-slate-600 sm:grid-cols-2">
            <div>
              <div className="font-medium text-slate-800">{t('Conditions', 'Terms')}</div>
              <p className="mt-1 whitespace-pre-line">
                {doc.terms || defaultTermsFallback}
              </p>
              {doc.notes && <p className="mt-2 text-slate-500">{doc.notes}</p>}
            </div>
            {workspace.iban && (
              <div>
                <div className="font-medium text-slate-800">{t('Coordonnées bancaires', 'Bank details')}</div>
                <p className="mt-1 font-mono text-[11px] text-slate-700">
                  {t('RIB / IBAN', 'IBAN / Account')} : {workspace.iban}
                </p>
              </div>
            )}
          </div>

          <div className="mt-8 border-t border-slate-100 pt-4 text-center text-[11px] text-slate-400 space-y-1">
            {workspace.pdfFooterNote?.trim() && (
              <p className="whitespace-pre-line text-slate-500">{workspace.pdfFooterNote.trim()}</p>
            )}
            <p>
              {workspace.name} —{' '}
              {t(
                'Document généré via Manaja by Kyrosoft',
                'Document generated with Manaja by Kyrosoft',
              )}
            </p>
          </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
