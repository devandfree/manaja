import { useMemo } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { WorkspaceSnapshot } from '../types/app.ts';
import { formatAmountNumber, formatCurrencyCompact, formatDuration } from '../lib/format.ts';
import { useI18n } from '../lib/i18n.tsx';

export function ReportsView({ data }: { data: WorkspaceSnapshot }) {
  const { locale, t } = useI18n();
  const currency = data.workspace.currency;

  const stats = useMemo(() => {
    const prospectsCount = data.clients.filter((c) => c.type === 'prospect').length;
    const clientsCount = data.clients.filter((c) => c.type === 'client').length;
    const conversionRate =
      prospectsCount + clientsCount > 0
        ? Math.round((clientsCount / (prospectsCount + clientsCount)) * 100)
        : 0;
    const quotesSent = data.quotes.filter((q) => q.status !== 'brouillon').length;
    const quotesAcceptedValue = data.quotes
      .filter((q) => q.status === 'accepte')
      .reduce((s, q) => s + q.totalCents, 0);
    const pipelineOpenValue = data.clients
      .filter((c) => c.type === 'prospect' && c.pipelineStage !== 'perdu')
      .reduce((s, c) => s + c.estimatedValueCents, 0);

    const missionsActive = data.missions.filter((m) => m.status !== 'terminee' && m.status !== 'annulee').length;
    const missionsDone = data.missions.filter((m) => m.status === 'terminee').length;
    const tasksDone = data.tasks.filter((t) => t.status === 'terminee').length;
    const taskRate = data.tasks.length > 0 ? Math.round((tasksDone / data.tasks.length) * 100) : 0;
    const totalMinutes = data.timeEntries.reduce((s, t) => s + t.durationMinutes, 0);

    const revenue = data.invoices
      .filter((i) => i.status !== 'annulee' && i.status !== 'brouillon')
      .reduce((s, i) => s + i.totalCents, 0);
    const collected = data.invoices.reduce((s, i) => s + i.paidCents, 0);
    const expenses = data.expenses.reduce((s, e) => s + e.amountCents, 0);
    const margin = collected - expenses;

    return {
      prospectsCount,
      clientsCount,
      conversionRate,
      quotesSent,
      quotesAcceptedValue,
      pipelineOpenValue,
      missionsActive,
      missionsDone,
      tasksDone,
      taskRate,
      totalMinutes,
      revenue,
      collected,
      expenses,
      margin,
    };
  }, [data]);

  const monthlyTrend = useMemo(() => {
    const months: { key: string; label: string; ca: number }[] = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push({
        key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
        label: new Intl.DateTimeFormat(locale, { month: 'short' }).format(d),
        ca: 0,
      });
    }
    const map = new Map(months.map((m) => [m.key, m]));
    for (const inv of data.invoices) {
      if (inv.status === 'annulee' || inv.status === 'brouillon') continue;
      const row = map.get(inv.issueDate.slice(0, 7));
      if (row) row.ca += Math.round(inv.totalCents / 100);
    }
    return months;
  }, [data.invoices, locale]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--kp-ink)]">
          {t('Rapports & analyse de performance', 'Reports & performance analytics')}
        </h1>
        <p className="mt-1 text-sm text-[var(--kp-ink-muted)]">
          {t(
            'Indicateurs commerciaux, opérationnels et financiers consolidés sur votre espace.',
            'Consolidated commercial, operational and financial indicators across your workspace.',
          )}
        </p>
      </div>

      {/* Commercial */}
      <section className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-6">
        <h2 className="text-sm font-semibold text-[var(--kp-ink)] mb-4">
          {t('Indicateurs commerciaux', 'Sales indicators')}
        </h2>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div>
            <div className="text-[var(--kp-ink-muted)]">{t('Clients / Prospects', 'Clients / Leads')}</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-[var(--kp-ink)] tabular-nums">
              {stats.clientsCount} / {stats.prospectsCount}
            </div>
          </div>
          <div>
            <div className="text-[var(--kp-ink-muted)]">{t('Taux de conversion', 'Conversion rate')}</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-[#6B6BE8] dark:text-[#A5A5FF] tabular-nums">
              {stats.conversionRate} %
            </div>
          </div>
          <div>
            <div className="text-[var(--kp-ink-muted)]">{t('Opportunités en cours', 'Open pipeline')}</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-[var(--kp-ink)] tabular-nums">
              {formatCurrencyCompact(stats.pipelineOpenValue, currency)}
            </div>
          </div>
          <div>
            <div className="text-[var(--kp-ink-muted)]">
              {t('Devis acceptés', 'Accepted quotes')} ({stats.quotesSent} {t('envoyés', 'sent')})
            </div>
            <div className="mt-1 font-mono text-2xl font-semibold text-[var(--kp-teal-ink)] tabular-nums">
              {formatCurrencyCompact(stats.quotesAcceptedValue, currency)}
            </div>
          </div>
        </div>
      </section>

      {/* Operational */}
      <section className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-6">
        <h2 className="text-sm font-semibold text-[var(--kp-ink)] mb-4">
          {t('Indicateurs opérationnels', 'Operational indicators')}
        </h2>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div>
            <div className="text-[var(--kp-ink-muted)]">{t('Missions actives', 'Active missions')}</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-[var(--kp-ink)] tabular-nums">
              {stats.missionsActive}
            </div>
          </div>
          <div>
            <div className="text-[var(--kp-ink-muted)]">{t('Missions terminées', 'Completed missions')}</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-[var(--kp-teal-ink)] tabular-nums">
              {stats.missionsDone}
            </div>
          </div>
          <div>
            <div className="text-[var(--kp-ink-muted)]">{t('Taux de réalisation des tâches', 'Task completion rate')}</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-[var(--kp-ink)] tabular-nums">
              {stats.taskRate} %
            </div>
          </div>
          <div>
            <div className="text-[var(--kp-ink-muted)]">{t('Temps total suivi', 'Total tracked time')}</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-[#6B6BE8] dark:text-[#A5A5FF] tabular-nums">
              {formatDuration(stats.totalMinutes)}
            </div>
          </div>
        </div>
      </section>

      {/* Financial Trend */}
      <section className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-6">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-[var(--kp-ink)]">
            {t('Évolution mensuelle du chiffre d’affaires facturé', 'Monthly invoiced revenue trend')}
          </h2>
          <div className="text-xs text-[var(--kp-ink-muted)] font-mono tabular-nums">
            {t('CA', 'Revenue')} : {formatCurrencyCompact(stats.revenue, currency)} · {t('Encaissé', 'Collected')} :{' '}
            {formatCurrencyCompact(stats.collected, currency)} · {t('Marge', 'Margin')} :{' '}
            {formatCurrencyCompact(stats.margin, currency)}
          </div>
        </div>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={monthlyTrend}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--kp-border)" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: 'var(--kp-ink-muted)', fontSize: 12 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: 'var(--kp-ink-muted)', fontSize: 11 }} axisLine={false} tickLine={false} width={52} />
              <Tooltip
                formatter={(v: unknown) => formatAmountNumber(Number(v), currency)}
                contentStyle={{
                  backgroundColor: 'var(--kp-surface)',
                  borderColor: 'var(--kp-border)',
                  borderRadius: '14px',
                  fontSize: '12px',
                  color: 'var(--kp-ink)',
                }}
              />
              <Area
                type="monotone"
                dataKey="ca"
                name={t('Facturé TTC', 'Invoiced')}
                stroke="#6B6BE8"
                fill="#6B6BE8"
                fillOpacity={0.12}
                strokeWidth={2}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>
    </div>
  );
}
