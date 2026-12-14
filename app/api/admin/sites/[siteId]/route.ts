import { NextRequest, NextResponse } from 'next/server';
import {
  appendAuditLog,
  canStaffAccessSite,
  getAuthorizedAccountFromRequest,
  getStore,
  persistStore,
} from '@/lib/server/store';
import { validateSiteUrl } from '@/lib/validation';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ siteId: string }> }
) {
  const account = getAuthorizedAccountFromRequest(req, 'admin');
  if (!account || account.role === 'client') {
    return NextResponse.json({ error: 'Unauthorized: Admin access required.' }, { status: 401 });
  }

  const { siteId } = await context.params;
  if (!canStaffAccessSite(account, siteId)) {
    return NextResponse.json({ error: 'Forbidden: You do not have access to this site.' }, { status: 403 });
  }

  const store = getStore();
  const site = store.sites.find((s) => s.id === siteId);
  if (!site) {
    return NextResponse.json({ error: 'Site not found.' }, { status: 404 });
  }

  const formVersions = store.formVersions
    .filter((f) => f.siteId === site.id)
    .sort((a, b) => b.versionNumber - a.versionNumber);
  const activeFormVersion = site.activeFormVersionId
    ? formVersions.find((f) => f.id === site.activeFormVersionId && f.status === 'published') || null
    : null;

  return NextResponse.json({
    site,
    activeFormVersion,
    formVersions,
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ siteId: string }> }
) {
  const account = getAuthorizedAccountFromRequest(req, 'admin');
  if (!account || account.role === 'client') {
    return NextResponse.json({ error: 'Unauthorized: Admin access required.' }, { status: 401 });
  }
  if (account.role !== 'owner_admin') {
    return NextResponse.json(
      { error: 'Forbidden: Only the Owner Admin can edit, archive, or restore site profiles.' },
      { status: 403 }
    );
  }

  const { siteId } = await context.params;
  const store = getStore();
  const site = store.sites.find((s) => s.id === siteId);
  if (!site) {
    return NextResponse.json({ error: 'Site not found.' }, { status: 404 });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const action = String(body.action || 'edit');
  const now = new Date().toISOString();

  if (action === 'archive') {
    site.status = 'archived';
    site.updatedAt = now;
    persistStore();
    const auditEntry = appendAuditLog({
      actor: account,
      siteId: site.id,
      action: 'site_archived',
      targetType: 'site',
      targetId: site.id,
      summary: `Archived site profile "${site.displayName}". Existing cases and accounts preserved; external website untouched.`,
    });
    return NextResponse.json({ site, auditEntry });
  }

  if (action === 'restore') {
    site.status = 'active';
    site.updatedAt = now;
    persistStore();
    const auditEntry = appendAuditLog({
      actor: account,
      siteId: site.id,
      action: 'site_restored',
      targetType: 'site',
      targetId: site.id,
      summary: `Restored archived site profile "${site.displayName}" to active status.`,
    });
    return NextResponse.json({ site, auditEntry });
  }

  // Edit displayName and/or url
  const rawUrl = body.url !== undefined ? String(body.url) : site.url;
  const rawDisplayName = body.displayName !== undefined ? String(body.displayName).trim() : site.displayName;

  const urlCheck = validateSiteUrl(rawUrl);
  if (!urlCheck.ok || !urlCheck.cleanUrl || !urlCheck.normalizedUrl || !urlCheck.hostname) {
    return NextResponse.json({ error: urlCheck.error || 'Invalid URL.' }, { status: 400 });
  }

  const duplicate = store.sites.find(
    (s) => s.id !== site.id && s.normalizedUrl === urlCheck.normalizedUrl
  );
  if (duplicate) {
    return NextResponse.json(
      { error: `Another site profile already uses "${urlCheck.cleanUrl}".` },
      { status: 409 }
    );
  }

  site.url = urlCheck.cleanUrl;
  site.normalizedUrl = urlCheck.normalizedUrl;
  site.hostname = urlCheck.hostname;
  site.displayName = (rawDisplayName || urlCheck.hostname).slice(0, 160);
  site.updatedAt = now;
  persistStore();

  const auditEntry = appendAuditLog({
    actor: account,
    siteId: site.id,
    action: 'site_updated',
    targetType: 'site',
    targetId: site.id,
    summary: `Updated site profile "${site.displayName}" (${site.hostname}). Remains disconnected.`,
  });

  return NextResponse.json({ site, auditEntry });
}
