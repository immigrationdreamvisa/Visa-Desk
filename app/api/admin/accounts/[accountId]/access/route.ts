import { NextRequest, NextResponse } from 'next/server';
import {
  appendAuditLog,
  getAuthorizedAccountFromRequest,
  getStore,
  persistStore,
  serializeAccount,
} from '@/lib/server/store';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ accountId: string }> }
) {
  const actor = getAuthorizedAccountFromRequest(req, 'admin');
  if (!actor || actor.role !== 'owner_admin') {
    return NextResponse.json(
      { error: 'Forbidden: Only the Owner Admin can assign site access to employees.' },
      { status: 403 }
    );
  }

  const { accountId } = await context.params;
  const store = getStore();
  const target = store.accounts.find((a) => a.id === accountId && a.role === 'employee_admin');
  if (!target) {
    return NextResponse.json({ error: 'Employee account not found.' }, { status: 404 });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const rawIds = Array.isArray(body.assignedSiteIds)
    ? (body.assignedSiteIds as string[]).map((s) => String(s).trim())
    : [];
  const validSiteIds = new Set(store.sites.map((s) => s.id));
  target.assignedSiteIds = Array.from(new Set(rawIds.filter((id) => validSiteIds.has(id))));
  target.updatedAt = new Date().toISOString();
  persistStore();

  const auditEntry = appendAuditLog({
    actor,
    action: 'employee_site_access_updated',
    targetType: 'account',
    targetId: target.id,
    summary: `Updated site assignments for employee "${target.loginId}" (${target.assignedSiteIds.length} site(s) authorized).`,
  });

  return NextResponse.json({
    account: serializeAccount(target),
    auditEntry,
  });
}
