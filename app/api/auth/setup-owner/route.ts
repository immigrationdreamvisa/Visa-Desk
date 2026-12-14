import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_SESSION_COOKIE,
  CLIENT_SESSION_COOKIE,
  appendAuditLog,
  createSessionForAccount,
  generateId,
  generateUserUid,
  getStore,
  hasClaimedOwnerAccount,
  hasEnvOwnerCredentials,
  hashPassword,
  persistStore,
  revokeSessionByToken,
  toSessionUser,
  type StoredAccount,
} from '@/lib/server/store';

export async function POST(req: NextRequest) {
  if (hasEnvOwnerCredentials() || hasClaimedOwnerAccount()) {
    return NextResponse.json(
      { error: 'Owner admin setup is already locked. Please sign in normally.' },
      { status: 409 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const loginId = String(body.loginId || '').trim();
  const password = String(body.password || '');
  const confirmPassword = String(body.confirmPassword || '');

  if (loginId.length < 3 || loginId.length > 64 || !/^[a-zA-Z0-9._@-]+$/.test(loginId)) {
    return NextResponse.json(
      { error: 'Owner Admin ID must be 3-64 characters using letters, numbers, dots, hyphens, underscores, or @.' },
      { status: 400 }
    );
  }

  if (password.length < 8 || password.length > 128) {
    return NextResponse.json(
      { error: 'Password must be between 8 and 128 characters.' },
      { status: 400 }
    );
  }

  if (password !== confirmPassword) {
    return NextResponse.json({ error: 'Password and Confirm Password do not match.' }, { status: 400 });
  }

  const store = getStore();
  const now = new Date().toISOString();
  const { hash, salt } = hashPassword(password);
  const owner: StoredAccount = {
    id: generateId('acc'),
    userUid: generateUserUid(),
    loginId,
    role: 'owner_admin',
    siteId: null,
    assignedSiteIds: [],
    passwordHash: hash,
    passwordSalt: salt,
    tokenVersion: 1,
    active: true,
    createdBy: 'first_run_setup',
    createdAt: now,
    updatedAt: now,
  };

  store.accounts.push(owner);
  persistStore();

  appendAuditLog({
    actor: owner,
    action: 'owner_admin_claimed',
    targetType: 'account',
    targetId: owner.id,
    summary: `Owner Admin account "${owner.loginId}" initialized via first-run setup.`,
  });

  const session = createSessionForAccount(owner);
  const res = NextResponse.json(
    {
      token: session.token,
      expiresAt: session.expiresAt,
      user: toSessionUser(owner),
    },
    { status: 201 }
  );
  const existingClientCookie = req.cookies.get(CLIENT_SESSION_COOKIE)?.value;
  if (existingClientCookie) {
    revokeSessionByToken(existingClientCookie);
  }
  res.cookies.set(CLIENT_SESSION_COOKIE, '', { httpOnly: true, path: '/', maxAge: 0 });
  res.cookies.set(ADMIN_SESSION_COOKIE, session.token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 12,
  });
  return res;
}
