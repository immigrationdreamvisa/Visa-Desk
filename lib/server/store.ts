import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { isCanadaSiteProfile, isNewZealandSiteProfile } from '../validation';
import {
  deleteSecretFromSqlite,
  getPublishedCaseSummariesFromSqlite,
  getSecretFromSqlite,
  getSqliteRevision,
  readHubStoreFromSqlite,
  setSecretInSqlite,
  writeHubStoreToSqlite,
} from './db';
import type {
  AccountPublic,
  AccountRole,
  AuditLogEntry,
  ClientCaseSummary,
  PortalAccountSyncStatus,
  PublishedCaseSnapshot,
  SessionUser,
  SiteFormVersion,
  SiteProfile,
  VisaCaseRecord,
} from '../types';

export interface StoredAccount {
  id: string;
  userUid?: string;
  loginId: string;
  role: AccountRole;
  siteId: string | null;
  assignedSiteIds: string[];
  passwordHash: string;
  passwordSalt: string;
  tokenVersion: number;
  active: boolean;
  portalSyncStatus?: PortalAccountSyncStatus;
  portalClientId?: string | null;
  portalConfirmedAt?: string | null;
  portalSyncError?: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StoredSession {
  tokenHash: string;
  accountId: string;
  tokenVersion: number;
  createdAt: string;
  expiresAt: string;
}

export interface HubDataStore {
  sites: SiteProfile[];
  formVersions: SiteFormVersion[];
  accounts: StoredAccount[];
  sessions: StoredSession[];
  cases: VisaCaseRecord[];
  auditLogs: AuditLogEntry[];
  caseCounter: number;
}

const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

function getDataDir(): string {
  const custom = (process.env.HUB_DATA_DIR || '').trim();
  return custom ? path.resolve(custom) : path.resolve(process.cwd(), '.data');
}

export function getUploadsDir(): string {
  return path.resolve(getDataDir(), 'uploads');
}

export function resolveSafeUploadPath(fileName: string): string | null {
  const clean = path.basename(String(fileName || '').trim());
  if (!clean || !/^[a-zA-Z0-9._-]+$/.test(clean)) return null;
  const dir = getUploadsDir();
  const full = path.resolve(dir, clean);
  if (!full.startsWith(dir + path.sep)) return null;
  return full;
}

declare global {
  var _officeVisaHubStore: HubDataStore | undefined;
  var _officeVisaHubDataDir: string | undefined;
  var _officeVisaHubRevision: number | undefined;
}

export function getStore(): HubDataStore {
  const currentDir = getDataDir();
  const dbRevision = getSqliteRevision(currentDir);
  if (
    global._officeVisaHubStore &&
    global._officeVisaHubDataDir === currentDir &&
    global._officeVisaHubRevision === dbRevision
  ) {
    return global._officeVisaHubStore;
  }

  const loaded = readHubStoreFromSqlite(currentDir);
  global._officeVisaHubStore = loaded.store;
  global._officeVisaHubDataDir = currentDir;
  global._officeVisaHubRevision = loaded.revision;
  return global._officeVisaHubStore;
}

export function persistStore(): void {
  const store = getStore();
  const dataDir = getDataDir();
  try {
    const nextRev = writeHubStoreToSqlite(dataDir, store, serializeClientCaseSummary);
    global._officeVisaHubRevision = nextRev;
  } catch (err) {
    console.error('Failed to persist hub SQLite store:', err);
  }
}

export function getPublishedCaseSummariesForClient(
  siteId: string,
  clientAccountId: string
): ClientCaseSummary[] {
  return getPublishedCaseSummariesFromSqlite(getDataDir(), siteId, clientAccountId);
}

export function getPortalApiCredential(siteId: string): string | null {
  return getSecretFromSqlite(getDataDir(), siteId);
}

export function setPortalApiCredential(siteId: string, credential: string): void {
  setSecretInSqlite(getDataDir(), siteId, credential);
}

export function deletePortalApiCredential(siteId: string): void {
  deleteSecretFromSqlite(getDataDir(), siteId);
}

export function getPortalReadKey(siteId: string): string | null {
  return getSecretFromSqlite(getDataDir(), `portal_read_${siteId}`);
}

export function setPortalReadKey(siteId: string, portalKey: string): void {
  setSecretInSqlite(getDataDir(), `portal_read_${siteId}`, portalKey);
}

export function deletePortalReadKey(siteId: string): void {
  deleteSecretFromSqlite(getDataDir(), `portal_read_${siteId}`);
}

export function sanitizeSensitiveText(input: string, extraSecrets: string[] = []): string {
  let out = String(input || '').slice(0, 500);
  out = out.replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]');
  out = out.replace(/(password|passwd|token|secret|api[_-]?key)\s*[:=]\s*\S+/gi, '$1=[REDACTED]');
  for (const s of extraSecrets) {
    if (s && s.length >= 4 && out.includes(s)) {
      out = out.split(s).join('[REDACTED]');
    }
  }
  return out;
}

export function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

export function generateUserUid(): string {
  return crypto.randomBytes(16).toString('hex');
}

export function hashPassword(password: string): { hash: string; salt: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyPassword(password: string, expectedHash: string, salt: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expectedBuf = Buffer.from(expectedHash, 'hex');
    if (derived.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(derived, expectedBuf);
  } catch {
    return false;
  }
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function constantTimeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function serializeAccount(account: StoredAccount): AccountPublic {
  return {
    id: account.id,
    userUid: account.userUid,
    loginId: account.loginId,
    role: account.role,
    siteId: account.siteId,
    assignedSiteIds: [...account.assignedSiteIds],
    active: account.active,
    tokenVersion: account.tokenVersion,
    portalSyncStatus:
      account.portalSyncStatus ?? (account.role === 'client' ? 'unconfirmed' : 'not_applicable'),
    portalClientId: account.portalClientId ?? null,
    portalConfirmedAt: account.portalConfirmedAt ?? null,
    portalSyncError: account.portalSyncError ?? null,
    createdBy: account.createdBy,
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
  };
}

export function toSessionUser(account: StoredAccount): SessionUser {
  return {
    id: account.id,
    loginId: account.loginId,
    role: account.role,
    siteId: account.siteId,
    assignedSiteIds: [...account.assignedSiteIds],
  };
}

export function createSessionForAccount(account: StoredAccount): { token: string; expiresAt: string } {
  const store = getStore();
  const now = Date.now();
  // Clean expired sessions opportunistically
  store.sessions = store.sessions.filter((s) => new Date(s.expiresAt).getTime() > now);

  const rawToken = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(now + SESSION_TTL_MS).toISOString();
  store.sessions.push({
    tokenHash: hashToken(rawToken),
    accountId: account.id,
    tokenVersion: account.tokenVersion,
    createdAt: new Date(now).toISOString(),
    expiresAt,
  });
  persistStore();
  return { token: rawToken, expiresAt };
}

export function revokeSessionByToken(rawToken: string): void {
  const store = getStore();
  const h = hashToken(rawToken);
  store.sessions = store.sessions.filter((s) => s.tokenHash !== h);
  persistStore();
}

export function invalidateAllSessionsForAccount(accountId: string): void {
  const store = getStore();
  store.sessions = store.sessions.filter((s) => s.accountId !== accountId);
  persistStore();
}

export const ADMIN_SESSION_COOKIE = 'ovh_admin_session';
export const CLIENT_SESSION_COOKIE = 'ovh_client_session';

export function getAuthorizedAccountFromToken(rawToken: string | null | undefined): StoredAccount | null {
  if (!rawToken || rawToken.length < 32) return null;

  const store = getStore();
  const h = hashToken(rawToken);
  const session = store.sessions.find((s) => s.tokenHash === h);
  if (!session) return null;

  if (new Date(session.expiresAt).getTime() <= Date.now()) {
    store.sessions = store.sessions.filter((s) => s.tokenHash !== h);
    persistStore();
    return null;
  }

  const account = store.accounts.find((a) => a.id === session.accountId);
  if (!account || !account.active) return null;

  // Enforce immediate session invalidation if admin reset password
  if (account.tokenVersion !== session.tokenVersion) {
    store.sessions = store.sessions.filter((s) => s.tokenHash !== h);
    persistStore();
    return null;
  }

  return account;
}

export function getAuthorizedAccountFromHeader(authHeader: string | null): StoredAccount | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const rawToken = authHeader.slice('Bearer '.length).trim();
  return getAuthorizedAccountFromToken(rawToken);
}

export function getAuthorizedAccountFromRequest(
  req: { headers: Headers; cookies: { get: (name: string) => { value: string } | undefined } },
  scope: 'admin' | 'client' = 'admin'
): StoredAccount | null {
  const fromHeader = getAuthorizedAccountFromHeader(req.headers.get('authorization'));
  if (fromHeader) {
    if (scope === 'admin' && fromHeader.role === 'client') return null;
    if (scope === 'client' && fromHeader.role !== 'client') return null;
    return fromHeader;
  }
  const cookieName = scope === 'client' ? CLIENT_SESSION_COOKIE : ADMIN_SESSION_COOKIE;
  const cookieToken = req.cookies.get(cookieName)?.value || null;
  const fromCookie = getAuthorizedAccountFromToken(cookieToken);
  if (!fromCookie) return null;
  if (scope === 'admin' && fromCookie.role === 'client') return null;
  if (scope === 'client' && fromCookie.role !== 'client') return null;
  return fromCookie;
}

export function canStaffAccessSite(account: StoredAccount, siteId: string): boolean {
  if (account.role === 'owner_admin') return true;
  if (account.role === 'employee_admin') {
    return account.assignedSiteIds.includes(siteId);
  }
  return false;
}

export function getAccessibleSites(account: StoredAccount): SiteProfile[] {
  const store = getStore();
  if (account.role === 'owner_admin') {
    return store.sites;
  }
  if (account.role === 'employee_admin') {
    return store.sites.filter((s) => account.assignedSiteIds.includes(s.id));
  }
  return [];
}

export function appendAuditLog(params: {
  actor: Pick<StoredAccount, 'id' | 'loginId' | 'role'>;
  siteId?: string | null;
  action: string;
  targetType: AuditLogEntry['targetType'];
  targetId: string;
  summary: string;
}): AuditLogEntry {
  const store = getStore();
  const site = params.siteId ? store.sites.find((s) => s.id === params.siteId) : null;
  const entry: AuditLogEntry = {
    id: generateId('aud'),
    actorId: params.actor.id,
    actorLoginId: params.actor.loginId,
    actorRole: params.actor.role,
    siteId: params.siteId ?? null,
    siteName: site?.displayName ?? null,
    action: params.action,
    targetType: params.targetType,
    targetId: params.targetId,
    summary: params.summary.slice(0, 500),
    createdAt: new Date().toISOString(),
  };
  store.auditLogs.unshift(entry);
  if (store.auditLogs.length > 1000) {
    store.auditLogs = store.auditLogs.slice(0, 1000);
  }
  persistStore();
  return entry;
}

export function buildPublishedSnapshot(
  visaCase: VisaCaseRecord,
  publishedBy: string,
  publishedAt: string
): PublishedCaseSnapshot {
  const sharedUpdates = visaCase.updates
    .filter((u) => u.isSharedWithClient)
    .map((u) => ({
      id: u.id,
      message: u.message,
      createdAt: u.createdAt,
      label: 'Office Update' as const,
    }));

  return {
    visaCategory: visaCase.visaCategory,
    applicationType: visaCase.applicationType,
    fieldValues: { ...visaCase.fieldValues },
    checklist: visaCase.checklist.map((item) => ({ ...item })),
    documents: (visaCase.documents || []).map((doc) => ({ ...doc })),
    recordTag: visaCase.recordTag || 'auto',
    sharedUpdates,
    publishedAt,
    publishedBy,
  };
}

export function serializeClientCaseSummary(
  visaCase: VisaCaseRecord,
  site: SiteProfile,
  clientAccount?: StoredAccount | null
): ClientCaseSummary {
  const snap = visaCase.publishedSnapshot || null;
  const activeChecklist = snap ? snap.checklist : visaCase.checklist;
  const completedCount = activeChecklist.filter((c) => c.completed).length;
  const totalCount = activeChecklist.length;
  const sharedUpdates = snap
    ? snap.sharedUpdates
    : visaCase.updates
        .filter((u) => u.isSharedWithClient)
        .map((u) => ({
          id: u.id,
          message: u.message,
          createdAt: u.createdAt,
          label: 'Office Update' as const,
        }));

  const fv = snap ? snap.fieldValues || {} : visaCase.fieldValues || {};
  const isCanada = isCanadaSiteProfile(site);
  const isNewZealand = isNewZealandSiteProfile(site);
  const rawDocs = snap ? snap.documents || [] : visaCase.documents || [];
  const docs = rawDocs.map((d) => ({
    _id: d.id,
    name: d.documentName || d.fileName,
    url: d.url || '',
    fileName: d.fileName,
  }));

  const latestUpdateContent = String(
    fv.latestUpdateContent ?? fv.officeUpdateNote ?? sharedUpdates[0]?.message ?? ''
  );
  const latestUpdateStatus = String(fv.latestUpdateStatus ?? fv.initialStatus ?? '');
  const latestUpdateDate = String(fv.latestUpdateDate ?? '');
  const visaCategoryVal = snap ? snap.visaCategory : visaCase.visaCategory;
  const applicationTypeVal = snap ? snap.applicationType : visaCase.applicationType;
  const visaType = String(fv.visaType ?? fv.visaCategory ?? visaCategoryVal ?? '');
  const applicationType = String(fv.applicationType ?? applicationTypeVal ?? 'visa');
  const activeTag = snap ? snap.recordTag : visaCase.recordTag;

  let recordSection: 'ca:LMIA' | 'ca:ppr' | 'ca:visa' | 'nz:visa' | 'case' = isCanada
    ? 'ca:visa'
    : isNewZealand
      ? 'nz:visa'
      : 'case';
  if (activeTag && activeTag !== 'auto') {
    recordSection = activeTag;
  } else if (isCanada) {
    const classifierText = [
      ...docs.map((d) => `${d.name} ${d.fileName || ''}`),
      latestUpdateContent,
      latestUpdateStatus,
      visaType,
    ]
      .join(' ')
      .toLowerCase();
    if (
      classifierText.includes('passport request') ||
      /\bppr\b/.test(classifierText) ||
      classifierText.includes('request your passport')
    ) {
      recordSection = 'ca:ppr';
    } else if (
      classifierText.includes('lmia') ||
      classifierText.includes('esdc') ||
      classifierText.includes('service canada')
    ) {
      recordSection = 'ca:LMIA';
    } else {
      recordSection = 'ca:visa';
    }
  }

  const publishedAt = snap?.publishedAt || visaCase.sharedAt || visaCase.updatedAt;

  return {
    id: visaCase.id,
    siteId: visaCase.siteId,
    siteName: site.displayName,
    siteHostname: site.hostname,
    officeReference: visaCase.officeReference,
    visaCategory: visaCategoryVal || 'Office Visa Record',
    applicationType: applicationTypeVal || 'Internal Case File',
    statusLabel: 'Published Office Summary',
    disclaimer: 'Office case summary only — not an official visa decision.',
    visaRecord: {
      _id: visaCase.id,
      applicationType,
      userId: clientAccount?.userUid || visaCase.clientAccountId,
      clientLoginId: visaCase.clientLoginId,
      familyName: String(fv.familyName ?? ''),
      givenNames: String(fv.givenName ?? fv.givenNames ?? fv.fullLegalName ?? ''),
      visaorigin: isCanada ? 'ca' : isNewZealand ? 'nz' : site.hostname,
      visaType,
      recordSection,
      document: docs,
      biometricsNumber: String(fv.biometricsNumber ?? ''),
      dateOfBiometricsEnrolment: String(
        fv.biometricsEnrolmentDate ?? fv.dateOfBiometricsEnrolment ?? ''
      ),
      biometricsExpiryDate: String(fv.biometricsExpiryDate ?? ''),
      uci: String(fv.uci ?? ''),
      applicationNumber: String(fv.applicationNumber ?? ''),
      receiveDate: String(fv.receiveDate ?? ''),
      medicalExaminationPassDate: String(
        fv.medicalExamPassDate ?? fv.medicalExaminationPassDate ?? ''
      ),
      documentReviewDate: String(fv.documentReviewDate ?? ''),
      latestUpdate: {
        _id: sharedUpdates[0]?.id || `upd_${visaCase.id}`,
        date: latestUpdateDate,
        status: latestUpdateStatus,
        content: latestUpdateContent,
      },
      extraFields: { ...fv },
      createdAt: visaCase.createdAt,
      updatedAt: publishedAt,
    },
    checklist: activeChecklist.map((item) => ({
      id: item.id,
      label: item.label,
      completed: item.completed,
    })),
    checklistCompletedCount: completedCount,
    checklistTotalCount: totalCount,
    sharedUpdates,
    sharedAt: publishedAt,
    updatedAt: publishedAt,
  };
}

function stripMatchingQuotes(raw: string): string {
  const s = raw.trim();
  if (
    (s.startsWith('"') && s.endsWith('"') && s.length >= 2) ||
    (s.startsWith("'") && s.endsWith("'") && s.length >= 2)
  ) {
    return s.slice(1, -1);
  }
  return s;
}

function readEnvLocalOverrides(): Record<string, string> {
  if (process.env.VERCEL) return {};
  try {
    const envPath = path.resolve(process.cwd(), '.env.local');
    if (!fs.existsSync(envPath)) return {};
    const out: Record<string, string> = {};
    for (const rawLine of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq === -1) continue;
      const key = line.slice(0, eq).trim();
      const val = stripMatchingQuotes(line.slice(eq + 1));
      if (key) out[key] = val;
    }
    return out;
  } catch {
    return {};
  }
}

export function getConfiguredEnvOwnerCredentials(): { envId: string; envPass: string } | null {
  const fileOverrides = readEnvLocalOverrides();
  const envPass = stripMatchingQuotes(
    fileOverrides.HUB_OWNER_ADMIN_PASSWORD ?? process.env.HUB_OWNER_ADMIN_PASSWORD ?? ''
  ).trim();
  if (!envPass) return null;
  const envId =
    stripMatchingQuotes(
      fileOverrides.HUB_OWNER_ADMIN_ID ?? process.env.HUB_OWNER_ADMIN_ID ?? 'owner'
    ).trim() || 'owner';
  return { envId, envPass };
}

export function hasEnvOwnerCredentials(): boolean {
  return Boolean(getConfiguredEnvOwnerCredentials());
}

export function hasClaimedOwnerAccount(): boolean {
  const store = getStore();
  return store.accounts.some((a) => a.role === 'owner_admin' && a.active);
}

export function getOrCreateOwnerAccountForEnvOrFirebase(
  loginId: string,
  verifiedPlainPassword?: string
): StoredAccount {
  const store = getStore();
  const existing = store.accounts.find(
    (a) =>
      a.role === 'owner_admin' &&
      a.active &&
      a.loginId.toLowerCase() === loginId.toLowerCase()
  );
  if (existing) {
    if (
      verifiedPlainPassword &&
      !verifyPassword(verifiedPlainPassword, existing.passwordHash, existing.passwordSalt)
    ) {
      const { hash, salt } = hashPassword(verifiedPlainPassword);
      existing.passwordHash = hash;
      existing.passwordSalt = salt;
      existing.updatedAt = new Date().toISOString();
      persistStore();
    }
    return existing;
  }

  if (loginId === 'demo-admin') {
    const anyOwner = store.accounts.find((a) => a.role === 'owner_admin' && a.active);
    if (anyOwner) return anyOwner;
  }

  const now = new Date().toISOString();
  const secretInput = verifiedPlainPassword || crypto.randomBytes(24).toString('hex');
  const { hash, salt } = hashPassword(secretInput);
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
    createdBy: 'system',
    createdAt: now,
    updatedAt: now,
  };
  store.accounts.push(owner);
  persistStore();
  return owner;
}
