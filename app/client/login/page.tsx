'use client';

import Link from 'next/link';
import { ShieldAlert, ArrowRight } from 'lucide-react';
import { VisaDeskLogo } from '@/components/VisaDeskLogo';

export default function ClientLoginDisabledPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#F7F6FB] text-[#191827]">
      <header className="h-16 bg-white border-b border-[#E7E4EE] px-6 flex items-center justify-between gap-8">
        <Link href="/" className="inline-flex items-center shrink-0">
          <VisaDeskLogo variant="light" />
        </Link>
        <Link
          href="/admin/login"
          className="text-sm font-semibold text-[#5944DF] hover:text-[#4936C9] whitespace-nowrap"
        >
          Admin Sign In
        </Link>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-md bg-white border border-[#E7E4EE] rounded-[14px] p-8 space-y-5 shadow-[0_1px_2px_rgba(25,24,39,0.04)]">
          <div className="w-10 h-10 rounded-[10px] bg-amber-50 flex items-center justify-center text-amber-700">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-[var(--font-display)] text-2xl font-extrabold text-[#191827]">
              Client Login Disabled
            </h1>
            <p className="mt-2 text-sm text-[#625E73] leading-relaxed">
              User / client sign-in is disabled on VisaDesk. Only authorized office administrators
              can sign in to this workspace.
            </p>
          </div>
          <Link
            href="/admin/login"
            className="inline-flex items-center justify-center gap-2 w-full h-10 px-4 text-sm font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9] transition-colors"
          >
            <span>Go to Admin Sign In</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </main>
    </div>
  );
}
