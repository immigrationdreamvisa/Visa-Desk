'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export function ClientShell({ children }: { children?: React.ReactNode }) {
  const router = useRouter();
  useEffect(() => {
    router.replace('/admin/login');
  }, [router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-600">
      {children ? 'Client login is disabled. Redirecting…' : 'Redirecting…'}
    </div>
  );
}
