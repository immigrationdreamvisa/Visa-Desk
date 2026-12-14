import { NextRequest, NextResponse } from 'next/server';
import {
  PORTAL_SESSION_COOKIE,
  callVisaDeskPortalApi,
  getPortalServerConfig,
  resolveConfiguredSite,
  sealSessionPayload,
} from '@/lib/server/visadesk-client';
import type { PortalSessionUser, PortalSiteInfo } from '@/lib/types';

export async function POST(req: NextRequest) {
  const cfg = getPortalServerConfig();
  if (!cfg.configured) {
    return NextResponse.json(
      {
        error: `Staging portal is not configured yet. Set ${cfg.missingVars.join(', ')} in server environment variables.`,
      },
      { status: 503 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid login payload.' }, { status: 400 });
  }

  const loginId = String(body.loginId || '').trim();
  const password = String(body.password || '');
  const requestedSiteId = typeof body.siteId === 'string' ? body.siteId.trim() : undefined;
  const targetSite = resolveConfiguredSite(requestedSiteId);

  if (!targetSite) {
    return NextResponse.json(
      { error: 'Selected office site is not configured on this portal.' },
      { status: 400 }
    );
  }

  if (!loginId || !password) {
    return NextResponse.json({ error: 'Client ID and password are required.' }, { status: 400 });
  }

  const upstream = await callVisaDeskPortalApi<{
    token?: string;
    expiresAt?: string;
    user?: { id: string; loginId: string; role: string; siteId: string | null };
    site?: PortalSiteInfo;
    disclaimer?: string;
  }>('/api/portal/v1/auth/login', {
    method: 'POST',
    siteId: targetSite.siteId,
    body: {
      loginId,
      password,
      siteId: targetSite.siteId,
    },
  });

  if (!upstream.ok || !upstream.data.token || !upstream.data.user) {
    return NextResponse.json(
      { error: upstream.data.error || 'Invalid Client ID or password.' },
      { status: upstream.status >= 400 ? upstream.status : 401 }
    );
  }

  if (upstream.data.user.role !== 'client' || upstream.data.user.siteId !== targetSite.siteId) {
    return NextResponse.json(
      {
        error:
          'Only client portal accounts for the selected site may sign in here. Staff and Owner admins must use VisaDesk.',
      },
      { status: 403 }
    );
  }

  const clientUser: PortalSessionUser = {
    id: upstream.data.user.id,
    loginId: upstream.data.user.loginId,
    role: 'client',
    siteId: targetSite.siteId,
  };

  const sealed = sealSessionPayload({
    token: upstream.data.token,
    expiresAt: upstream.data.expiresAt || '',
    user: clientUser,
  });

  const res = NextResponse.json({
    user: clientUser,
    site: upstream.data.site || null,
    disclaimer: upstream.data.disclaimer,
  });

  res.cookies.set(PORTAL_SESSION_COOKIE, sealed, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 12,
  });

  return res;
}
