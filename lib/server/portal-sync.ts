import type {
  CaseSyncLogEntry,
  PortalApiConfigPublic,
  SiteProfile,
  VisaCaseRecord,
} from '../types';
import {
  generateId,
  getPortalApiCredential,
  persistStore,
  sanitizeSensitiveText,
  type StoredAccount,
} from './store';

export function isSiteLiveSyncConfigured(site: SiteProfile | null | undefined): boolean {
  if (!site || !site.portalApiConfig) return false;
  const cfg = site.portalApiConfig;
  if (cfg.portalType !== 'verified_office_portal') return false;
  if (!cfg.verifiedOfficeBranded || !cfg.hasApprovedWriteApi) return false;
  if (!cfg.apiBaseUrl) return false;
  const cred = getPortalApiCredential(site.id);
  return Boolean(cred);
}

function buildAuthHeaders(config: PortalApiConfigPublic, credential: string): Record<string, string> {
  if (config.authType === 'bearer_token') {
    const headerName = (config.authHeaderName || 'Authorization').trim();
    return {
      [headerName]: credential.startsWith('Bearer ') ? credential : `Bearer ${credential}`,
    };
  }
  const headerName = (config.authHeaderName || 'X-API-Key').trim();
  return {
    [headerName]: credential,
  };
}

function buildEndpointUrl(baseUrl: string, endpointPath: string, replacements: Record<string, string> = {}): string {
  let resolvedPath = endpointPath;
  for (const [key, val] of Object.entries(replacements)) {
    resolvedPath = resolvedPath.replace(`{${key}}`, encodeURIComponent(val));
  }
  return `${baseUrl.replace(/\/+$/, '')}${resolvedPath.startsWith('/') ? resolvedPath : `/${resolvedPath}`}`;
}

export async function provisionPortalClientAccount(params: {
  site: SiteProfile;
  account: StoredAccount;
  passwordInFlight?: string;
}): Promise<{ ok: boolean; unavailable?: boolean; portalClientId?: string | null; error?: string }> {
  const { site, account, passwordInFlight } = params;
  const credential = getPortalApiCredential(site.id);
  if (!isSiteLiveSyncConfigured(site) || !site.portalApiConfig || !credential) {
    return {
      ok: false,
      unavailable: true,
      error: 'Live sync unavailable: no approved write API configured for this site.',
    };
  }

  const cfg = site.portalApiConfig;
  const url = buildEndpointUrl(cfg.apiBaseUrl, cfg.createClientEndpoint);
  const idempotencyKey = `acct_${account.id}`;
  const now = new Date().toISOString();

  const payload: Record<string, unknown> = {
    [cfg.clientFieldMapping.loginIdKey || 'loginId']: account.loginId,
    [cfg.clientFieldMapping.externalIdKey || 'hubAccountId']: account.id,
    [cfg.clientFieldMapping.siteIdKey || 'siteId']: site.id,
    siteHostname: site.hostname,
    idempotencyKey,
  };
  // Pass password strictly in-flight; never persist, log, or queue it
  if (passwordInFlight) {
    payload.password = passwordInFlight;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
          ...buildAuthHeaders(cfg, credential),
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeout);
    }

    let data: Record<string, unknown> = {};
    try {
      data = (await res.json()) as Record<string, unknown>;
    } catch {
      data = {};
    }

    const returnedClientId =
      typeof data.portalClientId === 'string'
        ? data.portalClientId
        : typeof data.clientId === 'string'
          ? data.clientId
          : typeof data.id === 'string'
            ? data.id
            : account.portalClientId || null;

    const confirmed =
      res.ok &&
      (data.confirmed === true || data.ok === true || Boolean(returnedClientId));

    if (!confirmed) {
      const rawErr =
        typeof data.error === 'string'
          ? data.error
          : `Portal responded with HTTP ${res.status} without confirming client account creation.`;
      const safeErr = sanitizeSensitiveText(rawErr, [passwordInFlight || '', credential]);
      account.portalSyncStatus = 'failed';
      account.portalSyncError = safeErr;
      account.updatedAt = now;
      persistStore();
      return { ok: false, error: safeErr };
    }

    account.portalSyncStatus = 'confirmed';
    account.portalClientId = returnedClientId || account.loginId;
    account.portalConfirmedAt = now;
    account.portalSyncError = null;
    account.updatedAt = now;
    persistStore();
    return { ok: true, portalClientId: account.portalClientId };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'Portal connection failed.';
    const safeErr = sanitizeSensitiveText(rawMsg, [passwordInFlight || '', credential]);
    account.portalSyncStatus = 'failed';
    account.portalSyncError = safeErr;
    account.updatedAt = now;
    persistStore();
    return { ok: false, error: safeErr };
  }
}

export async function syncPortalClientPasswordReset(params: {
  site: SiteProfile;
  account: StoredAccount;
  newPasswordInFlight: string;
}): Promise<{ ok: boolean; unavailable?: boolean; error?: string }> {
  const { site, account, newPasswordInFlight } = params;
  const credential = getPortalApiCredential(site.id);
  if (!isSiteLiveSyncConfigured(site) || !site.portalApiConfig || !credential) {
    return { ok: false, unavailable: true };
  }

  const cfg = site.portalApiConfig;
  const url = buildEndpointUrl(cfg.apiBaseUrl, cfg.resetPasswordEndpoint, {
    portalClientId: account.portalClientId || account.id,
    loginId: account.loginId,
  });

  const payload: Record<string, unknown> = {
    [cfg.clientFieldMapping.loginIdKey || 'loginId']: account.loginId,
    [cfg.clientFieldMapping.externalIdKey || 'hubAccountId']: account.id,
    portalClientId: account.portalClientId || null,
    password: newPasswordInFlight,
  };

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildAuthHeaders(cfg, credential),
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeout);
    }

    let data: Record<string, unknown> = {};
    try {
      data = (await res.json()) as Record<string, unknown>;
    } catch {
      data = {};
    }

    if (!res.ok) {
      const rawErr =
        typeof data.error === 'string'
          ? data.error
          : `Portal password reset endpoint returned HTTP ${res.status}.`;
      return {
        ok: false,
        error: sanitizeSensitiveText(rawErr, [newPasswordInFlight, credential]),
      };
    }

    return { ok: true };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'Portal password reset request failed.';
    return {
      ok: false,
      error: sanitizeSensitiveText(rawMsg, [newPasswordInFlight, credential]),
    };
  }
}

export async function syncCaseToPortal(params: {
  site: SiteProfile;
  visaCase: VisaCaseRecord;
  clientAccount: StoredAccount;
}): Promise<{
  ok: boolean;
  unavailable?: boolean;
  portalCaseId?: string | null;
  error?: string;
}> {
  const { site, visaCase, clientAccount } = params;
  const now = new Date().toISOString();
  const credential = getPortalApiCredential(site.id);

  if (!isSiteLiveSyncConfigured(site) || !site.portalApiConfig || !credential) {
    visaCase.syncStatus = 'live_sync_unavailable';
    visaCase.lastSyncError = 'Live sync unavailable: no approved write API configured for this site.';
    visaCase.updatedAt = now;
    persistStore();
    return {
      ok: false,
      unavailable: true,
      error: visaCase.lastSyncError,
    };
  }

  if (!visaCase.syncIdempotencyKey) {
    visaCase.syncIdempotencyKey = `sync_${visaCase.id}`;
  }
  if (!Array.isArray(visaCase.syncLogs)) {
    visaCase.syncLogs = [];
  }

  const nextAttempt = (visaCase.syncAttempts || 0) + 1;
  visaCase.syncAttempts = nextAttempt;
  visaCase.lastSyncAttemptAt = now;

  if (clientAccount.portalSyncStatus !== 'confirmed') {
    const errMsg = `Client "${clientAccount.loginId}" is not confirmed on ${site.displayName}'s portal yet. Confirm the client account on the portal first, then retry sync.`;
    visaCase.syncStatus = 'sync_failed';
    visaCase.lastSyncError = errMsg;
    visaCase.syncLogs.unshift({
      id: generateId('slog'),
      status: 'sync_failed',
      attemptNumber: nextAttempt,
      httpStatus: null,
      portalCaseId: visaCase.portalCaseId || null,
      message: errMsg,
      createdAt: now,
    });
    visaCase.updatedAt = now;
    persistStore();
    return { ok: false, error: errMsg };
  }

  // Transition explicitly to Sync Pending before outbound call
  visaCase.syncStatus = 'sync_pending';
  visaCase.lastSyncError = null;
  const pendingEntry: CaseSyncLogEntry = {
    id: generateId('slog'),
    status: 'sync_pending',
    attemptNumber: nextAttempt,
    httpStatus: null,
    portalCaseId: visaCase.portalCaseId || null,
    message: `Attempt #${nextAttempt}: Sending mapped case update (idempotencyKey=${visaCase.syncIdempotencyKey}).`,
    createdAt: now,
  };
  visaCase.syncLogs.unshift(pendingEntry);
  persistStore();

  const cfg = site.portalApiConfig;
  const mappedFields: Record<string, string | boolean> = {};
  for (const mapping of cfg.caseFieldMappings || []) {
    if (!mapping.hubFieldKey || !mapping.portalFieldKey) continue;
    if (Object.prototype.hasOwnProperty.call(visaCase.fieldValues, mapping.hubFieldKey)) {
      mappedFields[mapping.portalFieldKey] = visaCase.fieldValues[mapping.hubFieldKey];
    }
  }

  // Strictly exclude internalStaffNotes, unshared updates, and any credentials/passwords
  const sharedUpdates = visaCase.updates
    .filter((u) => u.isSharedWithClient)
    .map((u) => ({
      id: u.id,
      message: u.message,
      label: 'Office Update',
      createdAt: u.createdAt,
    }));

  const payload = {
    hubCaseId: visaCase.id,
    idempotencyKey: visaCase.syncIdempotencyKey,
    portalCaseId: visaCase.portalCaseId || null,
    portalClientId: clientAccount.portalClientId || clientAccount.loginId,
    clientLoginId: clientAccount.loginId,
    officeReference: visaCase.officeReference,
    visaCategory: visaCase.visaCategory,
    applicationType: visaCase.applicationType,
    workflowStatus: visaCase.status,
    isSharedWithClient: visaCase.isSharedWithClient,
    checklist: visaCase.checklist.map((c) => ({
      id: c.id,
      label: c.label,
      completed: c.completed,
    })),
    sharedUpdates,
    mappedFields,
  };

  const url = buildEndpointUrl(cfg.apiBaseUrl, cfg.upsertCaseEndpoint, {
    portalCaseId: visaCase.portalCaseId || visaCase.id,
    hubCaseId: visaCase.id,
  });

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': visaCase.syncIdempotencyKey,
          ...buildAuthHeaders(cfg, credential),
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeout);
    }

    let data: Record<string, unknown> = {};
    try {
      data = (await res.json()) as Record<string, unknown>;
    } catch {
      data = {};
    }

    const finishedAt = new Date().toISOString();
    const returnedPortalCaseId =
      typeof data.portalCaseId === 'string'
        ? data.portalCaseId
        : typeof data.caseId === 'string'
          ? data.caseId
          : typeof data.id === 'string'
            ? data.id
            : visaCase.portalCaseId || null;

    const confirmed =
      res.ok &&
      (data.confirmed === true || data.ok === true || Boolean(returnedPortalCaseId));

    if (!confirmed) {
      const rawErr =
        typeof data.error === 'string'
          ? data.error
          : `Portal returned HTTP ${res.status} without confirming the case update.`;
      const safeErr = sanitizeSensitiveText(rawErr, [credential]);
      visaCase.syncStatus = 'sync_failed';
      visaCase.lastSyncError = safeErr;
      visaCase.syncLogs.unshift({
        id: generateId('slog'),
        status: 'sync_failed',
        attemptNumber: nextAttempt,
        httpStatus: res.status,
        portalCaseId: visaCase.portalCaseId || null,
        message: safeErr,
        createdAt: finishedAt,
      });
      visaCase.syncLogs = visaCase.syncLogs.slice(0, 50);
      visaCase.updatedAt = finishedAt;
      persistStore();
      return { ok: false, error: safeErr };
    }

    visaCase.portalCaseId = returnedPortalCaseId;
    visaCase.syncStatus = 'synced';
    visaCase.lastSyncedAt = finishedAt;
    visaCase.lastSyncError = null;
    visaCase.syncLogs.unshift({
      id: generateId('slog'),
      status: 'synced',
      attemptNumber: nextAttempt,
      httpStatus: res.status,
      portalCaseId: returnedPortalCaseId,
      message: `Confirmed synced to portal (portalCaseId=${returnedPortalCaseId || 'confirmed'}).`,
      createdAt: finishedAt,
    });
    visaCase.syncLogs = visaCase.syncLogs.slice(0, 50);
    visaCase.updatedAt = finishedAt;
    persistStore();
    return { ok: true, portalCaseId: returnedPortalCaseId };
  } catch (err) {
    const finishedAt = new Date().toISOString();
    const rawMsg = err instanceof Error ? err.message : 'Portal sync request failed.';
    const safeErr = sanitizeSensitiveText(rawMsg, [credential]);
    visaCase.syncStatus = 'sync_failed';
    visaCase.lastSyncError = safeErr;
    visaCase.syncLogs.unshift({
      id: generateId('slog'),
      status: 'sync_failed',
      attemptNumber: nextAttempt,
      httpStatus: null,
      portalCaseId: visaCase.portalCaseId || null,
      message: safeErr,
      createdAt: finishedAt,
    });
    visaCase.syncLogs = visaCase.syncLogs.slice(0, 50);
    visaCase.updatedAt = finishedAt;
    persistStore();
    return { ok: false, error: safeErr };
  }
}
