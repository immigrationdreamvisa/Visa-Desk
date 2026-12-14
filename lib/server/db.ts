import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  AuditLogEntry,
  ClientCaseSummary,
  SiteFormVersion,
  SiteProfile,
  VisaCaseRecord,
} from '../types';
import type { HubDataStore, StoredAccount, StoredSession } from './store';

declare global {
  var _officeVisaSqliteDbMap: Map<string, DatabaseSync> | undefined;
}

function getDbRegistry(): Map<string, DatabaseSync> {
  if (!global._officeVisaSqliteDbMap) {
    global._officeVisaSqliteDbMap = new Map();
  }
  return global._officeVisaSqliteDbMap;
}

export function getDbFilePath(dataDir: string): string {
  return path.resolve(dataDir, 'office-visa-hub.db');
}

function parseJsonSafe<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function ensureSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;

    CREATE TABLE IF NOT EXISTS hub_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sites (
      id TEXT PRIMARY KEY,
      url TEXT NOT NULL,
      normalized_url TEXT NOT NULL UNIQUE,
      hostname TEXT NOT NULL,
      display_name TEXT NOT NULL,
      status TEXT NOT NULL,
      connection_status TEXT NOT NULL,
      active_form_version_id TEXT,
      portal_api_config_json TEXT,
      portal_read_access_json TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS form_versions (
      id TEXT PRIMARY KEY,
      site_id TEXT NOT NULL,
      version_number INTEGER NOT NULL,
      label TEXT NOT NULL,
      status TEXT NOT NULL,
      is_sample INTEGER NOT NULL,
      layout TEXT,
      steps_json TEXT NOT NULL,
      fields_json TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT,
      published_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_form_versions_site ON form_versions (site_id);

    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      user_uid TEXT,
      login_id TEXT NOT NULL,
      role TEXT NOT NULL,
      site_id TEXT,
      assigned_site_ids_json TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      token_version INTEGER NOT NULL,
      active INTEGER NOT NULL,
      portal_sync_status TEXT,
      portal_client_id TEXT,
      portal_confirmed_at TEXT,
      portal_sync_error TEXT,
      created_by TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_accounts_site_role ON accounts (site_id, role);

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      token_version INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_account ON sessions (account_id);

    CREATE TABLE IF NOT EXISTS visa_cases (
      id TEXT PRIMARY KEY,
      site_id TEXT NOT NULL,
      client_account_id TEXT NOT NULL,
      client_login_id TEXT NOT NULL,
      office_reference TEXT NOT NULL UNIQUE,
      form_version_id TEXT NOT NULL,
      form_version_number INTEGER NOT NULL,
      status TEXT NOT NULL,
      is_shared_with_client INTEGER NOT NULL,
      visa_category TEXT NOT NULL,
      application_type TEXT NOT NULL,
      field_values_json TEXT NOT NULL,
      checklist_json TEXT NOT NULL,
      documents_json TEXT NOT NULL,
      record_tag TEXT NOT NULL,
      updates_json TEXT NOT NULL,
      internal_staff_notes TEXT NOT NULL,
      reviewed_by TEXT,
      reviewed_at TEXT,
      shared_by TEXT,
      shared_at TEXT,
      published_snapshot_json TEXT,
      sync_json TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_visa_cases_site_client ON visa_cases (site_id, client_account_id);

    CREATE TABLE IF NOT EXISTS published_case_summaries (
      case_id TEXT PRIMARY KEY,
      site_id TEXT NOT NULL,
      client_account_id TEXT NOT NULL,
      office_reference TEXT NOT NULL,
      summary_json TEXT NOT NULL,
      published_by TEXT NOT NULL,
      published_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_published_summaries_site_client
      ON published_case_summaries (site_id, client_account_id);

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      site_id TEXT,
      actor_id TEXT NOT NULL,
      actor_login_id TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      site_name TEXT,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      summary TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs (created_at);

    CREATE TABLE IF NOT EXISTS portal_secrets (
      secret_key TEXT PRIMARY KEY,
      secret_value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
}

function getMeta(db: DatabaseSync, key: string): string | null {
  const row = db.prepare('SELECT value FROM hub_meta WHERE key = ?').get(key);
  return row && typeof row.value === 'string' ? row.value : null;
}

function setMeta(db: DatabaseSync, key: string, value: string): void {
  db.prepare(
    'INSERT INTO hub_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, value);
}

function writeNormalizedStore(
  db: DatabaseSync,
  store: HubDataStore,
  buildSummary?: (
    visaCase: VisaCaseRecord,
    site: SiteProfile,
    clientAccount?: StoredAccount | null
  ) => ClientCaseSummary
): number {
  const siteMap = new Map<string, SiteProfile>();
  for (const s of store.sites) siteMap.set(s.id, s);
  const accountMap = new Map<string, StoredAccount>();
  for (const a of store.accounts) accountMap.set(a.id, a);

  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec('DELETE FROM sites');
    db.exec('DELETE FROM form_versions');
    db.exec('DELETE FROM accounts');
    db.exec('DELETE FROM sessions');
    db.exec('DELETE FROM visa_cases');
    db.exec('DELETE FROM published_case_summaries');
    db.exec('DELETE FROM audit_logs');

    const insertSite = db.prepare(`
      INSERT INTO sites (
        id, url, normalized_url, hostname, display_name, status, connection_status,
        active_form_version_id, portal_api_config_json, portal_read_access_json,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const s of store.sites) {
      insertSite.run(
        s.id,
        s.url,
        s.normalizedUrl,
        s.hostname,
        s.displayName,
        s.status,
        s.connectionStatus,
        s.activeFormVersionId ?? null,
        s.portalApiConfig ? JSON.stringify(s.portalApiConfig) : null,
        s.portalReadAccess ? JSON.stringify(s.portalReadAccess) : null,
        s.createdAt,
        s.updatedAt
      );
    }

    const insertForm = db.prepare(`
      INSERT INTO form_versions (
        id, site_id, version_number, label, status, is_sample, layout,
        steps_json, fields_json, created_by, created_at, updated_at, published_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const fv of store.formVersions) {
      insertForm.run(
        fv.id,
        fv.siteId,
        fv.versionNumber,
        fv.label,
        fv.status,
        fv.isSample ? 1 : 0,
        fv.layout ?? null,
        JSON.stringify(fv.steps || []),
        JSON.stringify(fv.fields || []),
        fv.createdBy,
        fv.createdAt,
        fv.updatedAt ?? null,
        fv.publishedAt ?? null
      );
    }

    const insertAccount = db.prepare(`
      INSERT INTO accounts (
        id, user_uid, login_id, role, site_id, assigned_site_ids_json,
        password_hash, password_salt, token_version, active, portal_sync_status,
        portal_client_id, portal_confirmed_at, portal_sync_error, created_by,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const a of store.accounts) {
      insertAccount.run(
        a.id,
        a.userUid ?? null,
        a.loginId,
        a.role,
        a.siteId ?? null,
        JSON.stringify(Array.isArray(a.assignedSiteIds) ? a.assignedSiteIds : []),
        a.passwordHash,
        a.passwordSalt,
        a.tokenVersion,
        a.active ? 1 : 0,
        a.portalSyncStatus ?? null,
        a.portalClientId ?? null,
        a.portalConfirmedAt ?? null,
        a.portalSyncError ?? null,
        a.createdBy ?? null,
        a.createdAt,
        a.updatedAt
      );
    }

    const insertSession = db.prepare(`
      INSERT INTO sessions (token_hash, account_id, token_version, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?)
    `);
    for (const sess of store.sessions) {
      insertSession.run(
        sess.tokenHash,
        sess.accountId,
        sess.tokenVersion,
        sess.createdAt,
        sess.expiresAt
      );
    }

    const insertCase = db.prepare(`
      INSERT INTO visa_cases (
        id, site_id, client_account_id, client_login_id, office_reference,
        form_version_id, form_version_number, status, is_shared_with_client,
        visa_category, application_type, field_values_json, checklist_json,
        documents_json, record_tag, updates_json, internal_staff_notes,
        reviewed_by, reviewed_at, shared_by, shared_at, published_snapshot_json,
        sync_json, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertPublished = db.prepare(`
      INSERT INTO published_case_summaries (
        case_id, site_id, client_account_id, office_reference,
        summary_json, published_by, published_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    for (const c of store.cases) {
      const syncMeta = {
        syncStatus: c.syncStatus ?? 'saved_in_hub',
        portalCaseId: c.portalCaseId ?? null,
        syncIdempotencyKey: c.syncIdempotencyKey ?? `sync_${c.id}`,
        syncAttempts: typeof c.syncAttempts === 'number' ? c.syncAttempts : 0,
        lastSyncAttemptAt: c.lastSyncAttemptAt ?? null,
        lastSyncedAt: c.lastSyncedAt ?? null,
        lastSyncError: c.lastSyncError ?? null,
        syncLogs: Array.isArray(c.syncLogs) ? c.syncLogs : [],
      };
      insertCase.run(
        c.id,
        c.siteId,
        c.clientAccountId,
        c.clientLoginId,
        c.officeReference,
        c.formVersionId,
        c.formVersionNumber,
        c.status,
        c.isSharedWithClient ? 1 : 0,
        c.visaCategory,
        c.applicationType,
        JSON.stringify(c.fieldValues || {}),
        JSON.stringify(c.checklist || []),
        JSON.stringify(c.documents || []),
        c.recordTag || 'auto',
        JSON.stringify(c.updates || []),
        c.internalStaffNotes || '',
        c.reviewedBy ?? null,
        c.reviewedAt ?? null,
        c.sharedBy ?? null,
        c.sharedAt ?? null,
        c.publishedSnapshot ? JSON.stringify(c.publishedSnapshot) : null,
        JSON.stringify(syncMeta),
        c.createdBy,
        c.createdAt,
        c.updatedAt
      );

      if (c.isSharedWithClient) {
        const site = siteMap.get(c.siteId);
        const acct = accountMap.get(c.clientAccountId) || null;
        if (site && buildSummary) {
          const summary = buildSummary(c, site, acct);
          insertPublished.run(
            c.id,
            c.siteId,
            c.clientAccountId,
            c.officeReference,
            JSON.stringify(summary),
            c.publishedSnapshot?.publishedBy || c.sharedBy || c.createdBy,
            c.publishedSnapshot?.publishedAt || c.sharedAt || c.updatedAt
          );
        } else if (c.publishedSnapshot) {
          insertPublished.run(
            c.id,
            c.siteId,
            c.clientAccountId,
            c.officeReference,
            JSON.stringify(c.publishedSnapshot),
            c.publishedSnapshot.publishedBy,
            c.publishedSnapshot.publishedAt
          );
        }
      }
    }

    const insertAudit = db.prepare(`
      INSERT INTO audit_logs (
        id, site_id, actor_id, actor_login_id, actor_role, site_name,
        action, target_type, target_id, summary, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const log of store.auditLogs) {
      insertAudit.run(
        log.id,
        log.siteId ?? null,
        log.actorId,
        log.actorLoginId,
        log.actorRole,
        log.siteName ?? null,
        log.action,
        log.targetType,
        log.targetId,
        log.summary,
        log.createdAt
      );
    }

    const prevRev = Number(getMeta(db, 'store_revision') || '0');
    const nextRev = prevRev + 1;
    setMeta(db, 'case_counter', String(store.caseCounter || 0));
    setMeta(db, 'store_revision', String(nextRev));

    db.exec('COMMIT');
    return nextRev;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {}
    throw err;
  }
}

function normalizeLegacyJsonStore(rawParsed: Partial<HubDataStore>): HubDataStore {
  const sites: SiteProfile[] = Array.isArray(rawParsed.sites)
    ? rawParsed.sites.map((s) => ({
        ...s,
        connectionStatus: s.connectionStatus === 'configured' ? 'configured' : 'disconnected',
        portalApiConfig: s.portalApiConfig ?? null,
        portalReadAccess: s.portalReadAccess ?? null,
      }))
    : [];

  const formVersions: SiteFormVersion[] = Array.isArray(rawParsed.formVersions)
    ? rawParsed.formVersions.map((fv) => ({
        ...fv,
        status: fv.status === 'draft' ? 'draft' : 'published',
      }))
    : [];

  const accounts: StoredAccount[] = Array.isArray(rawParsed.accounts)
    ? rawParsed.accounts.map((a) => ({
        ...a,
        userUid:
          typeof a.userUid === 'string' && a.userUid.trim().length > 0
            ? a.userUid
            : crypto.randomBytes(16).toString('hex'),
        assignedSiteIds: Array.isArray(a.assignedSiteIds) ? a.assignedSiteIds : [],
        portalSyncStatus:
          a.portalSyncStatus ?? (a.role === 'client' ? 'unconfirmed' : 'not_applicable'),
        portalClientId: a.portalClientId ?? null,
        portalConfirmedAt: a.portalConfirmedAt ?? null,
        portalSyncError: a.portalSyncError ?? null,
      }))
    : [];

  const cases: VisaCaseRecord[] = Array.isArray(rawParsed.cases)
    ? rawParsed.cases.map((c) => ({
        ...c,
        documents: Array.isArray(c.documents) ? c.documents : [],
        updates: Array.isArray(c.updates) ? c.updates : [],
        checklist: Array.isArray(c.checklist) ? c.checklist : [],
        publishedSnapshot: c.publishedSnapshot ?? null,
        syncStatus: c.syncStatus ?? 'saved_in_hub',
        portalCaseId: c.portalCaseId ?? null,
        syncIdempotencyKey: c.syncIdempotencyKey ?? `sync_${c.id}`,
        syncAttempts: typeof c.syncAttempts === 'number' ? c.syncAttempts : 0,
        lastSyncAttemptAt: c.lastSyncAttemptAt ?? null,
        lastSyncedAt: c.lastSyncedAt ?? null,
        lastSyncError: c.lastSyncError ?? null,
        syncLogs: Array.isArray(c.syncLogs) ? c.syncLogs : [],
      }))
    : [];

  return {
    sites,
    formVersions,
    accounts,
    sessions: Array.isArray(rawParsed.sessions) ? rawParsed.sessions : [],
    cases,
    auditLogs: Array.isArray(rawParsed.auditLogs) ? rawParsed.auditLogs : [],
    caseCounter: typeof rawParsed.caseCounter === 'number' ? rawParsed.caseCounter : 0,
  };
}

function bootstrapJsonIntoSqliteIfNeeded(db: DatabaseSync, dataDir: string): void {
  const alreadyBootstrapped = getMeta(db, 'json_bootstrapped');
  if (alreadyBootstrapped === '1') return;

  const jsonFile = path.resolve(dataDir, 'office-visa-hub.json');
  const secretsFile = path.resolve(dataDir, 'portal-secrets.json');
  const siteCountRow = db.prepare('SELECT COUNT(*) AS cnt FROM sites').get();
  const hasExistingRows = Number(siteCountRow?.cnt || 0) > 0;

  if (!hasExistingRows && fs.existsSync(jsonFile)) {
    const backupStamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupDir = path.resolve(dataDir, 'backups', `pre-sqlite-${backupStamp}`);
    fs.mkdirSync(backupDir, { recursive: true, mode: 0o700 });
    fs.copyFileSync(jsonFile, path.resolve(backupDir, 'office-visa-hub.json'));
    if (fs.existsSync(secretsFile)) {
      fs.copyFileSync(secretsFile, path.resolve(backupDir, 'portal-secrets.json'));
    }

    const raw = fs.readFileSync(jsonFile, 'utf8');
    const parsed = JSON.parse(raw) as Partial<HubDataStore>;
    const normalized = normalizeLegacyJsonStore(parsed);
    writeNormalizedStore(db, normalized);
  }

  if (fs.existsSync(secretsFile)) {
    const secretCnt = Number(
      db.prepare('SELECT COUNT(*) AS cnt FROM portal_secrets').get()?.cnt || 0
    );
    if (secretCnt === 0) {
      try {
        const rawSecrets = JSON.parse(fs.readFileSync(secretsFile, 'utf8')) as Record<
          string,
          unknown
        >;
        const now = new Date().toISOString();
        const insertSecret = db.prepare(`
          INSERT INTO portal_secrets (secret_key, secret_value, updated_at)
          VALUES (?, ?, ?)
          ON CONFLICT(secret_key) DO UPDATE SET secret_value = excluded.secret_value, updated_at = excluded.updated_at
        `);
        for (const [k, v] of Object.entries(rawSecrets || {})) {
          if (typeof v === 'string' && v.length > 0) {
            insertSecret.run(k, v, now);
          }
        }
      } catch {
        // Ignore malformed legacy secrets file
      }
    }
  }

  setMeta(db, 'schema_version', '2');
  setMeta(db, 'json_bootstrapped', '1');
  if (!getMeta(db, 'store_revision')) {
    setMeta(db, 'store_revision', '1');
  }
}

function openHubDb(dataDir: string): DatabaseSync {
  const registry = getDbRegistry();
  const resolvedDir = path.resolve(dataDir);
  const existing = registry.get(resolvedDir);
  if (existing) {
    return existing;
  }

  if (!fs.existsSync(resolvedDir)) {
    fs.mkdirSync(resolvedDir, { recursive: true, mode: 0o700 });
  }
  const dbPath = getDbFilePath(resolvedDir);
  const db = new DatabaseSync(dbPath, { timeout: 5000 });
  ensureSchema(db);
  bootstrapJsonIntoSqliteIfNeeded(db, resolvedDir);
  registry.set(resolvedDir, db);
  return db;
}

export function getSqliteRevision(dataDir: string): number {
  const db = openHubDb(dataDir);
  return Number(getMeta(db, 'store_revision') || '1');
}

export function readHubStoreFromSqlite(dataDir: string): {
  store: HubDataStore;
  revision: number;
} {
  const db = openHubDb(dataDir);
  const revision = Number(getMeta(db, 'store_revision') || '1');
  const caseCounter = Number(getMeta(db, 'case_counter') || '0');

  const sites: SiteProfile[] = db
    .prepare('SELECT * FROM sites')
    .all()
    .map((r) => ({
      id: String(r.id),
      url: String(r.url),
      normalizedUrl: String(r.normalized_url),
      hostname: String(r.hostname),
      displayName: String(r.display_name),
      status: r.status === 'archived' ? 'archived' : 'active',
      connectionStatus: r.connection_status === 'configured' ? 'configured' : 'disconnected',
      activeFormVersionId: r.active_form_version_id ? String(r.active_form_version_id) : null,
      portalApiConfig: parseJsonSafe(r.portal_api_config_json, null),
      portalReadAccess: parseJsonSafe(r.portal_read_access_json, null),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));

  const formVersions: SiteFormVersion[] = db
    .prepare('SELECT * FROM form_versions')
    .all()
    .map((r) => ({
      id: String(r.id),
      siteId: String(r.site_id),
      versionNumber: Number(r.version_number),
      label: String(r.label),
      status: r.status === 'draft' ? 'draft' : 'published',
      isSample: Boolean(r.is_sample),
      layout:
        r.layout === 'single_column' || r.layout === 'two_column' ? r.layout : undefined,
      steps: parseJsonSafe(r.steps_json, []),
      fields: parseJsonSafe(r.fields_json, []),
      createdBy: String(r.created_by),
      createdAt: String(r.created_at),
      updatedAt: r.updated_at ? String(r.updated_at) : undefined,
      publishedAt: r.published_at ? String(r.published_at) : null,
    }));

  const accounts: StoredAccount[] = db
    .prepare('SELECT * FROM accounts')
    .all()
    .map((r) => ({
      id: String(r.id),
      userUid: r.user_uid ? String(r.user_uid) : crypto.randomBytes(16).toString('hex'),
      loginId: String(r.login_id),
      role:
        r.role === 'owner_admin' || r.role === 'employee_admin' ? r.role : 'client',
      siteId: r.site_id ? String(r.site_id) : null,
      assignedSiteIds: parseJsonSafe(r.assigned_site_ids_json, []),
      passwordHash: String(r.password_hash),
      passwordSalt: String(r.password_salt),
      tokenVersion: Number(r.token_version),
      active: Boolean(r.active),
      portalSyncStatus:
        (r.portal_sync_status as StoredAccount['portalSyncStatus']) || undefined,
      portalClientId: r.portal_client_id ? String(r.portal_client_id) : null,
      portalConfirmedAt: r.portal_confirmed_at ? String(r.portal_confirmed_at) : null,
      portalSyncError: r.portal_sync_error ? String(r.portal_sync_error) : null,
      createdBy: r.created_by ? String(r.created_by) : null,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));

  const sessions: StoredSession[] = db
    .prepare('SELECT * FROM sessions')
    .all()
    .map((r) => ({
      tokenHash: String(r.token_hash),
      accountId: String(r.account_id),
      tokenVersion: Number(r.token_version),
      createdAt: String(r.created_at),
      expiresAt: String(r.expires_at),
    }));

  const cases: VisaCaseRecord[] = db
    .prepare('SELECT * FROM visa_cases')
    .all()
    .map((r) => {
      const syncMeta = parseJsonSafe<Partial<VisaCaseRecord>>(r.sync_json, {});
      return {
        id: String(r.id),
        siteId: String(r.site_id),
        clientAccountId: String(r.client_account_id),
        clientLoginId: String(r.client_login_id),
        officeReference: String(r.office_reference),
        formVersionId: String(r.form_version_id),
        formVersionNumber: Number(r.form_version_number),
        status: (r.status as VisaCaseRecord['status']) || 'draft',
        isSharedWithClient: Boolean(r.is_shared_with_client),
        visaCategory: String(r.visa_category),
        applicationType: String(r.application_type),
        fieldValues: parseJsonSafe(r.field_values_json, {}),
        checklist: parseJsonSafe(r.checklist_json, []),
        documents: parseJsonSafe(r.documents_json, []),
        recordTag: (r.record_tag as VisaCaseRecord['recordTag']) || 'auto',
        updates: parseJsonSafe(r.updates_json, []),
        internalStaffNotes: String(r.internal_staff_notes || ''),
        reviewedBy: r.reviewed_by ? String(r.reviewed_by) : null,
        reviewedAt: r.reviewed_at ? String(r.reviewed_at) : null,
        sharedBy: r.shared_by ? String(r.shared_by) : null,
        sharedAt: r.shared_at ? String(r.shared_at) : null,
        publishedSnapshot: parseJsonSafe(r.published_snapshot_json, null),
        syncStatus: syncMeta.syncStatus ?? 'saved_in_hub',
        portalCaseId: syncMeta.portalCaseId ?? null,
        syncIdempotencyKey: syncMeta.syncIdempotencyKey ?? `sync_${String(r.id)}`,
        syncAttempts: typeof syncMeta.syncAttempts === 'number' ? syncMeta.syncAttempts : 0,
        lastSyncAttemptAt: syncMeta.lastSyncAttemptAt ?? null,
        lastSyncedAt: syncMeta.lastSyncedAt ?? null,
        lastSyncError: syncMeta.lastSyncError ?? null,
        syncLogs: Array.isArray(syncMeta.syncLogs) ? syncMeta.syncLogs : [],
        createdBy: String(r.created_by),
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      };
    });

  const auditLogs: AuditLogEntry[] = db
    .prepare('SELECT * FROM audit_logs')
    .all()
    .map((r) => ({
      id: String(r.id),
      siteId: r.site_id ? String(r.site_id) : null,
      actorId: String(r.actor_id),
      actorLoginId: String(r.actor_login_id),
      actorRole: (r.actor_role as AuditLogEntry['actorRole']) || 'owner_admin',
      siteName: r.site_name ? String(r.site_name) : null,
      action: String(r.action),
      targetType: (r.target_type as AuditLogEntry['targetType']) || 'case',
      targetId: String(r.target_id),
      summary: String(r.summary),
      createdAt: String(r.created_at),
    }));

  return {
    store: {
      sites,
      formVersions,
      accounts,
      sessions,
      cases,
      auditLogs,
      caseCounter,
    },
    revision,
  };
}

export function writeHubStoreToSqlite(
  dataDir: string,
  store: HubDataStore,
  buildSummary?: (
    visaCase: VisaCaseRecord,
    site: SiteProfile,
    clientAccount?: StoredAccount | null
  ) => ClientCaseSummary
): number {
  const db = openHubDb(dataDir);
  return writeNormalizedStore(db, store, buildSummary);
}

export function getPublishedCaseSummariesFromSqlite(
  dataDir: string,
  siteId: string,
  clientAccountId: string
): ClientCaseSummary[] {
  const db = openHubDb(dataDir);
  const rows = db
    .prepare(
      'SELECT summary_json FROM published_case_summaries WHERE site_id = ? AND client_account_id = ? ORDER BY published_at DESC'
    )
    .all(siteId, clientAccountId);

  const out: ClientCaseSummary[] = [];
  for (const row of rows) {
    const parsed = parseJsonSafe<ClientCaseSummary | null>(row.summary_json, null);
    if (parsed && parsed.id && parsed.siteId === siteId) {
      out.push(parsed);
    }
  }
  return out;
}

export function getSecretFromSqlite(dataDir: string, secretKey: string): string | null {
  const db = openHubDb(dataDir);
  const row = db
    .prepare('SELECT secret_value FROM portal_secrets WHERE secret_key = ?')
    .get(secretKey);
  return row && typeof row.secret_value === 'string' && row.secret_value.length > 0
    ? row.secret_value
    : null;
}

export function setSecretInSqlite(dataDir: string, secretKey: string, secretValue: string): void {
  const db = openHubDb(dataDir);
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO portal_secrets (secret_key, secret_value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(secret_key) DO UPDATE SET secret_value = excluded.secret_value, updated_at = excluded.updated_at`
  ).run(secretKey, secretValue, now);
}

export function deleteSecretFromSqlite(dataDir: string, secretKey: string): void {
  const db = openHubDb(dataDir);
  db.prepare('DELETE FROM portal_secrets WHERE secret_key = ?').run(secretKey);
}
