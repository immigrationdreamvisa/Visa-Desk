import { NextRequest, NextResponse } from 'next/server';
import {
  appendAuditLog,
  canStaffAccessSite,
  getAuthorizedAccountFromRequest,
  getStore,
  hashPassword,
  invalidateAllSessionsForAccount,
  persistStore,
  serializeAccount,
} from '@/lib/server/store';
import {
  isSiteLiveSyncConfigured,
  syncPortalClientPasswordReset,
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
  const target = store.accounts.find((a) => a.id === accountId);
  if (!target) {
    return NextResponse.json({ error: 'Account not found.' }, { status: 404 });
  }

  // Enforce RBAC for password resets
  if (target.role === 'owner_admin' && actor.id !== target.id) {
    return NextResponse.json({ error: 'Forbidden: Cannot reset the Owner Admin password.' }, { status: 403 });
  }
  if (target.role === 'employee_admin' && actor.role !== 'owner_admin') {
    return NextResponse.json(
      { error: 'Forbidden: Only the Owner Admin can reset employee passwords.' },
      { status: 403 }
    );
  }
  if (target.role === 'client') {
    if (!target.siteId || !canStaffAccessSite(actor, target.siteId)) {
      return NextResponse.json(
        { error: 'Forbidden: You do not have access to this client’s site.' },
        { status: 403 }
      );
    }
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const newPassword = String(body.newPassword || '');
  const confirmPassword = String(body.confirmPassword || '');

  if (newPassword.length < 6 || newPassword.length > 128) {
    return NextResponse.json(
      { error: 'New password must be between 6 and 128 characters.' },
      { status: 400 }
    );
  }
  if (newPassword !== confirmPassword) {
    return NextResponse.json(
      { error: 'New Password and Confirm Password do not match.' },
      { status: 400 }
    );
  }

  const { hash, salt } = hashPassword(newPassword);
  target.passwordHash = hash;
  target.passwordSalt = salt;
  target.tokenVersion += 1;
  target.updatedAt = new Date().toISOString();

  // Immediately revoke all active sessions for this account
  invalidateAllSessionsForAccount(target.id);
  persistStore();

  const auditEntry = appendAuditLog({
    actor,
    siteId: target.siteId,
    action: 'account_password_reset',
    targetType: 'account',
    targetId: target.id,
    summary: `Reset password for ${target.role} "${target.loginId}" and invalidated all active sessions (password omitted).`,
  });

  let portalPasswordSyncResult: { ok: boolean; unavailable?: boolean; error?: string } | null = null;
  if (target.role === 'client' && target.siteId) {
    const site = store.sites.find((s) => s.id === target.siteId);
    if (site && isSiteLiveSyncConfigured(site)) {
      portalPasswordSyncResult = await syncPortalClientPasswordReset({
        site,
        account: target,
        newPasswordInFlight: newPassword,
      });
      appendAuditLog({
        actor,
        siteId: site.id,
        action: portalPasswordSyncResult.ok
          ? 'client_portal_password_synced'
          : 'client_portal_password_sync_failed',
        targetType: 'portal_sync',
        targetId: target.id,
        summary: portalPasswordSyncResult.ok
          ? `Synced password reset for client "${target.loginId}" to ${site.displayName} portal (password omitted).`
          : `Portal password reset sync failed for "${target.loginId}": ${portalPasswordSyncResult.error || 'Unknown error'} (password omitted).`,
      });
    }
  }

  return NextResponse.json({
    account: serializeAccount(target),
    portalPasswordSyncResult,
    auditEntry,
  });
}
