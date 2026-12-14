import { NextRequest } from 'next/server';
import { getPublishedCaseSummariesForClient, getStore, serializeClientCaseSummary } from '@/lib/server/store';
import {
  OFFICE_SUMMARY_DISCLAIMER,
  authenticatePortalClient,
  portalJson,
  portalPreflightResponse,
} from '@/lib/server/portal-gateway';

export async function OPTIONS(req: NextRequest) {
  const siteId = req.headers.get('x-visadesk-site-id') || req.nextUrl.searchParams.get('siteId');
  return portalPreflightResponse(req, siteId);
}

export async function GET(req: NextRequest) {
  const auth = authenticatePortalClient(req);
  if (!auth.ok) {
    return portalJson(req, auth.site, { error: auth.error }, auth.status);
  }

  const { client, site } = auth;
  // Single source of truth: read frozen published summaries from SQLite for this exact client & site
  let publishedCases = getPublishedCaseSummariesForClient(site.id, client.id);

  if (publishedCases.length === 0) {
    const store = getStore();
    publishedCases = store.cases
      .filter(
        (c) =>
          c.clientAccountId === client.id &&
          c.siteId === site.id &&
          c.isSharedWithClient === true
      )
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .map((c) => serializeClientCaseSummary(c, site, client));
  }

  return portalJson(req, site, {
    site: {
      id: site.id,
      displayName: site.displayName,
      hostname: site.hostname,
      portalName: site.portalReadAccess?.portalName || site.displayName,
    },
    disclaimer: OFFICE_SUMMARY_DISCLAIMER,
    cases: publishedCases,
  });
}
