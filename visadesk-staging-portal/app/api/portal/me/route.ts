import { NextResponse } from 'next/server';
import {
  PORTAL_SESSION_COOKIE,
  callVisaDeskPortalApi,
  getSealedSessionFromCookies,
} from '@/lib/server/visadesk-client';
import type { PortalSiteInfo } from '@/lib/types';

export async function GET() {
  const session = await getSealedSessionFromCookies();
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const upstream = await callVisaDeskPortalApi<{
    user?: { id: string; loginId: string; role: string; siteId: string | null };
    site?: PortalSiteInfo;
    disclaimer?: string;
  }>('/api/portal/v1/auth/me', {
    method: 'GET',
    siteId: session.user.siteId,
    token: session.token,
  });

  if (!upstream.ok || !upstream.data.user || upstream.data.user.role !== 'client') {
    const res = NextResponse.json({ error: 'Session expired or invalid.' }, { status: 401 });
    res.cookies.set(PORTAL_SESSION_COOKIE, '', {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    });
    return res;
  }

  return NextResponse.json({
    user: session.user,
    site: upstream.data.site || null,
    disclaimer: upstream.data.disclaimer,
  });
}
