import { NextRequest, NextResponse } from 'next/server';
import {
  appendAuditLog,
  buildPublishedSnapshot,
  canStaffAccessSite,
  generateId,
  getAuthorizedAccountFromRequest,
  getStore,
  persistStore,
} from '@/lib/server/store';
import { isApprovedFieldValues, validateCaseAgainstFormVersion } from '@/lib/validation';
import { isSiteLiveSyncConfigured, syncCaseToPortal } from '@/lib/server/portal-sync';
import type {
  CaseDocumentItem,
  CaseUpdateItem,
  ChecklistItem,
  VisaCaseRecord,
} from '@/lib/types';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ siteId: string }> }
) {
  const actor = getAuthorizedAccountFromRequest(req, 'admin');
  if (!actor || actor.role === 'client') {
    return NextResponse.json({ error: 'Unauthorized: Admin access required.' }, { status: 401 });
  }

  const { siteId } = await context.params;
  if (!canStaffAccessSite(actor, siteId)) {
    return NextResponse.json({ error: 'Forbidden: Site access denied.' }, { status: 403 });
  }

  const store = getStore();
  const site = store.sites.find((s) => s.id === siteId);
  if (!site) {
    return NextResponse.json({ error: 'Site not found.' }, { status: 404 });
  }

  const statusFilter = req.nextUrl.searchParams.get('status');
  const clientFilter = req.nextUrl.searchParams.get('clientAccountId');

  let cases = store.cases
    .filter((c) => c.siteId === site.id)
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

  if (statusFilter && ['draft', 'in_review', 'shared'].includes(statusFilter)) {
    cases = cases.filter((c) => c.status === statusFilter);
  }
  if (clientFilter) {
    cases = cases.filter((c) => c.clientAccountId === clientFilter);
  }

  return NextResponse.json({ cases });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ siteId: string }> }
) {
  const actor = getAuthorizedAccountFromRequest(req, 'admin');
  if (!actor || actor.role === 'client') {
    return NextResponse.json({ error: 'Unauthorized: Admin access required.' }, { status: 401 });
  }

  const { siteId } = await context.params;
  if (!canStaffAccessSite(actor, siteId)) {
    return NextResponse.json({ error: 'Forbidden: Site access denied.' }, { status: 403 });
  }

  const store = getStore();
  const site = store.sites.find((s) => s.id === siteId);
  if (!site) {
    return NextResponse.json({ error: 'Site not found.' }, { status: 404 });
  }

  if (site.status === 'archived') {
    return NextResponse.json(
      { error: 'This site is archived. Restore it before creating new visa cases.' },
      { status: 400 }
    );
  }

  if (!site.activeFormVersionId) {
    return NextResponse.json(
      {
        error:
          'Form not configured for this site. Configure and publish a site form before creating cases.',
      },
      { status: 400 }
    );
  }

  const formVersion = store.formVersions.find(
    (f) => f.id === site.activeFormVersionId && f.siteId === site.id && f.status === 'published'
  );
  if (!formVersion) {
    return NextResponse.json(
      { error: 'Form not configured: publish an active form version before creating cases.' },
      { status: 400 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const clientAccountId = String(body.clientAccountId || '').trim();
  const mode =
    body.mode === 'save_and_sync'
      ? 'save_and_sync'
      : body.mode === 'approve'
        ? 'approve'
        : body.mode === 'review'
          ? 'review'
          : 'draft';
  const liveSyncConfigured = isSiteLiveSyncConfigured(site);
  if (mode === 'save_and_sync' && !liveSyncConfigured) {
    return NextResponse.json(
      { error: 'Live sync unavailable: no approved write API is configured for this site.' },
      { status: 400 }
    );
  }
  const fieldValues = (body.fieldValues && typeof body.fieldValues === 'object'
    ? body.fieldValues
    : {}) as Record<string, unknown>;
  const checklist = Array.isArray(body.checklist) ? (body.checklist as ChecklistItem[]) : undefined;
  const documents = Array.isArray(body.documents) ? (body.documents as CaseDocumentItem[]) : undefined;
  const recordTag =
    body.recordTag === 'ca:LMIA' ||
    body.recordTag === 'ca:ppr' ||
    body.recordTag === 'ca:visa' ||
    body.recordTag === 'auto'
      ? body.recordTag
      : 'auto';
  const internalStaffNotes = String(body.internalStaffNotes || '').trim().slice(0, 4000);

  if (!clientAccountId) {
    return NextResponse.json(
      { error: 'An existing client account must be selected before creating a case.' },
      { status: 400 }
    );
  }

  // Strictly verify client exists AND belongs to THIS site (reject cross-site client IDs)
  const client = store.accounts.find((a) => a.id === clientAccountId && a.role === 'client' && a.active);
  if (!client) {
    return NextResponse.json(
      { error: 'Client account not found. Create the client account first.' },
      { status: 400 }
    );
  }
  if (client.siteId !== site.id) {
    return NextResponse.json(
      {
        error:
          'Cross-site client ID rejected: the selected client account does not belong to this site.',
      },
      { status: 403 }
    );
  }

  const validation = validateCaseAgainstFormVersion(
    formVersion,
    fieldValues,
    checklist,
    mode === 'review' || mode === 'approve' || mode === 'save_and_sync',
    documents
  );

  if (!validation.ok) {
    return NextResponse.json(
      {
        error: 'Form validation failed. Please review highlighted fields.',
        fieldErrors: validation.errors,
      },
      { status: 400 }
    );
  }

  const now = new Date().toISOString();
  const year = new Date().getFullYear();
  store.caseCounter += 1;
  const officeReference = `OVH-${year}-${String(store.caseCounter).padStart(4, '0')}`;

  // Extract initial office update note if present in the form schema
  const updates: CaseUpdateItem[] = [];
  const updateField = formVersion.fields.find((f) => f.summaryRole === 'officeUpdateNote');
  if (updateField) {
    const initialMsg = String(validation.sanitizedValues[updateField.key] || '').trim();
    if (initialMsg) {
      updates.push({
        id: generateId('upd'),
        message: initialMsg.slice(0, 1500),
        isSharedWithClient: true, // Included once the case summary itself is explicitly shared
        createdBy: actor.loginId,
        createdAt: now,
      });
    }
  }

  const caseId = generateId('case');
  const isApproved =
    mode === 'approve' ||
    (mode !== 'draft' && isApprovedFieldValues(validation.sanitizedValues));

  if (mode === 'approve') {
    if (
      formVersion.fields.some((f) => f.key === 'latestUpdateStatus') &&
      (!validation.sanitizedValues.latestUpdateStatus ||
        String(validation.sanitizedValues.latestUpdateStatus).trim().toLowerCase() === 'draft')
    ) {
      validation.sanitizedValues.latestUpdateStatus = 'Approved';
    }
    if (
      formVersion.fields.some((f) => f.key === 'initialStatus') &&
      (!validation.sanitizedValues.initialStatus ||
        String(validation.sanitizedValues.initialStatus).trim().toLowerCase() === 'draft')
    ) {
      validation.sanitizedValues.initialStatus = 'Approved';
    }
  }

  const shareOnCreate =
    (mode === 'save_and_sync' && body.shareWithClient !== false) ||
    (mode === 'approve' && body.shareWithClient !== false) ||
    (mode === 'review' && body.shareWithClient === true);
  if (shareOnCreate && updates.filter((u) => u.isSharedWithClient).length === 0) {
    updates.unshift({
      id: generateId('upd'),
      message: isApproved
        ? `Internal office case file ${officeReference} approved and shared by our office team.`
        : `Internal office case file ${officeReference} reviewed and shared by our office team.`,
      isSharedWithClient: true,
      createdBy: actor.loginId,
      createdAt: now,
    });
  }

  const resolvedStatus: VisaCaseRecord['status'] = isApproved
    ? 'approved'
    : shareOnCreate
      ? 'shared'
      : mode === 'review'
        ? 'in_review'
        : 'draft';

  const newCase: VisaCaseRecord = {
    id: caseId,
    siteId: site.id,
    clientAccountId: client.id,
    clientLoginId: client.loginId,
    officeReference,
    formVersionId: formVersion.id,
    formVersionNumber: formVersion.versionNumber,
    status: resolvedStatus,
    isSharedWithClient: shareOnCreate,
    visaCategory: validation.derivedVisaCategory || formVersion.label,
    applicationType: validation.derivedApplicationType || 'Standard Filing',
    fieldValues: validation.sanitizedValues,
    checklist: validation.sanitizedChecklist,
    documents: validation.sanitizedDocuments,
    recordTag,
    updates,
    internalStaffNotes,
    reviewedBy:
      mode === 'review' || mode === 'approve' || mode === 'save_and_sync'
        ? actor.loginId
        : null,
    reviewedAt:
      mode === 'review' || mode === 'approve' || mode === 'save_and_sync' ? now : null,
    sharedBy: shareOnCreate ? actor.loginId : null,
    sharedAt: shareOnCreate ? now : null,
    publishedSnapshot: null,
    syncStatus: liveSyncConfigured ? 'saved_in_hub' : 'live_sync_unavailable',
    portalCaseId: null,
    syncIdempotencyKey: `sync_${caseId}`,
    syncAttempts: 0,
    lastSyncAttemptAt: null,
    lastSyncedAt: null,
    lastSyncError: null,
    syncLogs: [],
    createdBy: actor.loginId,
    createdAt: now,
    updatedAt: now,
  };
  if (shareOnCreate) {
    newCase.publishedSnapshot = buildPublishedSnapshot(newCase, actor.loginId, now);
  }

  store.cases.push(newCase);
  persistStore();

  const auditEntry = appendAuditLog({
    actor,
    siteId: site.id,
    action:
      mode === 'save_and_sync'
        ? 'case_saved_for_sync'
        : mode === 'review'
          ? 'case_created_for_review'
          : 'case_draft_created',
    targetType: 'case',
    targetId: newCase.id,
    summary: `Created ${mode === 'save_and_sync' ? 'shared' : mode === 'review' ? 'review-ready' : 'draft'} case ${newCase.officeReference} for client "${client.loginId}" on ${site.displayName} (form v${formVersion.versionNumber}).`,
  });

  let syncResult: { ok: boolean; portalCaseId?: string | null; error?: string } | null = null;
  if (mode === 'save_and_sync') {
    syncResult = await syncCaseToPortal({
      site,
      visaCase: newCase,
      clientAccount: client,
    });
    appendAuditLog({
      actor,
      siteId: site.id,
      action: syncResult.ok ? 'case_portal_synced' : 'case_portal_sync_failed',
      targetType: 'portal_sync',
      targetId: newCase.id,
      summary: syncResult.ok
        ? `Synced case ${newCase.officeReference} to ${site.displayName} portal (portalCaseId=${syncResult.portalCaseId || 'confirmed'}).`
        : `Sync failed for case ${newCase.officeReference} on ${site.displayName}: ${syncResult.error || 'Unknown error'}. Saved in Hub and retryable.`,
    });
  }

  return NextResponse.json({ visaCase: newCase, syncResult, auditEntry }, { status: 201 });
}
