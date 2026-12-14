import { NextRequest, NextResponse } from 'next/server';
import {
  appendAuditLog,
  canStaffAccessSite,
  getAuthorizedAccountFromRequest,
  getStore,
  invalidateAllSessionsForAccount,
  persistStore,
  serializeAccount,
} from '@/lib/server/store';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ accountId: string }> }
) {
  const actor = getAuthorizedAccountFromRequest(req, 'admin');
  if (!actor || actor.role === 'client') {
    return NextResponse.json({ error: 'Unauthorized: Admin access required.' }, { status: 401 });
  }

  const { accountId } = await context.params;
  const store = getStore();
  const account = store.accounts.find((a) => a.id === accountId);
  if (!account) {
    return NextResponse.json({ error: 'User account not found.' }, { status: 404 });
  }

  if (account.role === 'client') {
    if (!account.siteId || !canStaffAccessSite(actor, account.siteId)) {
      return NextResponse.json({ error: 'Forbidden: Site access denied.' }, { status: 403 });
    }
  } else if (actor.role !== 'owner_admin') {
    return NextResponse.json({ error: 'Forbidden: Owner Admin access required.' }, { status: 403 });
  }

  const site = account.siteId
    ? store.sites.find((s) => s.id === account.siteId) || null
    : null;
  const cases = store.cases
    .filter((c) => c.clientAccountId === account.id)
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  const formVersions = account.siteId
    ? store.formVersions.filter((f) => f.siteId === account.siteId)
    : [];

  return NextResponse.json({
    account: serializeAccount(account),
    site,
    cases,
    formVersions,
  });
}

export async function PATCH(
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
    return NextResponse.json({ error: 'User account not found.' }, { status: 404 });
  }

  if (target.role !== 'client') {
    return NextResponse.json(
      { error: 'Admin and Staff accounts cannot be edited from this endpoint.' },
      { status: 403 }
    );
  }
  if (!target.siteId || !canStaffAccessSite(actor, target.siteId)) {
    return NextResponse.json({ error: 'Forbidden: Site access denied.' }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const now = new Date().toISOString();
  const changes: string[] = [];

  if (body.loginId !== undefined) {
    const nextLoginId = String(body.loginId || '').trim();
    if (nextLoginId.length < 3 || nextLoginId.length > 64 || !/^[a-zA-Z0-9._@-]+$/.test(nextLoginId)) {
      return NextResponse.json(
        {
          error:
            'Client / User ID must be 3-64 characters using letters, numbers, dots, underscores, hyphens, or @.',
        },
        { status: 400 }
      );
    }

    const dup = store.accounts.find(
      (a) =>
        a.id !== target.id &&
        a.role === 'client' &&
        a.siteId === target.siteId &&
        a.loginId.toLowerCase() === nextLoginId.toLowerCase()
    );
    if (dup) {
      return NextResponse.json(
        { error: `Client ID "${nextLoginId}" already exists on this site.` },
        { status: 409 }
      );
    }

    if (nextLoginId !== target.loginId) {
      changes.push(`Client ID changed from "${target.loginId}" to "${nextLoginId}"`);
      target.loginId = nextLoginId;
      for (const c of store.cases) {
        if (c.clientAccountId === target.id) {
          c.clientLoginId = nextLoginId;
        }
      }
    }
  }

  if (typeof body.active === 'boolean' && body.active !== target.active) {
    target.active = body.active;
    changes.push(body.active ? 'Account activated' : 'Account disabled');
    if (!body.active) {
      target.tokenVersion += 1;
      invalidateAllSessionsForAccount(target.id);
    }
  }

  target.updatedAt = now;
  persistStore();

  const auditEntry = appendAuditLog({
    actor,
    siteId: target.siteId,
    action: 'client_account_updated',
    targetType: 'account',
    targetId: target.id,
    summary:
      changes.length > 0
        ? `Updated client "${target.loginId}": ${changes.join('; ')}.`
        : `Saved client "${target.loginId}" details.`,
  });

  return NextResponse.json({
    account: serializeAccount(target),
    auditEntry,
  });
}

export async function DELETE(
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
    return NextResponse.json({ error: 'User account not found.' }, { status: 404 });
  }

  if (target.role !== 'client') {
    return NextResponse.json(
      { error: 'Admin and Staff accounts cannot be deleted here.' },
      { status: 403 }
    );
  }
  if (!target.siteId || !canStaffAccessSite(actor, target.siteId)) {
    return NextResponse.json({ error: 'Forbidden: Site access denied.' }, { status: 403 });
  }

  const deletedLoginId = target.loginId;
  const deletedSiteId = target.siteId;

  invalidateAllSessionsForAccount(target.id);
  const removedCasesCount = store.cases.filter((c) => c.clientAccountId === target.id).length;
  store.cases = store.cases.filter((c) => c.clientAccountId !== target.id);
  store.accounts = store.accounts.filter((a) => a.id !== target.id);
  if (store.cases.length === 0) {
    store.caseCounter = 0;
  }
  persistStore();

  const auditEntry = appendAuditLog({
    actor,
    siteId: deletedSiteId,
    action: 'client_account_deleted',
    targetType: 'account',
    targetId: accountId,
    summary: `Deleted client account "${deletedLoginId}" and ${removedCasesCount} associated visa case(s).`,
  });

  return NextResponse.json({
    ok: true,
    deletedAccountId: accountId,
    removedCasesCount,
    auditEntry,
  });
}
