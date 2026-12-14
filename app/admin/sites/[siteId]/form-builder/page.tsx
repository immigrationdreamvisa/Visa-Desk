'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  CheckCircle2,
  AlertCircle,
  FileSpreadsheet,
  Save,
  Eye,
  Upload,
  FileText,
  Send,
  Sparkles,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { useHub } from '@/components/HubProvider';
import { DynamicSiteForm } from '@/components/DynamicSiteForm';
import {
  isCanadaSiteProfile,
  isNewZealandSiteProfile,
  sanitizeReturnToPath,
} from '@/lib/validation';
import {
  SAMPLE_FORM_TEMPLATES,
  type ChecklistItem,
  type FieldType,
  type FormFieldDef,
  type SiteFormVersion,
  type SiteProfile,
} from '@/lib/types';

function SiteFormBuilderContent() {
  const params = useParams<{ siteId: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const siteId = params?.siteId;
  const returnTo = sanitizeReturnToPath(searchParams.get('returnTo'));

  const { user, apiFetch, refreshSites, selectSite } = useHub();

  const [site, setSite] = useState<SiteProfile | null>(null);
  const [versions, setVersions] = useState<SiteFormVersion[]>([]);
  const [loading, setLoading] = useState(true);

  const [draftId, setDraftId] = useState<string | null>(null);
  const [templateSource, setTemplateSource] = useState<string | null>(null);
  const [formLabel, setFormLabel] = useState('');
  const [isSample, setIsSample] = useState(false);
  const [formLayout, setFormLayout] = useState<'single_column' | 'two_column' | undefined>(
    undefined
  );
  const [steps, setSteps] = useState<string[]>(['Step 1: Intake Details']);
  const [fields, setFields] = useState<FormFieldDef[]>([]);

  // Import from Redacted Field List or Screenshot
  const [importTab, setImportTab] = useState<'field_list' | 'screenshot'>('field_list');
  const [redactedFieldText, setRedactedFieldText] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [screenshotPreviewUrl, setScreenshotPreviewUrl] = useState<string | null>(null);
  const [screenshotMime, setScreenshotMime] = useState<string>('');
  const [screenshotBase64, setScreenshotBase64] = useState<string>('');

  // Interactive Preview Mode
  const [showPreview, setShowPreview] = useState(false);
  const [previewValues, setPreviewValues] = useState<Record<string, string | boolean>>({});
  const [previewChecklist, setPreviewChecklist] = useState<ChecklistItem[]>([]);

  const [savingMode, setSavingMode] = useState<'draft' | 'publish' | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const loadedForSiteRef = useRef<string | null>(null);

  useEffect(() => {
    if (!siteId) return;
    selectSite(siteId);
    let cancelled = false;

    (async () => {
      await Promise.resolve();
      if (cancelled) return;
      setLoading(true);
      setLoadError(null);
      try {
        const res = await apiFetch<{
          site: SiteProfile;
          draftVersion: SiteFormVersion | null;
          activeVersion: SiteFormVersion | null;
          versions: SiteFormVersion[];
        }>(`/api/admin/sites/${encodeURIComponent(siteId)}/forms`);
        if (cancelled) return;
        if (!res.ok || !res.data.site) {
          setLoadError(res.data.error || 'Could not load site form configuration.');
          return;
        }
        setSite(res.data.site);
        const loadedVersions = res.data.versions || [];
        setVersions(loadedVersions);
        if (loadedForSiteRef.current !== siteId) {
          loadedForSiteRef.current = siteId;
          const initialVersion =
            res.data.draftVersion || res.data.activeVersion || loadedVersions[0];
          if (initialVersion) {
            setDraftId(initialVersion.status === 'draft' ? initialVersion.id : null);
            setFormLabel(initialVersion.label);
            setIsSample(initialVersion.isSample);
            setFormLayout(initialVersion.layout);
            setSteps([...initialVersion.steps]);
            setFields(initialVersion.fields.map((f) => ({ ...f })));
          } else if (isCanadaSiteProfile(res.data.site) || isNewZealandSiteProfile(res.data.site)) {
            const tplId = isCanadaSiteProfile(res.data.site)
              ? 'canada_internal_reference'
              : 'newzealand_internal_reference';
            const tpl = SAMPLE_FORM_TEMPLATES.find((t) => t.templateId === tplId);
            if (tpl) {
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
                  defaultChecklistItems: f.defaultChecklistItems
                    ? [...f.defaultChecklistItems]
                    : undefined,
                  conditionalOn: f.conditionalOn ? { ...f.conditionalOn } : undefined,
                }))
              );
            } else {
              setFormLabel(`${res.data.site.displayName} Case Form`);
            }
          } else {
            setFormLabel(`${res.data.site.displayName} Case Form`);
          }
        }
      } catch {
        if (!cancelled) setLoadError('Network error loading site form configuration.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [siteId, reloadTick, apiFetch, selectSite]);

  const loadVersionIntoEditor = (v: SiteFormVersion) => {
    setError(null);
    setSuccess(null);
    setDraftId(v.status === 'draft' ? v.id : null);
    setTemplateSource(null);
    setFormLabel(v.label);
    setIsSample(v.isSample);
    setFormLayout(v.layout);
    setSteps([...v.steps]);
    setFields(
      v.fields.map((f, idx) => ({
        ...f,
        order: idx,
        options: f.options ? [...f.options] : undefined,
        defaultChecklistItems: f.defaultChecklistItems ? [...f.defaultChecklistItems] : undefined,
        conditionalOn: f.conditionalOn ? { ...f.conditionalOn } : undefined,
      }))
    );
  };

  const isCanada = site ? isCanadaSiteProfile(site) : false;
  const isNewZealand = site ? isNewZealandSiteProfile(site) : false;
  const availableTemplates = SAMPLE_FORM_TEMPLATES.filter(
    (t) =>
      t.scope === 'general' ||
      (t.scope === 'canada_only' && isCanada) ||
      (t.scope === 'newzealand_only' && isNewZealand)
  );

  const applyTemplateById = (templateId: string) => {
    const tpl = SAMPLE_FORM_TEMPLATES.find((t) => t.templateId === templateId);
    if (!tpl) return;
    if (tpl.scope === 'canada_only' && !isCanada) {
      setError('Canada’s approved reference form cannot be reused for non-Canada sites.');
      return;
    }
    if (tpl.scope === 'newzealand_only' && !isNewZealand) {
      setError('New Zealand’s approved reference form cannot be reused for other sites.');
      return;
    }
    setError(null);
    setSuccess(null);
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

  const startBlankForm = () => {
    setError(null);
    setSuccess(null);
    setTemplateSource(null);
    setFormLabel(`${site?.displayName || 'Office'} Case Form`);
    setIsSample(false);
    setFormLayout(undefined);
    setSteps(['Step 1: Application Details', 'Step 2: Checklist & Notes']);
    setFields([
      {
        key: 'visaCategory',
        label: 'Visa Category',
        type: 'select',
        required: true,
        stepIndex: 0,
        order: 0,
        options: ['Visitor', 'Work', 'Study', 'Residence'],
        summaryRole: 'visaCategory',
      },
      {
        key: 'applicantName',
        label: 'Applicant Full Name',
        type: 'text',
        required: true,
        stepIndex: 0,
        order: 1,
        summaryRole: 'none',
      },
      {
        key: 'checklist',
        label: 'Internal Preparation Checklist',
        type: 'checklist',
        required: false,
        stepIndex: 1,
        order: 2,
        defaultChecklistItems: ['Intake details confirmed', 'Supporting package reviewed'],
        summaryRole: 'none',
      },
      {
        key: 'officeUpdateNote',
        label: 'Initial Office Update Note',
        type: 'textarea',
        required: false,
        stepIndex: 1,
        order: 3,
        summaryRole: 'officeUpdateNote',
      },
    ]);
  };

  const handleParseFieldList = async () => {
    if (!siteId) return;
    setError(null);
    setSuccess(null);
    setExtracting(true);
    try {
      const res = await apiFetch<{
        draft?: { label?: string; steps: string[]; fields: FormFieldDef[]; warnings?: string[] };
      }>(`/api/admin/sites/${siteId}/forms/extract`, {
        method: 'POST',
        body: JSON.stringify({
          mode: 'text',
          text: redactedFieldText,
        }),
      });
      if (!res.ok || !res.data.draft) {
        setError(res.data.error || 'Could not parse redacted field list.');
        return;
      }
      setTemplateSource(null);
      if (res.data.draft.label) setFormLabel(res.data.draft.label);
      else if (!formLabel.trim()) setFormLabel(`${site?.displayName || 'Office'} Case Form`);
      setIsSample(false);
      setFormLayout(undefined);
      setSteps(res.data.draft.steps);
      setFields(res.data.draft.fields);
      const warnText =
        res.data.draft.warnings && res.data.draft.warnings.length > 0
          ? ` Warnings: ${res.data.draft.warnings.join(' ')}`
          : '';
      setSuccess(
        `Loaded ${res.data.draft.fields.length} field(s) across ${res.data.draft.steps.length} step(s) from your redacted field list, preserving order, required flags, options, and conditional rules.${warnText}`
      );
    } finally {
      setExtracting(false);
    }
  };

  const handleScreenshotSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Upload a PNG, JPEG, or WebP screenshot.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Screenshot must be 5 MB or smaller.');
      return;
    }
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = dataUrl.indexOf(',');
      if (commaIdx !== -1) {
        setScreenshotPreviewUrl(dataUrl);
        setScreenshotMime(file.type);
        setScreenshotBase64(dataUrl.slice(commaIdx + 1));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleExtractScreenshot = async () => {
    if (!siteId || !screenshotBase64) return;
    setError(null);
    setSuccess(null);
    setExtracting(true);
    try {
      const res = await apiFetch<{
        fallbackToManual?: boolean;
        draft?: { label?: string; steps: string[]; fields: FormFieldDef[] };
      }>(`/api/admin/sites/${siteId}/forms/extract`, {
        method: 'POST',
        body: JSON.stringify({
          mode: 'screenshot',
          mimeType: screenshotMime,
          imageBase64: screenshotBase64,
        }),
      });
      if (!res.ok || !res.data.draft) {
        setError(res.data.error || 'Could not extract fields from screenshot.');
        return;
      }
      setTemplateSource(null);
      if (res.data.draft.label) setFormLabel(res.data.draft.label);
      setIsSample(false);
      setFormLayout(undefined);
      setSteps(res.data.draft.steps);
      setFields(res.data.draft.fields);
      setSuccess(
        `Extracted ${res.data.draft.fields.length} field(s) from the uploaded screenshot. Review order, required rules, options, and conditions before saving as draft or publishing.`
      );
    } finally {
      setExtracting(false);
    }
  };

  const openPreview = () => {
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

  const addStep = () => {
    setSteps((prev) => [...prev, `Step ${prev.length + 1}`]);
  };

  const updateStepName = (idx: number, val: string) => {
    setSteps((prev) => prev.map((s, i) => (i === idx ? val : s)));
  };

  const removeStep = (idx: number) => {
    if (steps.length <= 1) return;
    setSteps((prev) => prev.filter((_, i) => i !== idx));
    setFields((prev) =>
      prev.map((f) => ({
        ...f,
        stepIndex: f.stepIndex >= idx ? Math.max(0, f.stepIndex - 1) : f.stepIndex,
      }))
    );
  };

  const addField = () => {
    const nextNum = fields.length + 1;
    setFields((prev) => [
      ...prev,
      {
        key: `customField_${nextNum}`,
        label: `Custom Field ${nextNum}`,
        type: 'text',
        required: false,
        stepIndex: 0,
        order: prev.length,
        summaryRole: 'none',
      },
    ]);
  };

  const updateField = (idx: number, patch: Partial<FormFieldDef>) => {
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
    setFields((prev) => prev.filter((_, i) => i !== idx).map((f, i) => ({ ...f, order: i })));
  };

  const handleSaveOrPublish = async (mode: 'draft' | 'publish') => {
    if (!siteId) return;
    setError(null);
    setSuccess(null);

    if (fields.length === 0) {
      setError('Add at least one field or import a redacted field list before saving.');
      return;
    }

    setSavingMode(mode);
    try {
      const res = await apiFetch<{
        formVersion: SiteFormVersion;
        site: SiteProfile;
      }>(`/api/admin/sites/${siteId}/forms`, {
        method: 'POST',
        body: JSON.stringify({
          action: mode === 'draft' ? 'save_draft' : 'publish',
          draftId,
          templateSource,
          label: formLabel.trim() || `${site?.displayName || 'Office'} Case Form`,
          isSample,
          layout: formLayout,
          steps,
          fields,
        }),
      });

      if (!res.ok || !res.data.formVersion) {
        setError(res.data.error || `Could not ${mode === 'draft' ? 'save draft' : 'publish'} form.`);
        return;
      }

      const saved = res.data.formVersion;
      if (res.data.site) {
        setSite(res.data.site);
      }

      setVersions((prev) => {
        const filtered = prev.filter((v) => v.id !== saved.id);
        return [saved, ...filtered].sort((a, b) => b.versionNumber - a.versionNumber);
      });

      if (mode === 'draft') {
        setDraftId(saved.id);
        await refreshSites(siteId);
        setSuccess(
          `Saved Draft v${saved.versionNumber} ("${saved.label}") for ${site?.displayName}. Preview and Publish when ready — case creation remains blocked until published.`
        );
      } else {
        setDraftId(null);
        await refreshSites(siteId);
        if (returnTo) {
          router.push(returnTo);
          return;
        }
        setSuccess(
          `Published active Form Version v${saved.versionNumber} ("${saved.label}") for ${site?.displayName}. Visa case creation is now unblocked for ${site?.displayName} only.`
        );
      }
    } finally {
      setSavingMode(null);
    }
  };

  if (user && user.role !== 'owner_admin') {
    return (
      <AdminShell pageTitle="Configure Form">
        <div className="bg-white border border-slate-200 rounded-lg p-8 max-w-xl">
          <h2 className="text-base font-semibold text-slate-900">Owner Admin Required</h2>
          <p className="mt-2 text-sm text-slate-600">
            Only the Owner Admin can configure, preview, or publish site form schemas.
          </p>
        </div>
      </AdminShell>
    );
  }

  const previewFormVersion: SiteFormVersion = {
    id: draftId || 'preview',
    siteId: siteId || '',
    versionNumber: versions.length + 1,
    label: formLabel.trim() || `${site?.displayName || 'Site'} Form Preview`,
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
      pageTitle={site ? `Configure Form: ${site.displayName}` : 'Configure Site Form'}
      pageSubtitle="Build this site's internal case form from a redacted field list or screenshot, preserving exact field order, required fields, dropdown options, and conditional fields. Save as Draft, Preview, then Publish."
    >
      <div className="space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Link
            href={returnTo || '/admin'}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{returnTo ? 'Return to Case Creation' : 'Back to Dashboard'}</span>
          </Link>

          {site?.activeFormVersionId && (
            <Link
              href={`/admin/visas/new?siteId=${encodeURIComponent(site.id)}`}
              className="text-xs font-medium text-[#1E3A5F] hover:underline"
            >
              Open Visa Case Entry for {site.displayName} →
            </Link>
          )}
        </div>

        {loading ? (
          <div className="bg-white border border-slate-200 rounded-lg p-12 text-center text-sm text-slate-500">
            Loading site form versions…
          </div>
        ) : loadError ? (
          <div className="bg-white border border-red-200 rounded-lg p-8 max-w-2xl space-y-4">
            <div className="flex items-start gap-2.5 text-sm text-red-800">
              <AlertCircle className="w-5 h-5 mt-0.5 shrink-0" />
              <div>
                <h2 className="font-semibold text-red-900">Could not load form editor</h2>
                <p className="mt-1">{loadError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setReloadTick((t) => t + 1)}
              className="px-4 py-2 text-xs font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49]"
            >
              Retry
            </button>
          </div>
        ) : (
          <>
            {/* Build from Redacted Field List or Screenshot */}
            <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Build From Redacted Field List or Screenshot
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Never scrapes or modifies the original website. Paste a redacted field list or
                    upload a redacted screenshot to construct this site’s own schema.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
                    <button
                      type="button"
                      onClick={() => setImportTab('field_list')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded transition-colors ${
                        importTab === 'field_list'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Redacted Field List</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setImportTab('screenshot')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded transition-colors ${
                        importTab === 'screenshot'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Screenshot</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={startBlankForm}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                  >
                    Start Blank Form
                  </button>
                </div>
              </div>

              {importTab === 'field_list' ? (
                <div className="space-y-3">
                  <label
                    htmlFor="redacted-field-list"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Paste Redacted Field List (or JSON)
                  </label>
                  <textarea
                    id="redacted-field-list"
                    rows={6}
                    value={redactedFieldText}
                    onChange={(e) => setRedactedFieldText(e.target.value)}
                    placeholder={`## Step 1: Application Details\nApplication Type* (select: Initial Application, Extension)\nVisa Type* (select: Visitor Visa (TRV), Study Permit, Work Permit)\nSchool or Employer Name* [if Visa Type = Study Permit, Work Permit]\n## Step 2: Applicant Details\nGiven Name(s)*\nMiddle Name (optional)\nFamily Name*\nOffice Intake Date* (date)`}
                    className="w-full p-3 text-xs font-mono bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-[11px] text-slate-500">
                      Supports section headings (<code>## Step 1: ...</code>), required markers (
                      <code>*</code> or <code>(required)</code>), dropdown choices (
                      <code>(select: A, B)</code>), and conditional rules (
                      <code>[if Field = Value]</code>).
                    </p>
                    <button
                      type="button"
                      disabled={extracting || !redactedFieldText.trim()}
                      onClick={handleParseFieldList}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] disabled:opacity-50"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>{extracting ? 'Parsing…' : 'Build Fields from List'}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload Redacted Form Screenshot (PNG/JPG/WebP)</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleScreenshotSelected}
                        className="sr-only"
                      />
                    </label>

                    {screenshotBase64 && (
                      <button
                        type="button"
                        disabled={extracting}
                        onClick={handleExtractScreenshot}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] disabled:opacity-50"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>
                          {extracting ? 'Extracting Fields…' : 'Extract Fields from Screenshot'}
                        </span>
                      </button>
                    )}
                  </div>

                  {screenshotPreviewUrl && (
                    <div className="border border-slate-200 rounded-md p-3 bg-slate-50">
                      <p className="text-xs font-medium text-slate-700 mb-2">
                        Uploaded Screenshot Reference (kept locally in browser session)
                      </p>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={screenshotPreviewUrl}
                        alt="Uploaded redacted form screenshot"
                        className="max-h-96 rounded border border-slate-200 object-contain bg-white"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Approved Templates (Canada Reference strictly restricted to Canada only) */}
              <div className="pt-4 border-t border-slate-100 space-y-3">
                <div className="grid grid-cols-1 gap-3">
                  {availableTemplates.map((tpl) => (
                    <div
                      key={tpl.templateId}
                      className="border border-slate-200 rounded-md p-4 flex flex-wrap items-center justify-between gap-4 bg-slate-50/70"
                    >
                      <div>
                        <p className="text-xs font-semibold text-[#1E3A5F]">{tpl.badgeText}</p>
                        <h3 className="mt-1 text-sm font-semibold text-slate-900">{tpl.name}</h3>
                        <p className="mt-1 text-xs text-slate-600 max-w-2xl">
                          {tpl.description}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => applyTemplateById(tpl.templateId)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1E3A5F] bg-white border border-slate-300 rounded-md hover:bg-slate-100 whitespace-nowrap"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        <span>
                          {tpl.templateId === 'canada_internal_reference'
                            ? 'Load Canada Approved Fields (No DOB)'
                            : `Load ${tpl.name}`}
                        </span>
                      </button>
                    </div>
                  ))}
                </div>
                {!isCanada && (
                  <p className="text-xs text-slate-500">
                    Site isolation policy: Canada’s approved reference form is restricted to Canada
                    profiles and cannot be reused for other sites.
                  </p>
                )}
              </div>
            </section>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-md"
              >
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {success && (
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 text-sm text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-md">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-600" />
                  <span>{success}</span>
                </div>
                {site?.activeFormVersionId && (
                  <Link
                    href={`/admin/visas/new?siteId=${encodeURIComponent(site.id)}`}
                    className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] whitespace-nowrap"
                  >
                    Go to Manage Visas Form →
                  </Link>
                )}
              </div>
            )}

            {/* Preview Panel */}
            {showPreview && (
              <section className="bg-slate-50 border-2 border-[#1E3A5F]/30 rounded-lg p-6 space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Interactive Form Preview (Not Yet Published)
                    </h2>
                    <p className="text-xs text-slate-600">
                      Test exact field order, required markers, dropdown choices, and conditional
                      visibility before publishing.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPreview(false)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100"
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

            {/* Schema Editor */}
            <div className="space-y-6">
              <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <h2 className="text-base font-semibold text-slate-900">
                    Form Metadata &amp; Workflow Steps
                  </h2>
                  {draftId && (
                    <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                      Editing Saved Draft
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div>
                    <label
                      htmlFor="form-label"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Form Title <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="form-label"
                      type="text"
                      required
                      value={formLabel}
                      onChange={(e) => setFormLabel(e.target.value)}
                      placeholder="e.g. Canada Approved Office Form"
                      className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]"
                    />
                  </div>
                  <div className="flex items-end pb-1.5">
                    <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isSample}
                        onChange={(e) => setIsSample(e.target.checked)}
                        className="rounded border-slate-300 text-[#1E3A5F] focus:ring-[#1E3A5F]"
                      />
                      <span>Mark as reference / sample form</span>
                    </label>
                  </div>
                </div>

                {/* Steps List */}
                <div className="pt-4 border-t border-slate-100">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-semibold text-slate-700">
                      Workflow Steps ({steps.length})
                    </span>
                    <button
                      type="button"
                      onClick={addStep}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#1E3A5F] hover:underline"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Step</span>
                    </button>
                  </div>
                  <div className="space-y-2">
                    {steps.map((stepName, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <span className="w-16 text-xs font-mono text-slate-500 tabular-nums shrink-0">
                          Step {idx + 1}
                        </span>
                        <input
                          type="text"
                          required
                          value={stepName}
                          onChange={(e) => updateStepName(idx, e.target.value)}
                          className="flex-1 h-9 px-3 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]"
                        />
                        {steps.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeStep(idx)}
                            className="p-2 text-slate-400 hover:text-red-600"
                            aria-label={`Remove step ${idx + 1}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Fields Builder */}
              <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Field Order, Required Rules, Options &amp; Conditions ({fields.length})
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Only fields published here are accepted by the server when saving cases for{' '}
                      {site?.displayName}.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addField}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Field</span>
                  </button>
                </div>

                {fields.length === 0 ? (
                  <div className="py-10 text-center border border-dashed border-slate-300 rounded-md text-sm text-slate-500">
                    No fields configured yet. Paste a redacted field list above, upload a
                    screenshot, or click &ldquo;Add Field&rdquo;.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
                    {fields.map((field, idx) => (
                      <div key={idx} className="p-4 space-y-3 bg-white">
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-xs font-mono text-slate-500 tabular-nums">
                            #{idx + 1} · {steps[field.stepIndex] || `Step ${field.stepIndex + 1}`}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => moveField(idx, -1)}
                              disabled={idx === 0}
                              className="p-1.5 text-slate-500 hover:text-slate-900 disabled:opacity-30"
                              title="Move field up"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveField(idx, 1)}
                              disabled={idx === fields.length - 1}
                              className="p-1.5 text-slate-500 hover:text-slate-900 disabled:opacity-30"
                              title="Move field down"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => removeField(idx)}
                              className="p-1.5 text-slate-400 hover:text-red-600"
                              title="Delete field"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                          <div>
                            <label className="block text-xs text-slate-600 mb-1">Field Label</label>
                            <input
                              type="text"
                              required
                              value={field.label}
                              onChange={(e) => updateField(idx, { label: e.target.value })}
                              className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded"
                            />
                          </div>
                          <div>
                            <label className="block text-xs text-slate-600 mb-1">Field Key</label>
                            <input
                              type="text"
                              required
                              value={field.key}
                              onChange={(e) => updateField(idx, { key: e.target.value })}
                              className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded"
                            />
                          </div>
                          <div>
                            <label className="block text-xs text-slate-600 mb-1">Input Type</label>
                            <select
                              value={field.type}
                              onChange={(e) =>
                                updateField(idx, { type: e.target.value as FieldType })
                              }
                              className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded"
                            >
                              <option value="text">Text</option>
                              <option value="textarea">Multi-line Note</option>
                              <option value="select">Dropdown Select</option>
                              <option value="date">Date</option>
                              <option value="checkbox">Checkbox</option>
                              <option value="checklist">Office Checklist</option>
                              <option value="documents">Documents List</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs text-slate-600 mb-1">
                              Workflow Step
                            </label>
                            <select
                              value={field.stepIndex}
                              onChange={(e) =>
                                updateField(idx, { stepIndex: Number(e.target.value) })
                              }
                              className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded"
                            >
                              {steps.map((st, sIdx) => (
                                <option key={sIdx} value={sIdx}>
                                  Step {sIdx + 1}: {st}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        {field.type === 'select' && (
                          <div>
                            <label className="block text-xs text-slate-600 mb-1">
                              Dropdown Choices (comma-separated)
                            </label>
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
                              className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded"
                            />
                          </div>
                        )}

                        {field.type === 'checklist' && (
                          <div>
                            <label className="block text-xs text-slate-600 mb-1">
                              Checklist Items (one per line)
                            </label>
                            <textarea
                              rows={3}
                              value={(field.defaultChecklistItems || []).join('\n')}
                              onChange={(e) =>
                                updateField(idx, {
                                  defaultChecklistItems: e.target.value
                                    .split('\n')
                                    .map((s) => s.trim())
                                    .filter(Boolean),
                                })
                              }
                              className="w-full p-2.5 text-xs bg-white border border-slate-300 rounded"
                            />
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-5 pt-1 text-xs">
                          <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={field.required}
                              onChange={(e) => updateField(idx, { required: e.target.checked })}
                              className="rounded border-slate-300"
                            />
                            <span>Required</span>
                          </label>

                          <div className="flex items-center gap-1.5">
                            <span className="text-slate-500">Summary mapping:</span>
                            <select
                              value={field.summaryRole || 'none'}
                              onChange={(e) =>
                                updateField(idx, {
                                  summaryRole: e.target.value as FormFieldDef['summaryRole'],
                                })
                              }
                              className="h-7 px-2 text-xs bg-slate-50 border border-slate-300 rounded"
                            >
                              <option value="none">Internal field only</option>
                              <option value="visaCategory">Visa Category</option>
                              <option value="applicationType">Application Type</option>
                              <option value="officeUpdateNote">Initial Office Update</option>
                            </select>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <span className="text-slate-500">Conditional on:</span>
                            <select
                              value={field.conditionalOn?.fieldKey || ''}
                              onChange={(e) => {
                                const targetKey = e.target.value;
                                if (!targetKey) {
                                  updateField(idx, { conditionalOn: undefined });
                                } else {
                                  updateField(idx, {
                                    conditionalOn: { fieldKey: targetKey, equals: '' },
                                  });
                                }
                              }}
                              className="h-7 px-2 text-xs bg-slate-50 border border-slate-300 rounded"
                            >
                              <option value="">Always visible</option>
                              {fields
                                .filter((other) => other.key !== field.key && other.type !== 'checklist')
                                .map((other) => (
                                  <option key={other.key} value={other.key}>
                                    {other.label}
                                  </option>
                                ))}
                            </select>
                            {field.conditionalOn?.fieldKey && (
                              <input
                                type="text"
                                placeholder="Equals value (comma for multiple)"
                                value={
                                  Array.isArray(field.conditionalOn.equals)
                                    ? field.conditionalOn.equals.join(', ')
                                    : field.conditionalOn.equals
                                }
                                onChange={(e) => {
                                  const parts = e.target.value
                                    .split(',')
                                    .map((s) => s.trim())
                                    .filter(Boolean);
                                  updateField(idx, {
                                    conditionalOn: {
                                      fieldKey: field.conditionalOn!.fieldKey,
                                      equals: parts.length > 1 ? parts : parts[0] || '',
                                    },
                                  });
                                }}
                                className="h-7 px-2 text-xs bg-white border border-slate-300 rounded w-48"
                              />
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Draft, Preview, and Publish Actions */}
                <div className="pt-3 flex flex-wrap items-center gap-3 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={savingMode !== null || fields.length === 0}
                    onClick={() => handleSaveOrPublish('draft')}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 transition-colors"
                  >
                    <Save className="w-4 h-4" />
                    <span>{savingMode === 'draft' ? 'Saving Draft…' : 'Save as Draft'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={fields.length === 0}
                    onClick={openPreview}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#1E3A5F] bg-slate-50 border border-slate-300 rounded-md hover:bg-slate-100 disabled:opacity-50 transition-colors"
                  >
                    <Eye className="w-4 h-4" />
                    <span>{showPreview ? 'Refresh Preview' : 'Preview Form'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={savingMode !== null || fields.length === 0}
                    onClick={() => handleSaveOrPublish('publish')}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] disabled:opacity-50 transition-colors"
                  >
                    <Send className="w-4 h-4" />
                    <span>
                      {savingMode === 'publish'
                        ? 'Publishing Active Form…'
                        : returnTo
                          ? 'Publish & Return to Case Creation'
                          : 'Publish Active Form'}
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {/* Version History */}
            <section className="bg-white border border-slate-200 rounded-lg p-6">
              <h2 className="text-base font-semibold text-slate-900">
                Form Versions ({versions.length})
              </h2>
              {versions.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">
                  No versions saved yet. Status: Form not configured.
                </p>
              ) : (
                <div className="mt-4 divide-y divide-slate-100">
                  {versions.map((v) => (
                    <div
                      key={v.id}
                      className="py-3 flex flex-wrap items-center justify-between gap-4 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          v{v.versionNumber}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="font-medium text-slate-800">{v.label}</span>
                        {v.status === 'draft' ? (
                          <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-medium">
                            Draft
                          </span>
                        ) : site?.activeFormVersionId === v.id ? (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                            Published · Active
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium">
                            Published
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-4">
                        <span className="text-slate-500 font-mono tabular-nums">
                          {v.steps.length} steps · {v.fields.length} fields
                        </span>
                        <button
                          type="button"
                          onClick={() => loadVersionIntoEditor(v)}
                          className="text-[#1E3A5F] font-medium hover:underline"
                        >
                          Load into Editor
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </AdminShell>
  );
}

export default function SiteFormBuilderPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
          Loading form builder…
        </div>
      }
    >
      <SiteFormBuilderContent />
    </Suspense>
  );
}
