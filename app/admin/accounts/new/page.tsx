'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, AlertCircle, CheckCircle2, Copy, Eye, EyeOff } from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { useHub } from '@/components/HubProvider';
import type { AccountPublic } from '@/lib/types';

export default function CreateAccountPage() {
  const { sites, selectedSiteId, selectSite, refreshSites, apiFetch } = useHub();

  const activeSites = sites.filter((s) => s.status === 'active');

  const role = 'client' as const;
  const [pickedSiteId, setPickedSiteId] = useState<string>('');
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [copiedPass, setCopiedPass] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [confirmOnPortal, setConfirmOnPortal] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createdAccount, setCreatedAccount] = useState<AccountPublic | null>(null);
  const [createdSiteName, setCreatedSiteName] = useState<string>('');
  const [confirmBusy, setConfirmBusy] = useState(false);

  const siteId =
    pickedSiteId && activeSites.some((s) => s.id === pickedSiteId)
      ? pickedSiteId
      : selectedSiteId && activeSites.some((s) => s.id === selectedSiteId)
        ? selectedSiteId
        : activeSites[0]?.id || '';

  const setSiteId = (nextId: string) => setPickedSiteId(nextId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (role === 'client' && !siteId) {
      setError('Please select an active office site first.');
      return;
    }

    if (password !== confirmPassword) {
      setError('Password and Confirm Password must match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{
        account: AccountPublic;
        portalProvisionResult?: { ok: boolean; portalClientId?: string | null; error?: string } | null;
      }>(
        '/api/admin/accounts',
        {
          method: 'POST',
          body: JSON.stringify({
            role,
            siteId,
            assignedSiteIds: [],
            loginId: loginId.trim(),
            password,
            confirmPassword,
            confirmOnPortal,
          }),
        }
      );

      if (!res.ok || !res.data.account) {
        setError(res.data.error || 'Could not create account.');
        return;
      }

      if (siteId) {
        selectSite(siteId);
        const siteObj = sites.find((s) => s.id === siteId);
        setCreatedSiteName(siteObj?.displayName || '');
      }
      await refreshSites(siteId);
      setCreatedAccount(res.data.account);
      // Clear password fields from memory immediately after creation
      setPassword('');
      setConfirmPassword('');
    } finally {
      setSubmitting(false);
    }
  };

  const targetSiteObj = sites.find((s) => s.id === (createdAccount?.siteId || siteId)) || null;

  const handleConfirmPortalAccount = async () => {
    if (!createdAccount) return;
    setError(null);
    setConfirmBusy(true);
    try {
      const res = await apiFetch<{ account: AccountPublic }>(
        `/api/admin/accounts/${encodeURIComponent(createdAccount.id)}/confirm-portal`,
        {
          method: 'POST',
          body: JSON.stringify({}),
        }
      );
      if (res.data.account) {
        setCreatedAccount(res.data.account);
      }
      if (!res.ok) {
        setError(res.data.error || 'Portal confirmation failed.');
      }
    } finally {
      setConfirmBusy(false);
    }
  };

  return (
    <AdminShell
      pageTitle="Create Account"
      pageSubtitle="Create the client’s actual login ID and password first. The client signs in with this exact password on first and later logins without a forced password change."
    >
      <div className="max-w-2xl">
        <div className="mb-6">
          <Link
            href="/admin/accounts"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Account Directory</span>
          </Link>
        </div>

        {createdAccount ? (
          <div className="bg-white border border-slate-200 rounded-lg p-8 space-y-6">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-lg font-semibold text-slate-900">Client Account Created</h2>
                <p className="mt-1 text-sm text-slate-600">
                  Account <strong className="font-mono text-slate-900">{createdAccount.loginId}</strong>{' '}
                  is ready for sign-in
                  {createdSiteName ? ` on ${createdSiteName}` : ''}. Only a salted password hash was
                  stored on the server.
                </p>
              </div>
            </div>

            {createdAccount.siteId && (
              <div className="pt-4 border-t border-slate-100 space-y-4">
                {targetSiteObj?.liveSyncAvailable ? (
                  createdAccount.portalSyncStatus === 'confirmed' ? (
                    <div className="p-3.5 text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-md">
                      <strong>Portal Account Confirmed</strong> on {targetSiteObj.displayName}{' '}
                      (Portal Client ID:{' '}
                      <span className="font-mono">{createdAccount.portalClientId}</span>). Ready to
                      fill case form and Save &amp; Sync.
                    </div>
                  ) : (
                    <div className="p-3.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-md space-y-2">
                      <p>
                        <strong>Portal Confirmation Pending / Failed:</strong>{' '}
                        {createdAccount.portalSyncError ||
                          'Client account was created in the Hub, but portal confirmation did not complete.'}
                      </p>
                      <button
                        type="button"
                        disabled={confirmBusy}
                        onClick={handleConfirmPortalAccount}
                        className="px-3 py-1.5 text-xs font-medium text-white bg-[#1E3A5F] rounded hover:bg-[#162C49] disabled:opacity-50"
                      >
                        {confirmBusy ? 'Confirming on Portal…' : 'Confirm Account on Portal'}
                      </button>
                    </div>
                  )
                ) : (
                  <div className="p-3.5 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-md">
                    <strong>Live sync unavailable</strong> for{' '}
                    {targetSiteObj?.displayName || 'this site'} (no approved write API configured).
                    Account saved in Hub only.
                  </div>
                )}

                {targetSiteObj && !targetSiteObj.activeFormVersion ? (
                  <div className="p-3.5 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md">
                    <strong>Form not configured</strong> for {targetSiteObj.displayName}. Configure
                    the site’s form first before creating cases for this client.
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center gap-3">
                  <Link
                    href={`/admin/visas/new?siteId=${encodeURIComponent(createdAccount.siteId)}&clientId=${encodeURIComponent(createdAccount.id)}`}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9] transition-colors whitespace-nowrap"
                  >
                    <span>Continue to this client’s case form</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>

                  <button
                    type="button"
                    onClick={() => {
                      setCreatedAccount(null);
                      setLoginId('');
                    }}
                    className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                  >
                    Create Another Client
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="bg-white border border-[#E7E4EE] rounded-[12px] p-8 shadow-[0_1px_2px_rgba(25,24,39,0.04)]">
            {error && (
              <div
                role="alert"
                className="mb-6 flex items-start gap-2.5 p-3.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-md"
              >
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Role Dropdown — User / Client Only */}
              <div>
                <label htmlFor="account-role" className="block text-sm font-medium text-slate-800 mb-1.5">
                  Role <span className="text-red-600">*</span>
                </label>
                <select
                  id="account-role"
                  value={role}
                  onChange={() => {}}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]"
                >
                  <option value="client">Client / User</option>
                </select>
              </div>

              {/* Site Selection for Client */}
              <div>
                <label htmlFor="account-site" className="block text-sm font-medium text-slate-800 mb-1.5">
                  Office Site <span className="text-red-600">*</span>
                </label>
                {activeSites.length === 0 ? (
                  <div className="p-3.5 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md">
                    No active office sites available yet.{' '}
                    <Link href="/admin/sites/new" className="underline font-medium">
                      Add a site first
                    </Link>
                    .
                  </div>
                ) : (
                  <select
                    id="account-site"
                    required
                    value={siteId}
                    onChange={(e) => {
                      setSiteId(e.target.value);
                      selectSite(e.target.value);
                    }}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]"
                  >
                    {activeSites.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.displayName} ({s.hostname})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Client ID / User ID */}
              <div>
                <label htmlFor="client-login-id" className="block text-sm font-medium text-slate-800 mb-1.5">
                  Client ID <span className="text-red-600">*</span>
                </label>
                <input
                  id="client-login-id"
                  type="text"
                  required
                  autoComplete="off"
                  value={loginId}
                  onChange={(e) => setLoginId(e.target.value)}
                  placeholder="e.g. CL-2026-104"
                  className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]"
                />
              </div>

              {/* Password & Confirm Password */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="account-password"
                      className="block text-sm font-medium text-slate-800"
                    >
                      Password <span className="text-red-600">*</span>
                    </label>
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900"
                      >
                        {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        <span>{showPassword ? 'Hide' : 'Show'}</span>
                      </button>
                      {password.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(password);
                            setCopiedPass(true);
                            setTimeout(() => setCopiedPass(false), 1800);
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5944DF] hover:text-[#4936C9]"
                        >
                          <Copy className="w-3 h-3" />
                          <span>{copiedPass ? 'Copied' : 'Copy'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    id="account-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="account-confirm-password"
                    className="block text-sm font-medium text-slate-800 mb-1.5"
                  >
                    Confirm Password <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="account-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter exact password"
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]"
                  />
                </div>
              </div>

              {targetSiteObj?.liveSyncAvailable && (
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md text-xs">
                  <label className="flex items-start gap-2 text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={confirmOnPortal}
                      onChange={(e) => setConfirmOnPortal(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300"
                    />
                    <span>
                      <strong>Confirm account creation on {targetSiteObj.displayName} portal</strong>{' '}
                      (sends creation request in-flight using server API credentials; plaintext
                      password is never stored or logged).
                    </span>
                  </label>
                </div>
              )}

              <div className="pt-2 flex items-center gap-3">
                <button
                  type="submit"
                  disabled={submitting || activeSites.length === 0}
                  className="px-5 py-2.5 text-sm font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9] disabled:opacity-50 transition-colors"
                >
                  {submitting ? 'Creating Account…' : 'Create Client Account'}
                </button>
                <Link
                  href="/admin/accounts"
                  className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                >
                  Cancel
                </Link>
              </div>
            </form>
          </div>
        )}
      </div>
    </AdminShell>
  );
}
