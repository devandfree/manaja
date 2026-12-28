import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Download,
  ExternalLink,
  Eye,
  Link2,
  Paperclip,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { DocumentAttachmentType, TaskItem, WorkspaceSnapshot } from '../types/app.ts';
import { formatDate, offsetIso, semanticTextColor } from '../lib/format.ts';
import {
  PRIORITY_I18N,
  TASK_STATUS_I18N,
  translateStatus,
  useI18n,
} from '../lib/i18n.tsx';
import { api } from '../lib/api.ts';
import { authFetch } from '../lib/firebase.ts';
import { btnPrimary, btnSecondary, Field, inputCls, Modal } from './ui/Modal.tsx';
import {
  AttachmentField,
  AttachmentPreviewModal,
  PREVIEWABLE_ATTACHMENT_MIMES,
  readAttachmentAsBase64,
  safeExternalUrl,
} from './ui/AttachmentField.tsx';

export function TasksView({
  data,
  onRefresh,
}: {
  data: WorkspaceSnapshot;
  onRefresh: () => Promise<void>;
}) {
  const { lang, t } = useI18n();
  const [mode, setMode] = useState<'list' | 'kanban' | 'calendar'>('kanban');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [attachmentMode, setAttachmentMode] = useState<DocumentAttachmentType>('none');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [previewState, setPreviewState] = useState<{
    url: string;
    name: string;
    mimeType: string;
  } | null>(null);

  const [form, setForm] = useState({
    title: '',
    description: '',
    missionId: '' as string,
    assigneeId: '' as string,
    category: 'Opérationnel',
    priority: 'normale' as TaskItem['priority'],
    status: 'a_faire' as TaskItem['status'],
    dueDate: offsetIso(5),
    attachmentLabel: '',
    externalUrl: '',
  });

  useEffect(() => {
    return () => {
      if (previewState?.url) URL.revokeObjectURL(previewState.url);
    };
  }, [previewState]);

  const missionById = useMemo(
    () => new Map(data.missions.map((m) => [m.id, m.title])),
    [data.missions],
  );
  const collabById = useMemo(
    () => new Map(data.collaborators.map((c) => [c.id, c.fullName])),
    [data.collaborators],
  );

  const filtered = data.tasks.filter(
    (task) => priorityFilter === 'all' || task.priority === priorityFilter,
  );

  const openCreateModal = () => {
    setEditingTask(null);
    setAttachmentMode('none');
    setSelectedFile(null);
    setFormError('');
    setForm({
      title: '',
      description: '',
      missionId: '',
      assigneeId: '',
      category: 'Opérationnel',
      priority: 'normale',
      status: 'a_faire',
      dueDate: offsetIso(5),
      attachmentLabel: '',
      externalUrl: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (task: TaskItem) => {
    setEditingTask(task);
    const nextMode: DocumentAttachmentType =
      task.attachmentType === 'file' || task.attachmentType === 'link'
        ? task.attachmentType
        : 'none';
    setAttachmentMode(nextMode);
    setSelectedFile(null);
    setFormError('');
    setForm({
      title: task.title,
      description: task.description || '',
      missionId: task.missionId ? String(task.missionId) : '',
      assigneeId: task.assigneeId ? String(task.assigneeId) : '',
      category: task.category || 'Opérationnel',
      priority: task.priority,
      status: task.status,
      dueDate: task.dueDate,
      attachmentLabel: task.attachmentLabel || '',
      externalUrl: task.externalUrl || '',
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!form.title.trim()) {
      setFormError(t('Veuillez saisir un titre de tâche.', 'Please enter a task title.'));
      return;
    }
    if (attachmentMode === 'link' && !safeExternalUrl(form.externalUrl)) {
      setFormError(
        t(
          'Veuillez saisir un lien valide commençant par https:// ou http://.',
          'Please enter a valid URL starting with https:// or http://.',
        ),
      );
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        description: form.description.trim(),
        missionId: form.missionId ? Number(form.missionId) : null,
        assigneeId: form.assigneeId ? Number(form.assigneeId) : null,
        category: form.category.trim() || 'Opérationnel',
        priority: form.priority,
        status: form.status,
        dueDate: form.dueDate,
      };

      if (!editingTask) {
        if (attachmentMode === 'file' && selectedFile) {
          const contentBase64 = await readAttachmentAsBase64(selectedFile);
          await api.post('/api/tasks/upload', {
            ...payload,
            fileName: selectedFile.name,
            mimeType: selectedFile.type || 'application/octet-stream',
            contentBase64,
          });
        } else {
          await api.post('/api/tasks', {
            ...payload,
            attachmentLabel:
              attachmentMode === 'link' ? 'Lien externe' : form.attachmentLabel.trim(),
            attachmentType: attachmentMode === 'link' ? 'link' : 'none',
            externalUrl: attachmentMode === 'link' ? form.externalUrl.trim() : '',
          });
        }
      } else {
        if (attachmentMode === 'file' && selectedFile) {
          const contentBase64 = await readAttachmentAsBase64(selectedFile);
          await api.put(`/api/tasks/${editingTask.id}/attachment`, {
            fileName: selectedFile.name,
            mimeType: selectedFile.type || 'application/octet-stream',
            contentBase64,
          });
          await api.patch(`/api/tasks/${editingTask.id}`, payload);
        } else {
          await api.patch(`/api/tasks/${editingTask.id}`, {
            ...payload,
            attachmentType:
              attachmentMode === 'file' && editingTask.attachmentType === 'file'
                ? undefined
                : attachmentMode,
            externalUrl: attachmentMode === 'link' ? form.externalUrl.trim() : '',
            attachmentLabel:
              attachmentMode === 'none'
                ? form.attachmentLabel.trim()
                : attachmentMode === 'link'
                  ? 'Lien externe'
                  : undefined,
          });
        }
      }

      setModalOpen(false);
      setSelectedFile(null);
      await onRefresh();
    } catch (err: unknown) {
      setFormError(
        err instanceof Error
          ? err.message
          : t('Impossible d’enregistrer la tâche.', 'Unable to save task.'),
      );
    } finally {
      setSaving(false);
    }
  };

  const setStatus = async (task: TaskItem, status: TaskItem['status']) => {
    await api.patch(`/api/tasks/${task.id}`, { status });
    await onRefresh();
  };

  const handleDelete = async (task: TaskItem) => {
    await api.del(`/api/tasks/${task.id}`);
    await onRefresh();
  };

  const handleDownload = async (task: TaskItem) => {
    setBusyId(task.id);
    setActionError('');
    try {
      const res = await authFetch(`/api/tasks/${task.id}/download`);
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(
          (json && json.error) ||
            t('Téléchargement impossible.', 'Unable to download attachment.'),
        );
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = task.fileName || task.attachmentLabel || `tache-${task.id}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err: unknown) {
      setActionError(
        err instanceof Error
          ? err.message
          : t('Téléchargement impossible.', 'Unable to download attachment.'),
      );
    } finally {
      setBusyId(null);
    }
  };

  const handlePreview = async (task: TaskItem) => {
    setBusyId(task.id);
    setActionError('');
    try {
      const res = await authFetch(`/api/tasks/${task.id}/download?inline=1`);
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(
          (json && json.error) || t('Aperçu indisponible.', 'Preview unavailable.'),
        );
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      setPreviewState((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return {
          url,
          name: task.fileName || task.attachmentLabel || task.title,
          mimeType: task.mimeType || blob.type || 'application/octet-stream',
        };
      });
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : t('Aperçu indisponible.', 'Preview unavailable.'),
      );
    } finally {
      setBusyId(null);
    }
  };

  const closePreview = () => {
    setPreviewState((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
  };

  const renderAttachmentBadge = (task: TaskItem) => {
    const isFile = task.attachmentType === 'file';
    const safeLink = task.attachmentType === 'link' ? safeExternalUrl(task.externalUrl) : null;
    const canPreview = isFile && PREVIEWABLE_ATTACHMENT_MIMES.has(task.mimeType || '');
    const isBusy = busyId === task.id;

    if (isFile) {
      return (
        <div className="mt-1.5 flex items-center gap-2 text-[11px] text-[#6B6BE8] dark:text-[#A5A5FF]">
          <Paperclip className="h-3 w-3 shrink-0" />
          <span className="truncate max-w-[140px]">{task.fileName || task.attachmentLabel}</span>
          {canPreview && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => handlePreview(task)}
              title={t('Aperçu', 'Preview')}
              aria-label={t('Aperçu', 'Preview')}
              className="hover:opacity-75 disabled:opacity-50"
            >
              <Eye className="h-3 w-3" />
            </button>
          )}
          <button
            type="button"
            disabled={isBusy}
            onClick={() => handleDownload(task)}
            title={t('Télécharger', 'Download')}
            aria-label={t('Télécharger', 'Download')}
            className="text-[var(--kp-ink-secondary)] hover:text-[var(--kp-ink)] disabled:opacity-50"
          >
            <Download className="h-3 w-3" />
          </button>
        </div>
      );
    }

    if (safeLink) {
      return (
        <a
          href={safeLink}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--kp-teal-ink)] hover:underline"
        >
          <Link2 className="h-3 w-3 shrink-0" />
          <span>{t('Lien joint', 'Attached link')}</span>
          <ExternalLink className="h-2.5 w-2.5" />
        </a>
      );
    }

    return null;
  };

  const columns: { key: TaskItem['status']; label: string }[] = [
    { key: 'a_faire', label: t('À faire', 'To do') },
    { key: 'en_cours', label: t('En cours', 'In progress') },
    { key: 'en_revision', label: t('En révision', 'In review') },
    { key: 'terminee', label: t('Terminée', 'Completed') },
  ];

  const groupedByDate = useMemo(() => {
    const map = new Map<string, TaskItem[]>();
    for (const task of [...filtered].sort((a, b) => a.dueDate.localeCompare(b.dueDate))) {
      const list = map.get(task.dueDate) ?? [];
      list.push(task);
      map.set(task.dueDate, list);
    }
    return Array.from(map.entries());
  }, [filtered]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--kp-ink)]">
            {t('Tâches & productivité', 'Tasks & productivity')}
          </h1>
          <p className="mt-1 text-sm text-[var(--kp-ink-muted)]">
            {t(
              'Organisez vos actions quotidiennes en vue liste, tableau Kanban ou calendrier d’échéances.',
              'Organize your daily work in list view, Kanban board or due-date schedule.',
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-md border border-[var(--kp-border)] bg-[var(--kp-subtle)] p-0.5 text-xs">
            {(
              [
                ['kanban', 'Kanban'],
                ['list', t('Liste', 'List')],
                ['calendar', t('Échéances', 'Schedule')],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setMode(k)}
                className={`rounded px-3 py-1.5 font-medium transition-colors ${mode === k ? 'bg-[var(--kp-surface)] text-[var(--kp-ink)] shadow-xs' : 'text-[var(--kp-ink-secondary)] hover:text-[var(--kp-ink)]'}`}
              >
                {lbl}
              </button>
            ))}
          </div>
          <button type="button" onClick={openCreateModal} className={btnPrimary}>
            <Plus className="h-4 w-4" />
            {t('Nouvelle tâche', 'New task')}
          </button>
        </div>
      </div>

      {actionError && (
        <div className="rounded-2xl bg-[var(--kp-danger-soft)] px-4 py-3 text-xs font-medium text-[var(--kp-danger)] flex items-center justify-between gap-3">
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError('')}
            aria-label={t('Fermer', 'Close')}
            className="opacity-70 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Priority filter */}
      <div className="flex flex-wrap items-center gap-1 rounded-xl bg-[var(--kp-subtle)] p-0.5 text-xs w-fit">
        {[
          ['all', t('Toutes priorités', 'All priorities')],
          ['urgente', t('Urgente', 'Urgent')],
          ['elevee', t('Élevée', 'High')],
          ['normale', t('Normale', 'Normal')],
          ['faible', t('Faible', 'Low')],
        ].map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setPriorityFilter(k)}
            className={`rounded px-3 py-1 font-medium ${priorityFilter === k ? 'bg-[var(--kp-surface)] text-[var(--kp-ink)] shadow-xs' : 'text-[var(--kp-ink-secondary)] hover:text-[var(--kp-ink)]'}`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {mode === 'kanban' && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {columns.map((col) => {
            const items = filtered.filter((task) => task.status === col.key);
            return (
              <div
                key={col.key}
                className="rounded-[20px] border border-[var(--kp-border)] bg-[var(--kp-canvas)]/70 p-3 flex flex-col min-h-[260px]"
              >
                <div className="mb-3 flex items-center justify-between border-b border-[var(--kp-border)] pb-2 text-xs">
                  <span className="font-semibold text-[var(--kp-ink)]">{col.label}</span>
                  <span className="font-mono text-[var(--kp-ink-muted)] tabular-nums">{items.length}</span>
                </div>
                <div className="space-y-2.5 flex-1">
                  {items.map((task) => (
                    <div
                      key={task.id}
                      className="rounded-xl border border-[var(--kp-border)] bg-[var(--kp-surface)] p-3 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div
                          className={`font-medium text-[var(--kp-ink)] ${task.status === 'terminee' ? 'line-through text-[var(--kp-ink-muted)]' : ''}`}
                        >
                          {task.title}
                        </div>
                        <div className="inline-flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditModal(task)}
                            title={t('Modifier / joindre', 'Edit / attach')}
                            aria-label={t('Modifier', 'Edit')}
                            className="text-[var(--kp-ink-muted)] hover:text-[var(--kp-ink)]"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(task)}
                            aria-label={t('Supprimer', 'Delete')}
                            className="text-slate-300 hover:text-[var(--kp-coral-ink)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 text-[11px] text-[var(--kp-ink-muted)]">
                        <span className={`font-medium ${semanticTextColor(task.priority)}`}>
                          {translateStatus(PRIORITY_I18N, task.priority, lang)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{task.category}</span>
                      </div>
                      {task.missionId && (
                        <div className="mt-1 truncate text-[11px] text-[var(--kp-ink-muted)]">
                          {missionById.get(task.missionId)}
                        </div>
                      )}
                      {renderAttachmentBadge(task)}
                      <div className="mt-2.5 flex items-center justify-between border-t border-[var(--kp-border)] pt-2">
                        <span className="font-mono text-[11px] text-[var(--kp-ink-muted)] tabular-nums">
                          {formatDate(task.dueDate)}
                        </span>
                        <select
                          value={task.status}
                          onChange={(e) => setStatus(task, e.target.value as TaskItem['status'])}
                          className="rounded border border-[var(--kp-border)] bg-[var(--kp-surface)] px-1.5 py-0.5 text-[11px] text-[var(--kp-ink-secondary)]"
                        >
                          {columns.map((c) => (
                            <option key={c.key} value={c.key}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {mode === 'list' && (
        <div className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--kp-border)] text-left text-xs font-medium text-[var(--kp-ink-muted)]">
                <th className="px-5 py-3">{t('Tâche', 'Task')}</th>
                <th className="px-3 py-3">{t('Priorité', 'Priority')}</th>
                <th className="px-3 py-3">{t('Statut', 'Status')}</th>
                <th className="px-3 py-3">{t('Responsable', 'Assignee')}</th>
                <th className="px-3 py-3">{t('Échéance', 'Due date')}</th>
                <th className="px-5 py-3 text-right">{t('Actions', 'Actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--kp-border)]">
              {filtered.map((task) => (
                <tr key={task.id} className="hover:bg-[var(--kp-canvas)]/70">
                  <td className="px-5 py-3">
                    <div className="flex items-start gap-2.5 text-left">
                      <button
                        type="button"
                        onClick={() =>
                          setStatus(task, task.status === 'terminee' ? 'a_faire' : 'terminee')
                        }
                        className="mt-0.5 shrink-0"
                        aria-label={t('Changer le statut', 'Toggle status')}
                      >
                        {task.status === 'terminee' ? (
                          <CheckCircle2 className="h-4 w-4 text-[var(--kp-teal-ink)]" />
                        ) : (
                          <Circle className="h-4 w-4 text-slate-300" />
                        )}
                      </button>
                      <div>
                        <div
                          className={`font-medium ${task.status === 'terminee' ? 'line-through text-[var(--kp-ink-muted)]' : 'text-[var(--kp-ink)]'}`}
                        >
                          {task.title}
                        </div>
                        <div className="text-xs text-[var(--kp-ink-muted)]">
                          {task.missionId ? missionById.get(task.missionId) : task.category}
                        </div>
                        {renderAttachmentBadge(task)}
                      </div>
                    </div>
                  </td>
                  <td className={`px-3 py-3 text-xs font-medium ${semanticTextColor(task.priority)}`}>
                    {translateStatus(PRIORITY_I18N, task.priority, lang)}
                  </td>
                  <td className="px-3 py-3 text-xs text-[var(--kp-ink-secondary)]">
                    {translateStatus(TASK_STATUS_I18N, task.status, lang)}
                  </td>
                  <td className="px-3 py-3 text-xs text-[var(--kp-ink-secondary)]">
                    {task.assigneeId ? collabById.get(task.assigneeId) ?? '—' : t('Moi', 'Me')}
                  </td>
                  <td className="px-3 py-3 font-mono text-xs text-[var(--kp-ink-secondary)] tabular-nums whitespace-nowrap">
                    {formatDate(task.dueDate)}
                  </td>
                  <td className="px-5 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(task)}
                        title={t('Modifier / joindre', 'Edit / attach')}
                        aria-label={t('Modifier', 'Edit')}
                        className="text-[var(--kp-ink-muted)] hover:text-[var(--kp-ink)]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(task)}
                        aria-label={t('Supprimer', 'Delete')}
                        className="text-[var(--kp-ink-muted)] hover:text-[var(--kp-coral-ink)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {mode === 'calendar' && (
        <div className="space-y-4">
          {groupedByDate.map(([date, items]) => (
            <div
              key={date}
              className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-4"
            >
              <div className="mb-2 font-mono text-xs font-semibold text-[#6B6BE8] dark:text-[#A5A5FF]">
                {formatDate(date)}
              </div>
              <div className="divide-y divide-[var(--kp-border)] text-xs">
                {items.map((task) => (
                  <div key={task.id} className="flex items-center justify-between gap-4 py-2">
                    <div className="min-w-0">
                      <div>
                        <span className="font-medium text-[var(--kp-ink)]">{task.title}</span>
                        <span className="mx-2 text-slate-300">·</span>
                        <span className={semanticTextColor(task.priority)}>
                          {translateStatus(PRIORITY_I18N, task.priority, lang)}
                        </span>
                      </div>
                      {renderAttachmentBadge(task)}
                    </div>
                    <span className="text-[var(--kp-ink-muted)] shrink-0">
                      {translateStatus(TASK_STATUS_I18N, task.status, lang)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editingTask
            ? t('Modifier la tâche', 'Edit task')
            : t('Nouvelle tâche', 'New task')
        }
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="rounded-xl bg-[var(--kp-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--kp-danger)]">
              {formError}
            </div>
          )}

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
            <Field label={t('Mission associée', 'Linked mission')}>
              <select
                value={form.missionId}
                onChange={(e) => setForm({ ...form, missionId: e.target.value })}
                className={inputCls}
              >
                <option value="">{t('Aucune mission', 'No mission')}</option>
                {data.missions.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('Assignée à', 'Assigned to')}>
              <select
                value={form.assigneeId}
                onChange={(e) => setForm({ ...form, assigneeId: e.target.value })}
                className={inputCls}
              >
                <option value="">{t('Moi-même', 'Myself')}</option>
                {data.collaborators.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('Priorité', 'Priority')}>
              <select
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value as TaskItem['priority'] })}
                className={inputCls}
              >
                <option value="faible">{t('Faible', 'Low')}</option>
                <option value="normale">{t('Normale', 'Normal')}</option>
                <option value="elevee">{t('Élevée', 'High')}</option>
                <option value="urgente">{t('Urgente', 'Urgent')}</option>
              </select>
            </Field>
            <Field label={t('Échéance', 'Due date')}>
              <input
                type="date"
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label={t('Catégorie', 'Category')}>
              <input
                type="text"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label={t('Statut', 'Status')}>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as TaskItem['status'] })}
                className={inputCls}
              >
                {columns.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.label}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <AttachmentField
            label={t('Pièce jointe (brief, maquette, capture…)', 'Attachment (brief, mockup, screenshot…)')}
            mode={attachmentMode}
            onModeChange={setAttachmentMode}
            selectedFile={selectedFile}
            onSelectFile={setSelectedFile}
            existingFileName={
              editingTask?.attachmentType === 'file'
                ? editingTask.fileName || editingTask.attachmentLabel
                : undefined
            }
            externalUrl={form.externalUrl}
            onExternalUrlChange={(val) => setForm({ ...form, externalUrl: val })}
            fallbackLabel={form.attachmentLabel}
            onFallbackLabelChange={(val) => setForm({ ...form, attachmentLabel: val })}
            fallbackLabelTitle={t('Libellé indicatif (optionnel)', 'Reference label (optional)')}
            fallbackPlaceholder={t('Ex. Brief_v2.pdf', 'e.g. Brief_v2.pdf')}
            onError={setFormError}
          />

          <Field label={t('Description', 'Description')}>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className={inputCls}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => setModalOpen(false)}
              className={btnSecondary}
            >
              {t('Annuler', 'Cancel')}
            </button>
            <button type="submit" disabled={saving} className={btnPrimary}>
              {saving
                ? t('Enregistrement…', 'Saving…')
                : editingTask
                  ? t('Mettre à jour', 'Update')
                  : t('Créer la tâche', 'Create task')}
            </button>
          </div>
        </form>
      </Modal>

      <AttachmentPreviewModal preview={previewState} onClose={closePreview} />
    </div>
  );
}
