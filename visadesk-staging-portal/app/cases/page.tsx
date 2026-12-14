import { redirect } from 'next/navigation';
import { fetchServerCasesSnapshot, hasSessionCookie } from '@/lib/server/visadesk-client';
import { PortalHeader } from '@/components/PortalHeader';
import { CasesClientView } from '@/components/CasesClientView';

export const dynamic = 'force-dynamic';

export default async function ClientCasesPage() {
  const snapshot = await fetchServerCasesSnapshot();
  if (!snapshot.authenticated || !snapshot.user) {
    if (await hasSessionCookie()) {
      redirect('/api/portal/clear-session');
    }
    redirect('/login');
  }

  return (
    <div className="min-h-screen flex flex-col">
      <PortalHeader
        portalTitle={snapshot.site?.portalName || snapshot.site?.displayName}
        clientLoginId={snapshot.user.loginId}
      />
      <CasesClientView
        initialUser={snapshot.user}
        initialSite={snapshot.site}
        initialDisclaimer={snapshot.disclaimer}
        initialCases={snapshot.cases}
        initialError={snapshot.error}
      />
    </div>
  );
}
