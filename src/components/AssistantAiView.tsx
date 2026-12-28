import { useEffect, useRef, useState } from 'react';
import { Send, Trash2 } from 'lucide-react';
import type { AiMessage, WorkspaceSnapshot } from '../types/app.ts';
import { api } from '../lib/api.ts';
import { useI18n } from '../lib/i18n.tsx';
import { btnPrimary, btnSecondary } from './ui/Modal.tsx';

const SUGGESTED_PROMPTS_FR = [
  'Résume mon activité cette semaine et mes priorités immédiates.',
  'Quelles factures sont en retard et prépare un message de relance poli.',
  'Analyse l’évolution de mon chiffre d’affaires et de mes dépenses.',
  'Quel client ou prospect mérite une relance commerciale prioritaire ?',
  'Fais un point sur l’avancement de mes missions en cours.',
];

const SUGGESTED_PROMPTS_EN = [
  'Summarize my activity this week and immediate priorities.',
  'Which invoices are overdue and draft a polite follow-up message.',
  'Analyze the trend of my revenue and expenses.',
  'Which client or lead deserves a priority sales follow-up?',
  'Give me a status update on my active missions.',
];

export function AssistantAiView({
  data,
  onRefresh,
}: {
  data: WorkspaceSnapshot;
  onRefresh: () => Promise<void>;
}) {
  const { lang, t } = useI18n();
  const [messages, setMessages] = useState<AiMessage[]>(data.aiMessages);
  const suggestedPrompts = lang === 'en' ? SUGGESTED_PROMPTS_EN : SUGGESTED_PROMPTS_FR;
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMessages(data.aiMessages);
  }, [data.aiMessages]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const sendPrompt = async (text: string) => {
    const clean = text.trim();
    if (!clean || loading) return;
    setError('');
    setInput('');
    setLoading(true);
    try {
      const res = await api.post<{ userMessage: AiMessage; assistantMessage: AiMessage }>(
        '/api/ai/chat',
        { message: clean },
      );
      setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
      await onRefresh();
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : t(
              'Impossible de contacter l’assistant IA pour le moment.',
              'Unable to reach the AI assistant right now.',
            ),
      );
    } finally {
      setLoading(false);
    }
  };

  const clearHistory = async () => {
    await api.del('/api/ai/history');
    setMessages([]);
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--kp-ink)]">
            {t('Assistant IA', 'AI Assistant')}
          </h1>
          <p className="mt-1 text-sm text-[var(--kp-ink-muted)]">
            {t(
              `Connecté aux données réelles de votre espace ${data.workspace.name}. Aucune action financière n’est exécutée sans votre validation.`,
              `Connected to live data from your ${data.workspace.name} workspace. No financial action is executed without your approval.`,
            )}
          </p>
        </div>
        {messages.length > 0 && (
          <button type="button" onClick={clearHistory} className={btnSecondary}>
            <Trash2 className="h-3.5 w-3.5" />
            {t('Nouvelle conversation', 'New conversation')}
          </button>
        )}
      </div>

      <div className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] flex flex-col min-h-[540px]">
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {messages.length === 0 ? (
            <div className="max-w-2xl py-6">
              <h2 className="font-display text-lg font-semibold text-[var(--kp-ink)]">
                {t('Que souhaitez-vous analyser ou préparer ?', 'What would you like to analyze or prepare?')}
              </h2>
              <p className="mt-1 text-xs text-[var(--kp-ink-muted)]">
                {t(
                  'Sélectionnez une suggestion ou posez votre question directement sur vos clients, devis, factures, missions et tâches.',
                  'Pick a prompt below or ask directly about your clients, quotes, invoices, missions and tasks.',
                )}
              </p>
              <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
                {suggestedPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => sendPrompt(prompt)}
                    className="rounded-xl border border-[var(--kp-border)] bg-[var(--kp-subtle)]/60 p-3.5 text-left text-xs text-[var(--kp-ink-secondary)] transition-colors hover:border-[#6B6BE8]/40 hover:bg-[var(--kp-surface)]"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-2xl rounded-lg border px-4 py-3 text-sm leading-relaxed whitespace-pre-line ${
                    m.role === 'user'
                      ? 'border-[#6B6BE8] bg-[#6B6BE8] text-white'
                      : 'border-[var(--kp-border)] bg-[var(--kp-canvas)] text-[var(--kp-ink)]'
                  }`}
                >
                  {m.content}
                </div>
              </div>
            ))
          )}

          {loading && (
            <div className="flex justify-start">
              <div className="rounded-[20px] border border-[var(--kp-border)] bg-[var(--kp-canvas)] px-4 py-3 text-xs text-[var(--kp-ink-muted)]">
                {t('Analyse de vos données en cours…', 'Analyzing your workspace data…')}
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-md border border-[var(--kp-coral-ink)]/30 bg-[var(--kp-coral-soft)] px-4 py-2.5 text-xs text-[var(--kp-coral-ink)]">
              {error}
            </div>
          )}
          <div ref={endRef} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendPrompt(input);
          }}
          className="border-t border-[var(--kp-border)] p-4 flex gap-3"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={t(
              'Ex. Quelles sont mes échéances prioritaires cette semaine ?',
              'e.g. What are my top deadlines this week?',
            )}
            className="flex-1 rounded-xl border border-[var(--kp-border)] bg-[var(--kp-surface)] px-3.5 py-2.5 text-sm text-[var(--kp-ink)] placeholder:text-[var(--kp-ink-muted)] focus:border-[#6B6BE8] focus:outline-none focus:ring-2 focus:ring-[#6B6BE8]/15"
          />
          <button type="submit" disabled={loading || !input.trim()} className={btnPrimary}>
            <Send className="h-4 w-4" />
            {t('Envoyer', 'Send')}
          </button>
        </form>
      </div>
    </div>
  );
}
