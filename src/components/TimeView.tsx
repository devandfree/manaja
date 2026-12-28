import { useEffect, useMemo, useRef, useState } from 'react';
import { Play, Plus, Square, Trash2 } from 'lucide-react';
import type { WorkspaceSnapshot } from '../types/app.ts';
import { currencySymbol, formatCurrency, formatDate, formatDuration, todayIso } from '../lib/format.ts';
import { api } from '../lib/api.ts';
import { useI18n } from '../lib/i18n.tsx';
import { btnPrimary, btnSecondary, Field, inputCls } from './ui/Modal.tsx';

export function TimeView({
  data,
  onRefresh,
}: {
  data: WorkspaceSnapshot;
  onRefresh: () => Promise<void>;
}) {
  const { t } = useI18n();
  const [running, setRunning] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const startRef = useRef<number | null>(null);
  const [timerDesc, setTimerDesc] = useState('');
  const [timerMissionId, setTimerMissionId] = useState('');
  const [timerBillable, setTimerBillable] = useState(true);

  const [manual, setManual] = useState({
    description: '',
    missionId: '',
    date: todayIso(),
    minutes: '60',
    billable: true,
    rateEur: '50000',
  });

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      if (startRef.current) {
        setElapsedSec(Math.floor((Date.now() - startRef.current) / 1000));
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [running]);

  const handleToggleTimer = async () => {
    if (!running) {
      startRef.current = Date.now();
      setElapsedSec(0);
      setRunning(true);
    } else {
      setRunning(false);
      const mins = Math.max(1, Math.round(elapsedSec / 60));
      const mission = data.missions.find((m) => m.id === Number(timerMissionId));
      await api.post('/api/time-entries', {
        description: timerDesc.trim() || t('Session chronométrée', 'Timed session'),
        missionId: mission?.id ?? null,
        clientId: mission?.clientId ?? null,
        date: todayIso(),
        durationMinutes: mins,
        billable: timerBillable,
        hourlyRateCents: timerBillable ? Math.round((Number(manual.rateEur) || 50000) * 100) : 0,
      });
      setElapsedSec(0);
      setTimerDesc('');
      startRef.current = null;
      await onRefresh();
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manual.description.trim()) return;
    const mission = data.missions.find((m) => m.id === Number(manual.missionId));
    await api.post('/api/time-entries', {
      description: manual.description.trim(),
      missionId: mission?.id ?? null,
      clientId: mission?.clientId ?? null,
      date: manual.date,
      durationMinutes: Math.max(1, Number(manual.minutes) || 60),
      billable: manual.billable,
      hourlyRateCents: manual.billable ? Math.round((Number(manual.rateEur) || 0) * 100) : 0,
    });
    setManual({ ...manual, description: '', minutes: '60' });
    await onRefresh();
  };

  const missionById = useMemo(
    () => new Map(data.missions.map((m) => [m.id, m.title])),
    [data.missions],
  );
  const clientById = useMemo(
    () => new Map(data.clients.map((c) => [c.id, c.companyName])),
    [data.clients],
  );

  const stats = useMemo(() => {
    const totalMin = data.timeEntries.reduce((s, t) => s + t.durationMinutes, 0);
    const billableMin = data.timeEntries
      .filter((t) => t.billable)
      .reduce((s, t) => s + t.durationMinutes, 0);
    const valueCents = data.timeEntries
      .filter((t) => t.billable)
      .reduce((s, t) => s + Math.round((t.durationMinutes / 60) * t.hourlyRateCents), 0);
    return { totalMin, billableMin, nonBillableMin: totalMin - billableMin, valueCents };
  }, [data.timeEntries]);

  const byMission = useMemo(() => {
    const map = new Map<string, { label: string; minutes: number; billable: number }>();
    for (const entry of data.timeEntries) {
      const label = entry.missionId
        ? missionById.get(entry.missionId) ?? 'Mission'
        : t('Interne / Commercial', 'Internal / Sales');
      const cur = map.get(label) ?? { label, minutes: 0, billable: 0 };
      cur.minutes += entry.durationMinutes;
      if (entry.billable) cur.billable += entry.durationMinutes;
      map.set(label, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.minutes - a.minutes);
  }, [data.timeEntries, missionById, t]);

  const hh = String(Math.floor(elapsedSec / 3600)).padStart(2, '0');
  const mm = String(Math.floor((elapsedSec % 3600) / 60)).padStart(2, '0');
  const ss = String(elapsedSec % 60).padStart(2, '0');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--kp-ink)]">
          {t('Gestion du temps', 'Time tracking')}
        </h1>
        <p className="mt-1 text-sm text-[var(--kp-ink-muted)]">
          {t(
            'Chronométrez vos sessions ou saisissez vos heures facturables par mission et par client.',
            'Track live sessions or log billable hours by mission and client.',
          )}
        </p>
      </div>

      {/* Live Stopwatch Bar */}
      <div className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
          <div className="flex items-center gap-4 shrink-0">
            <div className="font-mono text-3xl font-semibold tracking-tight text-[var(--kp-ink)] tabular-nums">
              {hh}:{mm}:{ss}
            </div>
            <button
              type="button"
              onClick={handleToggleTimer}
              className={running ? 'inline-flex items-center gap-2 rounded-md bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800' : btnPrimary}
            >
              {running ? (
                <>
                  <Square className="h-3.5 w-3.5 fill-current" /> {t('Arrêter et enregistrer', 'Stop and save')}
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 fill-current" /> {t('Démarrer', 'Start')}
                </>
              )}
            </button>
          </div>
          <div className="grid flex-1 gap-3 sm:grid-cols-3">
            <input
              type="text"
              value={timerDesc}
              onChange={(e) => setTimerDesc(e.target.value)}
              placeholder={t('Que réalisez-vous ?', 'What are you working on?')}
              className={inputCls}
            />
            <select
              value={timerMissionId}
              onChange={(e) => setTimerMissionId(e.target.value)}
              className={inputCls}
            >
              <option value="">{t('Interne / Sans mission', 'Internal / No mission')}</option>
              {data.missions.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-2 text-xs text-[var(--kp-ink-secondary)] px-1">
              <input
                type="checkbox"
                checked={timerBillable}
                onChange={(e) => setTimerBillable(e.target.checked)}
                className="rounded border-[var(--kp-border-strong)] text-[#6B6BE8] dark:text-[#A5A5FF]"
              />
              {t('Temps facturable', 'Billable time')}
            </label>
          </div>
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-4">
          <div className="text-xs text-[var(--kp-ink-muted)]">{t('Temps total suivi', 'Total tracked time')}</div>
          <div className="mt-1 font-mono text-xl font-semibold text-[var(--kp-ink)] tabular-nums">
            {formatDuration(stats.totalMin)}
          </div>
        </div>
        <div className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-4">
          <div className="text-xs text-[var(--kp-ink-muted)]">{t('Temps facturable', 'Billable time')}</div>
          <div className="mt-1 font-mono text-xl font-semibold text-[var(--kp-teal-ink)] tabular-nums">
            {formatDuration(stats.billableMin)}
          </div>
        </div>
        <div className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-4">
          <div className="text-xs text-[var(--kp-ink-muted)]">{t('Temps non facturable', 'Non-billable time')}</div>
          <div className="mt-1 font-mono text-xl font-semibold text-[var(--kp-ink-secondary)] tabular-nums">
            {formatDuration(stats.nonBillableMin)}
          </div>
        </div>
        <div className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-4">
          <div className="text-xs text-[var(--kp-ink-muted)]">{t('Valorisation facturable', 'Billable value')}</div>
          <div className="mt-1 font-mono text-xl font-semibold text-[#6B6BE8] dark:text-[#A5A5FF] tabular-nums">
            {formatCurrency(stats.valueCents, data.workspace.currency)}
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Manual Entry */}
        <form
          onSubmit={handleManualSubmit}
          className="lg:col-span-4 rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-5 space-y-3 h-fit"
        >
          <h2 className="text-sm font-semibold text-[var(--kp-ink)]">{t('Saisie manuelle', 'Manual entry')}</h2>
          <Field label={t('Description', 'Description')}>
            <input
              required
              type="text"
              value={manual.description}
              onChange={(e) => setManual({ ...manual, description: e.target.value })}
              className={inputCls}
            />
          </Field>
          <Field label={t('Mission', 'Mission')}>
            <select
              value={manual.missionId}
              onChange={(e) => setManual({ ...manual, missionId: e.target.value })}
              className={inputCls}
            >
              <option value="">{t('Interne / Commercial', 'Internal / Sales')}</option>
              {data.missions.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('Date', 'Date')}>
              <input
                type="date"
                value={manual.date}
                onChange={(e) => setManual({ ...manual, date: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label={t('Durée (min)', 'Duration (min)')}>
              <input
                type="number"
                min="1"
                value={manual.minutes}
                onChange={(e) => setManual({ ...manual, minutes: e.target.value })}
                className={`${inputCls} font-mono`}
              />
            </Field>
          </div>
          <div className="flex items-center justify-between gap-2 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-[var(--kp-ink-secondary)]">
              <input
                type="checkbox"
                checked={manual.billable}
                onChange={(e) => setManual({ ...manual, billable: e.target.checked })}
                className="rounded border-[var(--kp-border-strong)] text-[#6B6BE8] dark:text-[#A5A5FF]"
              />
              {t('Facturable', 'Billable')}
            </label>
            {manual.billable && (
              <div className="flex items-center gap-1 text-xs">
                <input
                  type="number"
                  value={manual.rateEur}
                  onChange={(e) => setManual({ ...manual, rateEur: e.target.value })}
                  className="w-20 rounded border border-[var(--kp-border)] px-2 py-1 font-mono text-xs"
                />
                <span className="text-[var(--kp-ink-muted)]">{currencySymbol(data.workspace.currency)}/h</span>
              </div>
            )}
          </div>
          <button type="submit" className={`${btnSecondary} w-full`}>
            <Plus className="h-3.5 w-3.5" /> {t('Ajouter la session', 'Add entry')}
          </button>
        </form>

        {/* Entries & Breakdown */}
        <div className="lg:col-span-8 space-y-6">
          <div className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--kp-border)] text-left text-xs font-medium text-[var(--kp-ink-muted)]">
                  <th className="px-5 py-3">{t('Activité', 'Activity')}</th>
                  <th className="px-3 py-3">{t('Date', 'Date')}</th>
                  <th className="px-3 py-3">{t('Type', 'Type')}</th>
                  <th className="px-3 py-3 text-right">{t('Durée', 'Duration')}</th>
                  <th className="px-5 py-3 text-right">{t('Action', 'Action')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--kp-border)]">
                {data.timeEntries.map((row) => (
                  <tr key={row.id}>
                    <td className="px-5 py-3">
                      <div className="text-xs font-medium text-[var(--kp-ink)]">{row.description}</div>
                      <div className="text-[11px] text-[var(--kp-ink-muted)]">
                        {[
                          row.missionId ? missionById.get(row.missionId) : t('Interne', 'Internal'),
                          row.clientId ? clientById.get(row.clientId) : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    </td>
                    <td className="px-3 py-3 font-mono text-xs text-[var(--kp-ink-secondary)] tabular-nums">
                      {formatDate(row.date)}
                    </td>
                    <td className={`px-3 py-3 text-xs font-medium ${row.billable ? 'text-[var(--kp-teal-ink)]' : 'text-[var(--kp-ink-muted)]'}`}>
                      {row.billable ? t('Facturable', 'Billable') : t('Non facturable', 'Non-billable')}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs font-medium text-[var(--kp-ink)] tabular-nums">
                      {formatDuration(row.durationMinutes)}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <button
                        type="button"
                        onClick={async () => {
                          await api.del(`/api/time-entries/${row.id}`);
                          await onRefresh();
                        }}
                        aria-label={t('Supprimer', 'Delete')}
                        className="text-[var(--kp-ink-muted)] hover:text-[var(--kp-coral-ink)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-5">
            <h3 className="text-sm font-semibold text-[var(--kp-ink)] mb-3">
              {t('Répartition par mission', 'Breakdown by mission')}
            </h3>
            <div className="divide-y divide-[var(--kp-border)] text-xs">
              {byMission.map((row) => (
                <div key={row.label} className="flex items-center justify-between py-2">
                  <span className="font-medium text-[var(--kp-ink)]">{row.label}</span>
                  <span className="font-mono text-[var(--kp-ink-secondary)] tabular-nums">
                    {formatDuration(row.minutes)} ({formatDuration(row.billable)} {t('fact.', 'bill.')})
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
