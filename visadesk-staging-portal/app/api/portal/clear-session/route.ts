import { NextRequest, NextResponse } from 'next/server';
import { PORTAL_SESSION_COOKIE } from '@/lib/server/visadesk-client';
import { withPortalBasePath } from '@/lib/base-path';

export async function GET(req: NextRequest) {
  const res = NextResponse.redirect(new URL(withPortalBasePath('/login'), req.url));
  res.cookies.set(PORTAL_SESSION_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  return res;
}
