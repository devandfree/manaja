import { useMemo, useState } from 'react';
import { ArrowRight, Plus, Search, Trash2, UserCheck } from 'lucide-react';
import type { Client, WorkspaceSnapshot } from '../types/app.ts';
import {
  formatCurrencyCompact,
  formatDate,
  PIPELINE_STAGES,
  semanticTextColor,
} from '../lib/format.ts';
import {
  INVOICE_STATUS_I18N,
  PIPELINE_LABEL_I18N,
  QUOTE_STATUS_I18N,
  translateStatus,
  useI18n,
} from '../lib/i18n.tsx';
import { api } from '../lib/api.ts';
import { btnPrimary, btnSecondary, Field, inputCls, Modal } from './ui/Modal.tsx';

interface CrmViewProps {
  data: WorkspaceSnapshot;
  onRefresh: () => Promise<void>;
  openCreateSignal?: number;
}

const emptyForm = {
  type: 'prospect' as 'prospect' | 'client',
  status: 'active' as 'active' | 'inactive',
  pipelineStage: 'nouveau' as Client['pipelineStage'],
  companyName: '',
  contactName: '',
  email: '',
  phone: '',
  address: '',
  city: '',
  country: 'Cameroun',
  source: 'Recommandation',
  estimatedValueEur: '0',
  notes: '',
};

export function CrmView({ data, onRefresh }: CrmViewProps) {
  const { lang, t } = useI18n();
  const [viewMode, setViewMode] = useState<'list' | 'pipeline'>('list');
  const [filterType, setFilterType] = useState<'all' | 'client' | 'prospect'>('all');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Client | null>(null);
  const [selected, setSelected] = useState<Client | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const currency = data.workspace.currency;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.clients.filter((c) => {
      if (filterType !== 'all' && c.type !== filterType) return false;
      if (!q) return true;
      return (
        c.companyName.toLowerCase().includes(q) ||
        c.contactName.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q)
      );
    });
  }, [data.clients, filterType, search]);

  const openCreate = (defaultType: 'prospect' | 'client' = 'prospect') => {
    setEditing(null);
    setForm({
      ...emptyForm,
      type: defaultType,
      pipelineStage: defaultType === 'client' ? 'gagne' : 'nouveau',
    });
    setError('');
    setModalOpen(true);
  };

  const openEdit = (c: Client) => {
    setEditing(c);
    setForm({
      type: c.type,
      status: c.status,
      pipelineStage: c.pipelineStage,
      companyName: c.companyName,
      contactName: c.contactName,
      email: c.email,
      phone: c.phone,
      address: c.address,
      city: c.city,
      country: c.country,
      source: c.source,
      estimatedValueEur: String(Math.round(c.estimatedValueCents / 100)),
      notes: c.notes,
    });
    setError('');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.companyName.trim()) {
      setError(t('Veuillez indiquer le nom de l’entreprise ou du client.', 'Please enter the company or client name.'));
      return;
    }
    setSaving(true);
    setError('');
    try {
      const payload = {
        type: form.type,
        status: form.status,
        pipelineStage: form.pipelineStage,
        companyName: form.companyName.trim(),
        contactName: form.contactName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        address: form.address.trim(),
        city: form.city.trim(),
        country: form.country.trim() || 'Cameroun',
        source: form.source,
        estimatedValueCents: Math.max(0, Math.round((Number(form.estimatedValueEur) || 0) * 100)),
        notes: form.notes.trim(),
      };
      if (editing) {
        await api.patch(`/api/clients/${editing.id}`, payload);
      } else {
        await api.post('/api/clients', payload);
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('Erreur d’enregistrement.', 'Failed to save record.'));
    } finally {
      setSaving(false);
    }
  };

  const handleConvert = async (c: Client) => {
    await api.post(`/api/clients/${c.id}/convert`);
    await onRefresh();
    if (selected?.id === c.id) {
      setSelected({ ...c, type: 'client', pipelineStage: 'gagne', status: 'active' });
    }
  };

  const handleMoveStage = async (c: Client, nextStage: Client['pipelineStage']) => {
    const patch: Partial<Client> = { pipelineStage: nextStage };
    if (nextStage === 'gagne') {
      patch.type = 'client';
      patch.status = 'active';
    }
    await api.patch(`/api/clients/${c.id}`, patch);
    await onRefresh();
  };

  const handleDelete = async (c: Client) => {
    await api.del(`/api/clients/${c.id}`);
    setSelected(null);
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--kp-ink)]">
            {t('Clients & Prospects', 'Clients & Leads')}
          </h1>
          <p className="mt-1 text-sm text-[var(--kp-ink-muted)]">
            {data.clients.filter((c) => c.type === 'client').length} {t('clients', 'clients')} ·{' '}
            {data.clients.filter((c) => c.type === 'prospect').length} {t('prospects suivis', 'tracked leads')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-md border border-[var(--kp-border)] bg-[var(--kp-subtle)] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`rounded px-3 py-1.5 font-medium transition-colors ${viewMode === 'list' ? 'bg-[var(--kp-surface)] text-[var(--kp-ink)] shadow-xs' : 'text-[var(--kp-ink-secondary)] hover:text-[var(--kp-ink)]'}`}
            >
              {t('Liste', 'List')}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('pipeline')}
              className={`rounded px-3 py-1.5 font-medium transition-colors ${viewMode === 'pipeline' ? 'bg-[var(--kp-surface)] text-[var(--kp-ink)] shadow-xs' : 'text-[var(--kp-ink-secondary)] hover:text-[var(--kp-ink)]'}`}
            >
              {t('Pipeline (8 étapes)', 'Pipeline (8 stages)')}
            </button>
          </div>
          <button type="button" onClick={() => openCreate('prospect')} className={btnPrimary}>
            <Plus className="h-4 w-4" />
            {t('Nouveau contact', 'New contact')}
          </button>
        </div>
      </div>

      {viewMode === 'list' ? (
        <div className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)]">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--kp-border)] px-5 py-3">
            <div className="flex items-center gap-1 rounded-xl bg-[var(--kp-subtle)] p-0.5 text-xs">
              {(
                [
                  ['all', t('Tous', 'All')],
                  ['client', t('Clients', 'Clients')],
                  ['prospect', t('Prospects', 'Leads')],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilterType(key)}
                  className={`rounded px-3 py-1 font-medium transition-colors ${filterType === key ? 'bg-[var(--kp-surface)] text-[var(--kp-ink)] shadow-xs' : 'text-[var(--kp-ink-secondary)] hover:text-[var(--kp-ink)]'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[var(--kp-ink-muted)]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('Rechercher un client…', 'Search a client…')}
                className="w-full rounded-xl border border-[var(--kp-border)] bg-[var(--kp-surface)] py-1.5 pl-8 pr-3 text-xs text-[var(--kp-ink)] focus:border-[#6B6BE8] focus:outline-none"
              />
            </div>
          </div>

          {/* Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--kp-border)] text-left text-xs font-medium text-[var(--kp-ink-muted)]">
                  <th className="px-5 py-3">{t('Entreprise / Contact', 'Company / Contact')}</th>
                  <th className="px-3 py-3">{t('Type', 'Type')}</th>
                  <th className="px-3 py-3">{t('Étape pipeline', 'Pipeline stage')}</th>
                  <th className="px-3 py-3">{t('Source', 'Source')}</th>
                  <th className="px-3 py-3 text-right">{t('Potentiel', 'Potential')}</th>
                  <th className="px-5 py-3 text-right">{t('Actions', 'Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--kp-border)]">
                {filtered.map((c) => (
                  <tr
                    key={c.id}
                    className="transition-colors hover:bg-[var(--kp-subtle)]"
                  >
                    <td className="px-5 py-3">
                      <button
                        type="button"
                        onClick={() => setSelected(c)}
                        className="text-left"
                      >
                        <div className="font-medium text-[var(--kp-ink)] hover:text-[#6B6BE8] dark:text-[#A5A5FF]">
                          {c.companyName}
                        </div>
                        <div className="text-xs text-[var(--kp-ink-muted)]">
                          {[c.contactName, c.city].filter(Boolean).join(' · ')}
                        </div>
                      </button>
                    </td>
                    <td className="px-3 py-3 text-xs">
                      <span className={c.type === 'client' ? 'font-medium text-[var(--kp-teal-ink)]' : 'text-[var(--kp-ink-secondary)]'}>
                        {c.type === 'client' ? t('Client', 'Client') : t('Prospect', 'Lead')}
                      </span>
                      {c.status === 'inactive' && (
                        <span className="ml-1.5 text-[var(--kp-ink-muted)]">· {t('Inactif', 'Inactive')}</span>
                      )}
                    </td>
                    <td className={`px-3 py-3 text-xs font-medium ${semanticTextColor(c.pipelineStage)}`}>
                      {translateStatus(PIPELINE_LABEL_I18N, c.pipelineStage, lang)}
                    </td>
                    <td className="px-3 py-3 text-xs text-[var(--kp-ink-secondary)]">{c.source}</td>
                    <td className="px-3 py-3 text-right font-mono text-xs font-medium text-[var(--kp-ink)] tabular-nums">
                      {formatCurrencyCompact(c.estimatedValueCents, currency)}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex items-center gap-3 text-xs">
                        {c.type === 'prospect' && (
                          <button
                            type="button"
                            onClick={() => handleConvert(c)}
                            className="inline-flex items-center gap-1 font-medium text-[#6B6BE8] dark:text-[#A5A5FF] hover:underline"
                          >
                            <UserCheck className="h-3.5 w-3.5" />
                            {t('Convertir', 'Convert')}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEdit(c)}
                          className="text-[var(--kp-ink-secondary)] hover:text-[var(--kp-ink)]"
                        >
                          {t('Modifier', 'Edit')}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-xs text-[var(--kp-ink-muted)]">
                      {t('Aucun client ou prospect ne correspond à votre recherche.', 'No client or lead matches your search.')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* 8-Stage Commercial Pipeline */
        <div className="overflow-x-auto pb-4">
          <div className="flex gap-3 min-w-max">
            {PIPELINE_STAGES.map((stage, idx) => {
              const items = data.clients.filter((c) => c.pipelineStage === stage.key);
              const total = items.reduce((s, c) => s + c.estimatedValueCents, 0);
              const nextStage = PIPELINE_STAGES[idx + 1]?.key as Client['pipelineStage'] | undefined;
              return (
                <div
                  key={stage.key}
                  className="w-60 shrink-0 rounded-[20px] border border-[var(--kp-border)] bg-[var(--kp-canvas)]/70 p-3 flex flex-col"
                >
                  <div className="mb-3 flex items-baseline justify-between gap-2 border-b border-[var(--kp-border)] pb-2">
                    <div className="text-xs font-semibold text-[var(--kp-ink)]">
                      {idx + 1}. {translateStatus(PIPELINE_LABEL_I18N, stage.key, lang)}
                    </div>
                    <span className="font-mono text-[11px] text-[var(--kp-ink-muted)] tabular-nums">
                      {items.length}
                    </span>
                  </div>
                  <div className="space-y-2.5 flex-1">
                    {items.map((c) => (
                      <div
                        key={c.id}
                        className="rounded-xl border border-[var(--kp-border)] bg-[var(--kp-surface)] p-3 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => setSelected(c)}
                          className="font-semibold text-[var(--kp-ink)] hover:text-[#6B6BE8] dark:text-[#A5A5FF] text-left"
                        >
                          {c.companyName}
                        </button>
                        <div className="mt-0.5 text-[var(--kp-ink-muted)]">{c.contactName || c.source}</div>
                        <div className="mt-2 flex items-center justify-between pt-2 border-t border-[var(--kp-border)]">
                          <span className="font-mono font-medium text-[var(--kp-ink)] tabular-nums">
                            {formatCurrencyCompact(c.estimatedValueCents, currency)}
                          </span>
                          {nextStage && stage.key !== 'gagne' && stage.key !== 'perdu' && (
                            <button
                              type="button"
                              onClick={() => handleMoveStage(c, nextStage)}
                              title={`${t('Avancer vers', 'Move to')} ${translateStatus(PIPELINE_LABEL_I18N, nextStage, lang)}`}
                              className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#6B6BE8] dark:text-[#A5A5FF] hover:underline"
                            >
                              {t('Avancer', 'Advance')} <ArrowRight className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 pt-2 border-t border-[var(--kp-border)] text-right font-mono text-[11px] text-[var(--kp-ink-muted)] tabular-nums">
                    {formatCurrencyCompact(total, currency)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Client Detail Drawer Modal */}
      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected?.companyName ?? ''}
        subtitle={
          selected
            ? `${selected.type === 'client' ? t('Client', 'Client') : t('Prospect', 'Lead')} · ${translateStatus(PIPELINE_LABEL_I18N, selected.pipelineStage, lang)} · ${selected.source}`
            : ''
        }
        size="lg"
      >
        {selected && (
          <div className="space-y-5 text-sm">
            <div className="grid gap-4 sm:grid-cols-2 text-xs">
              <div>
                <div className="text-[var(--kp-ink-muted)]">{t('Contact', 'Contact')}</div>
                <div className="mt-0.5 font-medium text-[var(--kp-ink)]">{selected.contactName || '—'}</div>
              </div>
              <div>
                <div className="text-[var(--kp-ink-muted)]">{t('E-mail / Téléphone', 'Email / Phone')}</div>
                <div className="mt-0.5 text-[var(--kp-ink)]">
                  {[selected.email, selected.phone].filter(Boolean).join(' · ') || '—'}
                </div>
              </div>
              <div>
                <div className="text-[var(--kp-ink-muted)]">{t('Adresse', 'Address')}</div>
                <div className="mt-0.5 text-[var(--kp-ink)]">
                  {[selected.address, selected.city, selected.country].filter(Boolean).join(', ') || '—'}
                </div>
              </div>
              <div>
                <div className="text-[var(--kp-ink-muted)]">{t('Valeur estimée', 'Estimated value')}</div>
                <div className="mt-0.5 font-mono font-semibold text-[var(--kp-ink)] tabular-nums">
                  {formatCurrencyCompact(selected.estimatedValueCents, currency)}
                </div>
              </div>
            </div>

            {selected.notes && (
              <div className="rounded-xl border border-[var(--kp-border)] bg-[var(--kp-subtle)] p-3 text-xs text-[var(--kp-ink-secondary)]">
                {selected.notes}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2 border-t border-[var(--kp-border)] pt-4 text-xs">
              <div>
                <div className="font-semibold text-[var(--kp-ink)] mb-2">{t('Devis liés', 'Linked quotes')}</div>
                {data.quotes.filter((q) => q.clientId === selected.id).map((q) => (
                  <div key={q.id} className="flex justify-between py-1">
                    <span className="font-mono">{q.reference}</span>
                    <span className={semanticTextColor(q.status)}>
                      {translateStatus(QUOTE_STATUS_I18N, q.status, lang)}
                    </span>
                  </div>
                ))}
                {data.quotes.filter((q) => q.clientId === selected.id).length === 0 && (
                  <div className="text-[var(--kp-ink-muted)]">{t('Aucun devis.', 'No quotes.')}</div>
                )}
              </div>
              <div>
                <div className="font-semibold text-[var(--kp-ink)] mb-2">{t('Factures liées', 'Linked invoices')}</div>
                {data.invoices.filter((i) => i.clientId === selected.id).map((i) => (
                  <div key={i.id} className="flex justify-between py-1">
                    <span className="font-mono">{i.reference}</span>
                    <span className={semanticTextColor(i.status)}>
                      {translateStatus(INVOICE_STATUS_I18N, i.status, lang)} · {formatDate(i.issueDate)}
                    </span>
                  </div>
                ))}
                {data.invoices.filter((i) => i.clientId === selected.id).length === 0 && (
                  <div className="text-[var(--kp-ink-muted)]">{t('Aucune facture.', 'No invoices.')}</div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--kp-border)] pt-4">
              <button
                type="button"
                onClick={() => handleDelete(selected)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--kp-coral-ink)] hover:underline"
              >
                <Trash2 className="h-3.5 w-3.5" /> {t('Supprimer', 'Delete')}
              </button>
              <div className="flex items-center gap-2">
                {selected.type === 'prospect' && (
                  <button
                    type="button"
                    onClick={() => handleConvert(selected)}
                    className={btnPrimary}
                  >
                    {t('Convertir en client', 'Convert to client')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const c = selected;
                    setSelected(null);
                    openEdit(c);
                  }}
                  className={btnSecondary}
                >
                  {t('Modifier', 'Edit')}
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Create/Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? t('Modifier la fiche', 'Edit contact') : t('Nouveau client ou prospect', 'New client or lead')}
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={t('Type', 'Type')}>
              <select
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value as 'prospect' | 'client' })}
                className={inputCls}
              >
                <option value="prospect">{t('Prospect', 'Lead')}</option>
                <option value="client">{t('Client', 'Client')}</option>
              </select>
            </Field>
            <Field label={t('Étape pipeline', 'Pipeline stage')}>
              <select
                value={form.pipelineStage}
                onChange={(e) =>
                  setForm({ ...form, pipelineStage: e.target.value as Client['pipelineStage'] })
                }
                className={inputCls}
              >
                {PIPELINE_STAGES.map((s) => (
                  <option key={s.key} value={s.key}>
                    {translateStatus(PIPELINE_LABEL_I18N, s.key, lang)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('Statut', 'Status')}>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as 'active' | 'inactive' })}
                className={inputCls}
              >
                <option value="active">{t('Actif', 'Active')}</option>
                <option value="inactive">{t('Inactif', 'Inactive')}</option>
              </select>
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('Entreprise / Raison sociale', 'Company / Name')}>
              <input
                type="text"
                required
                value={form.companyName}
                onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                className={inputCls}
                placeholder={t('Ex. Groupe Meridian', 'e.g. Meridian Group')}
              />
            </Field>
            <Field label={t('Contact principal', 'Primary contact')}>
              <input
                type="text"
                value={form.contactName}
                onChange={(e) => setForm({ ...form, contactName: e.target.value })}
                className={inputCls}
                placeholder={t('Prénom Nom', 'First Last')}
              />
            </Field>
            <Field label={t('E-mail', 'Email')}>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label={t('Téléphone', 'Phone')}>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label={t('Source d’acquisition', 'Acquisition source')}>
              <select
                value={form.source}
                onChange={(e) => setForm({ ...form, source: e.target.value })}
                className={inputCls}
              >
                <option value="Recommandation">{t('Recommandation', 'Referral')}</option>
                <option value="LinkedIn">LinkedIn</option>
                <option value="Site web">{t('Site web', 'Website')}</option>
                <option value="Événement">{t('Événement', 'Event')}</option>
                <option value="Prospection directe">{t('Prospection directe', 'Direct outreach')}</option>
              </select>
            </Field>
            <Field label={`${t('Potentiel commercial', 'Commercial potential')} (${currency})`}>
              <input
                type="number"
                min="0"
                step="100"
                value={form.estimatedValueEur}
                onChange={(e) => setForm({ ...form, estimatedValueEur: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label={t('Adresse', 'Address')}>
              <input
                type="text"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label={t('Ville', 'City')}>
              <input
                type="text"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                className={inputCls}
              />
            </Field>
          </div>

          <Field label={t('Notes et suivi des échanges', 'Notes & interaction log')}>
            <textarea
              rows={3}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className={inputCls}
            />
          </Field>

          {error && <p className="text-xs text-[var(--kp-coral-ink)]">{error}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondary}>
              {t('Annuler', 'Cancel')}
            </button>
            <button type="submit" disabled={saving} className={btnPrimary}>
              {saving ? t('Enregistrement…', 'Saving…') : editing ? t('Mettre à jour', 'Update') : t('Créer la fiche', 'Create contact')}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
