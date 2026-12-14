'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Building2, LogOut, ShieldCheck } from 'lucide-react';
import { withPortalBasePath } from '@/lib/base-path';

interface PortalHeaderProps {
  portalTitle?: string;
  clientLoginId?: string | null;
}

export function PortalHeader({ portalTitle, clientLoginId }: PortalHeaderProps) {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  const handleLogout = async () => {
    setSigningOut(true);
    try {
      await fetch(withPortalBasePath('/api/portal/logout'), { method: 'POST' });
    } finally {
      router.replace('/login');
      router.refresh();
    }
  };

  return (
    <header className="bg-[#141926] text-white border-b border-slate-800">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#4F46E5] flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0">
            <div className="font-[var(--font-display)] text-sm sm:text-base font-bold tracking-tight truncate">
              {portalTitle || 'Meridian Visa Advisory — Client Portal'}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-300">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="truncate">
                Private Office Staging Portal &bull; Not an official government website
              </span>
            </div>
          </div>
        </div>

        {clientLoginId && (
          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:block text-right">
              <div className="text-[11px] text-slate-400">Signed in as</div>
              <div className="text-xs font-mono font-semibold text-white">{clientLoginId}</div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              disabled={signingOut}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-slate-100 disabled:opacity-50 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{signingOut ? 'Signing out…' : 'Sign Out'}</span>
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
