import { NextRequest, NextResponse } from 'next/server';
import {
  appendAuditLog,
  buildPublishedSnapshot,
  canStaffAccessSite,
  generateId,
  getAuthorizedAccountFromRequest,
  getStore,
  persistStore,
  serializeAccount,
} from '@/lib/server/store';
import { isApprovedFieldValues, validateCaseAgainstFormVersion } from '@/lib/validation';
import { isSiteLiveSyncConfigured, syncCaseToPortal } from '@/lib/server/portal-sync';
import type { CaseDocumentItem, ChecklistItem } from '@/lib/types';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ caseId: string }> }
) {
  const actor = getAuthorizedAccountFromRequest(req, 'admin');
  if (!actor || actor.role === 'client') {
    return NextResponse.json({ error: 'Unauthorized: Admin access required.' }, { status: 401 });
  }

  const { caseId } = await context.params;
  const store = getStore();
  const visaCase = store.cases.find((c) => c.id === caseId);
  if (!visaCase) {
    return NextResponse.json({ error: 'Case not found.' }, { status: 404 });
  }

  if (!canStaffAccessSite(actor, visaCase.siteId)) {
    return NextResponse.json({ error: 'Forbidden: Site access denied.' }, { status: 403 });
  }

  const site = store.sites.find((s) => s.id === visaCase.siteId) || null;
  const formVersion = store.formVersions.find((f) => f.id === visaCase.formVersionId) || null;
  const clientAccount = store.accounts.find((a) => a.id === visaCase.clientAccountId) || null;
  const liveSyncAvailable = isSiteLiveSyncConfigured(site);

  return NextResponse.json({
    visaCase,
    site,
    formVersion,
    clientAccount: clientAccount ? serializeAccount(clientAccount) : null,
    liveSyncAvailable,
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ caseId: string }> }
) {
  const actor = getAuthorizedAccountFromRequest(req, 'admin');
  if (!actor || actor.role === 'client') {
    return NextResponse.json({ error: 'Unauthorized: Admin access required.' }, { status: 401 });
  }

  const { caseId } = await context.params;
  const store = getStore();
  const visaCase = store.cases.find((c) => c.id === caseId);
  if (!visaCase) {
    return NextResponse.json({ error: 'Case not found.' }, { status: 404 });
  }

  if (!canStaffAccessSite(actor, visaCase.siteId)) {
    return NextResponse.json({ error: 'Forbidden: Site access denied.' }, { status: 403 });
  }

  const formVersion = store.formVersions.find((f) => f.id === visaCase.formVersionId);
  if (!formVersion) {
    return NextResponse.json({ error: 'Form version for this case no longer exists.' }, { status: 400 });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const action = String(body.action || 'save_draft');
  const now = new Date().toISOString();
  const site = store.sites.find((s) => s.id === visaCase.siteId) || null;
  const liveSyncConfigured = isSiteLiveSyncConfigured(site);

  if (action === 'add_update') {
    const message = String(body.message || '').trim();
    const isSharedWithClient = Boolean(body.isSharedWithClient);
    if (message.length < 2 || message.length > 1500) {
      return NextResponse.json(
        { error: 'Update message must be between 2 and 1500 characters.' },
        { status: 400 }
      );
    }

    visaCase.updates.unshift({
      id: generateId('upd'),
      message,
      isSharedWithClient,
      createdBy: actor.loginId,
      createdAt: now,
    });
    if (isSharedWithClient) {
      visaCase.syncStatus = liveSyncConfigured ? 'saved_in_hub' : 'live_sync_unavailable';
    }
    visaCase.updatedAt = now;
    persistStore();

    const auditEntry = appendAuditLog({
      actor,
      siteId: visaCase.siteId,
      action: isSharedWithClient ? 'case_shared_update_added' : 'case_private_note_added',
      targetType: 'case',
      targetId: visaCase.id,
      summary: `Added ${isSharedWithClient ? 'client-visible office update' : 'internal private note'} on case ${visaCase.officeReference}.`,
    });

    return NextResponse.json({ visaCase, auditEntry });
  }

  if (action === 'unshare_summary') {
    visaCase.isSharedWithClient = false;
    if (visaCase.status !== 'approved') {
      visaCase.status = 'in_review';
    }
    visaCase.syncStatus = liveSyncConfigured ? 'saved_in_hub' : 'live_sync_unavailable';
    visaCase.updatedAt = now;
    persistStore();

    const auditEntry = appendAuditLog({
      actor,
      siteId: visaCase.siteId,
      action: 'case_summary_unshared',
      targetType: 'case',
      targetId: visaCase.id,
      summary: `Revoked client summary visibility for case ${visaCase.officeReference}.`,
    });

    return NextResponse.json({ visaCase, auditEntry });
  }

  if (action === 'share_summary' || action === 'save_and_sync' || action === 'approve') {
    if (action === 'save_and_sync' && (!site || !liveSyncConfigured)) {
      return NextResponse.json(
        { error: 'Live sync unavailable: no approved write API is configured for this site.' },
        { status: 400 }
      );
    }
    const incomingDocs = Array.isArray(body.documents)
      ? (body.documents as CaseDocumentItem[])
      : visaCase.documents;
    // Re-validate required fields before approving/sharing/syncing summary with client
    const validation = validateCaseAgainstFormVersion(
      formVersion,
      (body.fieldValues as Record<string, unknown>) || visaCase.fieldValues,
      (body.checklist as ChecklistItem[]) || visaCase.checklist,
      true,
      incomingDocs
    );
    if (!validation.ok) {
      return NextResponse.json(
        {
          error:
            action === 'save_and_sync'
              ? 'Complete all required form fields before Save & Sync.'
              : action === 'approve'
                ? 'Complete all required form fields before approving this record.'
                : 'Complete all required form fields before sharing a summary with the client.',
          fieldErrors: validation.errors,
        },
        { status: 400 }
      );
    }

    if (body.fieldValues || action === 'approve') {
      visaCase.fieldValues = validation.sanitizedValues;
    }
    if (action === 'approve') {
      if (
        formVersion.fields.some((f) => f.key === 'latestUpdateStatus') &&
        (!visaCase.fieldValues.latestUpdateStatus ||
          String(visaCase.fieldValues.latestUpdateStatus).trim().toLowerCase() === 'draft')
      ) {
        visaCase.fieldValues.latestUpdateStatus = 'Approved';
      }
      if (
        formVersion.fields.some((f) => f.key === 'initialStatus') &&
        (!visaCase.fieldValues.initialStatus ||
          String(visaCase.fieldValues.initialStatus).trim().toLowerCase() === 'draft')
      ) {
        visaCase.fieldValues.initialStatus = 'Approved';
      }
    }
    if (body.checklist) {
      visaCase.checklist = validation.sanitizedChecklist;
    }
    if (body.documents) {
      visaCase.documents = validation.sanitizedDocuments;
    }
    if (
      body.recordTag === 'ca:LMIA' ||
      body.recordTag === 'ca:ppr' ||
      body.recordTag === 'ca:visa' ||
      body.recordTag === 'auto'
    ) {
      visaCase.recordTag = body.recordTag;
    }
    if (body.internalStaffNotes !== undefined) {
      visaCase.internalStaffNotes = String(body.internalStaffNotes).trim().slice(0, 4000);
    }
    if (validation.derivedVisaCategory) {
      visaCase.visaCategory = validation.derivedVisaCategory;
    }
    if (validation.derivedApplicationType) {
      visaCase.applicationType = validation.derivedApplicationType;
    }

    const shareNote = String(body.shareNote || '').trim();
    if (shareNote) {
      visaCase.updates.unshift({
        id: generateId('upd'),
        message: shareNote.slice(0, 1500),
        isSharedWithClient: true,
        createdBy: actor.loginId,
        createdAt: now,
      });
    } else if (visaCase.updates.filter((u) => u.isSharedWithClient).length === 0) {
      visaCase.updates.unshift({
        id: generateId('upd'),
        message: `Internal office case file ${visaCase.officeReference} reviewed and summary shared by our office team.`,
        isSharedWithClient: true,
        createdBy: actor.loginId,
        createdAt: now,
      });
    }

    const approvedByStatus = action === 'approve' || isApprovedFieldValues(visaCase.fieldValues);
    if (!visaCase.reviewedAt) {
      visaCase.reviewedBy = actor.loginId;
      visaCase.reviewedAt = now;
    }
    const shareWithClient =
      action === 'share_summary' ||
      (action === 'approve' && body.shareWithClient !== false) ||
      body.shareWithClient !== false;
    if (approvedByStatus) {
      visaCase.status = 'approved';
    } else if (shareWithClient) {
      visaCase.status = 'shared';
    }
    if (shareWithClient) {
      visaCase.isSharedWithClient = true;
      visaCase.sharedBy = actor.loginId;
      visaCase.sharedAt = now;
      visaCase.publishedSnapshot = buildPublishedSnapshot(visaCase, actor.loginId, now);
    }
    visaCase.syncStatus = liveSyncConfigured ? 'saved_in_hub' : 'live_sync_unavailable';
    visaCase.updatedAt = now;
    persistStore();

    const auditEntry = appendAuditLog({
      actor,
      siteId: visaCase.siteId,
      action:
        action === 'save_and_sync'
          ? 'case_saved_for_sync'
          : action === 'approve'
            ? 'case_approved'
            : 'case_summary_shared',
      targetType: 'case',
      targetId: visaCase.id,
      summary:
        action === 'approve'
          ? `Approved office case ${visaCase.officeReference}${shareWithClient ? ` and shared with client "${visaCase.clientLoginId}"` : ''}.`
          : `Saved ${action === 'save_and_sync' ? 'and prepared portal sync for' : 'and explicitly shared'} office case summary ${visaCase.officeReference} with client "${visaCase.clientLoginId}".`,
    });

    let syncResult: { ok: boolean; portalCaseId?: string | null; error?: string } | null = null;
    if (action === 'save_and_sync' && site) {
      const clientAccount = store.accounts.find((a) => a.id === visaCase.clientAccountId);
      if (!clientAccount) {
        return NextResponse.json(
          { error: 'Client account for this case not found.' },
          { status: 400 }
        );
      }
      syncResult = await syncCaseToPortal({
        site,
        visaCase,
        clientAccount,
      });
      appendAuditLog({
        actor,
        siteId: site.id,
        action: syncResult.ok ? 'case_portal_synced' : 'case_portal_sync_failed',
        targetType: 'portal_sync',
        targetId: visaCase.id,
        summary: syncResult.ok
          ? `Synced case ${visaCase.officeReference} to ${site.displayName} portal (portalCaseId=${syncResult.portalCaseId || 'confirmed'}).`
          : `Portal sync failed for ${visaCase.officeReference}: ${syncResult.error || 'Unknown error'}. Saved in Hub and retryable.`,
      });
    }

    return NextResponse.json({ visaCase, syncResult, auditEntry });
  }

  // save_draft or mark_review
  const enforceRequired = action === 'mark_review';
  const incomingValues = (body.fieldValues && typeof body.fieldValues === 'object'
    ? body.fieldValues
    : visaCase.fieldValues) as Record<string, unknown>;
  const incomingChecklist = Array.isArray(body.checklist)
    ? (body.checklist as ChecklistItem[])
    : visaCase.checklist;
  const incomingDocuments = Array.isArray(body.documents)
    ? (body.documents as CaseDocumentItem[])
    : visaCase.documents;

  const validation = validateCaseAgainstFormVersion(
    formVersion,
    incomingValues,
    incomingChecklist,
    enforceRequired,
    incomingDocuments
  );

  if (!validation.ok) {
    return NextResponse.json(
      {
        error: enforceRequired
          ? 'Please complete all required fields before moving this case to review.'
          : 'One or more fields failed validation.',
        fieldErrors: validation.errors,
      },
      { status: 400 }
    );
  }

  visaCase.fieldValues = validation.sanitizedValues;
  visaCase.checklist = validation.sanitizedChecklist;
  visaCase.documents = validation.sanitizedDocuments;
  if (
    body.recordTag === 'ca:LMIA' ||
    body.recordTag === 'ca:ppr' ||
    body.recordTag === 'ca:visa' ||
    body.recordTag === 'auto'
  ) {
    visaCase.recordTag = body.recordTag;
  }
  if (body.internalStaffNotes !== undefined) {
    visaCase.internalStaffNotes = String(body.internalStaffNotes).trim().slice(0, 4000);
  }
  if (validation.derivedVisaCategory) {
    visaCase.visaCategory = validation.derivedVisaCategory;
  }
  if (validation.derivedApplicationType) {
    visaCase.applicationType = validation.derivedApplicationType;
  }

  if (action === 'mark_review') {
    if (isApprovedFieldValues(visaCase.fieldValues)) {
      visaCase.status = 'approved';
    } else if (visaCase.status === 'draft') {
      visaCase.status = 'in_review';
    }
    visaCase.reviewedBy = actor.loginId;
    visaCase.reviewedAt = now;
  } else if (isApprovedFieldValues(visaCase.fieldValues)) {
    visaCase.status = 'approved';
  }

  visaCase.syncStatus = liveSyncConfigured ? 'saved_in_hub' : 'live_sync_unavailable';
  visaCase.updatedAt = now;
  persistStore();

  const auditEntry = appendAuditLog({
    actor,
    siteId: visaCase.siteId,
    action: action === 'mark_review' ? 'case_reviewed' : 'case_draft_updated',
    targetType: 'case',
    targetId: visaCase.id,
    summary:
      action === 'mark_review'
        ? `Marked case ${visaCase.officeReference} as reviewed (ready for client summary sharing).`
        : `Saved updates to case ${visaCase.officeReference} (${visaCase.status}).`,
  });

  return NextResponse.json({ visaCase, auditEntry });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ caseId: string }> }
) {
  const actor = getAuthorizedAccountFromRequest(req, 'admin');
  if (!actor || actor.role === 'client') {
    return NextResponse.json({ error: 'Unauthorized: Admin access required.' }, { status: 401 });
  }

  const { caseId } = await context.params;
  const store = getStore();
  const visaCase = store.cases.find((c) => c.id === caseId);
  if (!visaCase) {
    return NextResponse.json({ error: 'Case not found.' }, { status: 404 });
  }

  if (!canStaffAccessSite(actor, visaCase.siteId)) {
    return NextResponse.json({ error: 'Forbidden: Site access denied.' }, { status: 403 });
  }

  const deletedRef = visaCase.officeReference;
  const deletedSiteId = visaCase.siteId;
  store.cases = store.cases.filter((c) => c.id !== caseId);
  if (store.cases.length === 0) {
    store.caseCounter = 0;
  }
  persistStore();

  const auditEntry = appendAuditLog({
    actor,
    siteId: deletedSiteId,
    action: 'case_deleted',
    targetType: 'case',
    targetId: caseId,
    summary: `Deleted case ${deletedRef} for client "${visaCase.clientLoginId}".`,
  });

  return NextResponse.json({ ok: true, deletedCaseId: caseId, auditEntry });
}
