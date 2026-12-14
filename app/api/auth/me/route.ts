import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_SESSION_COOKIE,
  CLIENT_SESSION_COOKIE,
  getAuthorizedAccountFromRequest,
  getStore,
  revokeSessionByToken,
  toSessionUser,
} from '@/lib/server/store';

export async function GET(req: NextRequest) {
  if (req.nextUrl.searchParams.get('scope') === 'client') {
    const clientCookie = req.cookies.get(CLIENT_SESSION_COOKIE)?.value;
    if (clientCookie) {
      revokeSessionByToken(clientCookie);
    }
    const res = NextResponse.json(
      { error: 'Client login is disabled on this workspace.' },
      { status: 403 }
    );
    res.cookies.set(CLIENT_SESSION_COOKIE, '', { httpOnly: true, path: '/', maxAge: 0 });
    return res;
  }

  const account = getAuthorizedAccountFromRequest(req, 'admin');
  if (!account) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const store = getStore();
  const site = account.siteId ? store.sites.find((s) => s.id === account.siteId) : null;

  return NextResponse.json({
    user: toSessionUser(account),
    site: site
      ? { id: site.id, displayName: site.displayName, hostname: site.hostname }
      : null,
  });
}

export async function POST(req: NextRequest) {
  const scope = req.nextUrl.searchParams.get('scope');
  const authHeader = req.headers.get('authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const rawToken = authHeader.slice('Bearer '.length).trim();
    if (rawToken) {
      revokeSessionByToken(rawToken);
    }
  }
  const adminCookie = req.cookies.get(ADMIN_SESSION_COOKIE)?.value;
  const clientCookie = req.cookies.get(CLIENT_SESSION_COOKIE)?.value;

  if (scope !== 'client' && adminCookie) {
    revokeSessionByToken(adminCookie);
  }
  if (scope !== 'admin' && clientCookie) {
    revokeSessionByToken(clientCookie);
  }

  const res = NextResponse.json({ ok: true });
  if (scope !== 'client') {
    res.cookies.set(ADMIN_SESSION_COOKIE, '', { httpOnly: true, path: '/', maxAge: 0 });
  }
  if (scope !== 'admin') {
    res.cookies.set(CLIENT_SESSION_COOKIE, '', { httpOnly: true, path: '/', maxAge: 0 });
  }
  return res;
}
