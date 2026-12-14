'use client';

import { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';

export default function RedirectAccountSidebarPage() {
  const params = useParams<{ accountId: string }>();
  const router = useRouter();
  const accountId = params?.accountId;

  useEffect(() => {
    if (accountId) {
      router.replace(`/admin/accounts?user=${encodeURIComponent(accountId)}`);
    } else {
      router.replace('/admin/accounts');
    }
  }, [accountId, router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F7F6FB] text-sm text-[#625E73]">
      Opening user info sidebar…
    </div>
  );
}
