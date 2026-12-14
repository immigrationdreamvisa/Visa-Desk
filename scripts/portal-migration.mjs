#!/usr/bin/env node
/**
 * Staging / Cutover Backup, Migration & Rollback Tool for VisaDesk (Office Visa Case Hub).
 *
 * Zero plaintext credentials are ever written to logs or backup manifests.
 *
 * Commands:
 *   node scripts/portal-migration.mjs backup  [--data-dir <dir>]
 *   node scripts/portal-migration.mjs migrate [--data-dir <dir>] [--portal-dump <path>] [--site-id <id>] [--dry-run]
 *   node scripts/portal-migration.mjs rollback --backup <backupDir> [--data-dir <dir>]
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

function parseArgs(argv) {
  const args = argv.slice(2);
  const command = args[0] && !args[0].startsWith('--') ? args[0] : '';
  const flags = {};
  for (let i = command ? 1 : 0; i < args.length; i += 1) {
    const token = args[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const next = args[i + 1];
    if (!next || next.startsWith('--')) {
      flags[key] = true;
    } else {
      flags[key] = next;
      i += 1;
    }
  }
  return { command, flags };
}

function getDataDir(flags) {
  const raw =
    typeof flags['data-dir'] === 'string'
      ? flags['data-dir']
      : process.env.HUB_DATA_DIR || path.join(process.cwd(), '.data');
  return path.resolve(raw);
}

function sha256File(filePath) {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function makeUnusablePasswordHash() {
  const salt = crypto.randomBytes(16).toString('hex');
  const randomSecret = crypto.randomBytes(32).toString('hex');
  const hash = crypto.scryptSync(randomSecret, salt, 64).toString('hex');
  return { salt, hash };
}

function createBackup(dataDir) {
  const storePath = path.join(dataDir, 'office-visa-hub.json');
  const secretsPath = path.join(dataDir, 'portal-secrets.json');

  if (!fs.existsSync(storePath)) {
    throw new Error(`Store file not found at ${storePath}`);
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = path.join(dataDir, 'backups', stamp);
  fs.mkdirSync(backupDir, { recursive: true });

  const files = {};
  const backedUpStore = path.join(backupDir, 'office-visa-hub.json');
  fs.copyFileSync(storePath, backedUpStore);
  files['office-visa-hub.json'] = {
    sha256: sha256File(backedUpStore),
    bytes: fs.statSync(backedUpStore).size,
  };

  if (fs.existsSync(secretsPath)) {
    const backedUpSecrets = path.join(backupDir, 'portal-secrets.json');
    fs.copyFileSync(secretsPath, backedUpSecrets);
    files['portal-secrets.json'] = {
      sha256: sha256File(backedUpSecrets),
      bytes: fs.statSync(backedUpSecrets).size,
    };
  }

  const manifest = {
    createdAt: new Date().toISOString(),
    sourceDataDir: dataDir,
    files,
  };
  fs.writeFileSync(path.join(backupDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  return { backupDir, manifest };
}

function buildSnapshotFromCase(c) {
  const sharedUpdates = Array.isArray(c.updates)
    ? c.updates
        .filter((u) => u && u.sharedWithClient)
        .map((u) => ({
          id: u.id,
          message: u.message,
          createdAt: u.createdAt,
          label: 'Office Update',
        }))
    : [];
  return {
    visaCategory: c.visaCategory || '',
    applicationType: c.applicationType || '',
    fieldValues: { ...(c.fieldValues || {}) },
    checklist: Array.isArray(c.checklist) ? c.checklist : [],
    documents: Array.isArray(c.documents) ? c.documents : [],
    recordTag: c.recordTag || 'auto',
    sharedUpdates,
    publishedBy: c.sharedBy || c.createdBy || 'migration',
    publishedAt: c.sharedAt || c.updatedAt || new Date().toISOString(),
  };
}

function runMigration(dataDir, flags) {
  const dryRun = Boolean(flags['dry-run']);
  const portalDumpPath = typeof flags['portal-dump'] === 'string' ? path.resolve(flags['portal-dump']) : null;
  const targetSiteId = typeof flags['site-id'] === 'string' ? flags['site-id'].trim() : '';

  const storePath = path.join(dataDir, 'office-visa-hub.json');
  if (!fs.existsSync(storePath)) {
    throw new Error(`Store file not found at ${storePath}`);
  }

  let backupInfo = null;
  if (!dryRun) {
    backupInfo = createBackup(dataDir);
  }

  const store = JSON.parse(fs.readFileSync(storePath, 'utf8'));
  store.sites = Array.isArray(store.sites) ? store.sites : [];
  store.formVersions = Array.isArray(store.formVersions) ? store.formVersions : [];
  store.accounts = Array.isArray(store.accounts) ? store.accounts : [];
  store.cases = Array.isArray(store.cases) ? store.cases : [];

  const summary = {
    dryRun,
    backupDir: backupInfo ? backupInfo.backupDir : null,
    sitesChecked: store.sites.length,
    sitesUpdated: 0,
    casesSnapshotBackfilled: 0,
    importedClients: 0,
    clientsRequiringPasswordReset: 0,
    importedCases: 0,
    skippedDuplicates: 0,
  };

  for (const site of store.sites) {
    if (site.portalReadAccess === undefined) {
      site.portalReadAccess = null;
      summary.sitesUpdated += 1;
    }
  }

  for (const visaCase of store.cases) {
    if (visaCase.isSharedWithClient && !visaCase.publishedSnapshot) {
      visaCase.publishedSnapshot = buildSnapshotFromCase(visaCase);
      summary.casesSnapshotBackfilled += 1;
    }
  }

  if (portalDumpPath) {
    if (!fs.existsSync(portalDumpPath)) {
      throw new Error(`Portal export file not found: ${portalDumpPath}`);
    }
    if (!targetSiteId) {
      throw new Error('--site-id is required when importing --portal-dump (site ownership enforcement).');
    }
    const site = store.sites.find((s) => s.id === targetSiteId);
    if (!site) {
      throw new Error(`Target site "${targetSiteId}" was not found in store.`);
    }

    const dump = JSON.parse(fs.readFileSync(portalDumpPath, 'utf8'));
    const clients = Array.isArray(dump.clients) ? dump.clients : [];
    const cases = Array.isArray(dump.cases) ? dump.cases : [];
    const clientMap = new Map();

    for (const c of clients) {
      const loginId = String(c.loginId || '').trim();
      if (!loginId) continue;
      const existing = store.accounts.find(
        (a) => a.role === 'client' && a.siteId === site.id && a.loginId.toLowerCase() === loginId.toLowerCase()
      );
      if (existing) {
        clientMap.set(loginId.toLowerCase(), existing.id);
        summary.skippedDuplicates += 1;
        continue;
      }

      const now = new Date().toISOString();
      const accountId = c.id ? String(c.id) : `acct_${crypto.randomBytes(6).toString('hex')}`;
      let passwordHash = '';
      let passwordSalt = '';
      let migratedResetRequired = false;

      if (c.passwordAlgorithm === 'scrypt' && typeof c.passwordHash === 'string' && typeof c.passwordSalt === 'string') {
        passwordHash = c.passwordHash;
        passwordSalt = c.passwordSalt;
      } else {
        // Unsupported/legacy hash format or plaintext field: ignore plaintext, force admin password reset
        const unusable = makeUnusablePasswordHash();
        passwordHash = unusable.hash;
        passwordSalt = unusable.salt;
        migratedResetRequired = true;
        summary.clientsRequiringPasswordReset += 1;
      }

      const record = {
        id: accountId,
        loginId,
        role: 'client',
        siteId: site.id,
        assignedSiteIds: [],
        passwordHash,
        passwordSalt,
        tokenVersion: Number(c.tokenVersion || 1),
        active: c.active !== false,
        mustResetPassword: migratedResetRequired,
        createdBy: 'portal-migration',
        createdAt: c.createdAt || now,
        updatedAt: now,
      };
      store.accounts.push(record);
      clientMap.set(loginId.toLowerCase(), accountId);
      summary.importedClients += 1;
    }

    const activeForm = store.formVersions.find((fv) => fv.id === site.activeFormVersionId);
    for (const rawCase of cases) {
      const officeRef = String(rawCase.officeReference || '').trim();
      const loginId = String(rawCase.clientLoginId || '').trim().toLowerCase();
      const clientAccountId = clientMap.get(loginId);
      if (!officeRef || !clientAccountId) continue;

      const dup = store.cases.some((vc) => vc.officeReference === officeRef);
      if (dup) {
        summary.skippedDuplicates += 1;
        continue;
      }

      const now = new Date().toISOString();
      const isPublished = Boolean(rawCase.isSharedWithClient);
      const caseRecord = {
        id: rawCase.id ? String(rawCase.id) : `case_${crypto.randomBytes(6).toString('hex')}`,
        siteId: site.id,
        clientAccountId,
        clientLoginId: loginId,
        officeReference: officeRef,
        formVersionId: rawCase.formVersionId || (activeForm ? activeForm.id : 'legacy_imported'),
        formVersionNumber: Number(rawCase.formVersionNumber || (activeForm ? activeForm.versionNumber : 1)),
        status: isPublished ? (rawCase.status === 'approved' ? 'approved' : 'shared') : 'draft',
        isSharedWithClient: isPublished,
        syncStatus: 'not_configured',
        portalCaseId: null,
        lastSyncedAt: null,
        lastSyncError: null,
        visaCategory: String(rawCase.visaCategory || ''),
        applicationType: String(rawCase.applicationType || ''),
        fieldValues: rawCase.fieldValues && typeof rawCase.fieldValues === 'object' ? rawCase.fieldValues : {},
        checklist: Array.isArray(rawCase.checklist) ? rawCase.checklist : [],
        documents: Array.isArray(rawCase.documents) ? rawCase.documents : [],
        recordTag: rawCase.recordTag || 'auto',
        updates: Array.isArray(rawCase.updates) ? rawCase.updates : [],
        internalStaffNotes: String(rawCase.internalStaffNotes || ''),
        reviewedBy: null,
        reviewedAt: null,
        sharedBy: isPublished ? 'portal-migration' : null,
        sharedAt: isPublished ? rawCase.sharedAt || now : null,
        publishedSnapshot: null,
        createdBy: 'portal-migration',
        createdAt: rawCase.createdAt || now,
        updatedAt: now,
      };
      if (isPublished) {
        caseRecord.publishedSnapshot = buildSnapshotFromCase(caseRecord);
      }
      store.cases.push(caseRecord);
      summary.importedCases += 1;
    }
  }

  if (!dryRun) {
    const tmpPath = `${storePath}.tmp-${process.pid}`;
    fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
    fs.renameSync(tmpPath, storePath);
  }

  return summary;
}

function runRollback(dataDir, flags) {
  const rawBackup = typeof flags.backup === 'string' ? flags.backup : '';
  if (!rawBackup) {
    throw new Error('--backup <backupDir> is required for rollback.');
  }
  const backupDir = path.resolve(rawBackup);
  const manifestPath = path.join(backupDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Backup manifest not found at ${manifestPath}`);
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  for (const [filename, meta] of Object.entries(manifest.files || {})) {
    const src = path.join(backupDir, filename);
    if (!fs.existsSync(src)) {
      throw new Error(`Backup file missing: ${src}`);
    }
    const actualHash = sha256File(src);
    if (actualHash !== meta.sha256) {
      throw new Error(`Checksum mismatch on ${filename}: aborting rollback.`);
    }
  }

  fs.mkdirSync(dataDir, { recursive: true });
  const restored = [];
  for (const filename of Object.keys(manifest.files || {})) {
    const src = path.join(backupDir, filename);
    const dest = path.join(dataDir, filename);
    const tmpDest = `${dest}.rollback-${process.pid}`;
    fs.copyFileSync(src, tmpDest);
    fs.renameSync(tmpDest, dest);
    restored.push(dest);
  }

  return { backupDir, restored, createdAt: manifest.createdAt };
}

try {
  const { command, flags } = parseArgs(process.argv);
  const dataDir = getDataDir(flags);

  if (command === 'backup') {
    const res = createBackup(dataDir);
    console.log(JSON.stringify({ ok: true, command: 'backup', ...res }, null, 2));
  } else if (command === 'migrate') {
    const res = runMigration(dataDir, flags);
    console.log(JSON.stringify({ ok: true, command: 'migrate', ...res }, null, 2));
  } else if (command === 'rollback') {
    const res = runRollback(dataDir, flags);
    console.log(JSON.stringify({ ok: true, command: 'rollback', ...res }, null, 2));
  } else {
    console.error('Usage: node scripts/portal-migration.mjs <backup|migrate|rollback> [options]');
    process.exit(1);
  }
} catch (err) {
  console.error(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }));
  process.exit(1);
}
