import { NextRequest, NextResponse } from 'next/server';
import {
  appendAuditLog,
  canStaffAccessSite,
  getAuthorizedAccountFromRequest,
  getStore,
} from '@/lib/server/store';
import { isSiteLiveSyncConfigured, syncCaseToPortal } from '@/lib/server/portal-sync';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ caseId: string }> }
) {
  const actor = getAuthorizedAccountFromRequest(req, 'admin');
  if (!actor || actor.role === 'client') {
    return NextResponse.json({ error: 'Unauthorized: Admin access required.' }, { status: 401 });
  }

  const { caseId } = await context.params;
  const store = getStore();
  const visaCase = store.cases.find((c) => c.id === caseId);
  if (!visaCase) {
    return NextResponse.json({ error: 'Case not found.' }, { status: 404 });
  }

  if (!canStaffAccessSite(actor, visaCase.siteId)) {
    return NextResponse.json({ error: 'Forbidden: Site access denied.' }, { status: 403 });
  }

  const site = store.sites.find((s) => s.id === visaCase.siteId);
  if (!site) {
    return NextResponse.json({ error: 'Site not found.' }, { status: 404 });
  }

  if (!isSiteLiveSyncConfigured(site)) {
    return NextResponse.json(
      { error: 'Live sync unavailable: no approved write API is configured for this site.' },
      { status: 400 }
    );
  }

  const clientAccount = store.accounts.find((a) => a.id === visaCase.clientAccountId);
  if (!clientAccount) {
    return NextResponse.json({ error: 'Client account for this case not found.' }, { status: 400 });
  }

  const syncResult = await syncCaseToPortal({
    site,
    visaCase,
    clientAccount,
  });

  const auditEntry = appendAuditLog({
    actor,
    siteId: site.id,
    action: syncResult.ok ? 'case_portal_synced' : 'case_portal_sync_failed',
    targetType: 'portal_sync',
    targetId: visaCase.id,
    summary: syncResult.ok
      ? `Synced case ${visaCase.officeReference} to ${site.displayName} portal (portalCaseId=${syncResult.portalCaseId || 'confirmed'}, idempotencyKey=${visaCase.syncIdempotencyKey}).`
      : `Sync attempt #${visaCase.syncAttempts} failed for ${visaCase.officeReference}: ${syncResult.error || 'Unknown error'}. Retryable without duplicates.`,
  });

  if (!syncResult.ok) {
    return NextResponse.json(
      {
        error: syncResult.error || 'Portal sync failed.',
        visaCase,
        syncResult,
        auditEntry,
      },
      { status: 502 }
    );
  }

  return NextResponse.json({
    visaCase,
    syncResult,
    auditEntry,
  });
}
