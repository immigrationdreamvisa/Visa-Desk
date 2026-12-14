'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function ClientCaseDetailDisabledPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/admin/login');
  }, [router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-600">
      Client login is disabled. Redirecting to Admin Sign In…
    </div>
  );
}
