import { NextRequest, NextResponse } from 'next/server';
import { CLIENT_SESSION_COOKIE, revokeSessionByToken } from '@/lib/server/store';

export async function POST(req: NextRequest) {
  const existingClientCookie = req.cookies.get(CLIENT_SESSION_COOKIE)?.value;
  if (existingClientCookie) {
    revokeSessionByToken(existingClientCookie);
  }
  const res = NextResponse.json(
    {
      error:
        'Client login is disabled on this workspace. Only authorized office admins can sign in here.',
    },
    { status: 403 }
  );
  res.cookies.set(CLIENT_SESSION_COOKIE, '', { httpOnly: true, path: '/', maxAge: 0 });
  return res;
}
