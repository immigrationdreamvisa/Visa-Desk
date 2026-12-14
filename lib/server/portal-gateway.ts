import { NextRequest, NextResponse } from 'next/server';
import {
  CLIENT_SESSION_COOKIE,
  constantTimeStringEqual,
  getAuthorizedAccountFromRequest,
  getPortalReadKey,
  getStore,
  type StoredAccount,
} from './store';
import type { SiteProfile } from '../types';

export const OFFICE_SUMMARY_DISCLAIMER =
  'Office case summary only — not an official visa decision.';

export function getAllowedOriginForSite(req: NextRequest, site: SiteProfile | null): string | null {
  if (!site || !site.portalReadAccess?.enabled || !site.portalReadAccess.verifiedOfficeBranded) {
    return null;
  }
  const reqOrigin = (req.headers.get('origin') || '').trim().toLowerCase();
  if (!reqOrigin) return null;
  const allowed = site.portalReadAccess.allowedOrigins || [];
  return allowed.includes(reqOrigin) ? reqOrigin : null;
}

export function buildPortalCorsHeaders(
  req: NextRequest,
  site: SiteProfile | null
): Record<string, string> {
  const matchedOrigin = getAllowedOriginForSite(req, site);
  const headers: Record<string, string> = {
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Portal-Key, X-VisaDesk-Site-Id',
  };
  if (matchedOrigin) {
    headers['Access-Control-Allow-Origin'] = matchedOrigin;
    headers['Access-Control-Allow-Credentials'] = 'true';
  }
  return headers;
}

export function portalJson(
  req: NextRequest,
  site: SiteProfile | null,
  body: Record<string, unknown>,
  status = 200
): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: buildPortalCorsHeaders(req, site),
  });
}

export function extractPortalSiteId(req: NextRequest): string {
  return (
    req.headers.get('x-visadesk-site-id') ||
    req.headers.get('x-site-id') ||
    req.nextUrl.searchParams.get('siteId') ||
    ''
  ).trim();
}

export function portalPreflightResponse(req: NextRequest, siteId?: string | null): NextResponse {
  const effectiveSiteId = (siteId || extractPortalSiteId(req)).trim();
  const store = getStore();
  const targetSite = effectiveSiteId
    ? store.sites.find((s) => s.id === effectiveSiteId) || null
    : store.sites.find((s) => Boolean(getAllowedOriginForSite(req, s))) || null;

  const matchedOrigin = getAllowedOriginForSite(req, targetSite);
  if (!matchedOrigin) {
    return new NextResponse(null, { status: 403, headers: { Vary: 'Origin' } });
  }
  return new NextResponse(null, {
    status: 204,
    headers: buildPortalCorsHeaders(req, targetSite),
  });
}

export function authorizePortalSiteRequest(
  req: NextRequest,
  site: SiteProfile | null | undefined
): { ok: true } | { ok: false; status: number; error: string } {
  if (!site) {
    return { ok: false, status: 404, error: 'Mapped office site record not found.' };
  }
  if (site.status !== 'active') {
    return { ok: false, status: 403, error: 'This office site profile is archived.' };
  }
  const readCfg = site.portalReadAccess;
  if (!readCfg || !readCfg.enabled || !readCfg.verifiedOfficeBranded) {
    return {
      ok: false,
      status: 403,
      error:
        'Client portal access is not configured for this site. An Owner Admin must explicitly authorize an office-branded portal.',
    };
  }

  const providedKey = (req.headers.get('x-portal-key') || '').trim();
  const expectedKey = getPortalReadKey(site.id);
  const keyAuthorized = Boolean(
    providedKey && expectedKey && constantTimeStringEqual(providedKey, expectedKey)
  );

  const reqOrigin = (req.headers.get('origin') || '').trim().toLowerCase();
  const originAuthorized = Boolean(reqOrigin && (readCfg.allowedOrigins || []).includes(reqOrigin));

  // If a browser Origin header is present, it MUST match an explicitly mapped portal origin
  if (reqOrigin && !originAuthorized) {
    return {
      ok: false,
      status: 403,
      error: 'Origin is not authorized for this site’s mapped client portal.',
    };
  }

  if (!keyAuthorized && !originAuthorized) {
    return {
      ok: false,
      status: 403,
      error: 'Missing or invalid portal authorization (X-Portal-Key or mapped Origin required).',
    };
  }

  return { ok: true };
}

export function authenticatePortalClient(req: NextRequest):
  | { ok: true; client: StoredAccount; site: SiteProfile }
  | { ok: false; status: number; error: string; site: SiteProfile | null } {
  const client = getAuthorizedAccountFromRequest(req, 'client');
  if (!client || client.role !== 'client' || !client.siteId) {
    return {
      ok: false,
      status: 401,
      error: 'Unauthorized: Valid site-scoped client session required.',
      site: null,
    };
  }

  const store = getStore();
  const site = store.sites.find((s) => s.id === client.siteId) || null;
  if (!site) {
    return {
      ok: false,
      status: 403,
      error: 'Client account does not belong to an active site.',
      site: null,
    };
  }

  const requestedSiteId = extractPortalSiteId(req);
  if (requestedSiteId && requestedSiteId !== site.id) {
    return {
      ok: false,
      status: 403,
      error: 'Forbidden: Cross-site portal access denied.',
      site,
    };
  }

  const authz = authorizePortalSiteRequest(req, site);
  if (!authz.ok) {
    return {
      ok: false,
      status: authz.status,
      error: authz.error,
      site,
    };
  }

  return { ok: true, client, site };
}

export function extractPortalBearerOrCookieToken(req: NextRequest): string | null {
  const authHeader = req.headers.get('authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const raw = authHeader.slice('Bearer '.length).trim();
    if (raw) return raw;
  }
  return req.cookies.get(CLIENT_SESSION_COOKIE)?.value || null;
}
