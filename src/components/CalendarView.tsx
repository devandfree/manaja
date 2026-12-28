import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react';
import type { CalendarEvent, WorkspaceSnapshot } from '../types/app.ts';
import { formatDate, todayIso } from '../lib/format.ts';
import { api } from '../lib/api.ts';
import { useI18n } from '../lib/i18n.tsx';
import { btnPrimary, btnSecondary, Field, inputCls, Modal } from './ui/Modal.tsx';

export function CalendarView({
  data,
  onRefresh,
}: {
  data: WorkspaceSnapshot;
  onRefresh: () => Promise<void>;
}) {
  const { lang, locale, t } = useI18n();
  const [cursor, setCursor] = useState(() => {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), 1);
  });
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    title: '',
    eventType: 'rendez_vous' as CalendarEvent['eventType'],
    eventDate: todayIso(),
    startTime: '10:00',
    endTime: '11:00',
    clientId: '',
    description: '',
  });

  const combinedItems = useMemo(() => {
    const list: { id: string; date: string; title: string; kind: string; rawId?: number }[] = [];
    for (const ev of data.calendarEvents) {
      list.push({
        id: `ev-${ev.id}`,
        date: ev.eventDate,
        title: `${ev.startTime} ${ev.title}`,
        kind:
          ev.eventType === 'rendez_vous'
            ? t('Rendez-vous', 'Meeting')
            : ev.eventType === 'livraison'
              ? t('Livraison', 'Delivery')
              : ev.eventType === 'echeance'
                ? t('Échéance', 'Deadline')
                : t('Rappel', 'Reminder'),
        rawId: ev.id,
      });
    }
    for (const task of data.tasks.filter((x) => x.status !== 'terminee')) {
      list.push({ id: `t-${task.id}`, date: task.dueDate, title: task.title, kind: t('Tâche', 'Task') });
    }
    for (const m of data.missions) {
      list.push({
        id: `m-${m.id}`,
        date: m.endDate,
        title: `${t('Fin', 'End')} : ${m.title}`,
        kind: 'Mission',
      });
    }
    return list.sort((a, b) => a.date.localeCompare(b.date));
  }, [data.calendarEvents, data.tasks, data.missions, t]);

  const monthLabel = new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
  }).format(cursor);

  const daysGrid = useMemo(() => {
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const firstDay = new Date(year, month, 1);
    const startWeekday = (firstDay.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: { iso: string; day: number | null }[] = [];
    for (let i = 0; i < startWeekday; i++) cells.push({ iso: `pad-${i}`, day: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ iso, day: d });
    }
    return cells;
  }, [cursor]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    await api.post('/api/events', {
      title: form.title.trim(),
      eventType: form.eventType,
      eventDate: form.eventDate,
      startTime: form.startTime,
      endTime: form.endTime,
      clientId: form.clientId ? Number(form.clientId) : null,
      description: form.description.trim(),
    });
    setModalOpen(false);
    await onRefresh();
  };

  const today = todayIso();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--kp-ink)]">
            {t('Calendrier & planification', 'Calendar & scheduling')}
          </h1>
          <p className="mt-1 text-sm text-[var(--kp-ink-muted)]">
            {t(
              'Rendez-vous, échéances de tâches et dates de livraison de vos missions.',
              'Meetings, task due dates and mission delivery deadlines.',
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center rounded-xl border border-[var(--kp-border)] bg-[var(--kp-surface)]">
            <button
              type="button"
              onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}
              className="p-2 text-[var(--kp-ink-secondary)] hover:bg-[var(--kp-canvas)]"
              aria-label={t('Mois précédent', 'Previous month')}
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-3 text-xs font-semibold capitalize text-[var(--kp-ink)] min-w-[130px] text-center">
              {monthLabel}
            </span>
            <button
              type="button"
              onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}
              className="p-2 text-[var(--kp-ink-secondary)] hover:bg-[var(--kp-canvas)]"
              aria-label={t('Mois suivant', 'Next month')}
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <button type="button" onClick={() => setModalOpen(true)} className={btnPrimary}>
            <Plus className="h-4 w-4" />
            {t('Planifier', 'Schedule')}
          </button>
        </div>
      </div>

      {/* Month Calendar Grid */}
      <div className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] overflow-hidden">
        <div className="grid grid-cols-7 border-b border-[var(--kp-border)] bg-[var(--kp-canvas)] text-center text-[11px] font-semibold text-[var(--kp-ink-secondary)]">
          {(lang === 'en'
            ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
            : ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']
          ).map((d) => (
            <div key={d} className="py-2.5">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 divide-x divide-y divide-[var(--kp-border)]">
          {daysGrid.map((cell) => {
            const items = cell.day ? combinedItems.filter((i) => i.date === cell.iso) : [];
            const isToday = cell.iso === today;
            return (
              <div
                key={cell.iso}
                className={`min-h-[104px] p-2 text-xs ${!cell.day ? 'bg-[var(--kp-canvas)]/40' : isToday ? 'bg-[#6B6BE8]/[0.03]' : ''}`}
              >
                {cell.day && (
                  <>
                    <div className={`font-mono text-[11px] tabular-nums ${isToday ? 'font-bold text-[#6B6BE8] dark:text-[#A5A5FF]' : 'text-[var(--kp-ink-muted)]'}`}>
                      {cell.day}
                    </div>
                    <div className="mt-1 space-y-1">
                      {items.slice(0, 3).map((item) => (
                        <div
                          key={item.id}
                          className="truncate rounded bg-[var(--kp-subtle)] px-1.5 py-0.5 text-[11px] text-[var(--kp-ink)]"
                          title={item.title}
                        >
                          {item.title}
                        </div>
                      ))}
                      {items.length > 3 && (
                        <div className="text-[10px] text-[var(--kp-ink-muted)]">+{items.length - 3} {t('autres', 'more')}</div>
                      )}
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Agenda Events List */}
      <div className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-5">
        <h2 className="text-sm font-semibold text-[var(--kp-ink)] mb-3">
          {t('Événements planifiés', 'Scheduled events')}
        </h2>
        <div className="divide-y divide-[var(--kp-border)] text-xs">
          {data.calendarEvents.map((ev) => (
            <div key={ev.id} className="flex items-center justify-between gap-4 py-2.5">
              <div>
                <div className="font-medium text-[var(--kp-ink)]">{ev.title}</div>
                <div className="text-[var(--kp-ink-muted)]">
                  {formatDate(ev.eventDate)} · {ev.startTime}–{ev.endTime}
                  {ev.description ? ` · ${ev.description}` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await api.del(`/api/events/${ev.id}`);
                  await onRefresh();
                }}
                aria-label={t('Supprimer', 'Delete')}
                className="text-[var(--kp-ink-muted)] hover:text-[var(--kp-coral-ink)]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={t('Nouvel événement', 'New event')}>
        <form onSubmit={handleCreate} className="space-y-4">
          <Field label={t('Titre', 'Title')}>
            <input
              required
              type="text"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className={inputCls}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('Type', 'Type')}>
              <select
                value={form.eventType}
                onChange={(e) =>
                  setForm({ ...form, eventType: e.target.value as CalendarEvent['eventType'] })
                }
                className={inputCls}
              >
                <option value="rendez_vous">{t('Rendez-vous', 'Meeting')}</option>
                <option value="livraison">{t('Livraison', 'Delivery')}</option>
                <option value="echeance">{t('Échéance', 'Deadline')}</option>
                <option value="rappel">{t('Rappel', 'Reminder')}</option>
              </select>
            </Field>
            <Field label={t('Date', 'Date')}>
              <input
                type="date"
                value={form.eventDate}
                onChange={(e) => setForm({ ...form, eventDate: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label={t('Heure début', 'Start time')}>
              <input
                type="time"
                value={form.startTime}
                onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label={t('Heure fin', 'End time')}>
              <input
                type="time"
                value={form.endTime}
                onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                className={inputCls}
              />
            </Field>
          </div>
          <Field label={t('Client associé', 'Linked client')}>
            <select
              value={form.clientId}
              onChange={(e) => setForm({ ...form, clientId: e.target.value })}
              className={inputCls}
            >
              <option value="">{t('Aucun', 'None')}</option>
              {data.clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.companyName}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('Description', 'Description')}>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className={inputCls}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondary}>
              {t('Annuler', 'Cancel')}
            </button>
            <button type="submit" className={btnPrimary}>
              {t('Planifier', 'Schedule')}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
