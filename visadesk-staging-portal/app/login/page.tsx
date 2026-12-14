import { redirect } from 'next/navigation';
import {
  getPortalServerConfig,
  getPublicSiteOptions,
  getValidServerSession,
  hasSessionCookie,
} from '@/lib/server/visadesk-client';
import { PortalHeader } from '@/components/PortalHeader';
import { LoginClientForm } from '@/components/LoginClientForm';

export const dynamic = 'force-dynamic';

export default async function ClientLoginPage() {
  const session = await getValidServerSession();
  if (session) {
    redirect('/cases');
  }

  const clearStaleCookie = await hasSessionCookie();
  const cfg = getPortalServerConfig();
  const sites = getPublicSiteOptions();

  return (
    <div className="min-h-screen flex flex-col">
      <PortalHeader />
      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <LoginClientForm
          isConfigured={cfg.configured}
          missingVars={cfg.missingVars}
          sites={sites}
          clearStaleCookie={clearStaleCookie}
        />
      </main>
    </div>
  );
}
