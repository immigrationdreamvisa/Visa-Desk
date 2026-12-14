'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Copy,
  Eye,
  EyeOff,
  FilePlus2,
  KeyRound,
  Lock,
  Plus,
  Save,
  Search,
  Share2,
  Trash2,
  UserCog,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { CaseFilledDetails } from '@/components/CaseFilledDetails';
import { DynamicSiteForm } from '@/components/DynamicSiteForm';
import { useHub } from '@/components/HubProvider';
import type {
  AccountPublic,
  CaseDocumentItem,
  ChecklistItem,
  SiteFormVersion,
  SiteProfile,
  VisaCaseRecord,
} from '@/lib/types';

interface EnrichedSite extends SiteProfile {
  activeFormVersion: SiteFormVersion | null;
}

function buildAddDetailsDefaults(form: SiteFormVersion | null | undefined): {
  defaults: Record<string, string | boolean>;
  defaultChecklist: ChecklistItem[];
} {
  const defaults: Record<string, string | boolean> = {};
  let defaultChecklist: ChecklistItem[] = [];
  if (form) {
    for (const f of form.fields) {
      if (f.type === 'checklist') {
        defaultChecklist = (f.defaultChecklistItems || []).map((label, idx) => ({
          id: `chk_${idx}_${Date.now()}`,
          label,
          completed: false,
        }));
        continue;
      }
      if (f.type === 'documents') continue;
      defaults[f.key] = f.type === 'checkbox' ? false : f.defaultValue || '';
    }
  }
  return { defaults, defaultChecklist };
}

function UserInfoHubContent() {
  const searchParams = useSearchParams();
  const querySiteId = searchParams.get('siteId');
  const queryAccountId = searchParams.get('accountId');
  const queryAddDetails = searchParams.get('addDetails') === '1';

  const { selectedSiteId, selectSite, refreshSites, apiFetch } = useHub();
  const effectiveSiteId = querySiteId || selectedSiteId;
  const handledDeepLinkRef = useRef(false);

  const [sites, setSites] = useState<EnrichedSite[]>([]);
  const [accounts, setAccounts] = useState<AccountPublic[]>([]);
  const [cases, setCases] = useState<VisaCaseRecord[]>([]);
  const [formVersions, setFormVersions] = useState<SiteFormVersion[]>([]);
  const [loading, setLoading] = useState(true);

  const [siteScope, setSiteScope] = useState<'active' | 'all'>('active');
  const [searchQuery, setSearchQuery] = useState('');
  const [drawerAccountId, setDrawerAccountId] = useState<string | null>(null);

  // Edit User Account state
  const [editLoginId, setEditLoginId] = useState('');
  const [editActive, setEditActive] = useState(true);
  const [savingInfo, setSavingInfo] = useState(false);

  // Reset Password state
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [copiedPass, setCopiedPass] = useState(false);
  const [savingPass, setSavingPass] = useState(false);

  // Delete state
  const [confirmDeleteUser, setConfirmDeleteUser] = useState(false);
  const [deletingUser, setDeletingUser] = useState(false);
  const [confirmDeleteCaseId, setConfirmDeleteCaseId] = useState<string | null>(null);
  const [busyCaseId, setBusyCaseId] = useState<string | null>(null);

  // Add Details inline form state inside sidebar
  const [showAddDetails, setShowAddDetails] = useState(false);
  const [addFieldValues, setAddFieldValues] = useState<Record<string, string | boolean>>({});
  const [addChecklist, setAddChecklist] = useState<ChecklistItem[]>([]);
  const [addDocuments, setAddDocuments] = useState<CaseDocumentItem[]>([]);
  const [addStaffNotes, setAddStaffNotes] = useState('');
  const [addShareImmediately, setAddShareImmediately] = useState(false);
  const [addFieldErrors, setAddFieldErrors] = useState<Record<string, string>>({});
  const [submittingDetails, setSubmittingDetails] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const applyAccountFormState = useCallback((acc: AccountPublic | null) => {
    if (!acc) return;
    setEditLoginId(acc.loginId);
    setEditActive(acc.active);
    setNewPassword('');
    setConfirmPassword('');
    setConfirmDeleteUser(false);
    setConfirmDeleteCaseId(null);
    setShowAddDetails(false);
    setAddFieldErrors({});
  }, []);

  const openAddDetailsForForm = useCallback((form: SiteFormVersion | null | undefined) => {
    const { defaults, defaultChecklist } = buildAddDetailsDefaults(form);
    setAddFieldValues(defaults);
    setAddChecklist(defaultChecklist);
    setAddDocuments([]);
    setAddStaffNotes('');
    setAddShareImmediately(false);
    setAddFieldErrors({});
    setShowAddDetails(true);
  }, []);

  useEffect(() => {
    if (querySiteId && querySiteId !== selectedSiteId) {
      selectSite(querySiteId);
    }
  }, [querySiteId, selectedSiteId, selectSite]);

  const loadAllUserInfo = useCallback(
    async (keepAccountId?: string | null) => {
      setError(null);
      try {
        const qs =
          siteScope === 'active' && effectiveSiteId
            ? `?siteId=${encodeURIComponent(effectiveSiteId)}`
            : '';
        const res = await apiFetch<{
          sites: EnrichedSite[];
          accounts: AccountPublic[];
          cases: VisaCaseRecord[];
          formVersions: SiteFormVersion[];
        }>(`/api/admin/user-info${qs}`);

        if (!res.ok) {
          setError(res.data.error || 'Could not load stored user information.');
          return;
        }

        const loadedSites = res.data.sites || [];
        const loadedAccounts = res.data.accounts || [];
        setSites(loadedSites);
        setAccounts(loadedAccounts);
        setCases(res.data.cases || []);
        setFormVersions(res.data.formVersions || []);

        if (!handledDeepLinkRef.current && (queryAccountId || queryAddDetails)) {
          const targetAcc = queryAccountId
            ? loadedAccounts.find((a) => a.id === queryAccountId) || null
            : loadedAccounts.length === 1 && queryAddDetails
              ? loadedAccounts[0]
              : null;

          if (targetAcc) {
            handledDeepLinkRef.current = true;
            setDrawerAccountId(targetAcc.id);
            applyAccountFormState(targetAcc);
            if (queryAddDetails) {
              const targetSite = loadedSites.find((s) => s.id === targetAcc.siteId) || null;
              openAddDetailsForForm(targetSite?.activeFormVersion);
            }
            return;
          }
        }

        const activeDrawerId = keepAccountId !== undefined ? keepAccountId : drawerAccountId;
        if (activeDrawerId) {
          const found = loadedAccounts.find((a) => a.id === activeDrawerId) || null;
          if (found) {
            applyAccountFormState(found);
          } else {
            setDrawerAccountId(null);
          }
        }
      } finally {
        setLoading(false);
      }
    },
    [
      apiFetch,
      applyAccountFormState,
      drawerAccountId,
      effectiveSiteId,
      openAddDetailsForForm,
      queryAccountId,
      queryAddDetails,
      siteScope,
    ]
  );

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) return loadAllUserInfo();
    });
    return () => {
      cancelled = true;
    };
  }, [loadAllUserInfo]);

  useEffect(() => {
    if (!drawerAccountId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerAccountId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerAccountId]);

  const filteredAccounts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return accounts;
    return accounts.filter((acc) => {
      if (acc.loginId.toLowerCase().includes(q)) return true;
      if ((acc.userUid || '').toLowerCase().includes(q)) return true;
      const userCases = cases.filter((c) => c.clientAccountId === acc.id);
      return userCases.some((c) => {
        const refMatch = c.officeReference.toLowerCase().includes(q);
        const fvMatch = Object.values(c.fieldValues || {}).some((v) =>
          String(v ?? '')
            .toLowerCase()
            .includes(q)
        );
        return refMatch || fvMatch;
      });
    });
  }, [accounts, cases, searchQuery]);

  const selectedAccount = useMemo(
    () => (drawerAccountId ? accounts.find((a) => a.id === drawerAccountId) || null : null),
    [accounts, drawerAccountId]
  );

  const selectedAccountSite = useMemo(
    () => (selectedAccount?.siteId ? sites.find((s) => s.id === selectedAccount.siteId) || null : null),
    [selectedAccount, sites]
  );

  const selectedAccountCases = useMemo(
    () => (selectedAccount ? cases.filter((c) => c.clientAccountId === selectedAccount.id) : []),
    [cases, selectedAccount]
  );

  const openUserSidebar = (acc: AccountPublic) => {
    setError(null);
    setNotice(null);
    setDrawerAccountId(acc.id);
    applyAccountFormState(acc);
    if (acc.siteId) selectSite(acc.siteId);
    if (queryAddDetails && !handledDeepLinkRef.current) {
      handledDeepLinkRef.current = true;
      const accSite = sites.find((s) => s.id === acc.siteId) || null;
      openAddDetailsForForm(accSite?.activeFormVersion);
    }
  };

  const openAddDetailsPanel = () => {
    openAddDetailsForForm(selectedAccountSite?.activeFormVersion);
  };

  const handleSaveUserInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccount) return;
    setError(null);
    setNotice(null);
    setSavingInfo(true);
    try {
      const res = await apiFetch<{ account: AccountPublic }>(
        `/api/admin/accounts/${encodeURIComponent(selectedAccount.id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            loginId: editLoginId.trim(),
            active: editActive,
          }),
        }
      );
      if (!res.ok) {
        setError(res.data.error || 'Could not update user information.');
        return;
      }
      setNotice(`Saved updated info for "${res.data.account.loginId}".`);
      await refreshSites(selectedAccount.siteId || undefined);
      await loadAllUserInfo(selectedAccount.id);
    } finally {
      setSavingInfo(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccount) return;
    setError(null);
    setNotice(null);
    if (newPassword.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New Password and Confirm Password must match.');
      return;
    }
    setSavingPass(true);
    try {
      const res = await apiFetch<{ account: AccountPublic }>(
        `/api/admin/accounts/${encodeURIComponent(selectedAccount.id)}/reset-password`,
        {
          method: 'POST',
          body: JSON.stringify({ newPassword, confirmPassword }),
        }
      );
      if (!res.ok) {
        setError(res.data.error || 'Could not reset password.');
        return;
      }
      setNewPassword('');
      setConfirmPassword('');
      setNotice(
        `Password updated for "${selectedAccount.loginId}". Previous sessions were immediately revoked.`
      );
      await loadAllUserInfo(selectedAccount.id);
    } finally {
      setSavingPass(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!selectedAccount) return;
    setError(null);
    setNotice(null);
    setDeletingUser(true);
    try {
      const targetName = selectedAccount.loginId;
      const targetSite = selectedAccount.siteId;
      const res = await apiFetch<{ ok: boolean; removedCasesCount?: number }>(
        `/api/admin/accounts/${encodeURIComponent(selectedAccount.id)}`,
        { method: 'DELETE' }
      );
      if (!res.ok) {
        setError(res.data.error || 'Could not delete user.');
        return;
      }
      setConfirmDeleteUser(false);
      setDrawerAccountId(null);
      setNotice(
        `Deleted user "${targetName}" and ${res.data.removedCasesCount || 0} stored case(s).`
      );
      await refreshSites(targetSite || undefined);
      await loadAllUserInfo(null);
    } finally {
      setDeletingUser(false);
    }
  };

  const handleAddDetailsSubmit = async (mode: 'draft' | 'review' | 'approve') => {
    if (!selectedAccount || !selectedAccountSite) return;
    setError(null);
    setNotice(null);
    setAddFieldErrors({});
    setSubmittingDetails(true);
    try {
      const res = await apiFetch<{
        visaCase?: VisaCaseRecord;
        fieldErrors?: Record<string, string>;
      }>(`/api/admin/sites/${encodeURIComponent(selectedAccountSite.id)}/cases`, {
        method: 'POST',
        body: JSON.stringify({
          clientAccountId: selectedAccount.id,
          mode,
          shareWithClient: mode === 'approve' ? true : mode === 'draft' ? false : addShareImmediately,
          fieldValues: addFieldValues,
          checklist: addChecklist,
          documents: addDocuments,
          internalStaffNotes: addStaffNotes,
        }),
      });

      if (!res.ok || !res.data.visaCase) {
        setError(res.data.error || 'Could not save details.');
        if (res.data.fieldErrors) setAddFieldErrors(res.data.fieldErrors);
        return;
      }

      setShowAddDetails(false);
      setNotice(
        `Added case ${res.data.visaCase.officeReference} to "${selectedAccount.loginId}" (${
          res.data.visaCase.isSharedWithClient ? 'Published to Client Portal' : 'Saved Private Draft'
        }).`
      );
      await refreshSites(selectedAccountSite.id);
      await loadAllUserInfo(selectedAccount.id);
    } finally {
      setSubmittingDetails(false);
    }
  };

  const handleTogglePublishCase = async (c: VisaCaseRecord) => {
    if (!selectedAccount) return;
    setError(null);
    setNotice(null);
    setBusyCaseId(c.id);
    try {
      const res = await apiFetch<{ visaCase: VisaCaseRecord }>(
        `/api/admin/cases/${encodeURIComponent(c.id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            action: c.isSharedWithClient ? 'unshare_summary' : 'share_summary',
          }),
        }
      );
      if (!res.ok) {
        setError(res.data.error || 'Could not update client portal visibility.');
        return;
      }
      setNotice(
        c.isSharedWithClient
          ? `Revoked client visibility for ${c.officeReference}.`
          : `Published ${c.officeReference} to the client portal.`
      );
      await refreshSites(c.siteId);
      await loadAllUserInfo(selectedAccount.id);
    } finally {
      setBusyCaseId(null);
    }
  };

  const handleDeleteCase = async (c: VisaCaseRecord) => {
    if (!selectedAccount) return;
    setError(null);
    setNotice(null);
    setBusyCaseId(c.id);
    try {
      const res = await apiFetch<{ ok: boolean }>(`/api/admin/cases/${encodeURIComponent(c.id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        setError(res.data.error || 'Could not delete case.');
        return;
      }
      setConfirmDeleteCaseId(null);
      setNotice(`Deleted case ${c.officeReference}.`);
      await refreshSites(c.siteId);
      await loadAllUserInfo(selectedAccount.id);
    } finally {
      setBusyCaseId(null);
    }
  };

  return (
    <AdminShell
      pageTitle="User Info"
      pageSubtitle="Click any stored user below to open their info sidebar: reset password, add visa details, publish updates, or delete records."
      breadcrumbSection="User Info"
      canvasClassName="bg-[#F6F4FC]"
      headerAction={
        <Link
          href="/admin/accounts/new"
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9] transition-colors whitespace-nowrap"
        >
          <UserPlus className="w-4 h-4" />
          <span>Create Client</span>
        </Link>
      }
    >
      <div className="space-y-5">
        {error && !drawerAccountId && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-3.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-[12px]"
          >
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {notice && !drawerAccountId && (
          <div className="flex items-start gap-2.5 p-3.5 text-sm text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-[12px]">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-600" />
            <span>{notice}</span>
          </div>
        )}

        {/* Filter & Search Bar */}
        <div className="bg-white border border-[#E7E4EE] rounded-[14px] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#625E73] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search client ID, name, case ref, or application no…"
              className="w-full h-9 pl-9 pr-3 text-sm bg-[#F7F6FB] border border-[#E7E4EE] rounded-[10px] focus:outline-none focus:ring-2 focus:ring-[#5944DF]/30 focus:border-[#5944DF]"
            />
          </div>

          <div className="inline-flex items-center p-1 bg-[#F7F6FB] border border-[#E7E4EE] rounded-[10px] text-xs font-medium shrink-0">
            <button
              type="button"
              onClick={() => setSiteScope('active')}
              className={`px-3 py-1.5 rounded-[8px] transition-colors ${
                siteScope === 'active'
                  ? 'bg-white text-[#4936C9] font-semibold shadow-xs border border-[#DED6FA]'
                  : 'text-[#625E73] hover:text-[#191827]'
              }`}
            >
              Active Site Only
            </button>
            <button
              type="button"
              onClick={() => setSiteScope('all')}
              className={`px-3 py-1.5 rounded-[8px] transition-colors ${
                siteScope === 'all'
                  ? 'bg-white text-[#4936C9] font-semibold shadow-xs border border-[#DED6FA]'
                  : 'text-[#625E73] hover:text-[#191827]'
              }`}
            >
              All Sites ({accounts.length})
            </button>
          </div>
        </div>

        {/* Clean Stored Users Table — Click any user to open Sidebar */}
        {loading ? (
          <div className="bg-white border border-[#E7E4EE] rounded-[14px] p-12 text-center text-sm text-[#625E73]">
            Loading all stored user information…
          </div>
        ) : filteredAccounts.length === 0 ? (
          <div className="bg-white border border-[#E7E4EE] rounded-[14px] p-12 text-center space-y-3">
            <Users className="w-8 h-8 mx-auto text-[#9A94B8]" />
            <h2 className="text-base font-bold text-[#191827]">No Client Users Found</h2>
            <p className="text-xs text-[#625E73] max-w-md mx-auto">
              Create a client account first to store credentials, add visa details, and manage portal
              visibility.
            </p>
            <Link
              href="/admin/accounts/new"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9]"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Create First Client</span>
            </Link>
          </div>
        ) : (
          <section className="bg-white border border-[#E7E4EE] rounded-[16px] overflow-hidden shadow-[0_1px_2px_rgba(25,24,39,0.04)]">
            <div className="px-6 py-4 bg-[#F4F1FD] border-b border-[#DED6FA] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-[10px] bg-white border border-[#DED6FA] text-[#5944DF]">
                  <Users className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-[#191827]">
                    Stored Users ({filteredAccounts.length})
                  </h2>
                  <p className="text-xs text-[#625E73]">
                    Click any user row to open their User Info sidebar (reset password, add details, edit, or delete).
                  </p>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[680px]">
                <thead>
                  <tr className="border-b border-[#E7E4EE] bg-[#FAF9FE] text-[12px] font-semibold uppercase tracking-wider text-[#625E73]">
                    <th className="py-3 px-6">Stored User</th>
                    <th className="py-3 px-4">Site</th>
                    <th className="py-3 px-4">Stored Cases</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-6 text-right">Sidebar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7E4EE] text-sm">
                  {filteredAccounts.map((acc) => {
                    const siteObj = sites.find((s) => s.id === acc.siteId);
                    const userCases = cases.filter((c) => c.clientAccountId === acc.id);
                    const sharedCount = userCases.filter((c) => c.isSharedWithClient).length;
                    const isOpen = drawerAccountId === acc.id;

                    return (
                      <tr
                        key={acc.id}
                        onClick={() => openUserSidebar(acc)}
                        className={`cursor-pointer transition-colors ${
                          isOpen ? 'bg-[#EEEAFE]/70' : 'bg-white hover:bg-[#F7F4FD]'
                        }`}
                      >
                        <td className="py-3.5 px-6">
                          <div className="font-mono text-sm font-semibold text-[#191827]">
                            {acc.loginId}
                          </div>
                          <div className="text-[11px] font-mono text-[#625E73] mt-0.5">
                            UID: {acc.userUid || acc.id}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className="px-2.5 py-0.5 text-xs font-medium bg-[#F4F1FD] text-[#4936C9] border border-[#DED6FA] rounded-full">
                            {siteObj?.displayName || 'Unknown'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap text-xs tabular-nums">
                          <span className="font-semibold text-[#191827]">
                            {userCases.length} {userCases.length === 1 ? 'case' : 'cases'}
                          </span>
                          {sharedCount > 0 && (
                            <span className="ml-2 px-2 py-0.5 text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full">
                              {sharedCount} published
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                              acc.active
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {acc.active ? 'Active' : 'Disabled'}
                          </span>
                        </td>
                        <td className="py-3.5 px-6 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openUserSidebar(acc);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#5944DF] bg-[#EEEAFE] border border-[#DED6FA] rounded-[8px] hover:bg-[#E4DDFE]"
                          >
                            <span>Open Sidebar</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>

      {/* Slide-Over Sidebar Shown When Admin Clicks a Stored User */}
      {selectedAccount && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="User Info Sidebar"
        >
          <div
            className="fixed inset-0 bg-[#171523]/45 transition-opacity"
            onClick={() => setDrawerAccountId(null)}
            aria-hidden="true"
          />

          <aside className="relative z-10 w-full max-w-2xl h-full bg-[#F7F6FB] border-l border-[#E7E4EE] shadow-2xl flex flex-col">
            {/* Sticky Sidebar Header */}
            <div className="px-5 py-4 bg-white border-b border-[#E7E4EE] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2 rounded-[10px] bg-[#EEEAFE] text-[#5944DF] shrink-0">
                  <UserCog className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-mono text-base font-bold text-[#191827] truncate">
                      {selectedAccount.loginId}
                    </h2>
                    {selectedAccountSite && (
                      <span className="px-2 py-0.5 text-[11px] font-semibold bg-[#EEEAFE] text-[#4936C9] border border-[#DED6FA] rounded-full">
                        {selectedAccountSite.displayName}
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 text-[11px] font-semibold rounded-full border ${
                        selectedAccount.active
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}
                    >
                      {selectedAccount.active ? 'Active' : 'Disabled'}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-[#625E73] truncate mt-0.5">
                    UID: {selectedAccount.userUid || selectedAccount.id}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setDrawerAccountId(null)}
                aria-label="Close user info sidebar"
                className="p-2 rounded-[10px] text-[#625E73] hover:text-[#191827] hover:bg-[#F7F6FB] border border-[#E7E4EE] shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Sidebar Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-[10px]"
                >
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {notice && (
                <div className="flex items-start gap-2.5 p-3 text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-[10px]">
                  <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-600" />
                  <span>{notice}</span>
                </div>
              )}

              {/* Quick Actions Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                {selectedAccountSite?.activeFormVersion && (
                  <button
                    type="button"
                    onClick={() =>
                      showAddDetails ? setShowAddDetails(false) : openAddDetailsPanel()
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9]"
                  >
                    {showAddDetails ? (
                      <X className="w-3.5 h-3.5" />
                    ) : (
                      <Plus className="w-3.5 h-3.5" />
                    )}
                    <span>{showAddDetails ? 'Close Form' : 'Add Details'}</span>
                  </button>
                )}

                {!confirmDeleteUser ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteUser(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-[10px] hover:bg-red-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete User &amp; All Data</span>
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 px-3 py-1.5 bg-red-50 border border-red-200 rounded-[10px] text-xs">
                    <span className="text-red-900 font-medium">
                      Delete &ldquo;{selectedAccount.loginId}&rdquo; + {selectedAccountCases.length}{' '}
                      case(s)?
                    </span>
                    <button
                      type="button"
                      disabled={deletingUser}
                      onClick={handleDeleteUser}
                      className="px-2.5 py-1 font-semibold text-white bg-red-600 rounded-[6px] hover:bg-red-700"
                    >
                      {deletingUser ? 'Deleting…' : 'Confirm'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteUser(false)}
                      className="px-2 py-1 text-[#625E73] bg-white border border-[#E7E4EE] rounded-[6px]"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>

              {/* Inline Add Details Form */}
              {showAddDetails && selectedAccountSite?.activeFormVersion && (
                <section className="bg-white border-2 border-[#5944DF]/35 rounded-[14px] p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#E7E4EE]">
                    <div>
                      <h3 className="text-sm font-bold text-[#191827]">
                        Add Details for {selectedAccount.loginId} ({selectedAccountSite.displayName})
                      </h3>
                      <p className="text-xs text-[#625E73]">
                        Form v{selectedAccountSite.activeFormVersion.versionNumber}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowAddDetails(false)}
                      className="p-1 rounded-[8px] text-[#625E73] hover:bg-[#F7F6FB]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <DynamicSiteForm
                    formVersion={selectedAccountSite.activeFormVersion}
                    fieldValues={addFieldValues}
                    checklist={addChecklist}
                    documents={addDocuments}
                    fieldErrors={addFieldErrors}
                    onChangeField={(key, val) => {
                      setAddFieldValues((prev) => ({ ...prev, [key]: val }));
                      if (addFieldErrors[key]) {
                        setAddFieldErrors((prev) => {
                          const next = { ...prev };
                          delete next[key];
                          return next;
                        });
                      }
                    }}
                    onChangeChecklist={setAddChecklist}
                    onChangeDocuments={setAddDocuments}
                    enableDocumentUpload
                  />

                  <div>
                    <label className="block text-xs font-semibold text-[#191827] mb-1">
                      Private Internal Staff Notes (Never shown to client)
                    </label>
                    <textarea
                      rows={2}
                      value={addStaffNotes}
                      onChange={(e) => setAddStaffNotes(e.target.value)}
                      placeholder="Staff-only remarks…"
                      className="w-full p-2.5 text-xs bg-white border border-[#E7E4EE] rounded-[10px]"
                    />
                  </div>

                  <label className="flex items-center gap-2 text-xs font-medium text-[#191827] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={addShareImmediately}
                      onChange={(e) => setAddShareImmediately(e.target.checked)}
                    />
                    <span>Publish to client portal immediately on Create Visa</span>
                  </label>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E7E4EE]">
                    <button
                      type="button"
                      disabled={submittingDetails}
                      onClick={() => handleAddDetailsSubmit('draft')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#191827] bg-white border border-[#E7E4EE] rounded-[8px] hover:bg-[#F7F6FB] disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Save Draft</span>
                    </button>
                    <button
                      type="button"
                      disabled={submittingDetails}
                      onClick={() => handleAddDetailsSubmit('review')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#5944DF] rounded-[8px] hover:bg-[#4936C9] disabled:opacity-50"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5" />
                      <span>Create Visa</span>
                    </button>
                    <button
                      type="button"
                      disabled={submittingDetails}
                      onClick={() => handleAddDetailsSubmit('approve')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-[8px] hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5" />
                      <span>Create &amp; Approve</span>
                    </button>
                  </div>
                </section>
              )}

              {/* Edit User Info */}
              <form
                onSubmit={handleSaveUserInfo}
                className="bg-white border border-[#E7E4EE] rounded-[14px] p-5 space-y-3.5"
              >
                <h3 className="text-sm font-bold text-[#191827] pb-2 border-b border-[#E7E4EE]">
                  Edit User Info
                </h3>
                <div>
                  <label htmlFor="ui-login-id" className="block text-xs font-medium text-[#191827] mb-1">
                    Client ID *
                  </label>
                  <input
                    id="ui-login-id"
                    type="text"
                    required
                    value={editLoginId}
                    onChange={(e) => setEditLoginId(e.target.value)}
                    className="w-full h-10 px-3 text-sm font-mono bg-white border border-[#E7E4EE] rounded-[8px] focus:outline-none focus:ring-2 focus:ring-[#5944DF]/30 focus:border-[#5944DF]"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <label className="flex items-center gap-2 text-xs font-medium text-[#191827] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editActive}
                      onChange={(e) => setEditActive(e.target.checked)}
                    />
                    <span>Account active (can sign in on portal)</span>
                  </label>
                  <button
                    type="submit"
                    disabled={savingInfo}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#5944DF] rounded-[8px] hover:bg-[#4936C9] disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingInfo ? 'Saving…' : 'Save User Info'}</span>
                  </button>
                </div>
              </form>

              {/* Reset Password (Spacious Full-Width Stack inside Sidebar) */}
              <form
                onSubmit={handleResetPassword}
                className="bg-white border border-[#E7E4EE] rounded-[14px] p-5 space-y-3.5"
              >
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E7E4EE]">
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-[#5944DF]" />
                    <h3 className="text-sm font-bold text-[#191827]">Reset Password</h3>
                  </div>
                  <div className="inline-flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#625E73] hover:text-[#191827]"
                    >
                      {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      <span>{showPassword ? 'Hide' : 'Show'}</span>
                    </button>
                    {newPassword.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(newPassword);
                          setCopiedPass(true);
                          setTimeout(() => setCopiedPass(false), 1800);
                        }}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#5944DF]"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>{copiedPass ? 'Copied' : 'Copy'}</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="sb-reset-pw"
                      className="block text-xs font-medium text-[#191827] mb-1"
                    >
                      New Password *
                    </label>
                    <input
                      id="sb-reset-pw"
                      type={showPassword ? 'text' : 'password'}
                      minLength={6}
                      required
                      autoComplete="off"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="w-full h-10 px-3 text-sm bg-white border border-[#E7E4EE] rounded-[8px] focus:outline-none focus:ring-2 focus:ring-[#5944DF]/30 focus:border-[#5944DF]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="sb-confirm-pw"
                      className="block text-xs font-medium text-[#191827] mb-1"
                    >
                      Confirm Password *
                    </label>
                    <input
                      id="sb-confirm-pw"
                      type={showPassword ? 'text' : 'password'}
                      minLength={6}
                      required
                      autoComplete="off"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter exact password"
                      className="w-full h-10 px-3 text-sm bg-white border border-[#E7E4EE] rounded-[8px] focus:outline-none focus:ring-2 focus:ring-[#5944DF]/30 focus:border-[#5944DF]"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="inline-flex items-center gap-1 text-xs text-[#625E73]">
                    <Lock className="w-3.5 h-3.5 text-[#5944DF]" />
                    Salted hash only — old sessions revoked on save
                  </span>
                  <button
                    type="submit"
                    disabled={savingPass}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#5944DF] rounded-[8px] hover:bg-[#4936C9] disabled:opacity-50"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>{savingPass ? 'Updating…' : 'Reset Password'}</span>
                  </button>
                </div>
              </form>

              {/* All Stored Details for Selected User */}
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#191827]">
                    All Stored Details ({selectedAccountCases.length})
                  </h3>
                  {selectedAccountSite && !selectedAccountSite.activeFormVersion && (
                    <Link
                      href={`/admin/sites/${encodeURIComponent(selectedAccountSite.id)}/form-builder`}
                      className="text-xs font-semibold text-[#5944DF] hover:underline"
                    >
                      Configure {selectedAccountSite.displayName} Form →
                    </Link>
                  )}
                </div>

                {selectedAccountCases.length === 0 ? (
                  <div className="bg-white border border-[#E7E4EE] rounded-[14px] p-8 text-center space-y-2">
                    <p className="text-xs font-semibold text-[#191827]">
                      No details stored for {selectedAccount.loginId} yet
                    </p>
                    {selectedAccountSite?.activeFormVersion && !showAddDetails && (
                      <button
                        type="button"
                        onClick={openAddDetailsPanel}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#5944DF] bg-[#EEEAFE] border border-[#DED6FA] rounded-[8px] hover:bg-[#E4DDFE]"
                      >
                        <FilePlus2 className="w-3.5 h-3.5" />
                        <span>Add First Visa Details</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-4">
                    {selectedAccountCases.map((c) => {
                      const fv = formVersions.find((f) => f.id === c.formVersionId) || null;
                      const isBusy = busyCaseId === c.id;
                      const isDeletingCase = confirmDeleteCaseId === c.id;

                      return (
                        <div key={c.id} className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-white border border-[#E7E4EE] rounded-[12px]">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-mono font-bold text-[#191827]">
                                {c.officeReference}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                                  c.isSharedWithClient
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-amber-50 text-amber-800 border-amber-200'
                                }`}
                              >
                                {c.isSharedWithClient ? 'Published on Portal' : 'Draft / Hidden'}
                              </span>
                              <span className="text-[#625E73] tabular-nums">
                                {new Date(c.updatedAt).toLocaleDateString()}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleTogglePublishCase(c)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[8px] border disabled:opacity-50 ${
                                  c.isSharedWithClient
                                    ? 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                                    : 'bg-[#5944DF] text-white border-[#5944DF] hover:bg-[#4936C9]'
                                }`}
                              >
                                <Share2 className="w-3 h-3" />
                                <span>{c.isSharedWithClient ? 'Revoke' : 'Publish'}</span>
                              </button>

                              <Link
                                href={`/admin/visas/${encodeURIComponent(c.id)}`}
                                onClick={() => setDrawerAccountId(null)}
                                className="px-2.5 py-1.5 rounded-[8px] text-[#5944DF] bg-[#EEEAFE] border border-[#DED6FA] hover:bg-[#E4DDFE]"
                              >
                                Edit Fields
                              </Link>

                              {!isDeletingCase ? (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setConfirmDeleteCaseId(c.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[8px] text-red-700 bg-white border border-red-200 hover:bg-red-50"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>Delete</span>
                                </button>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 px-2 py-1 bg-red-50 border border-red-200 rounded-[8px]">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleDeleteCase(c)}
                                    className="px-2 py-0.5 text-white bg-red-600 rounded font-semibold"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteCaseId(null)}
                                    className="px-2 py-0.5 text-[#625E73] bg-white border border-[#E7E4EE] rounded"
                                  >
                                    Cancel
                                  </button>
                                </span>
                              )}
                            </div>
                          </div>

                          <CaseFilledDetails
                            visaCase={c}
                            formVersion={fv}
                            siteName={selectedAccountSite?.displayName}
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          </aside>
        </div>
      )}
    </AdminShell>
  );
}

export default function UserInfoHubPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#F6F4FC] text-sm text-[#625E73]">
          Loading User Info…
        </div>
      }
    >
      <UserInfoHubContent />
    </Suspense>
  );
}
