'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  AlertTriangle,
  AlertCircle,
  SlidersHorizontal,
  UserPlus,
  ClipboardCheck,
  RotateCw,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { useHub } from '@/components/HubProvider';
import { DynamicSiteForm } from '@/components/DynamicSiteForm';
import { isNewZealandSiteProfile } from '@/lib/validation';
import type {
  AccountPublic,
  CaseDocumentItem,
  ChecklistItem,
  SiteFormVersion,
  SiteProfile,
  VisaCaseRecord,
} from '@/lib/types';

function NewVisaCaseContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const querySiteId = searchParams.get('siteId');
  const queryClientId = searchParams.get('clientId');

  const {
    user,
    sites,
    sitesLoading,
    sitesError,
    selectedSite,
    selectedSiteId,
    selectSite,
    refreshSites,
    apiFetch,
  } = useHub();

  const effectiveSiteId = querySiteId || selectedSiteId || selectedSite?.id || null;

  const [loadedSite, setLoadedSite] = useState<SiteProfile | null>(null);
  const [activeForm, setActiveForm] = useState<SiteFormVersion | null>(null);
  const [siteClients, setSiteClients] = useState<AccountPublic[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [clientAccountId, setClientAccountId] = useState<string>(queryClientId || '');
  const [fieldValues, setFieldValues] = useState<Record<string, string | boolean>>({});
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);
  const [documents, setDocuments] = useState<CaseDocumentItem[]>([]);

  const [submittingMode, setSubmittingMode] = useState<'approve' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [reloadTick, setReloadTick] = useState(0);

  const loadedFormKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (querySiteId && querySiteId !== selectedSiteId) {
      selectSite(querySiteId);
    }
  }, [querySiteId, selectedSiteId, selectSite]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      await Promise.resolve();
      if (cancelled) return;

      if (!effectiveSiteId) {
        if (!sitesLoading) {
          setLoadedSite(null);
          setActiveForm(null);
          setSiteClients([]);
          setLoadError(sitesError || null);
          setLoading(false);
        }
        return;
      }

      setLoading(true);
      setLoadError(null);
      try {
        const [siteRes, clientsRes] = await Promise.all([
          apiFetch<{ site: SiteProfile; activeFormVersion: SiteFormVersion | null }>(
            `/api/admin/sites/${encodeURIComponent(effectiveSiteId)}`
          ),
          apiFetch<{ accounts: AccountPublic[] }>(
            `/api/admin/accounts?siteId=${encodeURIComponent(effectiveSiteId)}&role=client`
          ),
        ]);
        if (cancelled) return;

        if (!siteRes.ok || !siteRes.data.site) {
          setLoadError(
            siteRes.data.error ||
              `Failed to load site form configuration (HTTP ${siteRes.status}).`
          );
          return;
        }

        if (!clientsRes.ok) {
          setLoadError(
            clientsRes.data.error ||
              `Failed to load client accounts for this site (HTTP ${clientsRes.status}).`
          );
          return;
        }

        setError(null);
        setFieldErrors({});
        const siteData = siteRes.data.site;
        const form = siteRes.data.activeFormVersion || null;
        const clients = clientsRes.data.accounts || [];

        setLoadedSite(siteData);
        setActiveForm(form);
        setSiteClients(clients);

        if (queryClientId && clients.some((c) => c.id === queryClientId)) {
          setClientAccountId(queryClientId);
        } else if (clients.length === 1) {
          setClientAccountId((prev) =>
            prev && clients.some((c) => c.id === prev) ? prev : clients[0].id
          );
        } else {
          setClientAccountId((prev) => (clients.some((c) => c.id === prev) ? prev : ''));
        }

        const nextFormKey = `${effectiveSiteId}:${form?.id || 'none'}`;
        if (loadedFormKeyRef.current !== nextFormKey) {
          loadedFormKeyRef.current = nextFormKey;
          const initialValues: Record<string, string | boolean> = {};
          let initialChecklist: ChecklistItem[] = [];
          if (form) {
            for (const f of form.fields) {
              if (f.type === 'checklist') {
                initialChecklist = (f.defaultChecklistItems || []).map((label, idx) => ({
                  id: `chk_${idx + 1}`,
                  label,
                  completed: false,
                }));
              } else if (f.type === 'checkbox') {
                initialValues[f.key] = false;
              } else {
                initialValues[f.key] = f.defaultValue ?? '';
              }
            }
          }
          setFieldValues(initialValues);
          setChecklist(initialChecklist);
          setDocuments([]);
        }
      } catch {
        if (!cancelled) {
          setLoadError('Network error while loading site form configuration and clients.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [effectiveSiteId, sitesLoading, sitesError, queryClientId, reloadTick, apiFetch]);

  const handleSave = async () => {
    if (!effectiveSiteId || !activeForm) return;
    setError(null);
    setFieldErrors({});

    if (!clientAccountId) {
      setError('Select an existing client account from this site before saving.');
      return;
    }

    setSubmittingMode('approve');
    try {
      const res = await apiFetch<{ visaCase: VisaCaseRecord }>(
        `/api/admin/sites/${encodeURIComponent(effectiveSiteId)}/cases`,
        {
          method: 'POST',
          body: JSON.stringify({
            clientAccountId,
            mode: 'approve',
            shareWithClient: true,
            recordTag: 'auto',
            fieldValues,
            checklist,
            documents,
            internalStaffNotes: '',
          }),
        }
      );

      if (!res.ok || !res.data.visaCase) {
        setError(res.data.error || 'Could not save visa case.');
        if (res.data.fieldErrors) setFieldErrors(res.data.fieldErrors);
        return;
      }

      await refreshSites(effectiveSiteId);
      router.push(`/admin/visas/${res.data.visaCase.id}`);
    } finally {
      setSubmittingMode(null);
    }
  };

  const displaySite =
    sites.find((s) => s.id === effectiveSiteId) ||
    (loadedSite
      ? {
          ...loadedSite,
          liveSyncAvailable: Boolean(
            loadedSite.portalApiConfig?.verifiedOfficeBranded &&
              loadedSite.portalApiConfig?.hasApprovedWriteApi &&
              loadedSite.portalApiConfig?.hasCredential
          ),
        }
      : null);

  const preservedClientId = clientAccountId || queryClientId || '';
  const returnToCaseCreation = `/admin/visas/new?siteId=${encodeURIComponent(effectiveSiteId || '')}${
    preservedClientId ? `&clientId=${encodeURIComponent(preservedClientId)}` : ''
  }`;

  return (
    <AdminShell
      pageTitle="New Visa Case Entry"
      pageSubtitle="Complete the selected site’s versioned internal form for an existing client. Saved drafts stay strictly private until reviewed and explicitly shared."
    >
      <div className="space-y-5">
        <div>
          <Link
            href={
              effectiveSiteId
                ? `/admin/visas?siteId=${encodeURIComponent(effectiveSiteId)}${
                    preservedClientId ? `&clientId=${encodeURIComponent(preservedClientId)}` : ''
                  }`
                : '/admin/visas'
            }
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#625E73] hover:text-[#5944DF]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Manage Visas</span>
          </Link>
        </div>

        {loading || (sitesLoading && !effectiveSiteId) ? (
          <div className="bg-white border border-[#E7E4EE] rounded-[16px] p-10 text-center text-sm text-[#625E73]">
            Loading site form schema and authorized clients…
          </div>
        ) : loadError ? (
          <div className="bg-white border border-red-200 rounded-[16px] p-8 max-w-2xl space-y-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-base font-semibold text-red-900">
                  Failed to Load Site Form Configuration
                </h2>
                <p className="mt-1 text-sm text-red-800">{loadError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                refreshSites(effectiveSiteId);
                setReloadTick((t) => t + 1);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9]"
            >
              <RotateCw className="w-4 h-4" />
              <span>Retry</span>
            </button>
          </div>
        ) : !displaySite ? (
          <div className="bg-white border border-[#E7E4EE] rounded-[16px] p-10 text-center text-sm text-[#625E73]">
            No sites added yet. Add a site and configure its form first.
          </div>
        ) : displaySite.status === 'archived' ? (
          <div className="bg-amber-50 border border-amber-200 rounded-[16px] p-6 text-sm text-amber-900">
            <strong>{displaySite.displayName}</strong> is archived. Restore this site in Site
            Settings before creating new visa cases.
          </div>
        ) : !activeForm ? (
          <div className="bg-white border border-[#E7E4EE] rounded-[16px] p-8 max-w-2xl space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-base font-semibold text-[#191827]">
                  Form not configured for {displaySite.displayName}
                </h2>
                <p className="mt-1 text-sm text-[#625E73]">
                  Real visa case entry is blocked for this site until its site-specific form is
                  configured and published.
                </p>
              </div>
            </div>
            {user?.role === 'owner_admin' && (
              <Link
                href={`/admin/sites/${displaySite.id}/form-builder?returnTo=${encodeURIComponent(returnToCaseCreation)}`}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9]"
              >
                <SlidersHorizontal className="w-4 h-4" />
                <span>Configure Form</span>
              </Link>
            )}
          </div>
        ) : siteClients.length === 0 ? (
          <div className="bg-white border border-[#E7E4EE] rounded-[16px] p-8 max-w-2xl space-y-4">
            <h2 className="text-base font-semibold text-[#191827]">
              Client Account Required Before Case Entry
            </h2>
            <p className="text-sm text-[#625E73]">
              No client accounts exist for <strong>{displaySite.displayName}</strong> yet. Create
              the client account first so this case can be bound strictly to a verified client on
              this site.
            </p>
            <Link
              href="/admin/accounts/new"
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9]"
            >
              <UserPlus className="w-4 h-4" />
              <span>Create Client Account First</span>
            </Link>
          </div>
        ) : (
          <div className="space-y-5">
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-4 text-sm text-red-800 bg-red-50 border border-red-200 rounded-md"
              >
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Step 0: Client Selection (Prominent on White Form Panel) */}
            <section className="bg-white border border-[#E7E4EE] rounded-[12px] p-6 shadow-[0_1px_2px_rgba(25,24,39,0.04)]">
              <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
                <div>
                  <h2 className="text-base font-bold text-[#191827]">
                    {isNewZealandSiteProfile(displaySite)
                      ? `Manage Visas - Create Visa Record — ${displaySite.displayName}`
                      : `Manage Visas - Create Visa — ${displaySite.displayName}`}
                  </h2>
                  <p className="text-xs text-[#625E73] mt-0.5">
                    Only clients belonging to {displaySite.displayName} appear below. Cross-site
                    client IDs are rejected by the server.
                  </p>
                </div>
                <Link
                  href="/admin/accounts/new"
                  className="text-xs font-semibold text-[#5944DF] hover:text-[#4936C9] whitespace-nowrap"
                >
                  + Create another client
                </Link>
              </div>

              <div className="max-w-xl space-y-2">
                <label
                  htmlFor="case-client-select"
                  className="block text-sm font-semibold text-[#191827] mb-1.5"
                >
                  {isNewZealandSiteProfile(displaySite)
                    ? 'Assign to User Account'
                    : 'User ID (or Select User):'}{' '}
                  <span className="text-red-600">*</span>
                </label>
                <select
                  id="case-client-select"
                  required
                  value={clientAccountId}
                  onChange={(e) => setClientAccountId(e.target.value)}
                  className="w-full h-10 px-3 text-sm font-mono bg-[#EEEAFE]/35 border border-[#5944DF]/40 rounded-[10px] text-[#191827]"
                >
                  <option value="">
                    {isNewZealandSiteProfile(displaySite) ? '-- Unassigned --' : '-- Select User --'}
                  </option>
                  {siteClients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.loginId} ({c.userUid || c.id})
                    </option>
                  ))}
                </select>
              </div>
            </section>

            {/* Site-Specific Dynamic Form (White Full-Page Form Panel) */}
            <section className="bg-white border border-[#E7E4EE] rounded-[16px] p-6 sm:p-8 shadow-[0_1px_2px_rgba(25,24,39,0.04)]">
              <DynamicSiteForm
                formVersion={activeForm}
                fieldValues={fieldValues}
                checklist={checklist}
                documents={documents}
                fieldErrors={fieldErrors}
                onChangeField={(key, val) => {
                  setFieldValues((prev) => ({ ...prev, [key]: val }));
                  if (fieldErrors[key]) {
                    setFieldErrors((prev) => {
                      const next = { ...prev };
                      delete next[key];
                      return next;
                    });
                  }
                }}
                onChangeChecklist={setChecklist}
                onChangeDocuments={setDocuments}
                enableDocumentUpload
              />
            </section>

            {/* Primary Save & Approve Action */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                disabled={submittingMode !== null}
                onClick={handleSave}
                className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-emerald-600 rounded-[10px] hover:bg-emerald-700 disabled:opacity-50 transition-colors"
              >
                <ClipboardCheck className="w-4 h-4" />
                <span>
                  {submittingMode === 'approve' ? 'Approving…' : 'Create & Approve'}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    </AdminShell>
  );
}

export default function NewVisaCasePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
          Loading case form…
        </div>
      }
    >
      <NewVisaCaseContent />
    </Suspense>
  );
}
