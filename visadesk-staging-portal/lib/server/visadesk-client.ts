import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import type { PortalCaseSummary, PortalSessionUser, PortalSiteInfo } from '../types';

export const PORTAL_SESSION_COOKIE = 'vd_staging_portal_session';
export const DEFAULT_DISCLAIMER =
  'Office case summary only — not an official visa decision.';

export interface ConfiguredPortalSite {
  siteId: string;
  portalKey: string;
  label: string;
}

interface PortalServerConfig {
  configured: boolean;
  baseUrl: string;
  sites: ConfiguredPortalSite[];
  portalOrigin: string;
  missingVars: string[];
}

interface SealedSessionPayload {
  token: string;
  expiresAt: string;
  user: PortalSessionUser;
}

function isRealValue(val: string): boolean {
  return Boolean(val) && !val.startsWith('replace_with_');
}

export function getPortalServerConfig(): PortalServerConfig {
  // Prefer Vercel Services binding URL (VISADESK_API_URL) at runtime; fall back to VISADESK_BASE_URL for standalone local dev.
  const baseUrl = (process.env.VISADESK_API_URL || process.env.VISADESK_BASE_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const explicitOrigin = (process.env.VISADESK_PORTAL_ORIGIN || '').trim();
  const vercelHost = (
    process.env.VERCEL_PROJECT_PRODUCTION_URL ||
    process.env.VERCEL_URL ||
    ''
  ).trim();
  const portalOrigin =
    explicitOrigin ||
    (vercelHost ? `https://${vercelHost.replace(/^https?:\/\//, '')}` : '') ||
    (process.env.NODE_ENV !== 'production' ? 'http://localhost:3100' : '');

  const sites: ConfiguredPortalSite[] = [];
  const addSiteIfValid = (rawId: string | undefined, rawKey: string | undefined, rawLabel: string) => {
    const id = (rawId || '').trim();
    const key = (rawKey || '').trim();
    if (!isRealValue(id) || !isRealValue(key)) return;
    if (sites.some((s) => s.siteId === id)) return;
    sites.push({ siteId: id, portalKey: key, label: rawLabel });
  };

  const primaryId = (process.env.VISADESK_SITE_ID || '').trim();
  const primaryDefaultLabel =
    (process.env.VISADESK_SITE_LABEL || '').trim() ||
    (primaryId === 'site_0ba7ada4290e6500'
      ? 'Canada'
      : primaryId === 'site_6341fba5e211c42d'
        ? 'Newzeland'
        : 'Office Site');

  addSiteIfValid(process.env.VISADESK_SITE_ID, process.env.VISADESK_PORTAL_KEY, primaryDefaultLabel);
  addSiteIfValid(
    process.env.VISADESK_CANADA_SITE_ID,
    process.env.VISADESK_CANADA_PORTAL_KEY,
    (process.env.VISADESK_CANADA_SITE_LABEL || 'Canada').trim()
  );
  addSiteIfValid(
    process.env.VISADESK_NZ_SITE_ID,
    process.env.VISADESK_NZ_PORTAL_KEY,
    (process.env.VISADESK_NZ_SITE_LABEL || 'Newzeland').trim()
  );

  const missingVars: string[] = [];
  if (!baseUrl) missingVars.push('VISADESK_API_URL (or VISADESK_BASE_URL)');
  if (sites.length === 0) {
    missingVars.push('VISADESK_SITE_ID', 'VISADESK_PORTAL_KEY');
  }

  return {
    configured: missingVars.length === 0,
    baseUrl,
    sites,
    portalOrigin,
    missingVars,
  };
}

export function getPublicSiteOptions(): Array<{ siteId: string; label: string }> {
  return getPortalServerConfig().sites.map(({ siteId, label }) => ({ siteId, label }));
}

export function resolveConfiguredSite(requestedSiteId?: string): ConfiguredPortalSite | null {
  const cfg = getPortalServerConfig();
  if (cfg.sites.length === 0) return null;
  const cleanId = (requestedSiteId || '').trim();
  if (!cleanId) return cfg.sites[0];
  return cfg.sites.find((s) => s.siteId === cleanId) || null;
}

function getSealKey(cfg: PortalServerConfig): Buffer {
  const firstSite = cfg.sites[0];
  const secretSource =
    (process.env.PORTAL_SESSION_SECRET || '').trim() ||
    `${firstSite?.portalKey || ''}:${firstSite?.siteId || ''}:visadesk-staging-portal`;
  return crypto.createHash('sha256').update(secretSource, 'utf8').digest();
}

export function sealSessionPayload(payload: SealedSessionPayload): string {
  const cfg = getPortalServerConfig();
  const key = getSealKey(cfg);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = JSON.stringify(payload);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function unsealSessionPayload(rawCookie: string | undefined): SealedSessionPayload | null {
  if (!rawCookie) return null;
  const parts = rawCookie.split('.');
  if (parts.length !== 3) return null;
  const [ivB64, tagB64, dataB64] = parts;
  const cfg = getPortalServerConfig();
  if (!cfg.configured) return null;

  try {
    const key = getSealKey(cfg);
    const iv = Buffer.from(ivB64, 'base64url');
    const tag = Buffer.from(tagB64, 'base64url');
    const ciphertext = Buffer.from(dataB64, 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(decrypted) as SealedSessionPayload;
    if (!parsed?.token || !parsed?.user?.id || parsed.user.role !== 'client') {
      return null;
    }
    if (parsed.expiresAt && new Date(parsed.expiresAt).getTime() <= Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function getSealedSessionFromCookies(): Promise<SealedSessionPayload | null> {
  const cookieStore = await cookies();
  return unsealSessionPayload(cookieStore.get(PORTAL_SESSION_COOKIE)?.value);
}

export async function hasSessionCookie(): Promise<boolean> {
  const cookieStore = await cookies();
  return Boolean(cookieStore.get(PORTAL_SESSION_COOKIE)?.value);
}

export async function getValidServerSession(): Promise<SealedSessionPayload | null> {
  const session = await getSealedSessionFromCookies();
  if (!session) return null;

  const upstream = await callVisaDeskPortalApi<{
    user?: { id: string; loginId: string; role: string; siteId: string | null };
  }>('/api/portal/v1/auth/me', {
    method: 'GET',
    siteId: session.user.siteId,
    token: session.token,
  });

  if (
    !upstream.ok ||
    !upstream.data.user ||
    upstream.data.user.role !== 'client' ||
    upstream.data.user.siteId !== session.user.siteId
  ) {
    return null;
  }

  return session;
}

export async function callVisaDeskPortalApi<T>(
  endpointPath: string,
  options: {
    method?: 'GET' | 'POST';
    siteId?: string;
    token?: string;
    body?: Record<string, unknown>;
  } = {}
): Promise<{ ok: boolean; status: number; data: T & { error?: string } }> {
  const cfg = getPortalServerConfig();
  if (!cfg.configured) {
    return {
      ok: false,
      status: 503,
      data: {
        error: `Portal is not yet connected to VisaDesk. Missing server env vars: ${cfg.missingVars.join(', ')}.`,
      } as T & { error?: string },
    };
  }

  const targetSite = resolveConfiguredSite(options.siteId);
  if (!targetSite) {
    return {
      ok: false,
      status: 400,
      data: { error: 'Requested office site is not configured on this portal.' } as T & {
        error?: string;
      },
    };
  }

  const headers: Record<string, string> = {
    'X-Site-Id': targetSite.siteId,
    'X-Portal-Key': targetSite.portalKey,
  };
  if (cfg.portalOrigin) {
    headers.Origin = cfg.portalOrigin;
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.body) {
    headers['Content-Type'] = 'application/json';
  }

  try {
    const normalizedBase = cfg.baseUrl.endsWith('/') ? cfg.baseUrl : `${cfg.baseUrl}/`;
    const targetUrl = new URL(endpointPath.replace(/^\/+/, ''), normalizedBase);
    const res = await fetch(targetUrl, {
      method: options.method || 'GET',
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: 'no-store',
    });
    const json = (await res.json().catch(() => ({}))) as T & { error?: string };
    return { ok: res.ok, status: res.status, data: json };
  } catch {
    return {
      ok: false,
      status: 502,
      data: {
        error: 'Could not reach the VisaDesk server. Verify VISADESK_BASE_URL is running.',
      } as T & { error?: string },
    };
  }
}

/** Remove document/PDF entries strictly — this portal exposes published case summaries only */
export function sanitizeCaseSummaries(
  rawCases: Array<Record<string, unknown>> | undefined
): PortalCaseSummary[] {
  if (!Array.isArray(rawCases)) return [];
  return rawCases.map((raw) => {
    const vr = (raw.visaRecord && typeof raw.visaRecord === 'object'
      ? raw.visaRecord
      : {}) as Record<string, unknown>;
    const latestUpdateRaw =
      vr.latestUpdate && typeof vr.latestUpdate === 'object'
        ? (vr.latestUpdate as Record<string, unknown>)
        : {};

    return {
      id: String(raw.id || ''),
      siteId: String(raw.siteId || ''),
      siteName: String(raw.siteName || ''),
      siteHostname: String(raw.siteHostname || ''),
      officeReference: String(raw.officeReference || ''),
      visaCategory: String(raw.visaCategory || ''),
      applicationType: String(raw.applicationType || ''),
      statusLabel: String(raw.statusLabel || 'Published Office Summary'),
      visaRecord: {
        _id: String(vr._id || ''),
        applicationType: String(vr.applicationType || ''),
        clientLoginId: String(vr.clientLoginId || ''),
        familyName: String(vr.familyName || ''),
        givenNames: String(vr.givenNames || ''),
        visaorigin: String(vr.visaorigin || ''),
        visaType: String(vr.visaType || ''),
        recordSection: String(vr.recordSection || 'case'),
        biometricsNumber: String(vr.biometricsNumber || ''),
        dateOfBiometricsEnrolment: String(vr.dateOfBiometricsEnrolment || ''),
        biometricsExpiryDate: String(vr.biometricsExpiryDate || ''),
        uci: String(vr.uci || ''),
        applicationNumber: String(vr.applicationNumber || ''),
        receiveDate: String(vr.receiveDate || ''),
        medicalExaminationPassDate: String(vr.medicalExaminationPassDate || ''),
        documentReviewDate: String(vr.documentReviewDate || ''),
        latestUpdate: {
          _id: String(latestUpdateRaw._id || ''),
          date: String(latestUpdateRaw.date || ''),
          status: String(latestUpdateRaw.status || ''),
          content: String(latestUpdateRaw.content || ''),
        },
        extraFields:
          vr.extraFields && typeof vr.extraFields === 'object'
            ? (vr.extraFields as Record<string, string | boolean>)
            : {},
        createdAt: String(vr.createdAt || ''),
        updatedAt: String(vr.updatedAt || ''),
      },
      checklist: Array.isArray(raw.checklist)
        ? (raw.checklist as PortalCaseSummary['checklist'])
        : [],
      checklistCompletedCount: Number(raw.checklistCompletedCount || 0),
      checklistTotalCount: Number(raw.checklistTotalCount || 0),
      sharedUpdates: Array.isArray(raw.sharedUpdates)
        ? (raw.sharedUpdates as PortalCaseSummary['sharedUpdates'])
        : [],
      sharedAt: String(raw.sharedAt || ''),
      updatedAt: String(raw.updatedAt || ''),
      disclaimer: String(raw.disclaimer || DEFAULT_DISCLAIMER),
    };
  });
}

export async function fetchServerCasesSnapshot(): Promise<{
  authenticated: boolean;
  user: PortalSessionUser | null;
  site: PortalSiteInfo | null;
  disclaimer: string;
  cases: PortalCaseSummary[];
  error: string | null;
}> {
  const session = await getSealedSessionFromCookies();
  if (!session) {
    return {
      authenticated: false,
      user: null,
      site: null,
      disclaimer: DEFAULT_DISCLAIMER,
      cases: [],
      error: null,
    };
  }

  const upstream = await callVisaDeskPortalApi<{
    site?: PortalSiteInfo;
    disclaimer?: string;
    cases?: Array<Record<string, unknown>>;
  }>('/api/portal/v1/cases', {
    method: 'GET',
    siteId: session.user.siteId,
    token: session.token,
  });

  if (upstream.status === 401 || upstream.status === 403) {
    return {
      authenticated: false,
      user: null,
      site: null,
      disclaimer: DEFAULT_DISCLAIMER,
      cases: [],
      error: null,
    };
  }

  if (!upstream.ok) {
    return {
      authenticated: true,
      user: session.user,
      site: null,
      disclaimer: DEFAULT_DISCLAIMER,
      cases: [],
      error: upstream.data.error || 'Could not load published case summaries from VisaDesk.',
    };
  }

  return {
    authenticated: true,
    user: session.user,
    site: upstream.data.site || null,
    disclaimer: upstream.data.disclaimer || DEFAULT_DISCLAIMER,
    cases: sanitizeCaseSummaries(upstream.data.cases),
    error: null,
  };
}
