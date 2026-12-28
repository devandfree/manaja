import { useRef, useState } from 'react';
import { Download, Globe, ImagePlus, LogOut, Palette, Trash2 } from 'lucide-react';
import type { WorkspaceSnapshot } from '../types/app.ts';
import { api } from '../lib/api.ts';
import {
  DEFAULT_PDF_ACCENT_COLOR,
  normalizeLogoFileToDataUrl,
  PDF_ACCENT_PRESETS,
  safeHexColor,
  safeLogoDataUrl,
} from '../lib/branding.ts';
import { PLAN_DETAILS_I18N, useI18n } from '../lib/i18n.tsx';
import { auth, logOut } from '../lib/firebase.ts';
import { btnPrimary, btnSecondary, Field, inputCls } from './ui/Modal.tsx';

export function SettingsView({
  data,
  onRefresh,
}: {
  data: WorkspaceSnapshot;
  onRefresh: () => Promise<void>;
}) {
  const { lang, setLang, locale, t } = useI18n();
  const ws = data.workspace;
  const [form, setForm] = useState({
    name: ws.name,
    ownerTitle: ws.ownerTitle,
    tagline: ws.tagline,
    legalName: ws.legalName,
    siret: ws.siret,
    vatNumber: ws.vatNumber,
    address: ws.address,
    phone: ws.phone,
    email: ws.email,
    iban: ws.iban,
    country: ws.country,
    currency: ws.currency,
    taxRate: String(ws.taxRate),
    quotePrefix: ws.quotePrefix,
    invoicePrefix: ws.invoicePrefix,
    logoDataUrl: safeLogoDataUrl(ws.logoDataUrl),
    pdfAccentColor: safeHexColor(ws.pdfAccentColor),
    defaultQuoteTerms: ws.defaultQuoteTerms ?? '',
    defaultInvoiceTerms: ws.defaultInvoiceTerms ?? '',
    pdfFooterNote: ws.pdfFooterNote ?? '',
  });
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const [logoError, setLogoError] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [saveError, setSaveError] = useState('');

  const handleLogoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLogoError('');
    try {
      const normalized = await normalizeLogoFileToDataUrl(file);
      setForm((prev) => ({ ...prev, logoDataUrl: normalized }));
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'INVALID_TYPE') {
        setLogoError(
          t(
            'Format non supporté. Utilisez un fichier PNG, JPEG ou WebP.',
            'Unsupported format. Please use a PNG, JPEG, or WebP image.',
          ),
        );
      } else if (code === 'FILE_TOO_LARGE' || code === 'STILL_TOO_LARGE') {
        setLogoError(
          t(
            'L’image est trop lourde (2 Mo max avant optimisation).',
            'Image is too large (max 2 MB before optimization).',
          ),
        );
      } else {
        setLogoError(
          t(
            'Impossible de lire cette image. Essayez un autre fichier.',
            'Unable to read this image. Please try another file.',
          ),
        );
      }
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg('');
    setSaveError('');
    try {
      const safeAccent = safeHexColor(form.pdfAccentColor, DEFAULT_PDF_ACCENT_COLOR);
      await api.patch('/api/workspace', {
        ...form,
        pdfAccentColor: safeAccent,
        taxRate: Number(form.taxRate) || 0,
      });
      await onRefresh();
      setSavedMsg(
        t(
          'Paramètres et personnalisation PDF enregistrés.',
          'Settings and PDF branding saved.',
        ),
      );
      setTimeout(() => setSavedMsg(''), 3000);
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : t('Impossible d’enregistrer les paramètres.', 'Unable to save settings.'),
      );
    } finally {
      setSaving(false);
    }
  };

  const previewAccent = safeHexColor(form.pdfAccentColor);
  const previewLogo = safeLogoDataUrl(form.logoDataUrl);

  const handleExport = async () => {
    const user = auth.currentUser;
    if (!user) return;
    const token = await user.getIdToken();
    const res = await fetch('/api/workspace/export', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'manaja-export.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--kp-ink)]">
            {t('Paramètres & abonnement', 'Settings & subscription')}
          </h1>
          <p className="mt-1 text-sm text-[var(--kp-ink-muted)]">
            {t(
              'Configurez l’identité légale de votre entreprise, votre langue, votre facturation et votre formule SaaS.',
              'Configure your company identity, language, invoicing defaults and SaaS plan.',
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={handleExport} className={btnSecondary}>
            <Download className="h-3.5 w-3.5" /> {t('Exporter (JSON)', 'Export (JSON)')}
          </button>
          <button type="button" onClick={() => logOut()} className={btnSecondary}>
            <LogOut className="h-3.5 w-3.5" /> {t('Déconnexion', 'Sign out')}
          </button>
        </div>
      </div>

      {savedMsg && (
        <div className="rounded-md border border-[var(--kp-teal)]/30 bg-[var(--kp-teal-soft)] px-4 py-2.5 text-xs font-medium text-[var(--kp-teal-ink)]">
          {savedMsg}
        </div>
      )}
      {saveError && (
        <div className="rounded-md border border-[var(--kp-coral)]/30 bg-[var(--kp-coral-soft)] px-4 py-2.5 text-xs font-medium text-[var(--kp-coral-ink)]">
          {saveError}
        </div>
      )}

      {/* Interface language selector — saved immediately per user account */}
      <section className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--kp-accent-soft)] text-[#6B6BE8] dark:text-[#A5A5FF]">
              <Globe className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[var(--kp-ink)]">
                {t('Langue de l’interface', 'Interface language')}
              </h2>
              <p className="mt-0.5 text-xs text-[var(--kp-ink-muted)]">
                {t(
                  'Chaque utilisateur choisit librement sa langue (interface, PDF et assistant Manaja IA).',
                  'Each user chooses their own language (interface, PDF exports and Manaja AI assistant).',
                )}
              </p>
            </div>
          </div>
          <div className="inline-flex items-center gap-1 rounded-2xl border border-[var(--kp-border)] bg-[var(--kp-canvas)] p-1">
            {(
              [
                { code: 'fr' as const, label: 'Français' },
                { code: 'en' as const, label: 'English' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.code}
                type="button"
                onClick={() => setLang(opt.code)}
                className={`rounded-xl px-4 py-2 text-xs font-semibold transition-all ${
                  lang === opt.code
                    ? 'bg-[#6B6BE8] text-white shadow-sm'
                    : 'text-[var(--kp-ink-secondary)] hover:text-[var(--kp-ink)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <form onSubmit={handleSave} className="space-y-6">
        <section className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-6 space-y-4">
          <h2 className="text-sm font-semibold text-[var(--kp-ink)]">
            {t('Organisation & facturation', 'Organization & invoicing')}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('Nom commercial de l’espace', 'Workspace trade name')}>
              <input
                required
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label={t('Titre / spécialité', 'Title / specialty')}>
              <input
                type="text"
                value={form.ownerTitle}
                onChange={(e) => setForm({ ...form, ownerTitle: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label={t('Raison sociale / Nom légal', 'Legal name')}>
              <input
                type="text"
                value={form.legalName}
                onChange={(e) => setForm({ ...form, legalName: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label={t('RCCM / N° d’enregistrement', 'Business registration ID')}>
              <input
                type="text"
                value={form.siret}
                onChange={(e) => setForm({ ...form, siret: e.target.value })}
                className={`${inputCls} font-mono`}
              />
            </Field>
            <Field label={t('NIU / Numéro de TVA', 'Tax / VAT ID')}>
              <input
                type="text"
                value={form.vatNumber}
                onChange={(e) => setForm({ ...form, vatNumber: e.target.value })}
                className={`${inputCls} font-mono`}
              />
            </Field>
            <Field label={t('RIB / IBAN (affiché sur vos factures)', 'Bank details / IBAN (shown on invoices)')}>
              <input
                type="text"
                value={form.iban}
                onChange={(e) => setForm({ ...form, iban: e.target.value })}
                className={`${inputCls} font-mono`}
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
            <Field label={t('Pays', 'Country')}>
              <input
                type="text"
                value={form.country}
                onChange={(e) => setForm({ ...form, country: e.target.value })}
                className={inputCls}
              />
            </Field>
            <Field label={t('E-mail professionnel', 'Business email')}>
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
          </div>

          <div className="grid gap-4 sm:grid-cols-4 border-t border-[var(--kp-border)] pt-4">
            <Field label={t('Devise', 'Currency')}>
              <select
                value={form.currency}
                onChange={(e) => setForm({ ...form, currency: e.target.value })}
                className={inputCls}
              >
                <option value="XAF">XAF — Franc CFA (CEMAC)</option>
                <option value="XOF">XOF — Franc CFA (UEMOA)</option>
                <option value="EUR">EUR (€)</option>
                <option value="USD">USD ($)</option>
                <option value="CHF">CHF</option>
                <option value="GBP">GBP (£)</option>
              </select>
            </Field>
            <Field label={t('TVA par défaut (%)', 'Default tax rate (%)')}>
              <input
                type="number"
                min="0"
                max="50"
                step="0.01"
                value={form.taxRate}
                onChange={(e) => setForm({ ...form, taxRate: e.target.value })}
                className={`${inputCls} font-mono`}
              />
            </Field>
            <Field label={t('Préfixe devis', 'Quote prefix')}>
              <input
                type="text"
                value={form.quotePrefix}
                onChange={(e) => setForm({ ...form, quotePrefix: e.target.value })}
                className={`${inputCls} font-mono`}
              />
            </Field>
            <Field label={t('Préfixe factures', 'Invoice prefix')}>
              <input
                type="text"
                value={form.invoicePrefix}
                onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value })}
                className={`${inputCls} font-mono`}
              />
            </Field>
          </div>
        </section>

        {/* PDF Branding & Default Terms */}
        <section className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-6 space-y-5">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--kp-accent-soft)] text-[#6B6BE8] dark:text-[#A5A5FF]">
              <Palette className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[var(--kp-ink)]">
                {t('Logo & personnalisation des devis et factures PDF', 'Logo & PDF branding for quotes and invoices')}
              </h2>
              <p className="mt-0.5 text-xs text-[var(--kp-ink-muted)]">
                {t(
                  'Ces réglages s’appliquent automatiquement à vos aperçus, impressions et téléchargements PDF.',
                  'These settings apply automatically to your previews, prints, and PDF downloads.',
                )}
              </p>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-12 items-start">
            <div className="lg:col-span-7 space-y-5">
              {/* Company logo */}
              <div className="space-y-2">
                <span className="block text-xs font-medium text-[var(--kp-ink-secondary)]">
                  {t('Logo de l’entreprise', 'Company logo')}
                </span>
                <div className="flex flex-wrap items-center gap-4">
                  <div className="flex h-16 w-36 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-dashed border-[var(--kp-border-strong)] bg-white p-2">
                    {previewLogo ? (
                      <img
                        src={previewLogo}
                        alt={form.name || 'Logo'}
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      <span className="text-[11px] text-slate-400">
                        {t('Aucun logo', 'No logo')}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleLogoSelect}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => logoInputRef.current?.click()}
                      className={btnSecondary}
                    >
                      <ImagePlus className="h-3.5 w-3.5" />
                      {previewLogo
                        ? t('Changer le logo', 'Change logo')
                        : t('Ajouter un logo', 'Upload logo')}
                    </button>
                    {previewLogo && (
                      <button
                        type="button"
                        onClick={() => setForm((prev) => ({ ...prev, logoDataUrl: '' }))}
                        className={btnSecondary}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {t('Retirer', 'Remove')}
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-[11px] text-[var(--kp-ink-muted)]">
                  {t(
                    'PNG, JPEG ou WebP (optimisé automatiquement pour un rendu net en PDF).',
                    'PNG, JPEG, or WebP (automatically optimized for crisp PDF output).',
                  )}
                </p>
                {logoError && (
                  <p className="text-xs font-medium text-[var(--kp-coral-ink)]">{logoError}</p>
                )}
              </div>

              {/* Accent color */}
              <div className="space-y-2">
                <span className="block text-xs font-medium text-[var(--kp-ink-secondary)]">
                  {t('Couleur d’accent des PDF', 'PDF accent color')}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {PDF_ACCENT_PRESETS.map((preset) => {
                    const active = previewAccent === preset.hex;
                    return (
                      <button
                        key={preset.hex}
                        type="button"
                        title={lang === 'en' ? preset.labelEn : preset.labelFr}
                        onClick={() => setForm((prev) => ({ ...prev, pdfAccentColor: preset.hex }))}
                        className={`flex h-8 w-8 items-center justify-center rounded-xl transition-transform ${
                          active ? 'ring-2 ring-offset-2 ring-[var(--kp-ink)] scale-105' : 'hover:scale-105'
                        }`}
                        style={{ backgroundColor: preset.hex }}
                        aria-label={lang === 'en' ? preset.labelEn : preset.labelFr}
                      />
                    );
                  })}
                  <label className="ml-1 inline-flex items-center gap-2 rounded-xl border border-[var(--kp-border)] bg-[var(--kp-canvas)] px-2.5 py-1.5 text-xs">
                    <input
                      type="color"
                      value={previewAccent}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          pdfAccentColor: e.target.value.toUpperCase(),
                        }))
                      }
                      className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
                    />
                    <input
                      type="text"
                      value={form.pdfAccentColor}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, pdfAccentColor: e.target.value }))
                      }
                      maxLength={7}
                      aria-label={t('Code hexadécimal', 'Hex color code')}
                      className="w-16 bg-transparent font-mono text-xs text-[var(--kp-ink)] focus:outline-none"
                    />
                  </label>
                </div>
              </div>
            </div>

            {/* Live mini PDF preview */}
            <div className="lg:col-span-5">
              <div className="mb-1.5 text-[11px] font-medium text-[var(--kp-ink-muted)]">
                {t('Aperçu rapide du rendu', 'Live preview')}
              </div>
              <div className="overflow-hidden rounded-2xl border border-[var(--kp-border)] bg-white text-slate-900 shadow-sm">
                <div className="h-1.5 w-full" style={{ backgroundColor: previewAccent }} />
                <div className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                    <div className="min-w-0">
                      {previewLogo && (
                        <img
                          src={previewLogo}
                          alt={form.name || 'Logo'}
                          className="mb-1.5 h-7 max-w-[110px] object-contain object-left"
                        />
                      )}
                      <div
                        className="font-display text-sm font-bold truncate"
                        style={{ color: previewAccent }}
                      >
                        {form.name || 'Manaja Studio'}
                      </div>
                      <div className="text-[10px] text-slate-500 truncate">
                        {form.legalName || form.country || 'Douala, Cameroun'}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div
                        className="text-[9px] font-semibold uppercase tracking-wide"
                        style={{ color: previewAccent }}
                      >
                        {t('Facture', 'Invoice')}
                      </div>
                      <div className="font-mono text-xs font-semibold text-slate-800">
                        {form.invoicePrefix || 'FAC'}-2026-001
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between rounded-lg px-2.5 py-2 text-[10px]" style={{ backgroundColor: `${previewAccent}14` }}>
                    <span className="font-medium text-slate-700">{t('Total TTC', 'Total due')}</span>
                    <span className="font-mono font-bold" style={{ color: previewAccent }}>
                      500 000 {form.currency || 'XAF'}
                    </span>
                  </div>
                  <div className="border-t border-slate-100 pt-2 text-[9px] text-slate-500">
                    <div className="font-medium text-slate-700">{t('Conditions', 'Terms')}</div>
                    <p className="mt-0.5 line-clamp-2">
                      {form.defaultInvoiceTerms.trim() ||
                        t(
                          'Règlement par virement bancaire à 30 jours date de facture.',
                          'Payment by bank transfer within 30 days of invoice date.',
                        )}
                    </p>
                    {form.pdfFooterNote.trim() && (
                      <p className="mt-1.5 text-center text-slate-400 line-clamp-1">
                        {form.pdfFooterNote.trim()}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 border-t border-[var(--kp-border)] pt-4">
            <Field label={t('Conditions par défaut — Devis', 'Default terms — Quotes')}>
              <textarea
                rows={3}
                maxLength={1000}
                value={form.defaultQuoteTerms}
                onChange={(e) => setForm({ ...form, defaultQuoteTerms: e.target.value })}
                placeholder={t(
                  'Ex. : Acompte de 30 % à la signature. Devis valable 30 jours.',
                  'E.g. 30% deposit upon signature. Quote valid for 30 days.',
                )}
                className={inputCls}
              />
            </Field>
            <Field label={t('Conditions par défaut — Factures', 'Default terms — Invoices')}>
              <textarea
                rows={3}
                maxLength={1000}
                value={form.defaultInvoiceTerms}
                onChange={(e) => setForm({ ...form, defaultInvoiceTerms: e.target.value })}
                placeholder={t(
                  'Ex. : Règlement par virement bancaire à 30 jours date de facture.',
                  'E.g. Payment due by bank transfer within 30 days of invoice date.',
                )}
                className={inputCls}
              />
            </Field>
          </div>

          <Field label={t('Mention personnalisée de pied de page (optionnel)', 'Custom PDF footer note (optional)')}>
            <input
              type="text"
              maxLength={300}
              value={form.pdfFooterNote}
              onChange={(e) => setForm({ ...form, pdfFooterNote: e.target.value })}
              placeholder={t(
                'Ex. : TVA non applicable, ou merci pour votre confiance !',
                'E.g. Thank you for your business! / VAT exempt under local regulation.',
              )}
              className={inputCls}
            />
          </Field>
        </section>

        {/* Subscription Tier (Read-only, managed by platform administrator) */}
        <section className="rounded-[24px] border border-[var(--kp-border)] bg-[var(--kp-surface)] shadow-[var(--kp-shadow)] p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[var(--kp-ink)]">
                {t('Formule d’abonnement', 'Subscription plan')}
              </h2>
              <p className="mt-0.5 text-[11px] text-[var(--kp-ink-muted)] tabular-nums">
                {t('Cycle :', 'Billing cycle:')}{' '}
                <span className="font-semibold text-[var(--kp-ink-secondary)]">
                  {ws.billingCycle === 'annual'
                    ? t('Annuel', 'Annual')
                    : t('Mensuel', 'Monthly')}
                </span>
                {' · '}
                {t('Échéance :', 'Expires:')}{' '}
                <span className="font-semibold text-[var(--kp-ink-secondary)]">
                  {ws.subscriptionExpiresAt
                    ? new Date(ws.subscriptionExpiresAt).toLocaleDateString(locale, {
                        day: '2-digit',
                        month: 'long',
                        year: 'numeric',
                      })
                    : t('Illimitée', 'Unlimited')}
                </span>
              </p>
            </div>
            <span className="text-[11px] text-[var(--kp-ink-muted)]">
              {t(
                'Gérée par l’administrateur de la plateforme',
                'Managed by the platform administrator',
              )}
            </span>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {(['starter', 'professional', 'business'] as const).map((planKey) => {
              const plan = PLAN_DETAILS_I18N[planKey];
              return (
                <div
                  key={planKey}
                  className={`rounded-2xl border p-4 text-left ${
                    ws.plan === planKey
                      ? 'border-[#6B6BE8] bg-[#6B6BE8]/[0.05]'
                      : 'border-[var(--kp-border)] opacity-75'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[var(--kp-ink)] text-sm">{plan.title}</span>
                    {ws.plan === planKey && (
                      <span className="text-[11px] font-semibold text-[#6B6BE8] dark:text-[#A5A5FF]">
                        {t('Active', 'Active')}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-[var(--kp-ink-secondary)]">{plan.desc[lang]}</p>
                  <p className="mt-2 text-[11px] text-[var(--kp-ink-muted)]">{plan.features[lang]}</p>
                </div>
              );
            })}
          </div>
        </section>

        <div className="flex justify-end">
          <button type="submit" disabled={saving} className={btnPrimary}>
            {saving
              ? t('Enregistrement…', 'Saving…')
              : t('Enregistrer les paramètres', 'Save settings')}
          </button>
        </div>
      </form>
    </div>
  );
}
