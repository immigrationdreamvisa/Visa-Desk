import { NextRequest, NextResponse } from 'next/server';
import {
  appendAuditLog,
  canStaffAccessSite,
  generateId,
  generateUserUid,
  getAuthorizedAccountFromRequest,
  getStore,
  hashPassword,
  persistStore,
  serializeAccount,
  type StoredAccount,
} from '@/lib/server/store';
import { isSiteLiveSyncConfigured, provisionPortalClientAccount } from '@/lib/server/portal-sync';

export async function GET(req: NextRequest) {
  const account = getAuthorizedAccountFromRequest(req, 'admin');
  if (!account || account.role === 'client') {
    return NextResponse.json({ error: 'Unauthorized: Admin access required.' }, { status: 401 });
  }

  const siteIdFilter = req.nextUrl.searchParams.get('siteId');
  const roleFilter = req.nextUrl.searchParams.get('role');
  const store = getStore();

  if (siteIdFilter && !canStaffAccessSite(account, siteIdFilter)) {
    return NextResponse.json({ error: 'Forbidden: Site access denied.' }, { status: 403 });
  }

  let accounts = store.accounts.filter((a) => a.active);

  if (account.role === 'employee_admin') {
    // Employees only see client accounts for their assigned sites
    accounts = accounts.filter(
      (a) => a.role === 'client' && a.siteId !== null && account.assignedSiteIds.includes(a.siteId)
    );
  }

  if (siteIdFilter) {
    accounts = accounts.filter((a) => {
      if (a.role === 'client') return a.siteId === siteIdFilter;
      if (a.role === 'employee_admin') return a.assignedSiteIds.includes(siteIdFilter);
      return false;
    });
  }

  if (roleFilter === 'staff') {
    accounts = accounts.filter(
      (a) => a.role === 'owner_admin' || a.role === 'employee_admin'
    );
  } else if (
    roleFilter === 'client' ||
    roleFilter === 'employee_admin' ||
    roleFilter === 'owner_admin'
  ) {
    accounts = accounts.filter((a) => a.role === roleFilter);
  }

  return NextResponse.json({
    accounts: accounts.map(serializeAccount),
  });
}

export async function POST(req: NextRequest) {
  const actor = getAuthorizedAccountFromRequest(req, 'admin');
  if (!actor || actor.role === 'client') {
    return NextResponse.json({ error: 'Unauthorized: Admin access required.' }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const loginId = String(body.loginId || '').trim();
  const password = String(body.password || '');
  const confirmPassword = String(body.confirmPassword || '');
  const roleInput = String(body.role || 'client');
  const siteId = body.siteId ? String(body.siteId).trim() : null;
  const assignedSiteIdsRaw = Array.isArray(body.assignedSiteIds)
    ? (body.assignedSiteIds as string[]).map((s) => String(s).trim()).filter(Boolean)
    : [];

  if (roleInput !== 'client' && roleInput !== 'employee_admin' && roleInput !== 'owner_admin') {
    return NextResponse.json(
      { error: 'Role must be Client / User, Full Admin, or Staff Admin.' },
      { status: 400 }
    );
  }

  if (
    (roleInput === 'employee_admin' || roleInput === 'owner_admin') &&
    actor.role !== 'owner_admin'
  ) {
    return NextResponse.json(
      { error: 'Forbidden: Only a Full Admin can create Admin or Staff accounts.' },
      { status: 403 }
    );
  }

  if (loginId.length < 3 || loginId.length > 64 || !/^[a-zA-Z0-9._@-]+$/.test(loginId)) {
    return NextResponse.json(
      { error: 'Client / User ID must be 3-64 characters using letters, numbers, dots, underscores, hyphens, or @.' },
      { status: 400 }
    );
  }

  if (password.length < 6 || password.length > 128) {
    return NextResponse.json(
      { error: 'Password must be between 6 and 128 characters.' },
      { status: 400 }
    );
  }

  if (password !== confirmPassword) {
    return NextResponse.json({ error: 'Password and Confirm Password must match.' }, { status: 400 });
  }

  const store = getStore();

  if (roleInput === 'client') {
    if (!siteId) {
      return NextResponse.json(
        { error: 'Please select an office site before creating a client account.' },
        { status: 400 }
      );
    }
    if (!canStaffAccessSite(actor, siteId)) {
      return NextResponse.json(
        { error: 'Forbidden: You are not assigned to this site.' },
        { status: 403 }
      );
    }
    const site = store.sites.find((s) => s.id === siteId);
    if (!site) {
      return NextResponse.json({ error: 'Selected site does not exist.' }, { status: 404 });
    }
    if (site.status === 'archived') {
      return NextResponse.json(
        { error: 'Restore this archived site before creating new client accounts on it.' },
        { status: 400 }
      );
    }
    const dupClient = store.accounts.find(
      (a) =>
        a.role === 'client' &&
        a.siteId === siteId &&
        a.loginId.toLowerCase() === loginId.toLowerCase()
    );
    if (dupClient) {
      return NextResponse.json(
        { error: `Client ID "${loginId}" already exists on ${site.displayName}.` },
        { status: 409 }
      );
    }
  } else {
    // Employee / Admin account
    const dupStaff = store.accounts.find(
      (a) =>
        (a.role === 'owner_admin' || a.role === 'employee_admin') &&
        a.loginId.toLowerCase() === loginId.toLowerCase()
    );
    if (dupStaff) {
      return NextResponse.json(
        { error: `An admin or employee account with ID "${loginId}" already exists.` },
        { status: 409 }
      );
    }
  }

  const validSiteIdSet = new Set(store.sites.map((s) => s.id));
  const cleanAssignedSiteIds =
    roleInput === 'employee_admin'
      ? Array.from(new Set(assignedSiteIdsRaw.filter((id) => validSiteIdSet.has(id))))
      : [];

  const targetSite =
    roleInput === 'client' && siteId ? store.sites.find((s) => s.id === siteId) || null : null;
  const siteLiveSyncReady = Boolean(targetSite && isSiteLiveSyncConfigured(targetSite));
  const confirmOnPortal = body.confirmOnPortal !== false;

  const { hash, salt } = hashPassword(password);
  const now = new Date().toISOString();
  const newAccount: StoredAccount = {
    id: generateId('acc'),
    userUid: generateUserUid(),
    loginId,
    role: roleInput,
    siteId: roleInput === 'client' ? siteId : null,
    assignedSiteIds: cleanAssignedSiteIds,
    passwordHash: hash,
    passwordSalt: salt,
    tokenVersion: 1,
    active: true,
    portalSyncStatus:
      roleInput === 'client'
        ? siteLiveSyncReady
          ? 'unconfirmed'
          : 'not_applicable'
        : 'not_applicable',
    portalClientId: null,
    portalConfirmedAt: null,
    portalSyncError: null,
    createdBy: actor.loginId,
    createdAt: now,
    updatedAt: now,
  };

  store.accounts.push(newAccount);
  persistStore();

  const auditEntry = appendAuditLog({
    actor,
    siteId: roleInput === 'client' ? siteId : null,
    action:
      roleInput === 'client'
        ? 'client_account_created'
        : roleInput === 'owner_admin'
          ? 'admin_account_created'
          : 'employee_account_created',
    targetType: 'account',
    targetId: newAccount.id,
    summary:
      roleInput === 'client'
        ? `Created client account "${newAccount.loginId}" with password hash stored (password omitted).`
        : roleInput === 'owner_admin'
          ? `Created Full Admin account "${newAccount.loginId}".`
          : `Created Staff Admin account "${newAccount.loginId}" assigned to ${cleanAssignedSiteIds.length} site(s).`,
  });

  let portalProvisionResult: {
    ok: boolean;
    unavailable?: boolean;
    portalClientId?: string | null;
    error?: string;
  } | null = null;

  if (roleInput === 'client' && targetSite && siteLiveSyncReady && confirmOnPortal) {
    portalProvisionResult = await provisionPortalClientAccount({
      site: targetSite,
      account: newAccount,
      passwordInFlight: password,
    });
    appendAuditLog({
      actor,
      siteId: targetSite.id,
      action: portalProvisionResult.ok
        ? 'client_portal_confirmed'
        : 'client_portal_confirmation_failed',
      targetType: 'portal_sync',
      targetId: newAccount.id,
      summary: portalProvisionResult.ok
        ? `Confirmed client "${newAccount.loginId}" on ${targetSite.displayName} portal (portalClientId=${portalProvisionResult.portalClientId || 'confirmed'}). Password omitted.`
        : `Portal confirmation failed for client "${newAccount.loginId}" on ${targetSite.displayName}: ${portalProvisionResult.error || 'Unknown error'}. Password omitted.`,
    });
  }

  return NextResponse.json(
    {
      account: serializeAccount(newAccount),
      portalProvisionResult,
      auditEntry,
    },
    { status: 201 }
  );
}
