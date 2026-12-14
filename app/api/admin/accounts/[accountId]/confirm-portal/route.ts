import { NextRequest, NextResponse } from 'next/server';
import {
  appendAuditLog,
  canStaffAccessSite,
  getAuthorizedAccountFromRequest,
  getStore,
  serializeAccount,
} from '@/lib/server/store';
import {
  isSiteLiveSyncConfigured,
  provisionPortalClientAccount,
} from '@/lib/server/portal-sync';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ accountId: string }> }
) {
  const actor = getAuthorizedAccountFromRequest(req, 'admin');
  if (!actor || actor.role === 'client') {
    return NextResponse.json({ error: 'Unauthorized: Admin access required.' }, { status: 401 });
  }

  const { accountId } = await context.params;
  const store = getStore();
  const target = store.accounts.find(
    (a) => a.id === accountId && a.role === 'client' && a.active
  );
  if (!target || !target.siteId) {
    return NextResponse.json({ error: 'Client account not found.' }, { status: 404 });
  }

  if (!canStaffAccessSite(actor, target.siteId)) {
    return NextResponse.json({ error: 'Forbidden: Site access denied.' }, { status: 403 });
  }

  const site = store.sites.find((s) => s.id === target.siteId);
  if (!site) {
    return NextResponse.json({ error: 'Site not found.' }, { status: 404 });
  }

  if (!isSiteLiveSyncConfigured(site)) {
    return NextResponse.json(
      { error: 'Live sync unavailable: no approved write API configured for this site.' },
      { status: 400 }
    );
  }

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const optionalPasswordInFlight =
    typeof body.password === 'string' && body.password.length >= 6 ? body.password : undefined;

  const result = await provisionPortalClientAccount({
    site,
    account: target,
    passwordInFlight: optionalPasswordInFlight,
  });

  const auditEntry = appendAuditLog({
    actor,
    siteId: site.id,
    action: result.ok ? 'client_portal_confirmed' : 'client_portal_confirmation_failed',
    targetType: 'portal_sync',
    targetId: target.id,
    summary: result.ok
      ? `Confirmed client "${target.loginId}" on ${site.displayName} portal (portalClientId=${result.portalClientId || 'confirmed'}).`
      : `Portal confirmation failed for "${target.loginId}" on ${site.displayName}: ${result.error || 'Unknown error'}.`,
  });

  if (!result.ok) {
    return NextResponse.json(
      {
        error: result.error || 'Portal confirmation failed.',
        account: serializeAccount(target),
        auditEntry,
      },
      { status: 502 }
    );
  }

  return NextResponse.json({
    account: serializeAccount(target),
    portalProvisionResult: result,
    auditEntry,
  });
}
