import { NextRequest, NextResponse } from 'next/server';
import {
  getAccessibleSites,
  getAuthorizedAccountFromRequest,
  getStore,
  serializeAccount,
} from '@/lib/server/store';

export async function GET(req: NextRequest) {
  const actor = getAuthorizedAccountFromRequest(req, 'admin');
  if (!actor || actor.role === 'client') {
    return NextResponse.json({ error: 'Unauthorized: Admin access required.' }, { status: 401 });
  }

  const store = getStore();
  const accessibleSites = getAccessibleSites(actor);
  const accessibleSiteIds = new Set(accessibleSites.map((s) => s.id));
  const requestedSiteId = req.nextUrl.searchParams.get('siteId')?.trim() || '';

  const filterSiteIds =
    requestedSiteId && accessibleSiteIds.has(requestedSiteId)
      ? new Set([requestedSiteId])
      : accessibleSiteIds;

  const sitesWithForms = accessibleSites.map((s) => ({
    ...s,
    activeFormVersion:
      store.formVersions.find((fv) => fv.id === s.activeFormVersionId && fv.status === 'published') ||
      null,
  }));

  const clientAccounts = store.accounts
    .filter((a) => a.role === 'client' && a.siteId && filterSiteIds.has(a.siteId))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map(serializeAccount);

  const cases = store.cases
    .filter((c) => filterSiteIds.has(c.siteId))
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

  const formVersions = store.formVersions.filter((f) => filterSiteIds.has(f.siteId));

  return NextResponse.json({
    sites: sitesWithForms,
    accounts: clientAccounts,
    cases,
    formVersions,
  });
}
