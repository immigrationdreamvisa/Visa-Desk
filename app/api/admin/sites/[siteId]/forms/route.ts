import { NextRequest, NextResponse } from 'next/server';
import {
  appendAuditLog,
  canStaffAccessSite,
  generateId,
  getAuthorizedAccountFromRequest,
  getStore,
  persistStore,
} from '@/lib/server/store';
import {
  isCanadaSiteProfile,
  isNewZealandSiteProfile,
  validateFormSchemaPayload,
} from '@/lib/validation';
import type { FormFieldDef, SiteFormVersion } from '@/lib/types';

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
    return NextResponse.json({ error: 'Forbidden: Site access denied.' }, { status: 403 });
  }

  const store = getStore();
  const site = store.sites.find((s) => s.id === siteId);
  if (!site) {
    return NextResponse.json({ error: 'Site not found.' }, { status: 404 });
  }

  const versions = store.formVersions
    .filter((f) => f.siteId === site.id)
    .sort((a, b) => b.versionNumber - a.versionNumber);

  const draftVersion = versions.find((v) => v.status === 'draft') || null;
  const activeVersion = site.activeFormVersionId
    ? versions.find((v) => v.id === site.activeFormVersionId && v.status === 'published') || null
    : null;

  return NextResponse.json({
    site,
    activeFormVersionId: site.activeFormVersionId,
    activeVersion,
    draftVersion,
    versions,
  });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ siteId: string }> }
) {
  const account = getAuthorizedAccountFromRequest(req, 'admin');
  if (!account || account.role === 'client') {
    return NextResponse.json({ error: 'Unauthorized: Admin access required.' }, { status: 401 });
  }
  if (account.role !== 'owner_admin') {
    return NextResponse.json(
      { error: 'Forbidden: Only the Owner Admin can configure or publish site forms.' },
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

  const action = body.action === 'save_draft' ? 'save_draft' : 'publish';
  const draftId = body.draftId ? String(body.draftId).trim() : null;
  const templateSource = body.templateSource ? String(body.templateSource).trim() : null;

  if (templateSource === 'canada_internal_reference' && !isCanadaSiteProfile(site)) {
    return NextResponse.json(
      {
        error:
          'Canada’s approved reference form cannot be reused for other sites. Build this site’s own form from its redacted field list or screenshot.',
      },
      { status: 400 }
    );
  }
  if (templateSource === 'newzealand_internal_reference' && !isNewZealandSiteProfile(site)) {
    return NextResponse.json(
      {
        error:
          'New Zealand’s approved reference form cannot be reused for other sites.',
      },
      { status: 400 }
    );
  }

  const label = String(body.label || '').trim();
  const isSample = Boolean(body.isSample);
  const layout =
    body.layout === 'single_column'
      ? 'single_column'
      : body.layout === 'two_column'
        ? 'two_column'
        : undefined;
  const steps = Array.isArray(body.steps) ? (body.steps as string[]) : [];
  const fields = Array.isArray(body.fields) ? (body.fields as FormFieldDef[]) : [];

  const check = validateFormSchemaPayload(label, steps, fields);
  if (!check.ok || !check.sanitizedSteps || !check.sanitizedFields) {
    return NextResponse.json({ error: check.error || 'Invalid form schema.' }, { status: 400 });
  }

  const now = new Date().toISOString();
  const existingVersions = store.formVersions.filter((f) => f.siteId === site.id);
  const existingDraft = draftId
    ? existingVersions.find((v) => v.id === draftId && v.status === 'draft')
    : existingVersions.find((v) => v.status === 'draft');

  if (action === 'save_draft') {
    let savedDraft: SiteFormVersion;
    if (existingDraft) {
      existingDraft.label = label;
      existingDraft.isSample = isSample;
      existingDraft.layout = layout;
      existingDraft.steps = check.sanitizedSteps;
      existingDraft.fields = check.sanitizedFields;
      existingDraft.updatedAt = now;
      savedDraft = existingDraft;
    } else {
      const nextVersionNumber =
        existingVersions.length > 0
          ? Math.max(...existingVersions.map((v) => v.versionNumber)) + 1
          : 1;
      savedDraft = {
        id: generateId('frm'),
        siteId: site.id,
        versionNumber: nextVersionNumber,
        label,
        status: 'draft',
        isSample,
        layout,
        steps: check.sanitizedSteps,
        fields: check.sanitizedFields,
        createdBy: account.loginId,
        createdAt: now,
        updatedAt: now,
        publishedAt: null,
      };
      store.formVersions.push(savedDraft);
    }

    site.updatedAt = now;
    persistStore();

    const auditEntry = appendAuditLog({
      actor: account,
      siteId: site.id,
      action: 'site_form_draft_saved',
      targetType: 'form',
      targetId: savedDraft.id,
      summary: `Saved draft form v${savedDraft.versionNumber} "${savedDraft.label}" (${savedDraft.fields.length} fields) for ${site.displayName}. Case creation remains unchanged until published.`,
    });

    return NextResponse.json({ formVersion: savedDraft, site, auditEntry }, { status: 200 });
  }

  // Publish action
  let publishedVersion: SiteFormVersion;
  if (existingDraft) {
    existingDraft.label = label;
    existingDraft.isSample = isSample;
    existingDraft.status = 'published';
    existingDraft.layout = layout;
    existingDraft.steps = check.sanitizedSteps;
    existingDraft.fields = check.sanitizedFields;
    existingDraft.updatedAt = now;
    existingDraft.publishedAt = now;
    publishedVersion = existingDraft;
  } else {
    const nextVersionNumber =
      existingVersions.length > 0
        ? Math.max(...existingVersions.map((v) => v.versionNumber)) + 1
        : 1;
    publishedVersion = {
      id: generateId('frm'),
      siteId: site.id,
      versionNumber: nextVersionNumber,
      label,
      status: 'published',
      isSample,
      layout,
      steps: check.sanitizedSteps,
      fields: check.sanitizedFields,
      createdBy: account.loginId,
      createdAt: now,
      updatedAt: now,
      publishedAt: now,
    };
    store.formVersions.push(publishedVersion);
  }

  // Activate ONLY for this specific site
  site.activeFormVersionId = publishedVersion.id;
  site.updatedAt = now;
  persistStore();

  const auditEntry = appendAuditLog({
    actor: account,
    siteId: site.id,
    action: 'site_form_published',
    targetType: 'form',
    targetId: publishedVersion.id,
    summary: `Published active form v${publishedVersion.versionNumber} "${publishedVersion.label}" (${publishedVersion.fields.length} fields) for ${site.displayName}.`,
  });

  return NextResponse.json({ formVersion: publishedVersion, site, auditEntry }, { status: 201 });
}
