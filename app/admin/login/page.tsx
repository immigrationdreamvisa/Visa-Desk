'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Lock, ArrowLeft, AlertCircle } from 'lucide-react';
import { useHub } from '@/components/HubProvider';
import { VisaDeskLogo } from '@/components/VisaDeskLogo';
import type { SessionUser } from '@/lib/types';

export default function AdminLoginPage() {
  const router = useRouter();
  const { token, user, setSession, logout } = useHub();

  const [needsOwnerSetup, setNeedsOwnerSetup] = useState(false);
  const [demoAdminEnabled, setDemoAdminEnabled] = useState(false);
  const [statusLoading, setStatusLoading] = useState(true);

  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (token && user && user.role !== 'client') {
      router.replace('/admin');
    } else if (token && user?.role === 'client') {
      void logout();
    }
  }, [token, user, router, logout]);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/auth/status')
      .then((res) => res.json())
      .then((data: { needsOwnerSetup?: boolean; demoAdminEnabled?: boolean }) => {
        if (!cancelled) {
          setNeedsOwnerSetup(Boolean(data.needsOwnerSetup));
          setDemoAdminEnabled(Boolean(data.demoAdminEnabled));
          setStatusLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setStatusLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSetupOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password !== confirmPassword) {
      setError('Password and Confirm Password must match.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/setup-owner', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loginId, password, confirmPassword }),
      });
      const data = (await res.json()) as {
        token?: string;
        user?: SessionUser;
        error?: string;
      };
      if (!res.ok || !data.token || !data.user) {
        setError(data.error || 'Could not initialize Owner Admin account.');
        return;
      }
      setSession(data.token, data.user, null);
    } catch {
      setError('Network error while initializing Owner Admin.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/admin-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loginId, password }),
      });
      const data = (await res.json()) as {
        token?: string;
        user?: SessionUser;
        error?: string;
      };
      if (!res.ok || !data.token || !data.user) {
        setError(data.error || 'Invalid admin credentials.');
        return;
      }
      setSession(data.token, data.user, null);
    } catch {
      setError('Network error during admin sign-in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoAdminLogin = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/demo-admin-login', {
        method: 'POST',
      });
      const data = (await res.json()) as {
        token?: string;
        user?: SessionUser;
        error?: string;
      };
      if (!res.ok || !data.token || !data.user) {
        setError(data.error || 'Demo admin login failed.');
        return;
      }
      setSession(data.token, data.user, null);
    } catch {
      setError('Network error during demo admin sign-in.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F6FB] text-[#191827]">
      <header className="h-16 bg-white border-b border-[#E7E4EE] px-6 flex items-center justify-between gap-8">
        <Link href="/" className="inline-flex items-center shrink-0">
          <VisaDeskLogo variant="light" />
        </Link>
        <span className="text-xs font-medium text-[#625E73] whitespace-nowrap">
          Admin Access Only
        </span>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-md bg-white border border-[#E7E4EE] rounded-[14px] p-8 shadow-[0_1px_3px_rgba(25,24,39,0.05)]">
          <div className="mb-5">
            <VisaDeskLogo variant="light" className="h-7" />
          </div>

          <span className="inline-flex items-center px-2.5 py-0.5 text-[11px] font-semibold bg-[#EEEAFE] text-[#4936C9] rounded-full">
            Admin &amp; Staff Workspace
          </span>

          <h1 className="mt-3 font-[var(--font-display)] text-[28px] font-extrabold tracking-tight text-[#191827] leading-tight">
            {needsOwnerSetup ? 'Set Up Owner Admin' : 'Admin Sign In'}
          </h1>
          <p className="mt-1.5 text-sm text-[#625E73] leading-relaxed">
            {needsOwnerSetup
              ? 'First-run setup: choose your Owner Admin ID and password to initialize VisaDesk.'
              : 'Sign in once to manage authorized office sites, client accounts, and visa records.'}
          </p>

          {error && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 p-3.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-[10px]"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {statusLoading ? (
            <div className="mt-6 py-8 text-center text-sm text-[#625E73]">
              Checking workspace status…
            </div>
          ) : needsOwnerSetup ? (
            <form onSubmit={handleSetupOwner} className="mt-6 space-y-4">
              <div>
                <label htmlFor="owner-id" className="block text-sm font-medium text-[#191827] mb-1.5">
                  Owner Admin ID
                </label>
                <input
                  id="owner-id"
                  type="text"
                  required
                  autoComplete="username"
                  value={loginId}
                  onChange={(e) => setLoginId(e.target.value)}
                  placeholder="e.g. hub-owner"
                  className="w-full h-10 px-3 text-sm bg-white border border-[#E7E4EE] rounded-[10px] text-[#191827]"
                />
              </div>

              <div>
                <label
                  htmlFor="owner-password"
                  className="block text-sm font-medium text-[#191827] mb-1.5"
                >
                  Password (minimum 8 characters)
                </label>
                <input
                  id="owner-password"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Choose a strong admin password"
                  className="w-full h-10 px-3 text-sm bg-white border border-[#E7E4EE] rounded-[10px] text-[#191827]"
                />
              </div>

              <div>
                <label
                  htmlFor="owner-confirm-password"
                  className="block text-sm font-medium text-[#191827] mb-1.5"
                >
                  Confirm Password
                </label>
                <input
                  id="owner-confirm-password"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full h-10 px-3 text-sm bg-white border border-[#E7E4EE] rounded-[10px] text-[#191827]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-10 px-4 text-sm font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9] disabled:opacity-60 transition-colors"
              >
                {submitting ? 'Initializing Owner Admin…' : 'Create Owner Admin & Sign In'}
              </button>
            </form>
          ) : (
            <form onSubmit={handlePasswordLogin} className="mt-6 space-y-4">
              <div>
                <label htmlFor="admin-id" className="block text-sm font-medium text-[#191827] mb-1.5">
                  Admin or Employee ID
                </label>
                <input
                  id="admin-id"
                  type="text"
                  required
                  autoComplete="username"
                  value={loginId}
                  onChange={(e) => setLoginId(e.target.value)}
                  placeholder="Enter your admin ID"
                  className="w-full h-10 px-3 text-sm bg-white border border-[#E7E4EE] rounded-[10px] text-[#191827]"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-password"
                  className="block text-sm font-medium text-[#191827] mb-1.5"
                >
                  Password
                </label>
                <input
                  id="admin-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full h-10 px-3 text-sm bg-white border border-[#E7E4EE] rounded-[10px] text-[#191827]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-10 px-4 text-sm font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9] disabled:opacity-60 transition-colors"
              >
                {submitting ? 'Signing In…' : 'Sign In to VisaDesk'}
              </button>
            </form>
          )}

          {!statusLoading && demoAdminEnabled && (
            <div className="mt-5 pt-5 border-t border-[#E7E4EE] space-y-2.5">
              <p className="text-xs font-medium text-[#625E73]">Demo Access (Local Workspace)</p>
              <button
                type="button"
                disabled={submitting}
                onClick={handleDemoAdminLogin}
                className="w-full h-10 px-4 text-sm font-semibold text-[#5944DF] bg-[#EEEAFE] border border-[#DDD5FE] rounded-[10px] hover:bg-[#E4DEFE] disabled:opacity-60 transition-colors"
              >
                {submitting ? 'Signing In…' : 'Demo Admin Sign In'}
              </button>
            </div>
          )}

          <div className="mt-6 pt-5 border-t border-[#E7E4EE]">
            <p className="text-xs text-[#625E73] flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 shrink-0 text-[#5944DF]" />
              <span>Passwords are stored only as salted server hashes and never logged.</span>
            </p>
          </div>

          <div className="mt-5 pt-4 border-t border-[#E7E4EE] flex items-center justify-between text-xs">
            <Link
              href="/"
              className="inline-flex items-center gap-1 text-[#625E73] hover:text-[#191827]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Home</span>
            </Link>
            <span className="text-[#8E89A3]">VisaDesk Admin Hub</span>
          </div>
        </div>
      </main>
    </div>
  );
}
