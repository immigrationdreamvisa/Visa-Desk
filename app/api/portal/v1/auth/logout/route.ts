import { NextRequest } from 'next/server';
import { CLIENT_SESSION_COOKIE, getStore, revokeSessionByToken } from '@/lib/server/store';
import {
  extractPortalBearerOrCookieToken,
  getAllowedOriginForSite,
  portalJson,
  portalPreflightResponse,
} from '@/lib/server/portal-gateway';

export async function OPTIONS(req: NextRequest) {
  const siteId = req.headers.get('x-visadesk-site-id') || req.nextUrl.searchParams.get('siteId');
  return portalPreflightResponse(req, siteId);
}

export async function POST(req: NextRequest) {
  const rawToken = extractPortalBearerOrCookieToken(req);
  if (rawToken) {
    revokeSessionByToken(rawToken);
  }
  const store = getStore();
  const site =
    store.sites.find((s) => s.id === req.headers.get('x-visadesk-site-id')) ||
    store.sites.find((s) => Boolean(getAllowedOriginForSite(req, s))) ||
    null;

  const res = portalJson(req, site, { ok: true }, 200);
  res.cookies.set(CLIENT_SESSION_COOKIE, '', { httpOnly: true, path: '/', maxAge: 0 });
  return res;
}
