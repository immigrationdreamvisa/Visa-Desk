'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  UserPlus,
  Users,
  KeyRound,
  AlertCircle,
  CheckCircle2,
  Shield,
  Building2,
  ChevronRight,
  Lock,
  ArrowRight,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { useHub } from '@/components/HubProvider';
import type { AccountPublic } from '@/lib/types';

export default function AccountsDirectoryPage() {
  const { user, sites, selectedSite, apiFetch } = useHub();

  const [siteClients, setSiteClients] = useState<AccountPublic[]>([]);
  const [staffAccounts, setStaffAccounts] = useState<AccountPublic[]>([]);
  const [loading, setLoading] = useState(true);

  const [resetTargetId, setResetTargetId] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetBusy, setResetBusy] = useState(false);

  const [accessEditId, setAccessEditId] = useState<string | null>(null);
  const [selectedAccessSites, setSelectedAccessSites] = useState<string[]>([]);
  const [accessBusy, setAccessBusy] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAccounts = useCallback(async () => {
    try {
      const promises: Promise<void>[] = [];

      if (selectedSite) {
        promises.push(
          apiFetch<{ accounts: AccountPublic[] }>(
            `/api/admin/accounts?siteId=${encodeURIComponent(selectedSite.id)}&role=client`
          ).then((res) => {
            if (res.ok) setSiteClients(res.data.accounts || []);
          })
        );
      } else {
        setSiteClients([]);
      }

      if (user?.role === 'owner_admin') {
        promises.push(
          apiFetch<{ accounts: AccountPublic[] }>('/api/admin/accounts?role=staff').then(
            (res) => {
              if (res.ok) setStaffAccounts(res.data.accounts || []);
            }
          )
        );
      }

      await Promise.all(promises);
    } finally {
      setLoading(false);
    }
  }, [selectedSite, user, apiFetch]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await Promise.resolve();
      if (cancelled) return;
      if (selectedSite) {
        const res = await apiFetch<{ accounts: AccountPublic[] }>(
          `/api/admin/accounts?siteId=${encodeURIComponent(selectedSite.id)}&role=client`
        );
        if (!cancelled && res.ok) setSiteClients(res.data.accounts || []);
      } else if (!cancelled) {
        setSiteClients([]);
      }
      if (user?.role === 'owner_admin') {
        const res = await apiFetch<{ accounts: AccountPublic[] }>(
          '/api/admin/accounts?role=staff'
        );
        if (!cancelled && res.ok) setStaffAccounts(res.data.accounts || []);
      }
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedSite, user, apiFetch]);

  const handleResetPassword = async (accountId: string, loginId: string) => {
    setError(null);
    setNotice(null);
    if (newPassword !== confirmPassword) {
      setError('New Password and Confirm Password do not match.');
      return;
    }
    setResetBusy(true);
    try {
      const res = await apiFetch<{
        account: AccountPublic;
        portalPasswordSyncResult?: { ok: boolean; error?: string } | null;
      }>(`/api/admin/accounts/${accountId}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword, confirmPassword }),
      });
      if (!res.ok) {
        setError(res.data.error || 'Could not reset password.');
        return;
      }
      setResetTargetId(null);
      setNewPassword('');
      setConfirmPassword('');
      const portalNote = res.data.portalPasswordSyncResult
        ? res.data.portalPasswordSyncResult.ok
          ? ' Password reset also synced to the verified client portal.'
          : ` Portal password sync warning: ${res.data.portalPasswordSyncResult.error || 'failed'}.`
        : '';
      setNotice(
        `Password updated for "${loginId}". All active sessions for this account have been immediately invalidated.${portalNote}`
      );
      await loadAccounts();
    } finally {
      setResetBusy(false);
    }
  };

  const handleSaveEmployeeAccess = async (accountId: string) => {
    setError(null);
    setNotice(null);
    setAccessBusy(true);
    try {
      const res = await apiFetch<{ account: AccountPublic }>(
        `/api/admin/accounts/${accountId}/access`,
        {
          method: 'PATCH',
          body: JSON.stringify({ assignedSiteIds: selectedAccessSites }),
        }
      );
      if (!res.ok) {
        setError(res.data.error || 'Could not update site assignments.');
        return;
      }
      setAccessEditId(null);
      setNotice('Updated employee site access permissions.');
      await loadAccounts();
    } finally {
      setAccessBusy(false);
    }
  };

  return (
    <AdminShell
      pageTitle="Account Management"
      breadcrumbSection="Account Management"
      hideDefaultHeader
      canvasClassName="bg-[#F6F4FC]"
    >
      <div className="space-y-6">
        {/* 1. Compact Lavender Header Panel with Subtle Dot Pattern on Right Only */}
        <section className="relative overflow-hidden bg-[#EFECFC] border border-[#DED6FA] rounded-[16px] px-5 py-5 sm:px-7 sm:py-6">
          <div
            aria-hidden="true"
            className="pointer-events-none hidden sm:block absolute inset-y-0 right-0 w-64 opacity-70"
            style={{
              backgroundImage: 'radial-gradient(#C7BAF5 1.35px, transparent 1.35px)',
              backgroundSize: '14px 14px',
              maskImage: 'linear-gradient(to left, rgba(0,0,0,0.9), transparent)',
              WebkitMaskImage: 'linear-gradient(to left, rgba(0,0,0,0.9), transparent)',
            }}
          />

          <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-[#625E73] mb-1.5">
                <Link href="/admin" className="hover:text-[#5944DF]">
                  VisaDesk
                </Link>
                {selectedSite && (
                  <>
                    <ChevronRight className="w-3.5 h-3.5 text-[#9B96B0]" />
                    <span className="truncate">{selectedSite.displayName}</span>
                  </>
                )}
                <ChevronRight className="w-3.5 h-3.5 text-[#9B96B0]" />
                <span className="text-[#191827] font-semibold">Account Management</span>
              </div>
              <h1 className="font-[var(--font-display)] text-[28px] lg:text-[36px] font-extrabold tracking-[-0.02em] leading-[1.12] text-[#191827]">
                Account Management
              </h1>
              <p className="mt-1.5 text-sm text-[#625E73] max-w-2xl leading-relaxed">
                Manage site-scoped client credentials, reset passwords, and control staff access.
              </p>
            </div>

            <div className="shrink-0">
              <Link
                href="/admin/accounts/new"
                className="inline-flex items-center justify-center gap-2 w-full sm:w-auto px-4 py-2.5 text-sm font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9] transition-colors whitespace-nowrap"
              >
                <UserPlus className="w-4 h-4" />
                <span>Create Client</span>
              </Link>
            </div>
          </div>
        </section>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-3.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-[14px]"
          >
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div className="flex items-start gap-2.5 p-3.5 text-sm text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-[14px]">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-600" />
            <span>{notice}</span>
          </div>
        )}

        {/* 2. Client Accounts Main Panel */}
        <section className="bg-white border border-[#E7E4EE] rounded-[16px] overflow-hidden">
          <div className="px-5 py-4 sm:px-6 bg-[#F4F1FD] border-b border-[#DED6FA]/80 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-[10px] bg-white border border-[#DED6FA] flex items-center justify-center text-[#5944DF] shrink-0">
                <Users className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-[#191827]">Client Accounts</h2>
                  {selectedSite && (
                    <span className="px-2 py-0.5 text-[11px] font-semibold bg-white text-[#4936C9] border border-[#DED6FA] rounded-full">
                      {selectedSite.displayName}
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#625E73] mt-0.5">
                  Client user info, password resets, and stored records are managed in User Info.
                </p>
              </div>
            </div>

            <span className="px-2.5 py-1 text-xs font-mono font-semibold text-[#4936C9] bg-white border border-[#DED6FA] rounded-full tabular-nums shrink-0">
              {siteClients.length} {siteClients.length === 1 ? 'client' : 'clients'}
            </span>
          </div>

          {!selectedSite ? (
            <div className="p-10 text-center text-sm text-[#625E73]">
              No sites added yet. Add an office site first before creating client accounts.
            </div>
          ) : loading ? (
            <div className="p-10 text-center text-sm text-[#625E73]">Loading client count…</div>
          ) : (
            <div className="p-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-[#625E73]">
                  No. of Users · {selectedSite.displayName}
                </p>
                <p className="text-2xl font-extrabold text-[#191827] tabular-nums mt-0.5">
                  {siteClients.length}{' '}
                  <span className="text-sm font-semibold text-[#625E73]">
                    {siteClients.length === 1 ? 'client account' : 'client accounts'}
                  </span>
                </p>
                <p className="mt-1 text-xs text-[#625E73]">
                  Client IDs, stored details, and client password resets are shown only in{' '}
                  <strong className="text-[#191827]">User Info</strong>.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href="/admin/accounts/new"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9] whitespace-nowrap"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Create Client</span>
                </Link>
                <Link
                  href={`/admin/user-info?siteId=${encodeURIComponent(selectedSite.id)}`}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#5944DF] bg-[#EEEAFE]/70 hover:bg-[#EEEAFE] rounded-[10px] transition-colors whitespace-nowrap"
                >
                  <span>Open User Info</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          )}
        </section>

        {/* 3. Visually Separated Admin & Staff Accounts (Slate-Tinted Header + Shield + Owner Control Badge) */}
        {user?.role === 'owner_admin' && (
          <section className="bg-white border border-[#E7E4EE] rounded-[16px] overflow-hidden">
            <div className="px-5 py-4 sm:px-6 bg-slate-100/85 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-[10px] bg-white border border-slate-200 flex items-center justify-center text-slate-700 shrink-0">
                  <Shield className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-[#191827]">Admin &amp; Staff Accounts</h2>
                    <span className="px-2.5 py-0.5 text-[11px] font-semibold bg-white text-slate-700 border border-slate-300 rounded-full">
                      Owner Control
                    </span>
                  </div>
                  <p className="text-xs text-[#625E73] mt-0.5">
                    Full Admins manage all sites and can create more admins; Staff Admins access
                    only their assigned office sites.
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 text-xs font-mono font-semibold text-slate-700 bg-white border border-slate-200 rounded-full tabular-nums shrink-0">
                {staffAccounts.length} {staffAccounts.length === 1 ? 'account' : 'accounts'}
              </span>
            </div>

            {staffAccounts.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#625E73]">
                No Employee / Admin accounts created yet. Use &ldquo;Create Client&rdquo; to add
                an admin or staff account.
              </div>
            ) : (
              <div className="divide-y divide-[#E7E4EE]">
                {staffAccounts.map((emp) => {
                  const assignedNames = emp.assignedSiteIds
                    .map((id) => sites.find((s) => s.id === id)?.displayName || id)
                    .join(', ');
                  const isEditingAccess = accessEditId === emp.id;
                  const isResetting = resetTargetId === emp.id;

                  return (
                    <div key={emp.id} className="px-5 py-4 sm:px-6 hover:bg-[#F7F4FD]/60 transition-colors">
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-semibold font-mono text-[#191827]">
                              {emp.loginId}
                            </p>
                            <span
                              className={`px-2.5 py-0.5 text-[11px] font-semibold rounded-full border ${
                                emp.role === 'owner_admin'
                                  ? 'bg-[#EEEAFE] text-[#4936C9] border-[#DED6FA]'
                                  : 'bg-slate-100 text-slate-700 border-slate-200'
                              }`}
                            >
                              {emp.role === 'owner_admin' ? 'Full Admin' : 'Staff Admin'}
                            </span>
                          </div>
                          <p className="text-xs text-[#625E73] mt-1">
                            {emp.role === 'owner_admin' ? (
                              <>All sites · Can create more admins &amp; clients</>
                            ) : (
                              <>
                                Assigned sites:{' '}
                                <span className="text-[#191827] font-medium">
                                  {assignedNames || 'None assigned'}
                                </span>
                              </>
                            )}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
                          {emp.role === 'employee_admin' && (
                            <button
                              type="button"
                              onClick={() => {
                                setAccessEditId(isEditingAccess ? null : emp.id);
                                setSelectedAccessSites([...emp.assignedSiteIds]);
                                setResetTargetId(null);
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-2 text-[#191827] bg-white border border-[#E7E4EE] rounded-[8px] hover:bg-[#F6F4FC] whitespace-nowrap"
                            >
                              <Building2 className="w-3.5 h-3.5 text-[#625E73]" />
                              <span>Assign Sites</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setResetTargetId(isResetting ? null : emp.id);
                              setAccessEditId(null);
                              setNewPassword('');
                              setConfirmPassword('');
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-[#191827] bg-white border border-[#E7E4EE] rounded-[8px] hover:bg-[#F6F4FC] whitespace-nowrap"
                          >
                            <KeyRound className="w-3.5 h-3.5 text-[#625E73]" />
                            <span>Reset Password</span>
                          </button>
                        </div>
                      </div>

                      {isEditingAccess && (
                        <div className="mt-4 pt-4 border-t border-[#E7E4EE] space-y-3">
                          <p className="text-xs font-medium text-[#191827]">
                            Select authorized sites for {emp.loginId}:
                          </p>
                          {sites.length === 0 ? (
                            <p className="text-xs text-[#625E73]">No sites available yet.</p>
                          ) : (
                            <div className="flex flex-wrap gap-3">
                              {sites.map((s) => {
                                const checked = selectedAccessSites.includes(s.id);
                                return (
                                  <label
                                    key={s.id}
                                    className="inline-flex items-center gap-2 px-3 py-1.5 text-xs bg-[#F6F4FC] border border-[#E7E4EE] rounded-[8px] cursor-pointer text-[#191827]"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={(e) => {
                                        if (e.target.checked) {
                                          setSelectedAccessSites((prev) => [...prev, s.id]);
                                        } else {
                                          setSelectedAccessSites((prev) =>
                                            prev.filter((id) => id !== s.id)
                                          );
                                        }
                                      }}
                                    />
                                    <span>{s.displayName}</span>
                                  </label>
                                );
                              })}
                            </div>
                          )}
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={accessBusy}
                              onClick={() => handleSaveEmployeeAccess(emp.id)}
                              className="px-3.5 py-2 text-xs font-semibold text-white bg-[#5944DF] rounded-[8px] hover:bg-[#4936C9]"
                            >
                              {accessBusy ? 'Saving…' : 'Save Site Access'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setAccessEditId(null)}
                              className="px-3 py-2 text-xs font-medium text-[#625E73] bg-white border border-[#E7E4EE] rounded-[8px] hover:bg-[#F6F4FC]"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}

                      {isResetting && (
                        <div className="mt-4 pt-4 border-t border-[#E7E4EE] max-w-xl space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <input
                              type="password"
                              minLength={6}
                              placeholder="New password (min 6 chars)"
                              value={newPassword}
                              onChange={(e) => setNewPassword(e.target.value)}
                              className="h-9 px-3 text-xs bg-white border border-[#E7E4EE] rounded-[8px] text-[#191827]"
                            />
                            <input
                              type="password"
                              minLength={6}
                              placeholder="Confirm new password"
                              value={confirmPassword}
                              onChange={(e) => setConfirmPassword(e.target.value)}
                              className="h-9 px-3 text-xs bg-white border border-[#E7E4EE] rounded-[8px] text-[#191827]"
                            />
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={resetBusy}
                              onClick={() => handleResetPassword(emp.id, emp.loginId)}
                              className="px-3.5 py-2 text-xs font-semibold text-white bg-[#5944DF] rounded-[8px] hover:bg-[#4936C9]"
                            >
                              {resetBusy ? 'Resetting…' : 'Confirm Password Reset'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setResetTargetId(null)}
                              className="px-3 py-2 text-xs font-medium text-[#625E73] bg-white border border-[#E7E4EE] rounded-[8px] hover:bg-[#F6F4FC]"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Compact Password Security Info Strip */}
        <div className="bg-white border border-[#E7E4EE] rounded-[14px] px-5 py-3 flex items-center gap-2.5 text-xs text-[#625E73]">
          <Lock className="w-3.5 h-3.5 text-[#5944DF] shrink-0" />
          <span>
            Existing passwords are stored strictly as salted server hashes and are never displayed
            or logged.
          </span>
        </div>
      </div>
    </AdminShell>
  );
}
