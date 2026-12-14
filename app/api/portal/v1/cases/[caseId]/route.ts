import { NextRequest } from 'next/server';
import { getStore, serializeClientCaseSummary } from '@/lib/server/store';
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

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ caseId: string }> }
) {
  const auth = authenticatePortalClient(req);
  if (!auth.ok) {
    return portalJson(req, auth.site, { error: auth.error }, auth.status);
  }

  const { client, site } = auth;
  const { caseId } = await context.params;
  const store = getStore();
  const visaCase = store.cases.find((c) => c.id === caseId);

  // Uniform 404 prevents cross-client or unpublished-draft enumeration
  if (
    !visaCase ||
    visaCase.clientAccountId !== client.id ||
    visaCase.siteId !== site.id ||
    visaCase.isSharedWithClient !== true
  ) {
    return portalJson(
      req,
      site,
      { error: 'Published case summary not found or not authorized for your account.' },
      404
    );
  }

  return portalJson(req, site, {
    disclaimer: OFFICE_SUMMARY_DISCLAIMER,
    caseSummary: serializeClientCaseSummary(visaCase, site, client),
  });
}
