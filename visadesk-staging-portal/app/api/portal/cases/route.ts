import { NextResponse } from 'next/server';
import {
  DEFAULT_DISCLAIMER,
  PORTAL_SESSION_COOKIE,
  callVisaDeskPortalApi,
  getSealedSessionFromCookies,
  sanitizeCaseSummaries,
} from '@/lib/server/visadesk-client';
import type { PortalSiteInfo } from '@/lib/types';

export async function GET() {
  const session = await getSealedSessionFromCookies();
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  // Uses strictly the authenticated client's sealed server token and siteId
  const upstream = await callVisaDeskPortalApi<{
    site?: PortalSiteInfo;
    disclaimer?: string;
    cases?: Array<Record<string, unknown>>;
  }>('/api/portal/v1/cases', {
    method: 'GET',
    siteId: session.user.siteId,
    token: session.token,
  });

  if (upstream.status === 401 || upstream.status === 403) {
    const res = NextResponse.json(
      { error: upstream.data.error || 'Session expired.' },
      { status: 401 }
    );
    res.cookies.set(PORTAL_SESSION_COOKIE, '', {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    });
    return res;
  }

  if (!upstream.ok) {
    return NextResponse.json(
      { error: upstream.data.error || 'Failed to load published cases.' },
      { status: upstream.status >= 400 ? upstream.status : 502 }
    );
  }

  return NextResponse.json({
    user: session.user,
    site: upstream.data.site || null,
    disclaimer: upstream.data.disclaimer || DEFAULT_DISCLAIMER,
    cases: sanitizeCaseSummaries(upstream.data.cases),
  });
}
