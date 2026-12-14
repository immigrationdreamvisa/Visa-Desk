import { NextResponse } from 'next/server';
import {
  PORTAL_SESSION_COOKIE,
  callVisaDeskPortalApi,
  getSealedSessionFromCookies,
} from '@/lib/server/visadesk-client';

export async function POST() {
  const session = await getSealedSessionFromCookies();
  if (session) {
    await callVisaDeskPortalApi('/api/portal/v1/auth/logout', {
      method: 'POST',
      siteId: session.user.siteId,
      token: session.token,
    });
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set(PORTAL_SESSION_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  return res;
}
