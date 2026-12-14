'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Save,
  ClipboardCheck,
  Share2,
  EyeOff,
  AlertCircle,
  CheckCircle2,
  Lock,
  Send,
  CheckSquare,
  Square,
  RefreshCw,
  RotateCw,
  Trash2,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { useHub } from '@/components/HubProvider';
import { DynamicSiteForm } from '@/components/DynamicSiteForm';
import { isCanadaSiteProfile } from '@/lib/validation';
import type {
  AccountPublic,
  CaseDocumentItem,
  ChecklistItem,
  SiteFormVersion,
  SiteProfile,
  VisaCaseRecord,
} from '@/lib/types';

export default function CaseDetailWorkspacePage() {
  const params = useParams<{ caseId: string }>();
  const router = useRouter();
  const caseId = params?.caseId;
  const { apiFetch, selectSite, refreshSites } = useHub();

  const [visaCase, setVisaCase] = useState<VisaCaseRecord | null>(null);
  const [site, setSite] = useState<SiteProfile | null>(null);
  const [formVersion, setFormVersion] = useState<SiteFormVersion | null>(null);
  const [clientAccount, setClientAccount] = useState<AccountPublic | null>(null);
  const [liveSyncAvailable, setLiveSyncAvailable] = useState(false);
  const [loading, setLoading] = useState(true);

  const [fieldValues, setFieldValues] = useState<Record<string, string | boolean>>({});
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);
  const [documents, setDocuments] = useState<CaseDocumentItem[]>([]);
  const [recordTag, setRecordTag] = useState<'auto' | 'ca:LMIA' | 'ca:ppr' | 'ca:visa'>('auto');
  const [internalStaffNotes, setInternalStaffNotes] = useState('');

  const [shareNote, setShareNote] = useState('');
  const [newUpdateMessage, setNewUpdateMessage] = useState('');
  const [newUpdateShared, setNewUpdateShared] = useState(true);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [confirmDeleteCase, setConfirmDeleteCase] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!caseId) return;
    let cancelled = false;
    apiFetch<{
      visaCase: VisaCaseRecord;
      site: SiteProfile | null;
      formVersion: SiteFormVersion | null;
      clientAccount?: AccountPublic | null;
      liveSyncAvailable?: boolean;
    }>(`/api/admin/cases/${encodeURIComponent(caseId)}`)
      .then((res) => {
        if (cancelled) return;
        if (!res.ok || !res.data.visaCase) {
          setError(res.data.error || 'Case record could not be loaded.');
          setLoading(false);
          return;
        }
        const vc = res.data.visaCase;
        setVisaCase(vc);
        setSite(res.data.site || null);
        setFormVersion(res.data.formVersion || null);
        setClientAccount(res.data.clientAccount || null);
        setLiveSyncAvailable(Boolean(res.data.liveSyncAvailable));
        setFieldValues({ ...vc.fieldValues });
        setChecklist(vc.checklist.map((c) => ({ ...c })));
        setDocuments((vc.documents || []).map((d) => ({ ...d })));
        setRecordTag(vc.recordTag || 'auto');
        setInternalStaffNotes(vc.internalStaffNotes || '');
        if (vc.siteId) selectSite(vc.siteId);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setError('Network error loading case.');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [caseId, apiFetch, selectSite]);

  const runCaseAction = async (
    action:
      | 'save_draft'
      | 'mark_review'
      | 'approve'
      | 'share_summary'
      | 'unshare_summary'
      | 'add_update'
      | 'save_and_sync',
    extraPayload: Record<string, unknown> = {}
  ) => {
    if (!caseId) return;
    setError(null);
    setNotice(null);
    setFieldErrors({});
    setBusyAction(action);

    try {
      const payload: Record<string, unknown> = {
        action,
        ...extraPayload,
      };
      if (
        action === 'save_draft' ||
        action === 'mark_review' ||
        action === 'approve' ||
        action === 'share_summary' ||
        action === 'save_and_sync'
      ) {
        payload.fieldValues = fieldValues;
        payload.checklist = checklist;
        payload.documents = documents;
        payload.recordTag = recordTag;
        payload.internalStaffNotes = internalStaffNotes;
      }

      const res = await apiFetch<{
        visaCase: VisaCaseRecord;
        syncResult?: { ok: boolean; portalCaseId?: string | null; error?: string } | null;
      }>(
        `/api/admin/cases/${encodeURIComponent(caseId)}`,
        {
          method: 'PATCH',
          body: JSON.stringify(payload),
        }
      );

      if (!res.ok || !res.data.visaCase) {
        setError(res.data.error || 'Could not update case.');
        if (res.data.fieldErrors) setFieldErrors(res.data.fieldErrors);
        return;
      }

      const updated = res.data.visaCase;
      setVisaCase(updated);
      setFieldValues({ ...updated.fieldValues });
      setChecklist(updated.checklist.map((c) => ({ ...c })));
      setDocuments((updated.documents || []).map((d) => ({ ...d })));
      setRecordTag(updated.recordTag || 'auto');
      setInternalStaffNotes(updated.internalStaffNotes || '');
      await refreshSites(updated.siteId);

      if (action === 'save_draft') {
        setNotice('Saved in Hub (Draft). Still private to staff.');
      } else if (action === 'mark_review') {
        setNotice(
          'Saved in Hub and marked Reviewed. Review the client summary preview below, then share or sync when ready.'
        );
      } else if (action === 'approve') {
        setNotice(
          `Approved office case ${updated.officeReference} (${updated.isSharedWithClient ? 'shared with Client Portal' : 'Approved in Hub'}).`
        );
      } else if (action === 'share_summary') {
        setShareNote('');
        setNotice(
          `Saved in Hub and published to client portal for "${updated.clientLoginId}". Unpublished drafts and internal staff notes remain private.`
        );
      } else if (action === 'save_and_sync') {
        if (res.data.syncResult?.ok) {
          setNotice(
            `Saved in Hub and Synced to ${site?.displayName || 'portal'} (Portal Case ID: ${res.data.syncResult.portalCaseId || 'confirmed'}).`
          );
        } else {
          setError(
            `Saved in Hub, but portal sync failed: ${res.data.syncResult?.error || updated.lastSyncError || 'Portal did not confirm update.'} You can retry sync without creating duplicates.`
          );
        }
      } else if (action === 'unshare_summary') {
        setNotice('Client visibility revoked. Case returned to private In Review status.');
      } else if (action === 'add_update') {
        setNewUpdateMessage('');
        setNotice(
          extraPayload.isSharedWithClient
            ? 'Client-visible Office Update posted.'
            : 'Private internal note added.'
        );
      }
    } finally {
      setBusyAction(null);
    }
  };

  const runRetrySync = async () => {
    if (!caseId) return;
    setError(null);
    setNotice(null);
    setBusyAction('retry_sync');
    try {
      const res = await apiFetch<{
        visaCase?: VisaCaseRecord;
        syncResult?: { ok: boolean; portalCaseId?: string | null; error?: string };
      }>(`/api/admin/cases/${encodeURIComponent(caseId)}/sync`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      if (res.data.visaCase) {
        setVisaCase(res.data.visaCase);
      }
      if (!res.ok) {
        setError(res.data.error || 'Portal sync failed. Still saved in Hub and retryable.');
        return;
      }
      setNotice(
        `Synced to ${site?.displayName || 'portal'} (Portal Case ID: ${res.data.syncResult?.portalCaseId || 'confirmed'}) using idempotency key without duplicates.`
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteCase = async () => {
    if (!caseId) return;
    setError(null);
    setBusyAction('delete_case');
    try {
      const res = await apiFetch<{ ok: boolean }>(`/api/admin/cases/${encodeURIComponent(caseId)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        setError(res.data.error || 'Could not delete case.');
        return;
      }
      if (visaCase?.siteId) {
        await refreshSites(visaCase.siteId);
      }
      router.replace('/admin/visas');
    } finally {
      setBusyAction(null);
    }
  };

  const completedChecklist = checklist.filter((c) => c.completed).length;
  const sharedUpdatesList = visaCase ? visaCase.updates.filter((u) => u.isSharedWithClient) : [];

  return (
    <AdminShell
      pageTitle={visaCase ? `Case ${visaCase.officeReference}` : 'Visa Case Workspace'}
      pageSubtitle={
        visaCase && site
          ? `Client ID: ${visaCase.clientLoginId} · Site: ${site.displayName} · Form Version v${visaCase.formVersionNumber}`
          : 'Edit draft, validate for review, and explicitly share a client-facing office summary.'
      }
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Link
            href="/admin/visas"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Case Register</span>
          </Link>

          {visaCase && (
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-slate-800">
                <span className="text-slate-500">Hub:</span>
                <span className="font-semibold">
                  Saved in Hub (
                  {visaCase.status === 'approved'
                    ? visaCase.isSharedWithClient
                      ? 'Approved · Shared'
                      : 'Approved'
                    : visaCase.status === 'shared' && visaCase.isSharedWithClient
                      ? 'Shared'
                      : visaCase.status === 'in_review'
                        ? 'In Review'
                        : 'Draft'}
                  )
                </span>
              </div>

              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs">
                <span className="text-slate-500">Portal Sync:</span>
                {!liveSyncAvailable ? (
                  <span className="font-semibold text-slate-600">Live sync unavailable</span>
                ) : visaCase.syncStatus === 'synced' ? (
                  <span className="font-semibold text-emerald-700">Synced</span>
                ) : visaCase.syncStatus === 'sync_pending' ? (
                  <span className="font-semibold text-amber-700">Sync Pending</span>
                ) : visaCase.syncStatus === 'sync_failed' ? (
                  <span className="font-semibold text-red-700">Sync Failed</span>
                ) : (
                  <span className="font-semibold text-slate-700">Saved in Hub (Not synced)</span>
                )}
              </div>
            </div>
          )}
        </div>

        {loading ? (
          <div className="bg-white border border-slate-200 rounded-lg p-12 text-center text-sm text-slate-500">
            Loading case record…
          </div>
        ) : !visaCase || !formVersion ? (
          <div className="bg-white border border-slate-200 rounded-lg p-10 text-sm text-red-700">
            {error || 'Case record not found.'}
          </div>
        ) : (
          <>
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-4 text-sm text-red-800 bg-red-50 border border-red-200 rounded-md"
              >
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {notice && (
              <div className="flex items-start gap-2.5 p-4 text-sm text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-md">
                <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-600" />
                <span>{notice}</span>
              </div>
            )}

            <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
              {/* Left 2 Columns: Internal Site Form + Private Staff Notes + Updates */}
              <div className="xl:col-span-2 space-y-6">
                <section className="bg-white border border-slate-200 rounded-lg p-6">
                  {site && isCanadaSiteProfile(site) && (
                    <div className="mb-5 pb-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                      <span className="text-xs font-medium text-slate-700">
                        Client Portal Section Tag (Canada LMIA / PPR):
                      </span>
                      <select
                        value={recordTag}
                        onChange={(e) =>
                          setRecordTag(
                            e.target.value as 'auto' | 'ca:LMIA' | 'ca:ppr' | 'ca:visa'
                          )
                        }
                        className="h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-md"
                      >
                        <option value="auto">Auto-detect (ca:LMIA / ca:ppr)</option>
                        <option value="ca:LMIA">ca:LMIA</option>
                        <option value="ca:ppr">ca:ppr</option>
                        <option value="ca:visa">ca:visa</option>
                      </select>
                    </div>
                  )}
                  <DynamicSiteForm
                    formVersion={formVersion}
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

                  <div className="mt-8 pt-6 border-t border-slate-200 space-y-3">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                      <Lock className="w-4 h-4 text-slate-500" />
                      <span>Private Internal Staff Notes (Never Shown to Client)</span>
                    </div>
                    <textarea
                      rows={3}
                      value={internalStaffNotes}
                      onChange={(e) => setInternalStaffNotes(e.target.value)}
                      placeholder="Internal staff remarks kept strictly private inside Admin Hub…"
                      className="w-full p-3 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]"
                    />
                  </div>

                  <div className="mt-6 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => runCaseAction('save_draft')}
                      className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50"
                    >
                      <Save className="w-4 h-4" />
                      <span>{busyAction === 'save_draft' ? 'Saving…' : 'Save Draft'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => runCaseAction('mark_review')}
                      className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9] disabled:opacity-50"
                    >
                      <ClipboardCheck className="w-4 h-4" />
                      <span>
                        {busyAction === 'mark_review'
                          ? 'Validating…'
                          : visaCase.reviewedAt
                            ? 'Re-Validate & Update Review'
                            : 'Validate & Mark Reviewed'}
                      </span>
                    </button>

                    {visaCase.status !== 'approved' && (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => runCaseAction('approve')}
                        className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-600 rounded-md hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <ClipboardCheck className="w-4 h-4" />
                        <span>
                          {busyAction === 'approve' ? 'Approving…' : 'Approve Visa'}
                        </span>
                      </button>
                    )}

                    {liveSyncAvailable ? (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => runCaseAction('save_and_sync')}
                        className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F766E] rounded-md hover:bg-[#0D5F59] disabled:opacity-50"
                      >
                        <RefreshCw className="w-4 h-4" />
                        <span>
                          {busyAction === 'save_and_sync' ? 'Saving & Syncing…' : 'Save & Sync'}
                        </span>
                      </button>
                    ) : (
                      <span className="inline-flex items-center px-3 py-2 text-xs font-medium text-slate-600 bg-slate-100 border border-slate-200 rounded-md">
                        Live sync unavailable
                      </span>
                    )}

                    {!confirmDeleteCase ? (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => setConfirmDeleteCase(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete Case</span>
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-2 px-2.5 py-1.5 text-xs bg-red-50 border border-red-200 rounded-md">
                        <span className="text-red-900 font-medium">Delete permanently?</span>
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={handleDeleteCase}
                          className="px-2.5 py-1 font-semibold text-white bg-red-600 rounded hover:bg-red-700"
                        >
                          {busyAction === 'delete_case' ? 'Deleting…' : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteCase(false)}
                          className="px-2 py-1 text-slate-700 bg-white border border-slate-300 rounded"
                        >
                          Cancel
                        </button>
                      </span>
                    )}
                  </div>
                </section>

                {/* Office Updates & Private Log */}
                <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Case Updates &amp; Staff Notes Log
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Post client-visible Office Updates (clearly labeled as office updates, not
                      government decisions) or private staff notes.
                    </p>
                  </div>

                  <div className="space-y-3">
                    <textarea
                      rows={2}
                      value={newUpdateMessage}
                      onChange={(e) => setNewUpdateMessage(e.target.value)}
                      placeholder="Write a timestamped office update or private note…"
                      className="w-full p-3 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newUpdateShared}
                          onChange={(e) => setNewUpdateShared(e.target.checked)}
                          className="rounded border-slate-300 text-[#1E3A5F]"
                        />
                        <span>Include in Client Summary (Office Update)</span>
                      </label>
                      <button
                        type="button"
                        disabled={busyAction !== null || newUpdateMessage.trim().length < 2}
                        onClick={() =>
                          runCaseAction('add_update', {
                            message: newUpdateMessage.trim(),
                            isSharedWithClient: newUpdateShared,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Post Note</span>
                      </button>
                    </div>
                  </div>

                  <div className="divide-y divide-slate-100 border-t border-slate-100 pt-2">
                    {visaCase.updates.length === 0 ? (
                      <p className="py-4 text-xs text-slate-500">No updates posted yet.</p>
                    ) : (
                      visaCase.updates.map((upd) => (
                        <div key={upd.id} className="py-3 text-xs space-y-1">
                          <div className="flex items-center justify-between gap-2 text-slate-500">
                            <span
                              className={`font-semibold ${
                                upd.isSharedWithClient ? 'text-emerald-700' : 'text-slate-700'
                              }`}
                            >
                              {upd.isSharedWithClient
                                ? 'Shared Office Update'
                                : 'Private Staff Note'}
                            </span>
                            <span className="font-mono tabular-nums">
                              {upd.createdBy} · {new Date(upd.createdAt).toLocaleString()}
                            </span>
                          </div>
                          <p className="text-sm text-slate-800 leading-relaxed">{upd.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              </div>

              {/* Right Column: Portal Live Sync Status + Explicit Sharing + Preview */}
              <aside className="space-y-6">
                <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-semibold text-slate-900">Portal Live Sync</h2>
                    {!liveSyncAvailable ? (
                      <span className="px-2.5 py-0.5 text-[11px] font-medium rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                        Live sync unavailable
                      </span>
                    ) : visaCase.syncStatus === 'synced' ? (
                      <span className="px-2.5 py-0.5 text-[11px] font-semibold rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                        Synced
                      </span>
                    ) : visaCase.syncStatus === 'sync_pending' ? (
                      <span className="px-2.5 py-0.5 text-[11px] font-semibold rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                        Sync Pending
                      </span>
                    ) : visaCase.syncStatus === 'sync_failed' ? (
                      <span className="px-2.5 py-0.5 text-[11px] font-semibold rounded-full bg-red-50 text-red-700 border border-red-200">
                        Sync Failed
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 text-[11px] font-medium rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                        Saved in Hub
                      </span>
                    )}
                  </div>

                  {!liveSyncAvailable ? (
                    <p className="text-xs text-slate-600 leading-relaxed">
                      <strong>Live sync unavailable</strong> — this site has no approved backend
                      write API configured. Cases remain saved in the Hub without scraping or
                      simulating updates.
                    </p>
                  ) : (
                    <div className="space-y-3 text-xs text-slate-600">
                      <div className="space-y-1">
                        <p>
                          Client Portal Account:{' '}
                          <strong
                            className={
                              clientAccount?.portalSyncStatus === 'confirmed'
                                ? 'text-emerald-700'
                                : 'text-amber-700'
                            }
                          >
                            {clientAccount?.portalSyncStatus === 'confirmed'
                              ? `Confirmed (${clientAccount.portalClientId})`
                              : 'Not Confirmed on Portal'}
                          </strong>
                        </p>
                        {visaCase.portalCaseId && (
                          <p className="font-mono">Portal Case ID: {visaCase.portalCaseId}</p>
                        )}
                        {visaCase.lastSyncedAt && (
                          <p>
                            Last Synced: {new Date(visaCase.lastSyncedAt).toLocaleString()}
                          </p>
                        )}
                      </div>

                      {visaCase.lastSyncError && (
                        <div className="p-2.5 bg-red-50 border border-red-200 rounded text-red-800">
                          {visaCase.lastSyncError}
                        </div>
                      )}

                      {(visaCase.syncStatus === 'sync_failed' ||
                        visaCase.syncStatus === 'saved_in_hub') && (
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={runRetrySync}
                          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] disabled:opacity-50"
                        >
                          <RotateCw className="w-3.5 h-3.5" />
                          <span>
                            {busyAction === 'retry_sync'
                              ? 'Syncing…'
                              : visaCase.syncStatus === 'sync_failed'
                                ? 'Retry Sync (No Duplicate)'
                                : 'Sync to Portal'}
                          </span>
                        </button>
                      )}

                      {visaCase.syncLogs && visaCase.syncLogs.length > 0 && (
                        <div className="pt-3 border-t border-slate-100 space-y-1.5">
                          <p className="font-medium text-slate-700">
                            Sync History ({visaCase.syncLogs.length})
                          </p>
                          <div className="max-h-36 overflow-y-auto space-y-1.5">
                            {visaCase.syncLogs.slice(0, 6).map((log) => (
                              <div
                                key={log.id}
                                className="p-2 bg-slate-50 border border-slate-200 rounded text-[11px]"
                              >
                                <span className="font-mono font-semibold">
                                  #{log.attemptNumber} · {log.status}
                                </span>{' '}
                                <span className="text-slate-500">
                                  {new Date(log.createdAt).toLocaleTimeString()}
                                </span>
                                <p className="text-slate-700 mt-0.5">{log.message}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </section>

                <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
                  <h2 className="text-base font-semibold text-slate-900">
                    Client Summary Visibility
                  </h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Clients can see <strong>only</strong> what appears in the preview below, and
                    only after you explicitly share this summary. Draft fields, internal staff notes,
                    and other clients’ records are never exposed.
                  </p>

                  {!visaCase.isSharedWithClient ? (
                    <div className="space-y-3 pt-2">
                      <div>
                        <label
                          htmlFor="share-office-note"
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          Optional Office Update Note to Share Now
                        </label>
                        <textarea
                          id="share-office-note"
                          rows={2}
                          value={shareNote}
                          onChange={(e) => setShareNote(e.target.value)}
                          placeholder="e.g. Initial intake verified by our office team; preparation in progress."
                          className="w-full p-2.5 text-xs bg-white border border-slate-300 rounded-md"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() =>
                          runCaseAction('share_summary', {
                            shareNote: shareNote.trim(),
                          })
                        }
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9] disabled:opacity-50 transition-colors"
                      >
                        <Share2 className="w-4 h-4" />
                        <span>
                          {busyAction === 'share_summary'
                            ? 'Publishing to Client…'
                            : 'Publish to Client'}
                        </span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3 pt-2">
                      <div className="p-3 text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-md">
                        Published to client portal for{' '}
                        <strong className="font-mono">{visaCase.clientLoginId}</strong> on{' '}
                        {visaCase.sharedAt
                          ? new Date(visaCase.sharedAt).toLocaleString()
                          : 'recently'}
                        . New draft edits stay hidden until you publish again.
                      </div>
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() =>
                          runCaseAction('share_summary', {
                            shareNote: shareNote.trim(),
                          })
                        }
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9] disabled:opacity-50 transition-colors"
                      >
                        <Share2 className="w-4 h-4" />
                        <span>
                          {busyAction === 'share_summary'
                            ? 'Publishing Latest Edits…'
                            : 'Publish Latest Edits to Client'}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => runCaseAction('unshare_summary')}
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                      >
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Revoke Client Visibility</span>
                      </button>
                    </div>
                  )}
                </section>

                {/* Exact Client View Preview */}
                <section className="bg-slate-50 border border-slate-200 rounded-lg p-6 space-y-4">
                  <div className="pb-3 border-b border-slate-200">
                    <p className="text-xs font-medium text-[#0F766E]">
                      Exact Client Portal Preview
                    </p>
                    <p className="mt-1 text-sm font-mono font-semibold text-slate-900">
                      {visaCase.officeReference}
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {visaCase.visaCategory} · {visaCase.applicationType}
                    </p>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="font-medium text-slate-700">Checklist Progress</span>
                      <span className="font-mono text-slate-600 tabular-nums">
                        {completedChecklist} / {checklist.length}
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {checklist.map((item) => (
                        <div key={item.id} className="flex items-start gap-2 text-xs text-slate-700">
                          {item.completed ? (
                            <CheckSquare className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                          ) : (
                            <Square className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                          )}
                          <span>{item.label}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-200">
                    <p className="text-xs font-medium text-slate-700 mb-2">
                      Shared Office Updates ({sharedUpdatesList.length})
                    </p>
                    {sharedUpdatesList.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        An initial office update notice will be included upon sharing.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {sharedUpdatesList.map((u) => (
                          <div
                            key={u.id}
                            className="p-2.5 bg-white border border-slate-200 rounded text-xs text-slate-700"
                          >
                            <p className="font-medium text-[#0F766E] mb-0.5">
                              Office Update · {new Date(u.createdAt).toLocaleDateString()}
                            </p>
                            <p>{u.message}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <p className="text-[11px] text-slate-500 pt-2 border-t border-slate-200">
                    Office updates reflect internal office status only and are not government
                    decisions.
                  </p>
                </section>
              </aside>
            </div>
          </>
        )}
      </div>
    </AdminShell>
  );
}
