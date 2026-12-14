'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, Eye, EyeOff, Info, KeyRound, Lock } from 'lucide-react';
import { withPortalBasePath } from '@/lib/base-path';

interface LoginClientFormProps {
  isConfigured: boolean;
  missingVars: string[];
  sites: Array<{ siteId: string; label: string }>;
  clearStaleCookie?: boolean;
}

export function LoginClientForm({
  isConfigured,
  missingVars,
  sites,
  clearStaleCookie = false,
}: LoginClientFormProps) {
  const router = useRouter();
  const [selectedSiteId, setSelectedSiteId] = useState(sites[0]?.siteId || '');
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (clearStaleCookie) {
      void fetch(withPortalBasePath('/api/portal/logout'), { method: 'POST' });
    }
  }, [clearStaleCookie]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(withPortalBasePath('/api/portal/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          loginId: loginId.trim(),
          password,
          siteId: selectedSiteId || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Sign-in failed. Check your Client ID and password.');
        return;
      }
      router.replace('/cases');
      router.refresh();
    } catch {
      setError('Network error connecting to the staging portal server.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-sm p-6 sm:p-8 space-y-6">
      <div className="space-y-1.5">
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
          Office Client Portal (Staging)
        </span>
        <h1 className="font-[var(--font-display)] text-2xl font-extrabold text-slate-900">
          Client Sign In
        </h1>
        <p className="text-xs text-slate-600 leading-relaxed">
          Sign in with the Client ID and password created for you by your office advisor to view
          your published office case summary.
        </p>
      </div>

      {!isConfigured && (
        <div
          role="status"
          className="p-3.5 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg space-y-1"
        >
          <div className="font-semibold flex items-center gap-1.5">
            <Info className="w-4 h-4 shrink-0 text-amber-700" />
            <span>Staging Server Connection Not Configured</span>
          </div>
          <p className="leading-relaxed">
            Set <code className="font-mono">{missingVars.join(', ')}</code> in{' '}
            <code className="font-mono">visadesk-staging-portal/.env.local</code> after authorizing
            this portal in VisaDesk &rarr; Portal API &amp; Sync.
          </p>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg"
        >
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {sites.length > 1 && (
          <div>
            <label htmlFor="portalSiteSelect" className="block text-xs font-medium text-slate-800 mb-1">
              Office Site
            </label>
            <select
              id="portalSiteSelect"
              value={selectedSiteId}
              onChange={(e) => setSelectedSiteId(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-600"
            >
              {sites.map((s) => (
                <option key={s.siteId} value={s.siteId}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label htmlFor="clientLoginId" className="block text-xs font-medium text-slate-800 mb-1">
            Client ID
          </label>
          <input
            id="clientLoginId"
            type="text"
            required
            autoComplete="username"
            value={loginId}
            onChange={(e) => setLoginId(e.target.value)}
            placeholder="e.g. dummy.client1"
            className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-600"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label htmlFor="clientPassword" className="block text-xs font-medium text-slate-800">
              Password
            </label>
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900"
            >
              {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>{showPassword ? 'Hide' : 'Show'}</span>
            </button>
          </div>
          <input
            id="clientPassword"
            type={showPassword ? 'text' : 'password'}
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter your portal password"
            className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-600"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full h-10 inline-flex items-center justify-center gap-2 text-sm font-semibold text-white bg-[#4F46E5] hover:bg-[#4338CA] rounded-lg disabled:opacity-50 transition-colors"
        >
          <KeyRound className="w-4 h-4" />
          <span>{loading ? 'Verifying with VisaDesk…' : 'Sign In to My Cases'}</span>
        </button>
      </form>

      <div className="pt-4 border-t border-slate-200 flex items-start gap-2 text-[11px] text-slate-500 leading-relaxed">
        <Lock className="w-3.5 h-3.5 mt-0.5 shrink-0" />
        <span>
          Client portal sessions use VisaDesk as the single source of truth. Admin and staff accounts
          cannot sign in on this page.
        </span>
      </div>
    </div>
  );
}
