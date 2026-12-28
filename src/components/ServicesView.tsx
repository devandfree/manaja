import { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { ServiceItem, WorkspaceSnapshot } from '../types/app.ts';
import { formatCurrency } from '../lib/format.ts';
import { BILLING_UNIT_I18N, translateStatus, useI18n } from '../lib/i18n.tsx';
import { api } from '../lib/api.ts';
import { btnPrimary, btnSecondary, Field, inputCls, Modal } from './ui/Modal.tsx';

export function ServicesView({
  data,
  onRefresh,
}: {
  data: WorkspaceSnapshot;
  onRefresh: () => Promise<void>;
}) {
  const { lang, t } = useI18n();
  const [catFilter, setCatFilter] = useState('Toutes');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ServiceItem | null>(null);
  const [form, setForm] = useState({
    name: '',
    description: '',
    category: 'Conseil',
    unitPriceEur: '450000',
    billingUnit: 'jour' as ServiceItem['billingUnit'],
    estimatedDuration: '',
    terms: '',
    isActive: true,
  });
  const [saving, setSaving] = useState(false);

  const categories = useMemo(() => {
    const s = new Set(data.services.map((x) => x.category));
    return ['Toutes', ...Array.from(s)];
  }, [data.services]);

  const filtered = data.services.filter(
    (s) => catFilter === 'Toutes' || s.category === catFilter,
  );

  const openCreate = () => {
    setEditing(null);
    setForm({
      name: '',
      description: '',
      category: 'Conseil',
      unitPriceEur: '450000',
      billingUnit: 'jour',
      estimatedDuration: '',
      terms: '',
      isActive: true,
    });
    setModalOpen(true);
  };

  const openEdit = (s: ServiceItem) => {
    setEditing(s);
    setForm({
      name: s.name,
      description: s.description,
      category: s.category,
      unitPriceEur: String(s.unitPriceCents / 100),
      billingUnit: s.billingUnit,
      estimatedDuration: s.estimatedDuration,
      terms: s.terms,
      isActive: s.isActive,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim(),
        category: form.category.trim() || 'Conseil',
        unitPriceCents: Math.max(0, Math.round((Number(form.unitPriceEur) || 0) * 100)),
        billingUnit: form.billingUnit,
        estimatedDuration: form.estimatedDuration.trim(),
        terms: form.terms.trim(),
        isActive: form.isActive,
      };
      if (editing) {
        await api.patch(`/api/services/${editing.id}`, payload);
      } else {
        await api.post('/api/services', payload);
      }
      setModalOpen(false);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (s: ServiceItem) => {
    await api.patch(`/api/services/${s.id}`, { isActive: !s.isActive });
    await onRefresh();
  };

  const handleDelete = async (s: ServiceItem) => {
    await api.del(`/api/services/${s.id}`);
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--kp-ink)]">
            {t('Catalogue des services', 'Services catalog')}
          </h1>
          <p className="mt-1 text-sm text-[var(--kp-ink-muted)]">
            {t(
              'Définissez vos prestations, tarifs et unités de facturation réutilisables dans vos devis.',
              'Define your services, rates and billing units to reuse across your quotes.',
            )}
          </p>
        </div>
        <button type="button" onClick={openCreate} className={btnPrimary}>
          <Plus className="h-4 w-4" />
          {t('Nouvelle prestation', 'New service')}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1 rounded-xl bg-[var(--kp-subtle)] p-0.5 text-xs w-fit">
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCatFilter(cat)}
            className={`rounded px-3 py-1.5 font-medium transition-colors ${catFilter === cat ? 'bg-[var(--kp-surface)] text-[var(--kp-ink)] shadow-xs' : 'text-[var(--kp-ink-secondary)] hover:text-[var(--kp-ink)]'}`}
          >
            {cat === 'Toutes' ? t('Toutes', 'All') : cat}
          </button>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {filtered.map((s) => (
          <div
            key={s.id}
            className={`flex flex-col justify-between rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-5 ${!s.isActive ? 'opacity-65' : ''}`}
          >
            <div>
              <div className="flex items-center justify-between text-xs text-[var(--kp-ink-muted)]">
                <span>{s.category}</span>
                <span className={s.isActive ? 'text-[var(--kp-teal-ink)] font-medium' : 'text-[var(--kp-ink-muted)]'}>
                  {s.isActive ? t('Active', 'Active') : t('Désactivée', 'Disabled')}
                </span>
              </div>
              <h2 className="mt-2 font-display text-base font-semibold text-[var(--kp-ink)]">
                {s.name}
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[var(--kp-ink-secondary)]">{s.description}</p>
            </div>

            <div className="mt-5 border-t border-[var(--kp-border)] pt-4">
              <div className="flex items-baseline justify-between">
                <div>
                  <span className="font-mono text-lg font-semibold text-[var(--kp-ink)] tabular-nums">
                    {formatCurrency(s.unitPriceCents, data.workspace.currency)}
                  </span>
                  <span className="ml-1 text-xs text-[var(--kp-ink-muted)]">
                    {t('HT', 'excl. tax')} / {translateStatus(BILLING_UNIT_I18N, s.billingUnit, lang)}
                  </span>
                </div>
                {s.estimatedDuration && (
                  <span className="text-xs text-[var(--kp-ink-muted)]">{s.estimatedDuration}</span>
                )}
              </div>
              <div className="mt-3 flex items-center justify-between text-xs">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => openEdit(s)}
                    className="font-medium text-[#6B6BE8] dark:text-[#A5A5FF] hover:underline"
                  >
                    {t('Modifier', 'Edit')}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleActive(s)}
                    className="text-[var(--kp-ink-secondary)] hover:text-[var(--kp-ink)]"
                  >
                    {s.isActive ? t('Désactiver', 'Disable') : t('Activer', 'Enable')}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => handleDelete(s)}
                  aria-label={t('Supprimer le service', 'Delete service')}
                  className="text-[var(--kp-ink-muted)] hover:text-[var(--kp-coral-ink)]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? t('Modifier la prestation', 'Edit service') : t('Nouvelle prestation', 'New service')}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <Field label={t('Intitulé de la prestation', 'Service name')}>
            <input
              required
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className={inputCls}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('Catégorie', 'Category')}>
              <input
                type="text"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label={t('Durée estimative', 'Estimated duration')}>
              <input
                type="text"
                value={form.estimatedDuration}
                onChange={(e) => setForm({ ...form, estimatedDuration: e.target.value })}
                className={inputCls}
                placeholder={t('Ex. 3 à 5 jours', 'e.g. 3 to 5 days')}
              />
            </Field>
            <Field label={`${t('Tarif HT', 'Rate excl. tax')} (${data.workspace.currency})`}>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.unitPriceEur}
                onChange={(e) => setForm({ ...form, unitPriceEur: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label={t('Unité de facturation', 'Billing unit')}>
              <select
                value={form.billingUnit}
                onChange={(e) =>
                  setForm({ ...form, billingUnit: e.target.value as ServiceItem['billingUnit'] })
                }
                className={inputCls}
              >
                <option value="heure">{t('Heure', 'Hour')}</option>
                <option value="jour">{t('Jour', 'Day')}</option>
                <option value="forfait">{t('Forfait', 'Fixed')}</option>
                <option value="mois">{t('Mois', 'Month')}</option>
                <option value="unite">{t('Unité', 'Unit')}</option>
              </select>
            </Field>
          </div>
          <Field label={t('Description', 'Description')}>
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className={inputCls}
            />
          </Field>
          <Field label={t('Conditions particulières', 'Special terms')}>
            <input
              type="text"
              value={form.terms}
              onChange={(e) => setForm({ ...form, terms: e.target.value })}
              className={inputCls}
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondary}>
              {t('Annuler', 'Cancel')}
            </button>
            <button type="submit" disabled={saving} className={btnPrimary}>
              {saving ? t('Enregistrement…', 'Saving…') : t('Enregistrer', 'Save')}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
