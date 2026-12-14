import { NextRequest, NextResponse } from 'next/server';
import {
  canStaffAccessSite,
  getAuthorizedAccountFromRequest,
  getStore,
} from '@/lib/server/store';

export async function GET(req: NextRequest) {
  const actor = getAuthorizedAccountFromRequest(req, 'admin');
  if (!actor || actor.role === 'client') {
    return NextResponse.json({ error: 'Unauthorized: Admin access required.' }, { status: 401 });
  }

  const siteIdFilter = req.nextUrl.searchParams.get('siteId');
  if (siteIdFilter && !canStaffAccessSite(actor, siteIdFilter)) {
    return NextResponse.json({ error: 'Forbidden: Site access denied.' }, { status: 403 });
  }

  const store = getStore();
  let logs = store.auditLogs;

  if (actor.role === 'employee_admin') {
    const allowedSet = new Set(actor.assignedSiteIds);
    logs = logs.filter(
      (entry) =>
        (entry.siteId !== null && allowedSet.has(entry.siteId)) || entry.actorId === actor.id
    );
  }

  if (siteIdFilter) {
    logs = logs.filter((entry) => entry.siteId === siteIdFilter);
  }

  return NextResponse.json({ logs: logs.slice(0, 200) });
}
