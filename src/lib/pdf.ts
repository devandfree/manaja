import { jsPDF } from 'jspdf';
import type { Client, Invoice, Quote, Workspace } from '../types/app.ts';
import {
  formatCurrency,
  formatDate,
  getActiveFormatLang,
} from './format.ts';
import {
  INVOICE_STATUS_I18N,
  QUOTE_STATUS_I18N,
  translateStatus,
} from './i18n.tsx';
import {
  getImageFormatFromDataUrl,
  hexToRgb,
  safeHexColor,
  safeLogoDataUrl,
  tintRgb,
} from './branding.ts';
import type { AppLang } from '../types/app.ts';

// Standard PDF Helvetica does not render narrow no-break spaces (U+202F / U+00A0) cleanly.
const pdfSafe = (text: string): string =>
  (text || '')
    .replace(/[\u202F\u00A0]/g, ' ')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/\u2212/g, '-');

export function downloadDocumentPdf(
  kind: 'quote' | 'invoice',
  doc: Quote | Invoice,
  client: Client | undefined,
  workspace: Workspace,
  lang?: AppLang,
): void {
  const l: AppLang = lang ?? getActiveFormatLang();
  const isEn = l === 'en';
  const isQuote = kind === 'quote';
  const invoice = isQuote ? null : (doc as Invoice);
  const quote = isQuote ? (doc as Quote) : null;

  const docTypeLabel = isQuote
    ? isEn ? 'COMMERCIAL QUOTE' : 'DEVIS COMMERCIAL'
    : invoice?.type === 'avoir'
      ? isEn ? 'CREDIT NOTE' : 'AVOIR'
      : invoice?.type === 'acompte'
        ? isEn ? 'DEPOSIT INVOICE' : "FACTURE D'ACOMPTE"
        : isEn ? 'INVOICE' : 'FACTURE';

  const statusLabel = isQuote
    ? translateStatus(QUOTE_STATUS_I18N, doc.status, l)
    : translateStatus(INVOICE_STATUS_I18N, doc.status, l);

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const marginX = 16;
  const contentW = pageW - marginX * 2;
  let y = 18;

  const accentRgb = hexToRgb(safeHexColor(workspace.pdfAccentColor));
  const accentTint = tintRgb(accentRgb, 0.08);
  const logoSrc = safeLogoDataUrl(workspace.logoDataUrl);
  const logoFormat = logoSrc ? getImageFormatFromDataUrl(logoSrc) : null;

  // Accent bar at top
  pdf.setFillColor(accentRgb[0], accentRgb[1], accentRgb[2]);
  pdf.rect(0, 0, pageW, 4, 'F');

  // Optional company logo (left, preserves aspect ratio inside 40x14mm box)
  let headerLeftY = y;
  if (logoSrc && logoFormat) {
    try {
      const props = pdf.getImageProperties(logoSrc);
      const maxW = 40;
      const maxH = 14;
      const ratio = Math.min(maxW / props.width, maxH / props.height);
      const drawW = Math.max(1, props.width * ratio);
      const drawH = Math.max(1, props.height * ratio);
      pdf.addImage(logoSrc, logoFormat, marginX, headerLeftY - 4, drawW, drawH);
      headerLeftY = headerLeftY - 4 + drawH + 5;
    } catch {
      // Ignore unreadable logo gracefully so PDF generation always succeeds
    }
  }

  // Sender / Workspace header (left)
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(17);
  pdf.setTextColor(accentRgb[0], accentRgb[1], accentRgb[2]);
  pdf.text(pdfSafe(workspace.name || 'Manaja'), marginX, headerLeftY);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(82, 80, 110);
  let leftY = headerLeftY + 6;
  const senderLines = [
    workspace.legalName,
    workspace.address,
    workspace.country,
    [workspace.email, workspace.phone].filter(Boolean).join(' · '),
    workspace.siret ? `${isEn ? 'Reg. ID' : 'RCCM / ID'} : ${workspace.siret}` : '',
    workspace.vatNumber ? `${isEn ? 'Tax / VAT' : 'NIU / TVA'} : ${workspace.vatNumber}` : '',
  ].filter(Boolean);
  for (const line of senderLines) {
    pdf.text(pdfSafe(line), marginX, leftY);
    leftY += 4.3;
  }

  // Document reference block (right)
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.setTextColor(accentRgb[0], accentRgb[1], accentRgb[2]);
  pdf.text(pdfSafe(docTypeLabel), pageW - marginX, y, { align: 'right' });

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(15);
  pdf.setTextColor(26, 23, 59);
  pdf.text(pdfSafe(doc.reference), pageW - marginX, y + 7, { align: 'right' });

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(82, 80, 110);
  pdf.text(pdfSafe(`${isEn ? 'Issued' : 'Emis le'} ${formatDate(doc.issueDate)}`), pageW - marginX, y + 13, {
    align: 'right',
  });
  pdf.text(
    pdfSafe(
      isQuote
        ? `${isEn ? 'Valid until' : "Valable jusqu'au"} ${formatDate(quote?.validUntil)}`
        : `${isEn ? 'Due' : 'Echeance le'} ${formatDate(invoice?.dueDate)}`,
    ),
    pageW - marginX,
    y + 17.5,
    { align: 'right' },
  );
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(26, 23, 59);
  pdf.text(pdfSafe(`${isEn ? 'Status' : 'Statut'} : ${statusLabel}`), pageW - marginX, y + 22.5, { align: 'right' });

  y = Math.max(leftY, y + 28) + 4;
  pdf.setDrawColor(225, 226, 240);
  pdf.setLineWidth(0.3);
  pdf.line(marginX, y, pageW - marginX, y);
  y += 8;

  // Recipient & Subject box
  const boxTop = y;
  pdf.setFillColor(accentTint[0], accentTint[1], accentTint[2]);
  pdf.roundedRect(marginX, boxTop, contentW, 28, 3, 3, 'F');

  // Left: Recipient
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(124, 123, 150);
  pdf.text(isEn ? 'BILL TO' : 'DESTINATAIRE', marginX + 5, boxTop + 6);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10.5);
  pdf.setTextColor(26, 23, 59);
  pdf.text(pdfSafe(client?.companyName ?? 'Client'), marginX + 5, boxTop + 12);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(82, 80, 110);
  const clientLines = [
    client?.contactName ? `${isEn ? 'Attn:' : "A l'attention de"} ${client.contactName}` : '',
    [client?.address, client?.city, client?.country].filter(Boolean).join(', '),
    client?.email ?? '',
  ].filter(Boolean);
  let cy = boxTop + 17;
  for (const cl of clientLines.slice(0, 3)) {
    pdf.text(pdfSafe(cl), marginX + 5, cy);
    cy += 4;
  }

  // Right: Subject
  const midX = marginX + contentW * 0.56;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(124, 123, 150);
  pdf.text(isEn ? 'SUBJECT' : 'OBJET', midX, boxTop + 6);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9.5);
  pdf.setTextColor(26, 23, 59);
  const titleWrapped = pdf.splitTextToSize(pdfSafe(doc.title), contentW * 0.41);
  pdf.text(titleWrapped, midX, boxTop + 12);

  y = boxTop + 36;

  // Table header
  const colDesc = marginX;
  const colQty = marginX + contentW * 0.52;
  const colUnit = marginX + contentW * 0.62;
  const colPrice = marginX + contentW * 0.80;
  const colTotal = pageW - marginX;

  pdf.setFillColor(26, 23, 59);
  pdf.roundedRect(marginX, y, contentW, 8.5, 2, 2, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.setTextColor(255, 255, 255);
  pdf.text(isEn ? 'Description' : 'Designation', colDesc + 3, y + 5.7);
  pdf.text(isEn ? 'Qty' : 'Qte', colQty, y + 5.7, { align: 'right' });
  pdf.text(isEn ? 'Unit' : 'Unite', colUnit + 2, y + 5.7);
  pdf.text(isEn ? 'Unit Price' : 'P.U. HT', colPrice, y + 5.7, { align: 'right' });
  pdf.text(isEn ? 'Line Total' : 'Total HT', colTotal - 3, y + 5.7, { align: 'right' });
  y += 12;

  // Line items with automatic page break
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  for (const item of doc.items) {
    const descLines = pdf.splitTextToSize(pdfSafe(item.description), contentW * 0.45);
    const rowH = Math.max(7, descLines.length * 4.5 + 3);

    if (y + rowH > 265) {
      pdf.addPage();
      y = 20;
    }

    pdf.setTextColor(26, 23, 59);
    pdf.text(descLines, colDesc + 3, y + 3.5);
    pdf.setTextColor(82, 80, 110);
    pdf.text(pdfSafe(String(item.quantity)), colQty, y + 3.5, { align: 'right' });
    pdf.text(pdfSafe(item.billingUnit), colUnit + 2, y + 3.5);
    pdf.text(pdfSafe(formatCurrency(item.unitPriceCents, workspace.currency)), colPrice, y + 3.5, {
      align: 'right',
    });
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(26, 23, 59);
    pdf.text(
      pdfSafe(formatCurrency(Math.round(item.quantity * item.unitPriceCents), workspace.currency)),
      colTotal - 3,
      y + 3.5,
      { align: 'right' },
    );
    pdf.setFont('helvetica', 'normal');

    y += rowH;
    pdf.setDrawColor(235, 236, 244);
    pdf.line(marginX, y - 1, pageW - marginX, y - 1);
  }

  y += 6;
  if (y > 235) {
    pdf.addPage();
    y = 22;
  }

  // Totals block (right aligned)
  const totalsX = pageW - marginX - 78;
  const valX = pageW - marginX - 3;

  const drawTotalRow = (label: string, value: string, bold = false, color: [number, number, number] = [82, 80, 110]) => {
    pdf.setFont('helvetica', bold ? 'bold' : 'normal');
    pdf.setFontSize(bold ? 10.5 : 9);
    pdf.setTextColor(color[0], color[1], color[2]);
    pdf.text(pdfSafe(label), totalsX, y);
    pdf.text(pdfSafe(value), valX, y, { align: 'right' });
    y += bold ? 7 : 5.5;
  };

  if (doc.discountPercent > 0) {
    drawTotalRow(isEn ? 'Discount' : 'Remise commerciale', `- ${doc.discountPercent} %`);
  }
  drawTotalRow(isEn ? 'Subtotal' : 'Total HT', formatCurrency(doc.subtotalCents, workspace.currency));
  drawTotalRow(`${isEn ? 'Tax' : 'TVA'} (${doc.taxRate} %)`, formatCurrency(doc.taxCents, workspace.currency));

  pdf.setFillColor(accentTint[0], accentTint[1], accentTint[2]);
  pdf.roundedRect(totalsX - 4, y - 4, 85, 10, 2, 2, 'F');
  y += 2;
  drawTotalRow(isEn ? 'Total due' : 'Total TTC', formatCurrency(doc.totalCents, workspace.currency), true, accentRgb);

  if (invoice && invoice.paidCents > 0) {
    y += 1;
    drawTotalRow(isEn ? 'Amount paid' : 'Deja regle', formatCurrency(invoice.paidCents, workspace.currency), false, [31, 110, 87]);
    drawTotalRow(
      isEn ? 'Balance due' : 'Solde restant du',
      formatCurrency(Math.max(0, invoice.totalCents - invoice.paidCents), workspace.currency),
      true,
      [26, 23, 59],
    );
  }

  // Terms & Bank Details
  y = Math.max(y + 10, 235);
  if (y > 265) {
    pdf.addPage();
    y = 22;
  }
  pdf.setDrawColor(225, 226, 240);
  pdf.line(marginX, y, pageW - marginX, y);
  y += 6;

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.setTextColor(26, 23, 59);
  pdf.text(isEn ? 'Payment terms' : 'Conditions de reglement', marginX, y);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.setTextColor(82, 80, 110);
  const defaultTerms = isQuote
    ? workspace.defaultQuoteTerms?.trim() ||
      (isEn
        ? '30% deposit upon signature. Valid for 30 days.'
        : 'Acompte de 30 % a la signature. Validite 30 jours.')
    : workspace.defaultInvoiceTerms?.trim() ||
      (isEn
        ? 'Payment due by bank transfer within 30 days of invoice date.'
        : 'Reglement par virement bancaire a 30 jours date de facture.');
  const termsText = doc.terms || defaultTerms;
  pdf.text(pdf.splitTextToSize(pdfSafe(termsText), contentW * 0.55), marginX, y + 4.5);

  if (workspace.iban) {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.5);
    pdf.setTextColor(26, 23, 59);
    pdf.text(isEn ? 'Bank details' : 'Coordonnees bancaires', marginX + contentW * 0.6, y);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(82, 80, 110);
    pdf.text(pdfSafe(`${isEn ? 'Bank / IBAN' : 'RIB / IBAN'} : ${workspace.iban}`), marginX + contentW * 0.6, y + 4.5);
  }

  // Footer
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  if (workspace.pdfFooterNote?.trim()) {
    pdf.setTextColor(100, 98, 126);
    const footerLines = pdf.splitTextToSize(pdfSafe(workspace.pdfFooterNote.trim()), contentW);
    pdf.text(footerLines.slice(0, 2), pageW / 2, 281, { align: 'center' });
  }
  pdf.setTextColor(140, 138, 168);
  pdf.text(
    pdfSafe(
      `${workspace.name} - ${
        isEn ? 'Document generated with Manaja by Kyrosoft' : 'Document genere via Manaja by Kyrosoft'
      }`,
    ),
    pageW / 2,
    289,
    { align: 'center' },
  );

  const safeRef = (doc.reference || 'document').replace(/[^a-zA-Z0-9_-]/g, '_');
  pdf.save(`${safeRef}.pdf`);
}
