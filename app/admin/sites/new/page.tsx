'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  Eye,
  FileSpreadsheet,
  Globe,
  Plus,
  Save,
  Send,
  Shield,
  Trash2,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { DynamicSiteForm } from '@/components/DynamicSiteForm';
import { useHub } from '@/components/HubProvider';
import { parseRedactedFieldList } from '@/lib/form-parser';
import {
  isCanadaSiteProfile,
  isNewZealandSiteProfile,
  validateSiteUrl,
} from '@/lib/validation';
import {
  SAMPLE_FORM_TEMPLATES,
  type ChecklistItem,
  type FieldType,
  type FormFieldDef,
  type SiteFormVersion,
  type SiteProfile,
} from '@/lib/types';

export default function AddSitePage() {
  const router = useRouter();
  const { user, apiFetch, refreshSites, selectSite } = useHub();

  const [url, setUrl] = useState('');
  const [displayName, setDisplayName] = useState('');

  const defaultGeneralTemplate = SAMPLE_FORM_TEMPLATES.find((t) => t.scope === 'general');

  // Inline Form Setup State (pre-populated with non-Canada default so Add Site -> Add Details works in 1 click)
  const [templateSource, setTemplateSource] = useState<string | null>(
    defaultGeneralTemplate?.templateId || null
  );
  const [autoTemplateManaged, setAutoTemplateManaged] = useState(true);
  const [formLabel, setFormLabel] = useState(defaultGeneralTemplate?.name || '');
  const [isSample, setIsSample] = useState(Boolean(defaultGeneralTemplate));
  const [formLayout, setFormLayout] = useState<'single_column' | 'two_column' | undefined>(
    defaultGeneralTemplate?.layout
  );
  const [steps, setSteps] = useState<string[]>(
    defaultGeneralTemplate ? [...defaultGeneralTemplate.steps] : ['Step 1: Intake Details']
  );
  const [fields, setFields] = useState<FormFieldDef[]>(
    defaultGeneralTemplate
      ? defaultGeneralTemplate.fields.map((f, idx) => ({
          ...f,
          order: idx,
          options: f.options ? [...f.options] : undefined,
          defaultChecklistItems: f.defaultChecklistItems
            ? [...f.defaultChecklistItems]
            : undefined,
          conditionalOn: f.conditionalOn ? { ...f.conditionalOn } : undefined,
        }))
      : []
  );
  const [redactedText, setRedactedText] = useState('');

  // Preview State
  const [showFormCustomizer, setShowFormCustomizer] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [previewValues, setPreviewValues] = useState<Record<string, string | boolean>>({});
  const [previewChecklist, setPreviewChecklist] = useState<ChecklistItem[]>([]);

  const [submittingMode, setSubmittingMode] = useState<'activate' | 'draft' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [createdSite, setCreatedSite] = useState<SiteProfile | null>(null);
  const [createdForm, setCreatedForm] = useState<SiteFormVersion | null>(null);

  const previewCheck = url.trim() ? validateSiteUrl(url) : null;
  const isCanadaInput = isCanadaSiteProfile({
    url,
    hostname: previewCheck?.hostname || '',
    displayName,
  });
  const isNewZealandInput = isNewZealandSiteProfile({
    url,
    hostname: previewCheck?.hostname || '',
    displayName,
  });
  const hasValidSiteUrl = Boolean(previewCheck?.ok);
  const parsedRedactedPreview =
    fields.length === 0 && redactedText.trim() ? parseRedactedFieldList(redactedText) : null;
  const resolvedFormFieldCount =
    fields.length > 0
      ? fields.length
      : parsedRedactedPreview?.ok && parsedRedactedPreview.draft
        ? parsedRedactedPreview.draft.fields.length
        : 0;
  const hasVisaForm = resolvedFormFieldCount > 0;
  const canActivateForm = hasValidSiteUrl && hasVisaForm;

  const syncAutoTemplate = (nextUrl: string, nextDisplayName: string) => {
    if (!autoTemplateManaged) return;
    const nextCheck = nextUrl.trim() ? validateSiteUrl(nextUrl) : null;
    const nextIsCanada = isCanadaSiteProfile({
      url: nextUrl,
      hostname: nextCheck?.hostname || '',
      displayName: nextDisplayName,
    });
    const nextIsNewZealand = isNewZealandSiteProfile({
      url: nextUrl,
      hostname: nextCheck?.hostname || '',
      displayName: nextDisplayName,
    });
    const targetTplId = nextIsCanada
      ? 'canada_internal_reference'
      : nextIsNewZealand
        ? 'newzealand_internal_reference'
        : 'consular_general_sample';
    if (templateSource === targetTplId) return;
    const tpl = SAMPLE_FORM_TEMPLATES.find((t) => t.templateId === targetTplId);
    if (!tpl) return;
    setTemplateSource(tpl.templateId);
    setFormLabel(tpl.name);
    setIsSample(true);
    setFormLayout(tpl.layout);
    setSteps([...tpl.steps]);
    setFields(
      tpl.fields.map((f, idx) => ({
        ...f,
        order: idx,
        options: f.options ? [...f.options] : undefined,
        defaultChecklistItems: f.defaultChecklistItems ? [...f.defaultChecklistItems] : undefined,
        conditionalOn: f.conditionalOn ? { ...f.conditionalOn } : undefined,
      }))
    );
  };

  const applyTemplate = (templateId: string) => {
    const tpl = SAMPLE_FORM_TEMPLATES.find((t) => t.templateId === templateId);
    if (!tpl) return;
    if (tpl.scope === 'canada_only' && !isCanadaInput) {
      setError('Canada’s approved reference form cannot be reused for non-Canada sites.');
      return;
    }
    if (tpl.scope === 'newzealand_only' && !isNewZealandInput) {
      setError('New Zealand’s approved reference form cannot be reused for non-New Zealand sites.');
      return;
    }
    setError(null);
    setAutoTemplateManaged(false);
    setTemplateSource(tpl.templateId);
    setFormLabel(tpl.name);
    setIsSample(true);
    setFormLayout(tpl.layout);
    setSteps([...tpl.steps]);
    setFields(
      tpl.fields.map((f, idx) => ({
        ...f,
        order: idx,
        options: f.options ? [...f.options] : undefined,
        defaultChecklistItems: f.defaultChecklistItems ? [...f.defaultChecklistItems] : undefined,
        conditionalOn: f.conditionalOn ? { ...f.conditionalOn } : undefined,
      }))
    );
  };

  const handleBuildFromRedactedList = () => {
    setError(null);
    const parsed = parseRedactedFieldList(redactedText);
    if (!parsed.ok || !parsed.draft) {
      setError(parsed.error || 'Could not parse redacted field list.');
      return;
    }
    setAutoTemplateManaged(false);
    setTemplateSource(null);
    setFormLabel(
      parsed.draft.label ||
        `${displayName.trim() || previewCheck?.hostname || 'Office'} Case Form`
    );
    setIsSample(false);
    setFormLayout(undefined);
    setSteps(parsed.draft.steps);
    setFields(parsed.draft.fields);
  };

  const addCustomBlankField = () => {
    setError(null);
    setTemplateSource(null);
    if (!formLabel.trim()) {
      setFormLabel(`${displayName.trim() || previewCheck?.hostname || 'Office'} Case Form`);
    }
    const nextNum = fields.length + 1;
    setFields((prev) => [
      ...prev,
      {
        key: `field_${nextNum}`,
        label: `Field ${nextNum}`,
        type: 'text',
        required: false,
        stepIndex: 0,
        order: prev.length,
        summaryRole: 'none',
      },
    ]);
  };

  const updateField = (idx: number, patch: Partial<FormFieldDef>) => {
    setAutoTemplateManaged(false);
    setFields((prev) =>
      prev.map((f, i) => {
        if (i !== idx) return f;
        const next = { ...f, ...patch };
        if (patch.type === 'select' && (!next.options || next.options.length === 0)) {
          next.options = ['Option A', 'Option B'];
        }
        if (
          patch.type === 'checklist' &&
          (!next.defaultChecklistItems || next.defaultChecklistItems.length === 0)
        ) {
          next.defaultChecklistItems = ['Checklist item 1'];
        }
        return next;
      })
    );
  };

  const moveField = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= fields.length) return;
    setFields((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy.map((f, i) => ({ ...f, order: i }));
    });
  };

  const removeField = (idx: number) => {
    setAutoTemplateManaged(false);
    setFields((prev) => prev.filter((_, i) => i !== idx).map((f, i) => ({ ...f, order: i })));
  };

  const togglePreview = () => {
    const initialVals: Record<string, string | boolean> = {};
    let initialChk: ChecklistItem[] = [];
    for (const f of fields) {
      if (f.type === 'checklist') {
        initialChk = (f.defaultChecklistItems || []).map((lbl, idx) => ({
          id: `prev_${idx + 1}`,
          label: lbl,
          completed: false,
        }));
      } else if (f.type === 'checkbox') {
        initialVals[f.key] = false;
      } else {
        initialVals[f.key] = f.defaultValue ?? '';
      }
    }
    setPreviewValues(initialVals);
    setPreviewChecklist(initialChk);
    setShowPreview((prev) => !prev);
  };

  const handleSubmit = async (mode: 'activate' | 'draft') => {
    setError(null);

    const clientCheck = validateSiteUrl(url);
    if (!clientCheck.ok) {
      setError(clientCheck.error || 'Please enter a valid HTTPS website link.');
      return;
    }

    let submitSteps = steps;
    let submitFields = fields;
    let submitLabel = formLabel.trim();
    if (submitFields.length === 0 && parsedRedactedPreview?.ok && parsedRedactedPreview.draft) {
      submitSteps = parsedRedactedPreview.draft.steps;
      submitFields = parsedRedactedPreview.draft.fields;
      if (!submitLabel && parsedRedactedPreview.draft.label) {
        submitLabel = parsedRedactedPreview.draft.label;
      }
      setSteps(submitSteps);
      setFields(submitFields);
      if (submitLabel) setFormLabel(submitLabel);
    }

    if (mode === 'activate' && submitFields.length === 0) {
      setError(
        'No visa filling form configured for this site. Add visa form fields first or save as Disconnected Draft.'
      );
      return;
    }

    const formSetupMode =
      mode === 'activate' ? 'activate' : submitFields.length > 0 ? 'draft' : 'none';

    setSubmittingMode(mode);
    try {
      const res = await apiFetch<{ site: SiteProfile; formVersion?: SiteFormVersion | null }>(
        '/api/admin/sites',
        {
          method: 'POST',
          body: JSON.stringify({
            url: url.trim(),
            displayName: displayName.trim(),
            formSetupMode,
            formConfig:
              formSetupMode !== 'none'
                ? {
                    label:
                      submitLabel || `${displayName.trim() || clientCheck.hostname} Case Form`,
                    isSample,
                    layout: formLayout,
                    templateSource,
                    steps: submitSteps,
                    fields: submitFields,
                  }
                : null,
          }),
        }
      );

      if (!res.ok || !res.data.site) {
        setError(res.data.error || 'Could not register site profile.');
        return;
      }

      const site = res.data.site;
      await refreshSites(site.id);
      selectSite(site.id);
      setCreatedSite(site);
      setCreatedForm(res.data.formVersion || null);
    } finally {
      setSubmittingMode(null);
    }
  };

  const clearFormFields = () => {
    setAutoTemplateManaged(false);
    setAutoTemplateManaged(false);
    setTemplateSource(null);
    setFormLabel('');
    setIsSample(false);
    setFormLayout(undefined);
    setSteps(['Step 1: Intake Details']);
    setFields([]);
    setShowPreview(false);
    setError(null);
  };

  const resetForAnotherSite = () => {
    setCreatedSite(null);
    setCreatedForm(null);
    setUrl('');
    setDisplayName('');
    setAutoTemplateManaged(true);
    setTemplateSource(defaultGeneralTemplate?.templateId || null);
    setFormLabel(defaultGeneralTemplate?.name || '');
    setIsSample(Boolean(defaultGeneralTemplate));
    setFormLayout(defaultGeneralTemplate?.layout);
    setSteps(
      defaultGeneralTemplate ? [...defaultGeneralTemplate.steps] : ['Step 1: Intake Details']
    );
    setFields(
      defaultGeneralTemplate
        ? defaultGeneralTemplate.fields.map((f, idx) => ({
            ...f,
            order: idx,
            options: f.options ? [...f.options] : undefined,
            defaultChecklistItems: f.defaultChecklistItems
              ? [...f.defaultChecklistItems]
              : undefined,
            conditionalOn: f.conditionalOn ? { ...f.conditionalOn } : undefined,
          }))
        : []
    );
    setRedactedText('');
    setShowPreview(false);
    setError(null);
  };

  if (user && user.role !== 'owner_admin') {
    return (
      <AdminShell pageTitle="Add Office Site">
        <div className="bg-white border border-slate-200 rounded-lg p-8 max-w-xl">
          <h2 className="text-base font-semibold text-slate-900">Owner Admin Required</h2>
          <p className="mt-2 text-sm text-slate-600">
            Only the Owner Admin can register new office website profiles.
          </p>
          <Link
            href="/admin"
            className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-[#1E3A5F] hover:underline"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Dashboard</span>
          </Link>
        </div>
      </AdminShell>
    );
  }

  const previewFormVersion: SiteFormVersion = {
    id: 'new_site_preview',
    siteId: 'new_site',
    versionNumber: 1,
    label: formLabel.trim() || `${displayName.trim() || previewCheck?.hostname || 'Site'} Preview`,
    status: 'draft',
    isSample,
    layout: formLayout,
    steps,
    fields,
    createdBy: user?.loginId || 'admin',
    createdAt: new Date().toISOString(),
  };

  return (
    <AdminShell
      pageTitle="Add Office Site"
      pageSubtitle="Paste an HTTPS site link, choose an approved template or configure site-specific fields, preview, and either Add Site & Activate Form together or Save as Draft."
    >
      <div className="max-w-4xl space-y-6">
        <div>
          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Dashboard</span>
          </Link>
        </div>

        {createdSite ? (
          <div className="bg-white border border-slate-200 rounded-lg p-8 space-y-5">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  {createdForm?.status === 'published'
                    ? 'Site Added & Active Form Published'
                    : 'Disconnected Site Saved as Draft'}
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  <strong>{createdSite.displayName}</strong> ({createdSite.hostname}) is saved as{' '}
                  <strong>Disconnected</strong>.{' '}
                  {createdForm?.status === 'published'
                    ? `Active form v${createdForm.versionNumber} ("${createdForm.label}") with ${createdForm.fields.length} field(s) is live for this site.`
                    : createdForm?.status === 'draft'
                      ? `Draft form v${createdForm.versionNumber} saved (${createdForm.fields.length} field(s)). Case creation stays blocked until published.`
                      : 'Form not configured yet — case creation stays blocked until configured and published.'}
                </p>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 text-xs text-slate-600 space-y-1">
              <p>Saved URL: {createdSite.url}</p>
              <p>Connection state: Disconnected (Live sync unavailable — original website untouched)</p>
            </div>

            <div className="pt-2 flex flex-wrap items-center gap-3">
              {createdForm?.status === 'published' ? (
                <>
                  <Link
                    href="/admin/accounts/new"
                    className="px-4 py-2 text-sm font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] transition-colors whitespace-nowrap"
                  >
                    Create Client Account
                  </Link>
                  <Link
                    href={`/admin/visas/new?siteId=${encodeURIComponent(createdSite.id)}`}
                    className="px-4 py-2 text-sm font-medium text-[#1E3A5F] bg-white border border-[#1E3A5F] rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
                  >
                    Add Visa Details
                  </Link>
                </>
              ) : (
                <Link
                  href={`/admin/sites/${createdSite.id}/form-builder`}
                  className="px-4 py-2 text-sm font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] transition-colors whitespace-nowrap"
                >
                  Configure Form
                </Link>
              )}
              <button
                type="button"
                onClick={resetForAnotherSite}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                Add Another Site
              </button>
              <button
                type="button"
                onClick={() => router.push('/admin')}
                className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
              >
                Return to Dashboard
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-md"
              >
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Step 1: Site URL & Display Name */}
            <section className="bg-white border border-[#E7E4EE] rounded-[12px] p-6 space-y-5 shadow-[0_1px_2px_rgba(25,24,39,0.04)]">
              <h2 className="text-base font-bold text-[#191827]">1. Website Profile</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label htmlFor="site-url" className="block text-sm font-medium text-slate-800 mb-1.5">
                    Office Website HTTPS Link <span className="text-red-600">*</span>
                  </label>
                  <div className="relative">
                    <Globe className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <input
                      id="site-url"
                      type="url"
                      required
                      value={url}
                      onChange={(e) => {
                        const nextUrl = e.target.value;
                        setUrl(nextUrl);
                        syncAutoTemplate(nextUrl, displayName);
                      }}
                      placeholder="https://office-site.example.com"
                      className="w-full h-10 pl-9 pr-3 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]"
                    />
                  </div>
                  {previewCheck && !previewCheck.ok && (
                    <p className="mt-1.5 text-xs text-red-700">{previewCheck.error}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="site-display-name"
                    className="block text-sm font-medium text-slate-800 mb-1.5"
                  >
                    Display Name (optional)
                  </label>
                  <input
                    id="site-display-name"
                    type="text"
                    maxLength={160}
                    value={displayName}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      setDisplayName(nextName);
                      syncAutoTemplate(url, nextName);
                    }}
                    placeholder={
                      previewCheck?.ok && previewCheck.hostname
                        ? `Defaults to "${previewCheck.hostname}"`
                        : 'Defaults to website hostname'
                    }
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]"
                  />
                </div>
              </div>

              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-600 flex items-start gap-2">
                <Shield className="w-4 h-4 text-[#1E3A5F] shrink-0 mt-0.5" />
                <span>
                  Saving creates a <strong>Disconnected</strong> profile only. No external website
                  is scraped, iframed, connected, or modified.
                </span>
              </div>
            </section>

            {/* Step 2: Pre-Configured Form Readiness + Optional Customizer */}
            <section className="bg-white border border-[#E7E4EE] rounded-[12px] p-6 space-y-5 shadow-[0_1px_2px_rgba(25,24,39,0.04)]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    2. Visa Form Ready ({hasVisaForm ? 'Configured Already' : 'No Fields Selected'})
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {hasVisaForm
                      ? `${formLabel || 'Standard Intake Form'} (${resolvedFormFieldCount} fields) is automatically configured and activated when you add this site.`
                      : 'Add fields or choose a template below to configure a form for this site.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowFormCustomizer((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1E3A5F] bg-slate-50 border border-slate-300 rounded-md hover:bg-slate-100"
                  >
                    <span>{showFormCustomizer ? 'Hide Form Customizer' : 'Customize Form (Optional)'}</span>
                  </button>
                </div>
              </div>

              {showFormCustomizer && (
                <div className="space-y-5 pt-4 border-t border-slate-100">
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setAutoTemplateManaged(false);
                        addCustomBlankField();
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1E3A5F] bg-slate-50 border border-slate-300 rounded-md hover:bg-slate-100"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Custom Field</span>
                    </button>
                    {fields.length > 0 && (
                      <button
                        type="button"
                        onClick={clearFormFields}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Clear Form (Save Without Active Form)</span>
                      </button>
                    )}
                  </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {SAMPLE_FORM_TEMPLATES.filter(
                  (t) =>
                    t.scope === 'general' ||
                    (t.scope === 'canada_only' && isCanadaInput) ||
                    (t.scope === 'newzealand_only' && isNewZealandInput)
                ).map((tpl) => (
                  <div
                    key={tpl.templateId}
                    className="border border-slate-200 rounded-md p-4 flex flex-col justify-between bg-slate-50/50"
                  >
                    <div>
                      <p className="text-xs font-medium text-[#1E3A5F]">{tpl.badgeText}</p>
                      <h3 className="mt-1 text-sm font-semibold text-slate-900">{tpl.name}</h3>
                      <p className="mt-1 text-xs text-slate-600">{tpl.description}</p>
                    </div>
                    <div className="mt-3 pt-3 border-t border-slate-200 flex items-center justify-between">
                      <span className="text-xs font-mono text-slate-500">
                        {tpl.steps.length} steps · {tpl.fields.length} fields
                      </span>
                      <button
                        type="button"
                        onClick={() => applyTemplate(tpl.templateId)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1E3A5F] bg-white border border-slate-300 rounded hover:bg-slate-100"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        <span>Use Template</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Quick Redacted Field List Paste */}
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <label className="block text-xs font-medium text-slate-700">
                  Or Paste Site-Specific Redacted Field List
                </label>
                <textarea
                  rows={4}
                  value={redactedText}
                  onChange={(e) => setRedactedText(e.target.value)}
                  placeholder={`## Step 1: Intake\nVisa Category* (select: Work, Study, Visitor)\nApplicant Full Name*\nDate of Birth* (date)`}
                  className="w-full p-2.5 text-xs font-mono bg-slate-50 border border-slate-300 rounded-md"
                />
                <button
                  type="button"
                  disabled={!redactedText.trim()}
                  onClick={handleBuildFromRedactedList}
                  className="px-3.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded hover:bg-slate-50 disabled:opacity-50"
                >
                  Parse Redacted List into Fields
                </button>
              </div>

              {fields.length > 0 && (
                <div className="pt-4 border-t border-slate-200 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Form Title
                      </label>
                      <input
                        type="text"
                        value={formLabel}
                        onChange={(e) => setFormLabel(e.target.value)}
                        className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Workflow Steps (comma-separated)
                      </label>
                      <input
                        type="text"
                        value={steps.join(', ')}
                        onChange={(e) =>
                          setSteps(
                            e.target.value
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean)
                          )
                        }
                        className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded"
                      />
                    </div>
                  </div>

                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
                    {fields.map((field, idx) => (
                      <div key={idx} className="p-3.5 space-y-2.5 bg-white">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono text-slate-500">#{idx + 1}</span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => moveField(idx, -1)}
                              disabled={idx === 0}
                              className="p-1 text-slate-500 disabled:opacity-30"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveField(idx, 1)}
                              disabled={idx === fields.length - 1}
                              className="p-1 text-slate-500 disabled:opacity-30"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => removeField(idx)}
                              className="p-1 text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                          <input
                            type="text"
                            value={field.label}
                            onChange={(e) => updateField(idx, { label: e.target.value })}
                            placeholder="Label"
                            className="h-8 px-2 text-xs border border-slate-300 rounded"
                          />
                          <input
                            type="text"
                            value={field.key}
                            onChange={(e) => updateField(idx, { key: e.target.value })}
                            placeholder="fieldKey"
                            className="h-8 px-2 text-xs font-mono border border-slate-300 rounded"
                          />
                          <select
                            value={field.type}
                            onChange={(e) =>
                              updateField(idx, { type: e.target.value as FieldType })
                            }
                            className="h-8 px-2 text-xs border border-slate-300 rounded"
                          >
                            <option value="text">Text</option>
                            <option value="textarea">Multi-line Note</option>
                            <option value="select">Dropdown Select</option>
                            <option value="date">Date</option>
                            <option value="checkbox">Checkbox</option>
                            <option value="checklist">Checklist</option>
                            <option value="documents">Documents List</option>
                          </select>
                          <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 px-2">
                            <input
                              type="checkbox"
                              checked={field.required}
                              onChange={(e) => updateField(idx, { required: e.target.checked })}
                            />
                            <span>Required</span>
                          </label>
                        </div>

                        {field.type === 'select' && (
                          <input
                            type="text"
                            value={(field.options || []).join(', ')}
                            onChange={(e) =>
                              updateField(idx, {
                                options: e.target.value
                                  .split(',')
                                  .map((s) => s.trim())
                                  .filter(Boolean),
                              })
                            }
                            placeholder="Dropdown options (comma-separated)"
                            className="w-full h-8 px-2 text-xs border border-slate-300 rounded"
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
                </div>
              )}
            </section>

            {/* Step 3: Preview */}
            {showPreview && fields.length > 0 && (
              <section className="bg-slate-50 border-2 border-[#1E3A5F]/30 rounded-lg p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-slate-900">
                    3. Form Preview (Before Saving)
                  </h2>
                  <button
                    type="button"
                    onClick={() => setShowPreview(false)}
                    className="px-3 py-1 text-xs bg-white border border-slate-300 rounded"
                  >
                    Close Preview
                  </button>
                </div>
                <div className="bg-white border border-slate-200 rounded-md p-6">
                  <DynamicSiteForm
                    formVersion={previewFormVersion}
                    fieldValues={previewValues}
                    checklist={previewChecklist}
                    fieldErrors={{}}
                    onChangeField={(k, v) =>
                      setPreviewValues((prev) => ({ ...prev, [k]: v }))
                    }
                    onChangeChecklist={setPreviewChecklist}
                  />
                </div>
              </section>
            )}

            {/* Submit Actions & Form Readiness Status */}
            <div className="space-y-3">
              <div
                className={`p-3 rounded-md border text-xs flex items-center gap-2 ${
                  canActivateForm
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                {canActivateForm ? (
                  <span>
                    <strong>Visa filling form ready</strong> ({resolvedFormFieldCount} field
                    {resolvedFormFieldCount === 1 ? '' : 's'}) —{' '}
                    <strong>Add Site &amp; Activate Form</strong> is active.
                  </span>
                ) : !hasVisaForm ? (
                  <span>
                    <strong>Add Site &amp; Activate Form is not active</strong> because this site has
                    no visa filling form configured yet. Use a template, paste a field list, or add
                    a custom field above (or click <strong>Save as Disconnected Draft</strong>).
                  </span>
                ) : (
                  <span>
                    <strong>Enter a valid HTTPS site URL above</strong> to make{' '}
                    <strong>Add Site &amp; Activate Form</strong> active.
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {fields.length > 0 && (
                  <button
                    type="button"
                    onClick={togglePreview}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#1E3A5F] bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                  >
                    <Eye className="w-4 h-4" />
                    <span>{showPreview ? 'Refresh Preview' : 'Preview Form'}</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={submittingMode !== null || !hasValidSiteUrl}
                  onClick={() => handleSubmit('draft')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Save className="w-4 h-4" />
                  <span>
                    {submittingMode === 'draft'
                      ? 'Saving Draft…'
                      : hasVisaForm
                        ? 'Save Site & Draft Form'
                        : 'Save as Disconnected Draft'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={submittingMode !== null || !canActivateForm}
                  aria-disabled={!canActivateForm}
                  onClick={() => handleSubmit('activate')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9] disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed transition-colors"
                >
                  <Send className="w-4 h-4" />
                  <span>
                    {submittingMode === 'activate'
                      ? 'Activating Site & Form…'
                      : 'Add Site & Activate Form'}
                  </span>
                </button>

                <Link
                  href="/admin"
                  className="px-4 py-2.5 text-sm font-medium text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>
    </AdminShell>
  );
}
