import { NextRequest } from 'next/server';
import { toSessionUser } from '@/lib/server/store';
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

  return portalJson(req, auth.site, {
    user: toSessionUser(auth.client),
    site: {
      id: auth.site.id,
      displayName: auth.site.displayName,
      hostname: auth.site.hostname,
      portalName: auth.site.portalReadAccess?.portalName || auth.site.displayName,
    },
    disclaimer: OFFICE_SUMMARY_DISCLAIMER,
  });
}
