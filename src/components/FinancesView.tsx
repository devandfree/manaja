import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { WorkspaceSnapshot } from '../types/app.ts';
import { formatAmountNumber, formatCurrencyCompact } from '../lib/format.ts';
import { useI18n } from '../lib/i18n.tsx';

export function FinancesView({ data }: { data: WorkspaceSnapshot }) {
  const { t } = useI18n();
  const currency = data.workspace.currency;

  const summary = useMemo(() => {
    const validInvoices = data.invoices.filter(
      (i) => i.status !== 'annulee' && i.status !== 'brouillon',
    );
    const invoiced = validInvoices.reduce((s, i) => s + i.totalCents, 0);
    const collected = data.invoices.reduce((s, i) => s + i.paidCents, 0);
    const pending = Math.max(0, invoiced - collected);
    const expensesTotal = data.expenses.reduce((s, e) => s + e.amountCents, 0);
    const netMargin = collected - expensesTotal;
    const marginRate = collected > 0 ? Math.round((netMargin / collected) * 100) : 0;
    return { invoiced, collected, pending, expensesTotal, netMargin, marginRate };
  }, [data.invoices, data.expenses]);

  const byClient = useMemo(() => {
    const map = new Map<string, number>();
    const clientNames = new Map(data.clients.map((c) => [c.id, c.companyName]));
    for (const inv of data.invoices) {
      if (inv.status === 'annulee' || inv.status === 'brouillon') continue;
      const name = clientNames.get(inv.clientId) ?? 'Client';
      map.set(name, (map.get(name) ?? 0) + Math.round(inv.totalCents / 100));
    }
    return Array.from(map.entries())
      .map(([name, montant]) => ({ name, montant }))
      .sort((a, b) => b.montant - a.montant);
  }, [data.invoices, data.clients]);

  const byCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of data.expenses) {
      map.set(e.category, (map.get(e.category) ?? 0) + e.amountCents);
    }
    return Array.from(map.entries())
      .map(([category, cents]) => ({ category, cents }))
      .sort((a, b) => b.cents - a.cents);
  }, [data.expenses]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--kp-ink)]">
          {t('Gestion financière', 'Financial overview')}
        </h1>
        <p className="mt-1 text-sm text-[var(--kp-ink-muted)]">
          {t(
            'Pilotage de votre chiffre d’affaires, trésorerie encaissée, dépenses et marge estimative.',
            'Track your revenue, collected cash, expenses and estimated margin.',
          )}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-5">
          <div className="text-xs text-[var(--kp-ink-muted)]">{t('Chiffre d’affaires TTC', 'Total invoiced')}</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-[var(--kp-ink)] tabular-nums">
            {formatCurrencyCompact(summary.invoiced, currency)}
          </div>
        </div>
        <div className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-5">
          <div className="text-xs text-[var(--kp-ink-muted)]">{t('Paiements reçus', 'Collected payments')}</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-[var(--kp-teal-ink)] tabular-nums">
            {formatCurrencyCompact(summary.collected, currency)}
          </div>
        </div>
        <div className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-5">
          <div className="text-xs text-[var(--kp-ink-muted)]">{t('Restant à encaisser', 'Outstanding')}</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
            {formatCurrencyCompact(summary.pending, currency)}
          </div>
        </div>
        <div className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-5">
          <div className="text-xs text-[var(--kp-ink-muted)]">{t('Marge estimative', 'Estimated margin')}</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-[#6B6BE8] dark:text-[#A5A5FF] tabular-nums">
            {formatCurrencyCompact(summary.netMargin, currency)}
          </div>
          <div className="mt-1 text-xs text-[var(--kp-ink-muted)]">
            {t('Taux de marge', 'Margin rate')} : <span className="font-mono font-medium">{summary.marginRate} %</span>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-5">
          <h2 className="text-sm font-semibold text-[var(--kp-ink)] mb-4">
            {t('Revenus facturés par client', 'Invoiced revenue by client')}
          </h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byClient} layout="vertical" margin={{ left: 10, right: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--kp-border)" horizontal={false} />
                <XAxis type="number" tick={{ fill: 'var(--kp-ink-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="name" width={130} tick={{ fill: 'var(--kp-ink-secondary)', fontSize: 12 }} axisLine={false} tickLine={false} />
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
                <Bar dataKey="montant" fill="#6B6BE8" radius={[0, 3, 3, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-5">
          <h2 className="text-sm font-semibold text-[var(--kp-ink)] mb-4">
            {t('Répartition des dépenses', 'Expense breakdown')}
          </h2>
          <div className="space-y-3 text-xs">
            {byCategory.map((row) => {
              const pct = summary.expensesTotal > 0 ? Math.round((row.cents / summary.expensesTotal) * 100) : 0;
              return (
                <div key={row.category}>
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-medium text-[var(--kp-ink)]">{row.category}</span>
                    <span className="font-mono text-[var(--kp-ink-secondary)] tabular-nums">
                      {formatCurrencyCompact(row.cents, currency)} ({pct} %)
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded bg-[var(--kp-subtle)]">
                    <div className="h-1.5 rounded bg-slate-600" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
            {byCategory.length === 0 && (
              <p className="text-[var(--kp-ink-muted)]">{t('Aucune dépense enregistrée.', 'No expenses recorded.')}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
