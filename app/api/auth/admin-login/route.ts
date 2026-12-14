import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_SESSION_COOKIE,
  CLIENT_SESSION_COOKIE,
  appendAuditLog,
  constantTimeStringEqual,
  createSessionForAccount,
  getOrCreateOwnerAccountForEnvOrFirebase,
  getStore,
  hasEnvOwnerCredentials,
  revokeSessionByToken,
  toSessionUser,
  verifyPassword,
} from '@/lib/server/store';

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const loginId = String(body.loginId || '').trim();
  const password = String(body.password || '');

  if (!loginId || !password) {
    return NextResponse.json({ error: 'Admin ID and password are required.' }, { status: 400 });
  }

  // Configured environment Owner Admin password always takes precedence
  if (hasEnvOwnerCredentials()) {
    const envId = (process.env.HUB_OWNER_ADMIN_ID || 'owner').trim();
    const envPass = (process.env.HUB_OWNER_ADMIN_PASSWORD || '').trim();
    if (
      loginId.toLowerCase() === envId.toLowerCase() &&
      constantTimeStringEqual(password, envPass)
    ) {
      const owner = getOrCreateOwnerAccountForEnvOrFirebase(envId);
      const session = createSessionForAccount(owner);
      appendAuditLog({
        actor: owner,
        action: 'admin_login',
        targetType: 'session',
        targetId: owner.id,
        summary: `Owner Admin "${owner.loginId}" signed in.`,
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
  }

  const store = getStore();
  const account = store.accounts.find(
    (a) =>
      (a.role === 'owner_admin' || a.role === 'employee_admin') &&
      a.active &&
      a.loginId.toLowerCase() === loginId.toLowerCase()
  );

  if (!account || !verifyPassword(password, account.passwordHash, account.passwordSalt)) {
    return NextResponse.json({ error: 'Invalid admin credentials.' }, { status: 401 });
  }

  const session = createSessionForAccount(account);
  appendAuditLog({
    actor: account,
    action: 'admin_login',
    targetType: 'session',
    targetId: account.id,
    summary: `${account.role === 'owner_admin' ? 'Owner Admin' : 'Employee Admin'} "${account.loginId}" signed in.`,
  });

  const existingClientCookie = req.cookies.get(CLIENT_SESSION_COOKIE)?.value;
  if (existingClientCookie) {
    revokeSessionByToken(existingClientCookie);
  }
  const res = NextResponse.json({
    token: session.token,
    expiresAt: session.expiresAt,
    user: toSessionUser(account),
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
