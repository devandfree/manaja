import { useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, Send } from 'lucide-react';
import type { WorkspaceSnapshot } from '../types/app.ts';
import { formatCurrency, formatDate, semanticTextColor } from '../lib/format.ts';
import {
  INVOICE_STATUS_I18N,
  MISSION_STATUS_I18N,
  QUOTE_STATUS_I18N,
  translateStatus,
  useI18n,
} from '../lib/i18n.tsx';
import { api } from '../lib/api.ts';
import { btnPrimary } from './ui/Modal.tsx';

export function PortalManagerView({
  data,
  onRefresh,
}: {
  data: WorkspaceSnapshot;
  onRefresh: () => Promise<void>;
}) {
  const { lang, t } = useI18n();
  const [selectedClientId, setSelectedClientId] = useState<number>(data.clients[0]?.id ?? 0);
  const [messageText, setMessageText] = useState('');
  const [copied, setCopied] = useState(false);

  const client = data.clients.find((c) => c.id === selectedClientId) ?? data.clients[0];

  const portalUrl = client
    ? `${window.location.origin}/?portal=${client.portalToken}`
    : '';

  const clientData = useMemo(() => {
    if (!client) return { quotes: [], invoices: [], missions: [], docs: [], messages: [] };
    return {
      quotes: data.quotes.filter((q) => q.clientId === client.id && q.status !== 'brouillon'),
      invoices: data.invoices.filter((i) => i.clientId === client.id && i.status !== 'brouillon'),
      missions: data.missions.filter((m) => m.clientId === client.id),
      docs: data.documents.filter((d) => d.clientId === client.id && d.sharedWithClient && !d.archived),
      messages: data.clientMessages.filter((m) => m.clientId === client.id),
    };
  }, [client, data]);

  const handleCopy = async () => {
    if (!portalUrl) return;
    await navigator.clipboard.writeText(portalUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!client || !messageText.trim()) return;
    await api.post('/api/client-messages', {
      clientId: client.id,
      authorType: 'owner',
      message: messageText.trim(),
    });
    setMessageText('');
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--kp-ink)]">
            {t('Portail client', 'Client portal')}
          </h1>
          <p className="mt-1 text-sm text-[var(--kp-ink-muted)]">
            {t(
              'Partagez un lien dédié sécurisé pour chaque client : devis, factures, livrables et messages.',
              'Share a secure dedicated link for each client: quotes, invoices, deliverables and messages.',
            )}
          </p>
        </div>
        {client && (
          <div className="flex items-center gap-2">
            <select
              value={client.id}
              onChange={(e) => setSelectedClientId(Number(e.target.value))}
              className="rounded-xl border border-[var(--kp-border)] bg-[var(--kp-surface)] px-3 py-2 text-sm text-[var(--kp-ink)]"
            >
              {data.clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.companyName}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--kp-border)] bg-[var(--kp-surface)] px-3 py-2 text-xs font-medium text-[var(--kp-ink-secondary)] hover:bg-[var(--kp-canvas)]"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-[var(--kp-teal-ink)]" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? t('Lien copié', 'Link copied') : t('Copier le lien', 'Copy link')}
            </button>
            <a
              href={`/?portal=${client.portalToken}`}
              className={btnPrimary}
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {t('Ouvrir en mode client', 'Open client view')}
            </a>
          </div>
        )}
      </div>

      {!client ? (
        <div className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-10 text-center text-sm text-[var(--kp-ink-muted)]">
          {t('Créez un client dans le CRM pour générer son portail dédié.', 'Create a client in the CRM to generate their dedicated portal.')}
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Shared overview */}
          <div className="lg:col-span-7 space-y-6">
            <div className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[var(--kp-ink)]">
                  {t('Missions visibles par', 'Missions visible to')} {client.companyName}
                </h2>
                <span className="text-xs text-[var(--kp-ink-muted)]">
                  {clientData.missions.length}{' '}
                  {lang === 'en'
                    ? clientData.missions.length > 1 ? 'missions' : 'mission'
                    : 'mission(s)'}
                </span>
              </div>
              <div className="mt-4 space-y-3 text-xs">
                {clientData.missions.map((m) => (
                  <div key={m.id} className="border-b border-[var(--kp-border)] pb-3 last:border-0 last:pb-0">
                    <div className="flex justify-between">
                      <span className="font-medium text-[var(--kp-ink)]">{m.title}</span>
                      <span className={semanticTextColor(m.status)}>
                        {translateStatus(MISSION_STATUS_I18N, m.status, lang)} · {m.progress} %
                      </span>
                    </div>
                  </div>
                ))}
                {clientData.missions.length === 0 && (
                  <p className="text-[var(--kp-ink-muted)]">{t('Aucune mission partagée.', 'No shared missions.')}</p>
                )}
              </div>
            </div>

            <div className="grid gap-6 sm:grid-cols-2">
              <div className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-5">
                <h3 className="text-sm font-semibold text-[var(--kp-ink)] mb-3">
                  {t('Devis publiés', 'Published quotes')}
                </h3>
                <div className="divide-y divide-[var(--kp-border)] text-xs">
                  {clientData.quotes.map((q) => (
                    <div key={q.id} className="py-2 flex justify-between gap-2">
                      <span className="font-mono">{q.reference}</span>
                      <span className={semanticTextColor(q.status)}>
                        {translateStatus(QUOTE_STATUS_I18N, q.status, lang)}
                      </span>
                    </div>
                  ))}
                  {clientData.quotes.length === 0 && (
                    <p className="text-[var(--kp-ink-muted)]">{t('Aucun devis publié.', 'No published quotes.')}</p>
                  )}
                </div>
              </div>

              <div className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-5">
                <h3 className="text-sm font-semibold text-[var(--kp-ink)] mb-3">
                  {t('Factures publiées', 'Published invoices')}
                </h3>
                <div className="divide-y divide-[var(--kp-border)] text-xs">
                  {clientData.invoices.map((i) => (
                    <div key={i.id} className="py-2 flex justify-between gap-2">
                      <span className="font-mono">{i.reference}</span>
                      <span className={semanticTextColor(i.status)}>
                        {translateStatus(INVOICE_STATUS_I18N, i.status, lang)} · {formatCurrency(i.totalCents, data.workspace.currency)}
                      </span>
                    </div>
                  ))}
                  {clientData.invoices.length === 0 && (
                    <p className="text-[var(--kp-ink-muted)]">{t('Aucune facture publiée.', 'No published invoices.')}</p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Messaging Thread */}
          <div className="lg:col-span-5 rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-5 flex flex-col">
            <h2 className="text-sm font-semibold text-[var(--kp-ink)]">
              {t('Fil d’échange', 'Messages')} · {client.contactName || client.companyName}
            </h2>
            <div className="mt-4 flex-1 space-y-3 max-h-80 overflow-y-auto pr-1 text-xs">
              {clientData.messages.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-md border p-3 ${m.authorType === 'owner' ? 'border-[#6B6BE8]/30 bg-[var(--kp-subtle)]' : 'border-[var(--kp-border)] bg-[var(--kp-canvas)]'}`}
                >
                  <div className="flex justify-between text-[11px] text-[var(--kp-ink-muted)]">
                    <span className="font-medium text-[var(--kp-ink)]">{m.authorName}</span>
                    <span>{formatDate(m.createdAt)}</span>
                  </div>
                  <p className="mt-1 text-[var(--kp-ink-secondary)]">{m.message}</p>
                </div>
              ))}
              {clientData.messages.length === 0 && (
                <p className="text-[var(--kp-ink-muted)] py-4">
                  {t('Aucun échange pour le moment avec ce client.', 'No messages with this client yet.')}
                </p>
              )}
            </div>
            <form onSubmit={handleReply} className="mt-4 flex gap-2">
              <input
                type="text"
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
                placeholder={t('Répondre au client…', 'Reply to client…')}
                className="flex-1 rounded-md border border-[var(--kp-border)] px-3 py-2 text-xs focus:border-[#6B6BE8] focus:outline-none"
              />
              <button type="submit" disabled={!messageText.trim()} className={btnPrimary}>
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
