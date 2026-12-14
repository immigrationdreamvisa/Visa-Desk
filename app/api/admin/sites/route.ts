import { NextRequest, NextResponse } from 'next/server';
import {
  appendAuditLog,
  generateId,
  getAccessibleSites,
  getAuthorizedAccountFromRequest,
  getStore,
  persistStore,
} from '@/lib/server/store';
import {
  isCanadaSiteProfile,
  isNewZealandSiteProfile,
  validateFormSchemaPayload,
  validateSiteUrl,
} from '@/lib/validation';
import {
  SAMPLE_FORM_TEMPLATES,
  type FormFieldDef,
  type SiteFormVersion,
  type SiteProfile,
} from '@/lib/types';

export async function GET(req: NextRequest) {
  const account = getAuthorizedAccountFromRequest(req, 'admin');
  if (!account || account.role === 'client') {
    return NextResponse.json({ error: 'Unauthorized: Admin access required.' }, { status: 401 });
  }

  const store = getStore();
  const accessible = getAccessibleSites(account);

  const enriched = accessible.map((site) => {
    const activeForm = site.activeFormVersionId
      ? store.formVersions.find(
          (f) => f.id === site.activeFormVersionId && f.status === 'published'
        ) || null
      : null;
    const draftForm = store.formVersions
      .filter((f) => f.siteId === site.id && f.status === 'draft')
      .sort((a, b) => b.versionNumber - a.versionNumber)[0] || null;
    const clientCount = store.accounts.filter(
      (a) => a.role === 'client' && a.siteId === site.id && a.active
    ).length;
    const siteCases = store.cases.filter((c) => c.siteId === site.id);
    const liveSyncAvailable = Boolean(
      site.portalApiConfig?.verifiedOfficeBranded &&
        site.portalApiConfig?.hasApprovedWriteApi &&
        site.portalApiConfig?.hasCredential
    );
    return {
      ...site,
      liveSyncAvailable,
      activeFormVersion: activeForm
        ? {
            id: activeForm.id,
            versionNumber: activeForm.versionNumber,
            label: activeForm.label,
            isSample: activeForm.isSample,
            fieldCount: activeForm.fields.length,
            stepCount: activeForm.steps.length,
          }
        : null,
      draftFormVersion: draftForm
        ? {
            id: draftForm.id,
            versionNumber: draftForm.versionNumber,
            label: draftForm.label,
            fieldCount: draftForm.fields.length,
          }
        : null,
      clientCount,
      caseCount: siteCases.length,
      sharedCaseCount: siteCases.filter((c) => c.isSharedWithClient).length,
    };
  });

  return NextResponse.json({ sites: enriched });
}

export async function POST(req: NextRequest) {
  const account = getAuthorizedAccountFromRequest(req, 'admin');
  if (!account || account.role === 'client') {
    return NextResponse.json({ error: 'Unauthorized: Admin access required.' }, { status: 401 });
  }
  if (account.role !== 'owner_admin') {
    return NextResponse.json(
      { error: 'Forbidden: Only the Owner Admin can register new office sites.' },
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const rawUrl = String(body.url || '');
  const rawDisplayName = String(body.displayName || '').trim();

  const urlCheck = validateSiteUrl(rawUrl);
  if (!urlCheck.ok || !urlCheck.cleanUrl || !urlCheck.normalizedUrl || !urlCheck.hostname) {
    return NextResponse.json({ error: urlCheck.error || 'Invalid URL.' }, { status: 400 });
  }

  const store = getStore();
  const duplicate = store.sites.find((s) => s.normalizedUrl === urlCheck.normalizedUrl);
  if (duplicate) {
    return NextResponse.json(
      {
        error: `A site profile for "${urlCheck.cleanUrl}" already exists (${duplicate.status === 'archived' ? 'currently archived' : 'active'}).`,
      },
      { status: 409 }
    );
  }

  const displayName = (rawDisplayName || urlCheck.hostname).slice(0, 160);
  const rawFormConfig =
    body.formConfig && typeof body.formConfig === 'object'
      ? (body.formConfig as Record<string, unknown>)
      : null;
  const formSetupMode =
    body.formSetupMode === 'none'
      ? 'none'
      : body.formSetupMode === 'draft'
        ? 'draft'
        : 'activate';

  let validatedForm: {
    label: string;
    isSample: boolean;
    layout?: 'single_column' | 'two_column';
    steps: string[];
    fields: FormFieldDef[];
  } | null = null;

  if (formSetupMode !== 'none') {
    let effectiveFormConfig = rawFormConfig;
    if (!effectiveFormConfig && formSetupMode === 'activate') {
      const siteIdentity = {
        url: urlCheck.cleanUrl,
        hostname: urlCheck.hostname,
        displayName,
      };
      const defaultTplId = isCanadaSiteProfile(siteIdentity)
        ? 'canada_internal_reference'
        : isNewZealandSiteProfile(siteIdentity)
          ? 'newzealand_internal_reference'
          : 'consular_general_sample';
      const tpl =
        SAMPLE_FORM_TEMPLATES.find((t) => t.templateId === defaultTplId) ||
        SAMPLE_FORM_TEMPLATES[0];
      if (tpl) {
        effectiveFormConfig = {
          label: tpl.name,
          isSample: true,
          layout: tpl.layout,
          templateSource: tpl.templateId,
          steps: tpl.steps,
          fields: tpl.fields,
        };
      }
    }

    if (!effectiveFormConfig) {
      return NextResponse.json(
        { error: 'Form configuration is required when saving a draft or activating a form.' },
        { status: 400 }
      );
    }
    const templateSource = effectiveFormConfig.templateSource
      ? String(effectiveFormConfig.templateSource).trim()
      : null;
    if (
      templateSource === 'canada_internal_reference' &&
      !isCanadaSiteProfile({ url: urlCheck.cleanUrl, hostname: urlCheck.hostname, displayName })
    ) {
      return NextResponse.json(
        {
          error:
            'Canada’s approved reference form cannot be reused for other sites. Choose an appropriate template or configure site-specific fields.',
        },
        { status: 400 }
      );
    }
    if (
      templateSource === 'newzealand_internal_reference' &&
      !isNewZealandSiteProfile({ url: urlCheck.cleanUrl, hostname: urlCheck.hostname, displayName })
    ) {
      return NextResponse.json(
        {
          error:
            'New Zealand’s approved reference form cannot be reused for non-New Zealand sites.',
        },
        { status: 400 }
      );
    }

    const label = String(effectiveFormConfig.label || `${displayName} Case Form`).trim();
    const isSample = Boolean(effectiveFormConfig.isSample);
    const layout =
      effectiveFormConfig.layout === 'single_column'
        ? 'single_column'
        : effectiveFormConfig.layout === 'two_column'
          ? 'two_column'
          : undefined;
    const steps = Array.isArray(effectiveFormConfig.steps)
      ? (effectiveFormConfig.steps as string[])
      : [];
    const fields = Array.isArray(effectiveFormConfig.fields)
      ? (effectiveFormConfig.fields as FormFieldDef[])
      : [];

    const check = validateFormSchemaPayload(label, steps, fields);
    if (!check.ok || !check.sanitizedSteps || !check.sanitizedFields) {
      return NextResponse.json({ error: check.error || 'Invalid form schema.' }, { status: 400 });
    }
    validatedForm = {
      label,
      isSample,
      layout,
      steps: check.sanitizedSteps,
      fields: check.sanitizedFields,
    };
  }

  const now = new Date().toISOString();
  const siteId = generateId('site');
  let createdFormVersion: SiteFormVersion | null = null;

  if (validatedForm) {
    const isPublished = formSetupMode === 'activate';
    createdFormVersion = {
      id: generateId('frm'),
      siteId,
      versionNumber: 1,
      label: validatedForm.label,
      status: isPublished ? 'published' : 'draft',
      isSample: validatedForm.isSample,
      layout: validatedForm.layout,
      steps: validatedForm.steps,
      fields: validatedForm.fields,
      createdBy: account.loginId,
      createdAt: now,
      updatedAt: now,
      publishedAt: isPublished ? now : null,
    };
    store.formVersions.push(createdFormVersion);
  }

  const site: SiteProfile = {
    id: siteId,
    url: urlCheck.cleanUrl,
    normalizedUrl: urlCheck.normalizedUrl,
    hostname: urlCheck.hostname,
    displayName,
    status: 'active',
    connectionStatus: 'disconnected',
    activeFormVersionId:
      createdFormVersion && createdFormVersion.status === 'published'
        ? createdFormVersion.id
        : null,
    portalApiConfig: null,
    createdAt: now,
    updatedAt: now,
  };

  store.sites.push(site);
  persistStore();

  const auditEntry = appendAuditLog({
    actor: account,
    siteId: site.id,
    action: 'site_created',
    targetType: 'site',
    targetId: site.id,
    summary: createdFormVersion
      ? createdFormVersion.status === 'published'
        ? `Added disconnected site profile "${site.displayName}" (${site.hostname}) and activated form v1 "${createdFormVersion.label}" (${createdFormVersion.fields.length} fields).`
        : `Added disconnected site profile "${site.displayName}" (${site.hostname}) with draft form v1 "${createdFormVersion.label}" (case entry remains blocked until published).`
      : `Added disconnected site profile "${site.displayName}" (${site.hostname}). Form not configured.`,
  });

  return NextResponse.json({ site, formVersion: createdFormVersion, auditEntry }, { status: 201 });
}
