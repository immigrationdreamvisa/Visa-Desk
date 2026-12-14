import { NextResponse } from 'next/server';
import { getStore, hasClaimedOwnerAccount, hasEnvOwnerCredentials } from '@/lib/server/store';

export async function GET() {
  getStore();
  const envConfigured = hasEnvOwnerCredentials();
  const ownerClaimed = hasClaimedOwnerAccount();
  const demoAdminEnabled =
    process.env.HUB_ENABLE_DEMO_ADMIN === 'true' ||
    (!envConfigured && process.env.NODE_ENV !== 'production');

  return NextResponse.json({
    needsOwnerSetup: !envConfigured && !ownerClaimed,
    envOwnerConfigured: envConfigured,
    demoAdminEnabled,
    clientLoginDisabled: true,
    activeSitesForClientLogin: [],
  });
}
