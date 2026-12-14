'use client';

import Link from 'next/link';
import { ShieldCheck, ArrowRight, Building2, Lock, FileCheck2, LogOut } from 'lucide-react';
import { useHub } from '@/components/HubProvider';
import { VisaDeskLogo } from '@/components/VisaDeskLogo';

export default function HomePage() {
  const { user, token, logout } = useHub();

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F6FB] text-[#191827]">
      <header className="h-16 bg-white border-b border-[#E7E4EE] px-6 flex items-center justify-between gap-8">
        <Link href="/" className="inline-flex items-center shrink-0">
          <VisaDeskLogo variant="light" />
        </Link>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#625E73]">
          <Link href="/admin/login" className="hover:text-[#191827] transition-colors whitespace-nowrap">
            Admin Hub
          </Link>
          <a href="#operating-principles" className="hover:text-[#191827] transition-colors whitespace-nowrap">
            Operating Model
          </a>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          {token && user && user.role !== 'client' ? (
            <>
              <Link
                href="/admin"
                className="px-4 py-2 text-xs font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9] transition-colors whitespace-nowrap shrink-0"
              >
                Open Workspace
              </Link>
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#191827] bg-white border border-[#E7E4EE] rounded-[10px] hover:bg-[#F7F6FB] whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Logout</span>
              </button>
            </>
          ) : (
            <Link
              href="/admin/login"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9] transition-colors whitespace-nowrap shrink-0"
            >
              Admin Sign In
            </Link>
          )}
        </div>
      </header>

      <main className="flex-1 px-6 py-14">
        <div className="max-w-5xl mx-auto">
          <div className="max-w-3xl">
            <span className="inline-flex items-center px-2.5 py-0.5 text-xs font-semibold bg-[#EEEAFE] text-[#4936C9] rounded-full">
              Internal Office Operations · Multi-Site Case Workspace
            </span>
            <h1 className="mt-4 font-[var(--font-display)] text-[28px] lg:text-[36px] font-extrabold tracking-[-0.02em] text-[#191827] leading-[1.15]">
              Manage client accounts and internal visa case records across office sites.
            </h1>
            <p className="mt-4 text-base text-[#625E73] leading-relaxed max-w-2xl">
              Register office site profiles without modifying external websites, manage each
              site’s versioned case form, and track approvals cleanly in one hub.
            </p>
          </div>

          <div className="mt-10 max-w-2xl">
            <div className="bg-white border border-[#E7E4EE] rounded-[14px] p-8 flex flex-col justify-between shadow-[0_1px_2px_rgba(25,24,39,0.04)]">
              <div>
                <div className="w-10 h-10 rounded-[10px] bg-[#EEEAFE] flex items-center justify-center text-[#5944DF]">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <h2 className="mt-5 text-xl font-bold text-[#191827]">Admin &amp; Staff Hub</h2>
                <p className="mt-2 text-sm text-[#625E73] leading-relaxed">
                  Authorized administrators sign in once to switch between sites, manage client
                  accounts, configure site forms, and review or approve visa records.
                </p>
                <div className="mt-5 pt-5 border-t border-[#E7E4EE] text-xs text-[#625E73] space-y-1.5">
                  <p>Role-based access for Owner Admins and site-assigned Employees</p>
                  <p>Full audit trail of account, form, review, and approval activity</p>
                </div>
              </div>
              <div className="mt-7">
                <Link
                  href="/admin/login"
                  className="inline-flex items-center justify-center gap-2 w-full sm:w-auto px-5 py-2.5 text-sm font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9] transition-colors whitespace-nowrap"
                >
                  <span>Continue to Admin Login</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>
          </div>

          <section
            id="operating-principles"
            className="mt-14 pt-10 border-t border-[#E7E4EE] grid grid-cols-1 md:grid-cols-3 gap-8"
          >
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-[#191827]">
                <Building2 className="w-4 h-4 text-[#5944DF]" />
                <span>Original Sites Untouched</span>
              </div>
              <p className="mt-2 text-sm text-[#625E73] leading-relaxed">
                Saved HTTPS links create disconnected internal profiles only. External sites remain
                untouched.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-[#191827]">
                <FileCheck2 className="w-4 h-4 text-[#5944DF]" />
                <span>Site-Specific Forms</span>
              </div>
              <p className="mt-2 text-sm text-[#625E73] leading-relaxed">
                Each site defines its own versioned fields, required rules, and conditional steps.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-[#191827]">
                <Lock className="w-4 h-4 text-[#5944DF]" />
                <span>Per-Request Isolation</span>
              </div>
              <p className="mt-2 text-sm text-[#625E73] leading-relaxed">
                Passwords are stored exclusively as salted server hashes and admin resets invalidate
                old sessions immediately.
              </p>
            </div>
          </section>
        </div>
      </main>

      <footer className="bg-white border-t border-[#E7E4EE] px-6 py-5">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-4 text-xs text-[#625E73]">
          <span>VisaDesk · Internal Office Management Workspace</span>
          <span>Obsidian &amp; Iris Design System</span>
        </div>
      </footer>
    </div>
  );
}
