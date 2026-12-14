import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  appendAuditLog,
  deletePortalApiCredential,
  deletePortalReadKey,
  getAuthorizedAccountFromRequest,
  getPortalApiCredential,
  getPortalReadKey,
  getStore,
  persistStore,
  setPortalApiCredential,
  setPortalReadKey,
} from '@/lib/server/store';
import {
  isGovernmentLookalikePortal,
  validateApiEndpointPath,
  validatePortalAllowedOrigin,
  validatePortalApiBaseUrl,
} from '@/lib/validation';
import type { PortalApiConfigPublic, PortalClientReadConfig, PortalFieldMapping } from '@/lib/types';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ siteId: string }> }
) {
  const actor = getAuthorizedAccountFromRequest(req, 'admin');
  if (!actor || actor.role === 'client') {
    return NextResponse.json({ error: 'Unauthorized: Admin access required.' }, { status: 401 });
  }
  if (actor.role !== 'owner_admin') {
    return NextResponse.json(
      { error: 'Forbidden: Only an authorized Owner Admin can view or edit portal API settings.' },
      { status: 403 }
    );
  }

  const { siteId } = await context.params;
  const store = getStore();
  const site = store.sites.find((s) => s.id === siteId);
  if (!site) {
    return NextResponse.json({ error: 'Site not found.' }, { status: 404 });
  }

  const activeForm = site.activeFormVersionId
    ? store.formVersions.find((f) => f.id === site.activeFormVersionId) || null
    : store.formVersions.filter((f) => f.siteId === site.id).sort((a, b) => b.versionNumber - a.versionNumber)[0] ||
      null;

  const hasStoredCred = Boolean(getPortalApiCredential(site.id));
  const hasStoredReadKey = Boolean(getPortalReadKey(site.id));

  return NextResponse.json({
    site,
    portalApiConfig: site.portalApiConfig
      ? { ...site.portalApiConfig, hasCredential: hasStoredCred }
      : null,
    portalReadAccess: site.portalReadAccess
      ? { ...site.portalReadAccess, hasPortalKey: hasStoredReadKey }
      : null,
    formFields: activeForm ? activeForm.fields.filter((f) => f.type !== 'checklist') : [],
  });
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ siteId: string }> }
) {
  const actor = getAuthorizedAccountFromRequest(req, 'admin');
  if (!actor || actor.role === 'client') {
    return NextResponse.json({ error: 'Unauthorized: Admin access required.' }, { status: 401 });
  }
  if (actor.role !== 'owner_admin') {
    return NextResponse.json(
      { error: 'Forbidden: Only an authorized Owner Admin can configure portal backend APIs.' },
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

  const now = new Date().toISOString();

  if ('portalReadAccess' in body && !('portalType' in body)) {
    const rawPra =
      body.portalReadAccess && typeof body.portalReadAccess === 'object'
        ? (body.portalReadAccess as Record<string, unknown>)
        : null;

    if (!rawPra || !rawPra.enabled) {
      deletePortalReadKey(site.id);
      site.portalReadAccess = null;
      site.connectionStatus = site.portalApiConfig?.hasApprovedWriteApi
        ? 'configured'
        : 'disconnected';
      site.updatedAt = now;
      persistStore();

      const auditEntry = appendAuditLog({
        actor,
        siteId: site.id,
        action: 'portal_read_disconnected',
        targetType: 'portal_sync',
        targetId: site.id,
        summary: `Disabled external portal read access (/api/portal/v1) for "${site.displayName}".`,
      });

      return NextResponse.json({
        site,
        portalApiConfig: site.portalApiConfig,
        portalReadAccess: null,
        generatedPortalKey: null,
        auditEntry,
      });
    }

    if (!rawPra.verifiedOfficeBranded) {
      return NextResponse.json(
        {
          error:
            'Confirm that this external portal is clearly office-branded and NOT a government site or lookalike.',
        },
        { status: 400 }
      );
    }

    const portalName = String(rawPra.portalName || '').trim().slice(0, 80);
    if (!portalName) {
      return NextResponse.json(
        { error: 'Enter the office-branded portal display name.' },
        { status: 400 }
      );
    }

    if (isGovernmentLookalikePortal('', portalName)) {
      return NextResponse.json(
        {
          error:
            'Government or official agency names cannot be mapped as office client portals.',
        },
        { status: 400 }
      );
    }

    const rawOriginsList = Array.isArray(rawPra.allowedOrigins)
      ? rawPra.allowedOrigins.map((item) => String(item || '').trim())
      : String(rawPra.allowedOrigins || '')
          .split(/[\r\n,]+/)
          .map((item) => item.trim());

    const uniqueOrigins: string[] = [];
    for (const candidate of rawOriginsList) {
      if (!candidate) continue;
      const originCheck = validatePortalAllowedOrigin(candidate);
      if (!originCheck.ok || !originCheck.origin) {
        return NextResponse.json(
          { error: originCheck.error || `Invalid allowed portal origin: "${candidate}"` },
          { status: 400 }
        );
      }
      if (!uniqueOrigins.includes(originCheck.origin)) {
        uniqueOrigins.push(originCheck.origin);
      }
    }

    if (uniqueOrigins.length === 0) {
      return NextResponse.json(
        {
          error:
            'Add at least one verified office portal origin URL (e.g. https://portal.youroffice.com or staging URL).',
        },
        { status: 400 }
      );
    }

    let portalKey = getPortalReadKey(site.id);
    let generatedPortalKey: string | null = null;
    if (!portalKey || rawPra.rotateKey === true) {
      generatedPortalKey = crypto.randomBytes(32).toString('hex');
      setPortalReadKey(site.id, generatedPortalKey);
      portalKey = generatedPortalKey;
    }

    const portalKeyHint =
      portalKey.length >= 4 ? `••••${portalKey.slice(-4)}` : '••••';

    const readConfig: PortalClientReadConfig = {
      enabled: true,
      verifiedOfficeBranded: true,
      portalName,
      allowedOrigins: uniqueOrigins,
      hasPortalKey: true,
      portalKeyHint,
      updatedBy: actor.loginId,
      updatedAt: now,
    };

    site.portalReadAccess = readConfig;
    site.connectionStatus = 'configured';
    site.updatedAt = now;
    persistStore();

    const auditEntry = appendAuditLog({
      actor,
      siteId: site.id,
      action: 'portal_read_configured',
      targetType: 'portal_sync',
      targetId: site.id,
      summary: `Authorized office-branded portal "${portalName}" (${uniqueOrigins.join(', ')}) to read published case summaries via /api/portal/v1.${generatedPortalKey ? ' Generated new X-Portal-Key.' : ''}`,
    });

    return NextResponse.json({
      site,
      portalApiConfig: site.portalApiConfig,
      portalReadAccess: readConfig,
      generatedPortalKey,
      auditEntry,
    });
  }

  const portalType = body.portalType === 'verified_office_portal' ? 'verified_office_portal' : 'none';
  const hasApprovedWriteApi = Boolean(body.hasApprovedWriteApi);
  const verifiedOfficeBranded = Boolean(body.verifiedOfficeBranded);

  if (portalType === 'none' || !hasApprovedWriteApi) {
    deletePortalApiCredential(site.id);
    site.portalApiConfig = null;
    site.connectionStatus = site.portalReadAccess?.enabled ? 'configured' : 'disconnected';
    site.updatedAt = now;
    persistStore();

    const auditEntry = appendAuditLog({
      actor,
      siteId: site.id,
      action: 'portal_api_disconnected',
      targetType: 'portal_sync',
      targetId: site.id,
      summary: `Set ${site.displayName} to Disconnected / Live sync unavailable (no approved write API).`,
    });

    return NextResponse.json({ site, portalApiConfig: null, auditEntry });
  }

  if (!verifiedOfficeBranded) {
    return NextResponse.json(
      {
        error:
          'Live sync is permitted ONLY for verified, office-branded client portals. Confirm portal verification before enabling.',
      },
      { status: 400 }
    );
  }

  const urlCheck = validatePortalApiBaseUrl(String(body.apiBaseUrl || ''));
  if (!urlCheck.ok || !urlCheck.cleanUrl) {
    return NextResponse.json({ error: urlCheck.error || 'Invalid API base URL.' }, { status: 400 });
  }

  const createCheck = validateApiEndpointPath(
    String(body.createClientEndpoint || '/api/hub/clients'),
    'Create Client endpoint'
  );
  if (!createCheck.ok || !createCheck.path) {
    return NextResponse.json({ error: createCheck.error }, { status: 400 });
  }

  const resetCheck = validateApiEndpointPath(
    String(body.resetPasswordEndpoint || '/api/hub/clients/{portalClientId}/reset-password'),
    'Reset Client Password endpoint'
  );
  if (!resetCheck.ok || !resetCheck.path) {
    return NextResponse.json({ error: resetCheck.error }, { status: 400 });
  }

  const upsertCheck = validateApiEndpointPath(
    String(body.upsertCaseEndpoint || '/api/hub/cases'),
    'Upsert Case endpoint'
  );
  if (!upsertCheck.ok || !upsertCheck.path) {
    return NextResponse.json({ error: upsertCheck.error }, { status: 400 });
  }

  const authType = body.authType === 'api_key_header' ? 'api_key_header' : 'bearer_token';
  const authHeaderName =
    String(body.authHeaderName || (authType === 'bearer_token' ? 'Authorization' : 'X-API-Key'))
      .trim()
      .slice(0, 64) || (authType === 'bearer_token' ? 'Authorization' : 'X-API-Key');

  const newCredential = String(body.apiCredential || '').trim();
  const existingCredential = getPortalApiCredential(site.id);
  const effectiveCredential = newCredential || existingCredential || '';

  if (!effectiveCredential || effectiveCredential.length < 8) {
    return NextResponse.json(
      {
        error:
          'A server-side API credential (minimum 8 characters) is required to enable live sync.',
      },
      { status: 400 }
    );
  }

  if (newCredential) {
    setPortalApiCredential(site.id, newCredential);
  }

  const rawClientMap =
    body.clientFieldMapping && typeof body.clientFieldMapping === 'object'
      ? (body.clientFieldMapping as Record<string, unknown>)
      : {};
  const clientFieldMapping = {
    loginIdKey: String(rawClientMap.loginIdKey || 'loginId').trim().slice(0, 64) || 'loginId',
    externalIdKey:
      String(rawClientMap.externalIdKey || 'hubAccountId').trim().slice(0, 64) || 'hubAccountId',
    siteIdKey: String(rawClientMap.siteIdKey || 'siteId').trim().slice(0, 64) || 'siteId',
  };

  const rawMappings = Array.isArray(body.caseFieldMappings) ? body.caseFieldMappings : [];
  const caseFieldMappings: PortalFieldMapping[] = rawMappings
    .map((m) => {
      const obj = (m || {}) as Record<string, unknown>;
      return {
        hubFieldKey: String(obj.hubFieldKey || '').trim().slice(0, 64),
        portalFieldKey: String(obj.portalFieldKey || '').trim().slice(0, 64),
      };
    })
    .filter((m) => m.hubFieldKey && m.portalFieldKey)
    .slice(0, 60);

  const hint =
    effectiveCredential.length >= 4
      ? `••••${effectiveCredential.slice(-4)}`
      : '••••';

  const config: PortalApiConfigPublic = {
    portalType: 'verified_office_portal',
    verifiedOfficeBranded: true,
    hasApprovedWriteApi: true,
    apiBaseUrl: urlCheck.cleanUrl,
    authType,
    authHeaderName,
    hasCredential: true,
    credentialHint: hint,
    createClientEndpoint: createCheck.path,
    resetPasswordEndpoint: resetCheck.path,
    upsertCaseEndpoint: upsertCheck.path,
    clientFieldMapping,
    caseFieldMappings,
    updatedBy: actor.loginId,
    updatedAt: now,
  };

  site.portalApiConfig = config;
  site.connectionStatus = 'configured';
  site.updatedAt = now;
  persistStore();

  const auditEntry = appendAuditLog({
    actor,
    siteId: site.id,
    action: 'portal_api_configured',
    targetType: 'portal_sync',
    targetId: site.id,
    summary: `Configured documented backend API (${urlCheck.hostname}) with ${caseFieldMappings.length} mapped case field(s) for verified portal "${site.displayName}". Credentials stored server-side only.`,
  });

  return NextResponse.json({
    site,
    portalApiConfig: config,
    auditEntry,
  });
}
