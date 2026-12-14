import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_SESSION_COOKIE,
  CLIENT_SESSION_COOKIE,
  appendAuditLog,
  createSessionForAccount,
  getOrCreateOwnerAccountForEnvOrFirebase,
  getStore,
  hasEnvOwnerCredentials,
  revokeSessionByToken,
  toSessionUser,
} from '@/lib/server/store';

export async function POST(req: NextRequest) {
  const demoAdminEnabled =
    process.env.HUB_ENABLE_DEMO_ADMIN === 'true' ||
    (!hasEnvOwnerCredentials() && process.env.NODE_ENV !== 'production');

  if (!demoAdminEnabled) {
    return NextResponse.json(
      { error: 'Demo admin login is disabled in this environment.' },
      { status: 403 }
    );
  }

  const store = getStore();
  const existingOwner = store.accounts.find((a) => a.role === 'owner_admin' && a.active);
  const owner = existingOwner || getOrCreateOwnerAccountForEnvOrFirebase('demo-admin');

  const session = createSessionForAccount(owner);
  appendAuditLog({
    actor: owner,
    action: 'demo_admin_login',
    targetType: 'session',
    targetId: owner.id,
    summary: `Signed in via local Demo Admin access as "${owner.loginId}".`,
  });

  const existingClientCookie = req.cookies.get(CLIENT_SESSION_COOKIE)?.value;
  if (existingClientCookie) {
    revokeSessionByToken(existingClientCookie);
  }
  const res = NextResponse.json({
    token: session.token,
    expiresAt: session.expiresAt,
    user: toSessionUser(owner),
  });
  res.cookies.set(ADMIN_SESSION_COOKIE, session.token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 12,
  });
  res.cookies.set(CLIENT_SESSION_COOKIE, '', { httpOnly: true, path: '/', maxAge: 0 });
  return res;
}
