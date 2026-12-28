import { useEffect, useState } from 'react';
import { Check, Download, ExternalLink, FileText, Link2, Paperclip, Send, X } from 'lucide-react';
import type { ClientMessage, DeliverableItem, DocumentAttachmentType, Invoice, Quote } from '../types/app.ts';
import { formatCurrency, formatDate, semanticTextColor } from '../lib/format.ts';
import {
  INVOICE_STATUS_I18N,
  LanguageSwitcher,
  MISSION_STATUS_I18N,
  QUOTE_STATUS_I18N,
  translateStatus,
  useI18n,
} from '../lib/i18n.tsx';

interface PortalPayload {
  workspace: {
    name: string;
    ownerTitle: string;
    email: string;
    phone: string;
    currency: string;
    legalName: string;
  };
  client: {
    id: number;
    companyName: string;
    contactName: string;
    email: string;
    city: string;
    country: string;
  };
  quotes: Quote[];
  invoices: Invoice[];
  missions: {
    id: number;
    title: string;
    objectives: string;
    scope: string;
    status: string;
    progress: number;
    startDate: string;
    endDate: string;
    deliverables: DeliverableItem[];
  }[];
  documents: {
    id: number;
    name: string;
    category: string;
    fileSizeLabel: string;
    mimeType?: string;
    attachmentType?: DocumentAttachmentType;
    externalUrl?: string;
    fileName?: string;
    fileSizeBytes?: number;
    contentNote: string;
    createdAt: string;
  }[];
  messages: ClientMessage[];
}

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

export function PublicPortalView({ token }: { token: string }) {
  const { lang, setLang, t } = useI18n();
  const [data, setData] = useState<PortalPayload | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [messageText, setMessageText] = useState('');
  const [sending, setSending] = useState(false);

  const load = async () => {
    try {
      const res = await fetch(`/api/portal/${encodeURIComponent(token)}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || (lang === 'en' ? 'Portal not found.' : 'Portail introuvable.'));
      setData(json);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : lang === 'en' ? 'Loading error.' : 'Erreur de chargement.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [token]);

  const handleQuoteRespond = async (quoteId: number, action: 'accepte' | 'refuse') => {
    await fetch(`/api/portal/${encodeURIComponent(token)}/quotes/${quoteId}/respond`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    await load();
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!messageText.trim()) return;
    setSending(true);
    try {
      await fetch(`/api/portal/${encodeURIComponent(token)}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: messageText.trim() }),
      });
      setMessageText('');
      await load();
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--kp-outer)] text-sm text-[var(--kp-ink-muted)]">
        {t('Chargement de votre portail client…', 'Loading your client portal…')}
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--kp-outer)] px-6 text-center">
        <div className="mb-4">
          <LanguageSwitcher lang={lang} onChange={(next) => setLang(next, false)} compact />
        </div>
        <h1 className="font-display text-xl font-bold text-[var(--kp-ink)]">
          {t('Portail inaccessible', 'Portal unavailable')}
        </h1>
        <p className="mt-2 text-sm text-[var(--kp-ink-secondary)]">
          {error || t('Lien invalide ou expiré.', 'Invalid or expired link.')}
        </p>
      </div>
    );
  }

  const currency = data.workspace.currency || 'XAF';

  return (
    <div className="min-h-screen bg-[var(--kp-outer)] text-[var(--kp-ink)]">
      <header className="border-b border-[var(--kp-border)] bg-[var(--kp-surface)]">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-6 py-4">
          <div>
            <div className="font-display text-base font-bold text-[#6B6BE8] dark:text-[#A5A5FF]">
              {data.workspace.name}
            </div>
            <div className="text-xs text-[var(--kp-ink-muted)]">
              {t('Portail client', 'Client portal')} · {data.client.companyName}
            </div>
          </div>
          <div className="flex items-center gap-4">
            <LanguageSwitcher lang={lang} onChange={(next) => setLang(next, false)} compact />
            <div className="text-right text-xs text-[var(--kp-ink-muted)] hidden sm:block">
              <div>{data.workspace.email}</div>
              <div>{data.workspace.phone}</div>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-6 py-8">
        <div>
          <h1 className="font-display text-2xl font-bold text-[var(--kp-ink)]">
            {t('Bonjour', 'Hello')} {data.client.contactName || data.client.companyName}
          </h1>
          <p className="mt-1 text-sm text-[var(--kp-ink-secondary)]">
            {t(
              'Suivez l’avancement de vos missions, consultez vos devis et factures, et échangez directement.',
              'Track mission progress, review your quotes and invoices, and message us directly.',
            )}
          </p>
        </div>

        {/* Missions */}
        <section className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-6">
          <h2 className="text-sm font-semibold text-[var(--kp-ink)]">
            {t('Missions & livrables partagés', 'Shared missions & deliverables')}
          </h2>
          <div className="mt-4 space-y-4">
            {data.missions.length === 0 ? (
              <p className="text-xs text-[var(--kp-ink-muted)]">
                {t('Aucune mission partagée pour le moment.', 'No shared missions yet.')}
              </p>
            ) : (
              data.missions.map((m) => (
                <div key={m.id} className="border-b border-[var(--kp-border)] pb-4 last:border-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-medium text-[var(--kp-ink)]">{m.title}</div>
                    <div className="text-xs">
                      <span className={`font-medium ${semanticTextColor(m.status)}`}>
                        {translateStatus(MISSION_STATUS_I18N, m.status, lang)}
                      </span>
                      <span className="mx-2 text-slate-300">·</span>
                      <span className="font-mono text-[var(--kp-ink-secondary)]">{m.progress} %</span>
                    </div>
                  </div>
                  <div className="mt-2 h-1.5 w-full rounded bg-[var(--kp-subtle)]">
                    <div className="h-1.5 rounded bg-[#6B6BE8]" style={{ width: `${m.progress}%` }} />
                  </div>
                  {m.deliverables.length > 0 && (
                    <ul className="mt-3 space-y-1 text-xs text-[var(--kp-ink-secondary)]">
                      {m.deliverables.map((d) => (
                        <li key={d.id} className="flex items-center gap-2">
                          <span className={d.completed ? 'text-[var(--kp-teal-ink)]' : 'text-[var(--kp-ink-muted)]'}>
                            {d.completed ? t('Validé', 'Approved') : t('En cours', 'In progress')}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="text-[var(--kp-ink)]">{d.label}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))
            )}
          </div>
        </section>

        {/* Quotes & Invoices */}
        <div className="grid gap-6 md:grid-cols-2">
          <section className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-6">
            <h2 className="text-sm font-semibold text-[var(--kp-ink)]">{t('Devis', 'Quotes')}</h2>
            <div className="mt-3 divide-y divide-[var(--kp-border)]">
              {data.quotes.length === 0 ? (
                <p className="py-4 text-xs text-[var(--kp-ink-muted)]">{t('Aucun devis publié.', 'No published quotes.')}</p>
              ) : (
                data.quotes.map((q) => (
                  <div key={q.id} className="py-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-medium text-[var(--kp-ink)]">{q.reference}</span>
                      <span className="font-mono font-semibold tabular-nums text-[var(--kp-ink)]">
                        {formatCurrency(q.totalCents, currency)}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[var(--kp-ink-secondary)]">{q.title}</div>
                    <div className="mt-2 flex items-center justify-between">
                      <span className={`font-medium ${semanticTextColor(q.status)}`}>
                        {translateStatus(QUOTE_STATUS_I18N, q.status, lang)}
                      </span>
                      {(q.status === 'envoye' || q.status === 'en_attente') && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleQuoteRespond(q.id, 'accepte')}
                            className="inline-flex items-center gap-1 rounded bg-[#6B6BE8] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#5858D6]"
                          >
                            <Check className="h-3 w-3" /> {t('Accepter', 'Accept')}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQuoteRespond(q.id, 'refuse')}
                            className="inline-flex items-center gap-1 rounded border border-[var(--kp-border)] px-2.5 py-1 text-[11px] font-medium text-[var(--kp-ink-secondary)] hover:bg-[var(--kp-canvas)]"
                          >
                            <X className="h-3 w-3" /> {t('Refuser', 'Decline')}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-6">
            <h2 className="text-sm font-semibold text-[var(--kp-ink)]">{t('Factures & paiements', 'Invoices & payments')}</h2>
            <div className="mt-3 divide-y divide-[var(--kp-border)]">
              {data.invoices.length === 0 ? (
                <p className="py-4 text-xs text-[var(--kp-ink-muted)]">{t('Aucune facture émise.', 'No issued invoices.')}</p>
              ) : (
                data.invoices.map((inv) => (
                  <div key={inv.id} className="py-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-medium text-[var(--kp-ink)]">{inv.reference}</span>
                      <span className="font-mono font-semibold tabular-nums text-[var(--kp-ink)]">
                        {formatCurrency(inv.totalCents, currency)}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[var(--kp-ink-secondary)]">{inv.title}</div>
                    <div className="mt-1 flex items-center justify-between text-[var(--kp-ink-muted)]">
                      <span className={`font-medium ${semanticTextColor(inv.status)}`}>
                        {translateStatus(INVOICE_STATUS_I18N, inv.status, lang)}
                      </span>
                      <span>{t('Échéance', 'Due')} {formatDate(inv.dueDate)}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>

        {/* Documents & Discussion */}
        <div className="grid gap-6 md:grid-cols-2">
          <section className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-6">
            <h2 className="text-sm font-semibold text-[var(--kp-ink)]">{t('Documents partagés', 'Shared documents')}</h2>
            <div className="mt-3 divide-y divide-[var(--kp-border)] text-xs">
              {data.documents.length === 0 ? (
                <p className="py-4 text-[var(--kp-ink-muted)]">{t('Aucun document partagé.', 'No shared documents.')}</p>
              ) : (
                data.documents.map((doc) => {
                  const isFile = doc.attachmentType === 'file';
                  const safeLink = doc.attachmentType === 'link' ? safeExternalUrl(doc.externalUrl) : null;
                  const downloadHref = `/api/portal/${encodeURIComponent(token)}/documents/${doc.id}/download`;
                  return (
                    <div key={doc.id} className="flex items-start justify-between gap-3 py-3">
                      <div className="flex items-start gap-3 min-w-0">
                        {isFile ? (
                          <Paperclip className="mt-0.5 h-4 w-4 shrink-0 text-[#6B6BE8] dark:text-[#A5A5FF]" />
                        ) : safeLink ? (
                          <Link2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--kp-teal-ink)]" />
                        ) : (
                          <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[var(--kp-ink-muted)]" />
                        )}
                        <div className="min-w-0">
                          <div className="font-medium text-[var(--kp-ink)] break-words">{doc.name}</div>
                          <div className="text-[var(--kp-ink-muted)]">
                            {doc.category} ·{' '}
                            {safeLink ? t('Lien externe', 'External link') : doc.fileSizeLabel}
                          </div>
                          {doc.contentNote && (
                            <p className="mt-1 text-[var(--kp-ink-secondary)]">{doc.contentNote}</p>
                          )}
                        </div>
                      </div>
                      {isFile && (
                        <a
                          href={downloadHref}
                          download={doc.fileName || doc.name}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--kp-border)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--kp-ink)] hover:bg-[var(--kp-canvas)]"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>{t('Télécharger', 'Download')}</span>
                        </a>
                      )}
                      {safeLink && (
                        <a
                          href={safeLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--kp-border)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--kp-teal-ink)] hover:bg-[var(--kp-canvas)]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>{t('Ouvrir', 'Open')}</span>
                        </a>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>

          <section className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-6 flex flex-col">
            <h2 className="text-sm font-semibold text-[var(--kp-ink)]">{t('Échanges', 'Messages')}</h2>
            <div className="mt-3 max-h-64 flex-1 space-y-3 overflow-y-auto pr-1 text-xs">
              {data.messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-md border p-3 ${
                    msg.authorType === 'client'
                      ? 'border-[#6B6BE8]/30 bg-[var(--kp-subtle)]'
                      : 'border-[var(--kp-border)] bg-[var(--kp-canvas)]'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] text-[var(--kp-ink-muted)]">
                    <span className="font-medium text-[var(--kp-ink)]">{msg.authorName}</span>
                    <span>{formatDate(msg.createdAt)}</span>
                  </div>
                  <p className="mt-1 text-[var(--kp-ink-secondary)]">{msg.message}</p>
                </div>
              ))}
              {data.messages.length === 0 && (
                <p className="py-4 text-[var(--kp-ink-muted)]">
                  {t('Démarrez une conversation avec votre prestataire.', 'Start a conversation with your service provider.')}
                </p>
              )}
            </div>
            <form onSubmit={handleSendMessage} className="mt-4 flex gap-2">
              <input
                type="text"
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
                placeholder={t('Écrire un commentaire…', 'Write a message…')}
                className="flex-1 rounded-md border border-[var(--kp-border)] px-3 py-2 text-xs focus:border-[#6B6BE8] focus:outline-none"
              />
              <button
                type="submit"
                disabled={sending || !messageText.trim()}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#6B6BE8] px-3 py-2 text-xs font-medium text-white hover:bg-[#5858D6] disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                {t('Envoyer', 'Send')}
              </button>
            </form>
          </section>
        </div>
      </main>
    </div>
  );
}
