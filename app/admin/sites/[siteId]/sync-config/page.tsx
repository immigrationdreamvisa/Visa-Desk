'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  Shield,
  AlertCircle,
  CheckCircle2,
  KeyRound,
  RefreshCw,
  Plus,
  Trash2,
  Globe,
  Copy,
  Lock,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { useHub } from '@/components/HubProvider';
import type {
  FormFieldDef,
  PortalApiConfigPublic,
  PortalClientReadConfig,
  PortalFieldMapping,
  SiteProfile,
} from '@/lib/types';

export default function SitePortalSyncConfigPage() {
  const params = useParams<{ siteId: string }>();
  const siteId = params?.siteId;
  const { user, apiFetch, refreshSites, selectSite } = useHub();

  const [site, setSite] = useState<SiteProfile | null>(null);
  const [formFields, setFormFields] = useState<FormFieldDef[]>([]);
  const [loading, setLoading] = useState(true);

  const [portalMode, setPortalMode] = useState<'none' | 'verified_office_portal'>('none');
  const [verifiedOfficeBranded, setVerifiedOfficeBranded] = useState(false);
  const [apiBaseUrl, setApiBaseUrl] = useState('');
  const [authType, setAuthType] = useState<'bearer_token' | 'api_key_header'>('bearer_token');
  const [authHeaderName, setAuthHeaderName] = useState('Authorization');
  const [apiCredential, setApiCredential] = useState('');
  const [hasExistingCredential, setHasExistingCredential] = useState(false);
  const [credentialHint, setCredentialHint] = useState<string | null>(null);

  const [createClientEndpoint, setCreateClientEndpoint] = useState('/api/hub/clients');
  const [resetPasswordEndpoint, setResetPasswordEndpoint] = useState(
    '/api/hub/clients/{portalClientId}/reset-password'
  );
  const [upsertCaseEndpoint, setUpsertCaseEndpoint] = useState('/api/hub/cases');

  const [loginIdKey, setLoginIdKey] = useState('loginId');
  const [externalIdKey, setExternalIdKey] = useState('hubAccountId');
  const [siteIdKey, setSiteIdKey] = useState('siteId');
  const [caseFieldMappings, setCaseFieldMappings] = useState<PortalFieldMapping[]>([]);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [readEnabled, setReadEnabled] = useState(false);
  const [readVerifiedOfficeBranded, setReadVerifiedOfficeBranded] = useState(false);
  const [readPortalName, setReadPortalName] = useState('');
  const [readAllowedOriginsText, setReadAllowedOriginsText] = useState('');
  const [readHasPortalKey, setReadHasPortalKey] = useState(false);
  const [readPortalKeyHint, setReadPortalKeyHint] = useState<string | null>(null);
  const [generatedPortalKey, setGeneratedPortalKey] = useState<string | null>(null);
  const [savingRead, setSavingRead] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);
  const [readSuccess, setReadSuccess] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  useEffect(() => {
    if (!siteId) return;
    selectSite(siteId);
    let cancelled = false;
    apiFetch<{
      site: SiteProfile;
      portalApiConfig: PortalApiConfigPublic | null;
      portalReadAccess?: PortalClientReadConfig | null;
      formFields: FormFieldDef[];
    }>(`/api/admin/sites/${siteId}/sync-config`)
      .then((res) => {
        if (cancelled) return;
        if (!res.ok || !res.data.site) {
          setError(res.data.error || 'Could not load portal API configuration.');
          setLoading(false);
          return;
        }
        setSite(res.data.site);
        const fields = res.data.formFields || [];
        setFormFields(fields);

        const pra = res.data.portalReadAccess || res.data.site.portalReadAccess || null;
        if (pra && pra.enabled) {
          setReadEnabled(true);
          setReadVerifiedOfficeBranded(Boolean(pra.verifiedOfficeBranded));
          setReadPortalName(pra.portalName || '');
          setReadAllowedOriginsText((pra.allowedOrigins || []).join('\n'));
          setReadHasPortalKey(Boolean(pra.hasPortalKey));
          setReadPortalKeyHint(pra.portalKeyHint || null);
        } else {
          setReadEnabled(false);
          setReadVerifiedOfficeBranded(false);
          setReadPortalName('');
          setReadAllowedOriginsText('');
          setReadHasPortalKey(false);
          setReadPortalKeyHint(null);
        }

        const cfg = res.data.portalApiConfig;
        if (cfg && cfg.hasApprovedWriteApi) {
          setPortalMode('verified_office_portal');
          setVerifiedOfficeBranded(cfg.verifiedOfficeBranded);
          setApiBaseUrl(cfg.apiBaseUrl);
          setAuthType(cfg.authType);
          setAuthHeaderName(cfg.authHeaderName);
          setHasExistingCredential(cfg.hasCredential);
          setCredentialHint(cfg.credentialHint);
          setCreateClientEndpoint(cfg.createClientEndpoint);
          setResetPasswordEndpoint(cfg.resetPasswordEndpoint);
          setUpsertCaseEndpoint(cfg.upsertCaseEndpoint);
          setLoginIdKey(cfg.clientFieldMapping.loginIdKey);
          setExternalIdKey(cfg.clientFieldMapping.externalIdKey);
          setSiteIdKey(cfg.clientFieldMapping.siteIdKey);
          setCaseFieldMappings(cfg.caseFieldMappings || []);
        } else {
          setPortalMode('none');
          setCaseFieldMappings(
            fields.map((f) => ({
              hubFieldKey: f.key,
              portalFieldKey: f.key,
            }))
          );
        }
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setError('Network error loading portal API configuration.');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [siteId, apiFetch, selectSite]);

  const populateDefaultMappingsFromForm = () => {
    setCaseFieldMappings(
      formFields.map((f) => ({
        hubFieldKey: f.key,
        portalFieldKey: f.key,
      }))
    );
  };

  const handleSavePortalRead = async (rotateKey = false) => {
    if (!siteId) return;
    setReadError(null);
    setReadSuccess(null);
    if (!rotateKey) setGeneratedPortalKey(null);
    setCopiedKey(false);
    setSavingRead(true);
    try {
      const payload = readEnabled
        ? {
            portalReadAccess: {
              enabled: true,
              verifiedOfficeBranded: readVerifiedOfficeBranded,
              portalName: readPortalName.trim(),
              allowedOrigins: readAllowedOriginsText
                .split(/[\r\n,]+/)
                .map((s) => s.trim())
                .filter(Boolean),
              rotateKey,
            },
          }
        : {
            portalReadAccess: { enabled: false },
          };

      const res = await apiFetch<{
        site: SiteProfile;
        portalReadAccess: PortalClientReadConfig | null;
        generatedPortalKey?: string | null;
        error?: string;
      }>(`/api/admin/sites/${siteId}/sync-config`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        setReadError(res.data.error || 'Could not save client portal read access.');
        return;
      }

      const updatedPra = res.data.portalReadAccess || null;
      if (res.data.site) setSite(res.data.site);
      setReadHasPortalKey(Boolean(updatedPra?.hasPortalKey));
      setReadPortalKeyHint(updatedPra?.portalKeyHint || null);
      if (res.data.generatedPortalKey) {
        setGeneratedPortalKey(res.data.generatedPortalKey);
      }
      await refreshSites();
      setReadSuccess(
        readEnabled
          ? rotateKey
            ? 'Client portal access key rotated. Update X-Portal-Key on your portal server.'
            : 'Authorized office portal access saved. Only published client summaries are served via /api/portal/v1.'
          : 'Client portal read access disabled for this site.'
      );
    } catch {
      setReadError('Network error saving client portal read access.');
    } finally {
      setSavingRead(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!siteId) return;
    setError(null);
    setSuccess(null);
    setSaving(true);
    try {
      const payload =
        portalMode === 'none'
          ? { portalType: 'none', hasApprovedWriteApi: false }
          : {
              portalType: 'verified_office_portal',
              hasApprovedWriteApi: true,
              verifiedOfficeBranded,
              apiBaseUrl: apiBaseUrl.trim(),
              authType,
              authHeaderName: authHeaderName.trim(),
              apiCredential: apiCredential.trim(),
              createClientEndpoint: createClientEndpoint.trim(),
              resetPasswordEndpoint: resetPasswordEndpoint.trim(),
              upsertCaseEndpoint: upsertCaseEndpoint.trim(),
              clientFieldMapping: {
                loginIdKey: loginIdKey.trim(),
                externalIdKey: externalIdKey.trim(),
                siteIdKey: siteIdKey.trim(),
              },
              caseFieldMappings,
            };

      const res = await apiFetch<{
        site: SiteProfile;
        portalApiConfig: PortalApiConfigPublic | null;
      }>(`/api/admin/sites/${siteId}/sync-config`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        setError(res.data.error || 'Could not save portal API configuration.');
        return;
      }

      if (res.data.site) setSite(res.data.site);
      setApiCredential('');
      if (res.data.portalApiConfig) {
        setHasExistingCredential(res.data.portalApiConfig.hasCredential);
        setCredentialHint(res.data.portalApiConfig.credentialHint);
        setSuccess(
          `Verified portal API configured for ${res.data.site.displayName}. API credentials are stored strictly on the server.`
        );
      } else {
        setHasExistingCredential(false);
        setCredentialHint(null);
        setSuccess(
          `${res.data.site.displayName} set to Disconnected (Live sync unavailable).`
        );
      }
      await refreshSites(siteId);
    } finally {
      setSaving(false);
    }
  };

  if (user && user.role !== 'owner_admin') {
    return (
      <AdminShell pageTitle="Portal API & Live Sync">
        <div className="bg-white border border-slate-200 rounded-lg p-8 max-w-xl">
          <h2 className="text-base font-semibold text-slate-900">Owner Admin Required</h2>
          <p className="mt-2 text-sm text-slate-600">
            Only an authorized Owner Admin can configure documented portal APIs and server
            credentials.
          </p>
        </div>
      </AdminShell>
    );
  }

  return (
    <AdminShell
      pageTitle={site ? `Portal API & Live Sync: ${site.displayName}` : 'Portal API & Live Sync'}
      pageSubtitle="Configure documented backend APIs and field mappings ONLY for verified, office-branded client portals. Pasting a site URL alone never grants write access."
    >
      <div className="space-y-6 max-w-4xl">
        <div>
          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Dashboard</span>
          </Link>
        </div>

        {loading ? (
          <div className="bg-white border border-slate-200 rounded-lg p-12 text-center text-sm text-slate-500">
            Loading portal sync settings…
          </div>
        ) : (
          <div className="space-y-8">
            <section className="bg-white border border-[#E7E4EE] rounded-[12px] p-6 space-y-5 shadow-[0_1px_2px_rgba(25,24,39,0.04)]">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-[10px] bg-[#EEEAFE] text-[#5944DF] shrink-0">
                    <Globe className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-bold text-[#191827]">
                        Authorized Client Portal Access (Single Source of Truth)
                      </h2>
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                          readEnabled && readHasPortalKey
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-slate-100 text-[#625E73] border border-[#E7E4EE]'
                        }`}
                      >
                        {readEnabled && readHasPortalKey
                          ? 'Portal Read Authorized'
                          : 'Disconnected (Default)'}
                      </span>
                    </div>
                    <p className="text-xs text-[#625E73] mt-1 leading-relaxed">
                      Allow an explicitly mapped, clearly office-branded client portal to sign in
                      site-scoped clients and read only their <strong>published</strong> office case
                      summaries via <code className="text-[#191827]">/api/portal/v1/*</code>. Draft
                      edits stay staff-only until published. Government lookalikes are blocked.
                    </p>
                  </div>
                </div>
                {site && (
                  <div className="text-xs text-[#625E73] bg-[#F7F6FB] border border-[#E7E4EE] rounded-[10px] px-3 py-2 shrink-0">
                    <span className="block text-[11px] uppercase tracking-wider">Stable Site ID</span>
                    <code className="font-mono text-[#191827] font-semibold">{site.id}</code>
                  </div>
                )}
              </div>

              {readError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 p-3.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-[10px]"
                >
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{readError}</span>
                </div>
              )}

              {readSuccess && (
                <div className="flex items-start gap-2.5 p-3.5 text-sm text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-[10px]">
                  <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-600" />
                  <span>{readSuccess}</span>
                </div>
              )}

              <label className="flex items-start gap-2.5 p-3.5 bg-[#F7F6FB] border border-[#E7E4EE] rounded-[10px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={readEnabled}
                  onChange={(e) => setReadEnabled(e.target.checked)}
                  className="mt-0.5"
                />
                <span className="text-sm font-medium text-[#191827]">
                  Enable <code className="text-xs">/api/portal/v1</code> read access for this
                  site&apos;s authorized client portal
                </span>
              </label>

              {readEnabled && (
                <div className="space-y-4 pt-1">
                  <label className="flex items-start gap-2.5 p-3.5 bg-[#EEEAFE]/60 border border-[#DED6FA] rounded-[10px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={readVerifiedOfficeBranded}
                      onChange={(e) => setReadVerifiedOfficeBranded(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span className="text-xs text-[#191827] leading-relaxed">
                      <strong>Office-Branded Verification:</strong> I confirm this portal is clearly
                      office-branded (not an official government system or government lookalike) and
                      displays published data only as an office case summary.
                    </span>
                  </label>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#191827] mb-1">
                        Office Portal Display Name *
                      </label>
                      <input
                        type="text"
                        value={readPortalName}
                        onChange={(e) => setReadPortalName(e.target.value)}
                        placeholder="e.g. Himalayan Bridge Client Portal"
                        className="w-full px-3 py-2 text-sm border border-[#E7E4EE] rounded-[10px] focus:outline-none focus:ring-2 focus:ring-[#5944DF]/30 focus:border-[#5944DF]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#191827] mb-1">
                        Portal API Key (X-Portal-Key)
                      </label>
                      <div className="flex items-center justify-between gap-2 px-3 py-2 text-sm bg-[#F7F6FB] border border-[#E7E4EE] rounded-[10px]">
                        <span className="inline-flex items-center gap-1.5 text-xs text-[#625E73] font-mono">
                          <Lock className="w-3.5 h-3.5" />
                          {readHasPortalKey
                            ? `Configured (${readPortalKeyHint || '••••'})`
                            : 'Auto-generated on first save'}
                        </span>
                        {readHasPortalKey && (
                          <button
                            type="button"
                            disabled={savingRead}
                            onClick={() => handleSavePortalRead(true)}
                            className="text-xs font-medium text-[#5944DF] hover:text-[#4936C9] disabled:opacity-50"
                          >
                            Rotate Key
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#191827] mb-1">
                      Allowed Portal Origin URL(s) *
                    </label>
                    <textarea
                      rows={2}
                      value={readAllowedOriginsText}
                      onChange={(e) => setReadAllowedOriginsText(e.target.value)}
                      placeholder="https://portal.youroffice.com"
                      className="w-full px-3 py-2 text-sm font-mono border border-[#E7E4EE] rounded-[10px] focus:outline-none focus:ring-2 focus:ring-[#5944DF]/30 focus:border-[#5944DF]"
                    />
                    <p className="text-[11px] text-[#625E73] mt-1">
                      One origin per line (or comma-separated). Server enforces{' '}
                      <code>Origin</code> matching + <code>X-Portal-Key</code> header validation.
                    </p>
                  </div>

                  {generatedPortalKey && (
                    <div className="p-4 bg-[#EEEAFE] border border-[#DED6FA] rounded-[10px] space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#191827]">
                          One-Time X-Portal-Key (save this in your portal server env — never shown again):
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(generatedPortalKey);
                            setCopiedKey(true);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#5944DF] bg-white border border-[#DED6FA] rounded-[8px] hover:bg-[#F7F6FB]"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          {copiedKey ? 'Copied' : 'Copy Key'}
                        </button>
                      </div>
                      <code className="block p-2.5 bg-white border border-[#DED6FA] rounded-[8px] text-xs font-mono text-[#191827] break-all">
                        {generatedPortalKey}
                      </code>
                    </div>
                  )}

                  <div className="p-3.5 bg-[#F7F6FB] border border-[#E7E4EE] rounded-[10px] text-xs text-[#625E73] space-y-1">
                    <div className="font-semibold text-[#191827]">
                      Portal Integration Contract (<code className="font-mono">/api/portal/v1</code>):
                    </div>
                    <p className="font-mono text-[11px]">
                      Headers: X-Site-Id: {site?.id || '<siteId>'} &bull; X-Portal-Key: &lt;portal_key&gt;
                    </p>
                    <p className="font-mono text-[11px]">
                      POST /api/portal/v1/auth/login &bull; GET /api/portal/v1/auth/me &bull; GET /api/portal/v1/cases &bull; GET /api/portal/v1/cases/[caseId] &bull; GET /api/portal/v1/documents/[docId]
                    </p>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end pt-2 border-t border-[#E7E4EE]">
                <button
                  type="button"
                  disabled={savingRead}
                  onClick={() => handleSavePortalRead(false)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9] disabled:opacity-50"
                >
                  {savingRead ? 'Saving Portal Access…' : 'Save Portal Read Access'}
                </button>
              </div>
            </section>

            <form onSubmit={handleSave} className="space-y-6">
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
              <div className="flex items-start gap-2.5 p-3.5 text-sm text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-md">
                <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-600" />
                <span>{success}</span>
              </div>
            )}

            <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
              <div className="flex items-start gap-3">
                <Shield className="w-5 h-5 text-[#1E3A5F] shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Portal Write-API Authorization
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    Sites without an approved, documented write API show{' '}
                    <strong>Live sync unavailable</strong> and remain strictly disconnected. Admin
                    panels are never scraped and successful updates are never simulated.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <label
                  className={`p-4 border rounded-md cursor-pointer ${
                    portalMode === 'none'
                      ? 'border-[#1E3A5F] bg-slate-50'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="portalMode"
                      checked={portalMode === 'none'}
                      onChange={() => setPortalMode('none')}
                    />
                    <span className="text-sm font-semibold text-slate-900">
                      No Approved Write API
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-600">
                    Show &ldquo;Live sync unavailable&rdquo;. Cases are saved in the Hub only.
                  </p>
                </label>

                <label
                  className={`p-4 border rounded-md cursor-pointer ${
                    portalMode === 'verified_office_portal'
                      ? 'border-[#1E3A5F] bg-slate-50'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="portalMode"
                      checked={portalMode === 'verified_office_portal'}
                      onChange={() => setPortalMode('verified_office_portal')}
                    />
                    <span className="text-sm font-semibold text-slate-900">
                      Verified Office Portal API
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-600">
                    Connect documented REST endpoints for verified, office-branded client portals.
                  </p>
                </label>
              </div>
            </section>

            {portalMode === 'verified_office_portal' && (
              <>
                <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
                  <h2 className="text-base font-semibold text-slate-900">
                    Documented Backend API &amp; Server-Side Credentials
                  </h2>

                  <label className="flex items-start gap-2.5 p-3.5 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={verifiedOfficeBranded}
                      onChange={(e) => setVerifiedOfficeBranded(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300"
                    />
                    <span>
                      I confirm this site is a <strong>verified, office-branded client portal</strong>{' '}
                      with an approved, documented backend API (not a third-party or government
                      site).
                    </span>
                  </label>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="md:col-span-2">
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Documented API Base URL <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="url"
                        required
                        value={apiBaseUrl}
                        onChange={(e) => setApiBaseUrl(e.target.value)}
                        placeholder="https://api.office-portal.example.com"
                        className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-md"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Auth Scheme
                      </label>
                      <select
                        value={authType}
                        onChange={(e) => {
                          const next = e.target.value as 'bearer_token' | 'api_key_header';
                          setAuthType(next);
                          setAuthHeaderName(next === 'bearer_token' ? 'Authorization' : 'X-API-Key');
                        }}
                        className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md"
                      >
                        <option value="bearer_token">Bearer Token</option>
                        <option value="api_key_header">API Key Header</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Auth Header Name
                      </label>
                      <input
                        type="text"
                        required
                        value={authHeaderName}
                        onChange={(e) => setAuthHeaderName(e.target.value)}
                        className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-md"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Server-Side API Credential (Token / Key){' '}
                        {!hasExistingCredential && <span className="text-red-600">*</span>}
                      </label>
                      <div className="relative">
                        <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                        <input
                          type="password"
                          autoComplete="off"
                          value={apiCredential}
                          onChange={(e) => setApiCredential(e.target.value)}
                          placeholder={
                            hasExistingCredential
                              ? `Credential stored on server (${credentialHint || 'configured'}) — leave blank to keep`
                              : 'Paste server API token or key (never exposed to clients)'
                          }
                          className="w-full h-10 pl-9 pr-3 text-sm font-mono bg-white border border-slate-300 rounded-md"
                        />
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500">
                        Stored strictly on the server and never returned in browser API responses or
                        sync logs.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-slate-100">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Create Client Endpoint
                      </label>
                      <input
                        type="text"
                        required
                        value={createClientEndpoint}
                        onChange={(e) => setCreateClientEndpoint(e.target.value)}
                        className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Reset Password Endpoint
                      </label>
                      <input
                        type="text"
                        required
                        value={resetPasswordEndpoint}
                        onChange={(e) => setResetPasswordEndpoint(e.target.value)}
                        className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Upsert Case Endpoint
                      </label>
                      <input
                        type="text"
                        required
                        value={upsertCaseEndpoint}
                        onChange={(e) => setUpsertCaseEndpoint(e.target.value)}
                        className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded"
                      />
                    </div>
                  </div>
                </section>

                {/* Client & Case Field Mapping */}
                <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Client Account &amp; Case Field Mapping
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Only explicitly mapped fields and shared case summaries are transmitted to the
                      portal. Private staff notes and plaintext passwords are never included.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Portal Client ID Key
                      </label>
                      <input
                        type="text"
                        value={loginIdKey}
                        onChange={(e) => setLoginIdKey(e.target.value)}
                        className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Hub Account ID Key
                      </label>
                      <input
                        type="text"
                        value={externalIdKey}
                        onChange={(e) => setExternalIdKey(e.target.value)}
                        className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Portal Site ID Key
                      </label>
                      <input
                        type="text"
                        value={siteIdKey}
                        onChange={(e) => setSiteIdKey(e.target.value)}
                        className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded"
                      />
                    </div>
                  </div>

                  <div className="pt-4 border-t border-slate-100 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-800">
                        Case Field Mappings ({caseFieldMappings.length})
                      </span>
                      <div className="flex items-center gap-2">
                        {formFields.length > 0 && (
                          <button
                            type="button"
                            onClick={populateDefaultMappingsFromForm}
                            className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                          >
                            Load Site Form Fields
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setCaseFieldMappings((prev) => [
                              ...prev,
                              { hubFieldKey: '', portalFieldKey: '' },
                            ])
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#1E3A5F] bg-slate-50 border border-slate-200 rounded hover:bg-slate-100"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Add Mapping</span>
                        </button>
                      </div>
                    </div>

                    {caseFieldMappings.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        No custom form field mappings defined yet (standard reference, category,
                        checklist, and shared updates still sync).
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {caseFieldMappings.map((m, idx) => (
                          <div key={idx} className="flex items-center gap-2">
                            <input
                              type="text"
                              placeholder="Hub field key (e.g. visaType)"
                              value={m.hubFieldKey}
                              onChange={(e) =>
                                setCaseFieldMappings((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, hubFieldKey: e.target.value } : row
                                  )
                                )
                              }
                              className="flex-1 h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded"
                            />
                            <span className="text-xs text-slate-400">→</span>
                            <input
                              type="text"
                              placeholder="Portal API field key"
                              value={m.portalFieldKey}
                              onChange={(e) =>
                                setCaseFieldMappings((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, portalFieldKey: e.target.value } : row
                                  )
                                )
                              }
                              className="flex-1 h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setCaseFieldMappings((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="p-2 text-slate-400 hover:text-red-600"
                              aria-label="Remove mapping"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </section>
              </>
            )}

            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] disabled:opacity-50"
              >
                <RefreshCw className="w-4 h-4" />
                <span>{saving ? 'Saving Configuration…' : 'Save Portal API Configuration'}</span>
              </button>
            </div>
          </form>
          </div>
        )}
      </div>
    </AdminShell>
  );
}
