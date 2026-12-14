import { NextRequest } from 'next/server';
import {
  ADMIN_SESSION_COOKIE,
  CLIENT_SESSION_COOKIE,
  appendAuditLog,
  createSessionForAccount,
  getStore,
  revokeSessionByToken,
  toSessionUser,
  verifyPassword,
} from '@/lib/server/store';
import {
  OFFICE_SUMMARY_DISCLAIMER,
  authorizePortalSiteRequest,
  extractPortalSiteId,
  getAllowedOriginForSite,
  portalJson,
  portalPreflightResponse,
} from '@/lib/server/portal-gateway';

export async function OPTIONS(req: NextRequest) {
  return portalPreflightResponse(req);
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return portalJson(req, null, { error: 'Invalid JSON request body.' }, 400);
  }

  const explicitSiteId = String(body.siteId || extractPortalSiteId(req) || '').trim();
  const loginId = String(body.loginId || '').trim();
  const password = String(body.password || '');

  const store = getStore();
  // Resolve site either by explicit siteId or uniquely mapped Origin header
  const site = explicitSiteId
    ? store.sites.find((s) => s.id === explicitSiteId) || null
    : store.sites.find((s) => Boolean(getAllowedOriginForSite(req, s))) || null;

  if (!site) {
    return portalJson(
      req,
      null,
      {
        error:
          'Site mapping not found. Pass a valid siteId or call from an explicitly mapped office portal origin.',
      },
      403
    );
  }

  const portalCheck = authorizePortalSiteRequest(req, site);
  if (!portalCheck.ok) {
    return portalJson(req, site, { error: portalCheck.error }, portalCheck.status);
  }

  if (!loginId || !password) {
    return portalJson(req, site, { error: 'Client ID and password are required.' }, 400);
  }

  const client = store.accounts.find(
    (a) =>
      a.role === 'client' &&
      a.active &&
      a.siteId === site.id &&
      a.loginId.toLowerCase() === loginId.toLowerCase()
  );

  if (!client || !verifyPassword(password, client.passwordHash, client.passwordSalt)) {
    return portalJson(req, site, { error: 'Invalid Client ID or password.' }, 401);
  }

  const existingAdminCookie = req.cookies.get(ADMIN_SESSION_COOKIE)?.value;
  if (existingAdminCookie) {
    revokeSessionByToken(existingAdminCookie);
  }

  const session = createSessionForAccount(client);
  appendAuditLog({
    actor: client,
    siteId: site.id,
    action: 'portal_client_login',
    targetType: 'session',
    targetId: client.id,
    summary: `Client "${client.loginId}" signed in via authorized office portal "${site.portalReadAccess?.portalName || site.displayName}" (password omitted).`,
  });

  const res = portalJson(
    req,
    site,
    {
      token: session.token,
      expiresAt: session.expiresAt,
      user: toSessionUser(client),
      site: {
        id: site.id,
        displayName: site.displayName,
        hostname: site.hostname,
        portalName: site.portalReadAccess?.portalName || site.displayName,
      },
      disclaimer: OFFICE_SUMMARY_DISCLAIMER,
    },
    200
  );
  res.cookies.set(CLIENT_SESSION_COOKIE, session.token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 12,
  });
  res.cookies.set(ADMIN_SESSION_COOKIE, '', { httpOnly: true, path: '/', maxAge: 0 });
  return res;
}
