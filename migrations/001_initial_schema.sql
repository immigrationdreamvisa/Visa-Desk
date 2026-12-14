-- Office Visa Case Hub - Initial PostgreSQL Schema Migration
-- Standalone reference schema for local PostgreSQL setups.
-- Apply with: psql "$PGDATABASE" -f migrations/001_initial_schema.sql

BEGIN;

CREATE TABLE IF NOT EXISTS sites (
  id                TEXT PRIMARY KEY,
  url               TEXT NOT NULL UNIQUE,
  
  normalized_url    TEXT NOT NULL UNIQUE,
  hostname          TEXT NOT NULL,
  display_name      TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  connection_status TEXT NOT NULL DEFAULT 'disconnected' CHECK (connection_status = 'disconnected'),
  active_form_version_id TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS site_form_versions (
  id             TEXT PRIMARY KEY,
  site_id        TEXT NOT NULL REFERENCES sites(id) ON DELETE RESTRICT,
  version_number INTEGER NOT NULL CHECK (version_number >= 1),
  label          TEXT NOT NULL,
  is_sample      BOOLEAN NOT NULL DEFAULT FALSE,
  steps_json     JSONB NOT NULL,
  fields_json    JSONB NOT NULL,
  created_by     TEXT NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (site_id, version_number)
);

CREATE TABLE IF NOT EXISTS accounts (
  id              TEXT PRIMARY KEY,
  login_id        TEXT NOT NULL,
  role            TEXT NOT NULL CHECK (role IN ('owner_admin', 'employee_admin', 'client')),
  site_id         TEXT REFERENCES sites(id) ON DELETE RESTRICT,
  password_hash   TEXT NOT NULL,
  password_salt   TEXT NOT NULL,
  token_version   INTEGER NOT NULL DEFAULT 1,
  active          BOOLEAN NOT NULL DEFAULT TRUE,
  created_by      TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Clients must be scoped to a single site; admins/employees have site_id NULL and use employee_site_assignments
  CHECK (
    (role = 'client' AND site_id IS NOT NULL) OR
    (role IN ('owner_admin', 'employee_admin') AND site_id IS NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_client_site_login
  ON accounts (site_id, LOWER(login_id))
  WHERE role = 'client';

CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_staff_login
  ON accounts (LOWER(login_id))
  WHERE role IN ('owner_admin', 'employee_admin');

CREATE TABLE IF NOT EXISTS employee_site_assignments (
  account_id  TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  site_id     TEXT NOT NULL REFERENCES sites(id) ON DELETE RESTRICT,
  assigned_by TEXT NOT NULL,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (account_id, site_id)
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash    TEXT PRIMARY KEY,
  account_id    TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  token_version INTEGER NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at    TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_account ON sessions (account_id);

CREATE TABLE IF NOT EXISTS visa_cases (
  id                   TEXT PRIMARY KEY,
  site_id              TEXT NOT NULL REFERENCES sites(id) ON DELETE RESTRICT,
  client_account_id    TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  office_reference     TEXT NOT NULL UNIQUE,
  form_version_id      TEXT NOT NULL REFERENCES site_form_versions(id) ON DELETE RESTRICT,
  status               TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'in_review', 'shared')),
  is_shared_with_client BOOLEAN NOT NULL DEFAULT FALSE,
  visa_category        TEXT NOT NULL DEFAULT '',
  application_type     TEXT NOT NULL DEFAULT '',
  field_values_json    JSONB NOT NULL DEFAULT '{}'::jsonb,
  checklist_json       JSONB NOT NULL DEFAULT '[]'::jsonb,
  internal_staff_notes TEXT NOT NULL DEFAULT '',
  reviewed_by          TEXT,
  reviewed_at          TIMESTAMPTZ,
  shared_by            TEXT,
  shared_at            TIMESTAMPTZ,
  created_by           TEXT NOT NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_visa_cases_site_client ON visa_cases (site_id, client_account_id);

CREATE TABLE IF NOT EXISTS case_updates (
  id                   TEXT PRIMARY KEY,
  case_id              TEXT NOT NULL REFERENCES visa_cases(id) ON DELETE CASCADE,
  site_id              TEXT NOT NULL REFERENCES sites(id) ON DELETE RESTRICT,
  message              TEXT NOT NULL,
  is_shared_with_client BOOLEAN NOT NULL DEFAULT FALSE,
  created_by           TEXT NOT NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id             TEXT PRIMARY KEY,
  actor_id       TEXT NOT NULL,
  actor_login_id TEXT NOT NULL,
  actor_role     TEXT NOT NULL CHECK (actor_role IN ('owner_admin', 'employee_admin', 'client')),
  site_id        TEXT REFERENCES sites(id) ON DELETE SET NULL,
  action         TEXT NOT NULL,
  target_type    TEXT NOT NULL,
  target_id      TEXT NOT NULL,
  summary        TEXT NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs (created_at DESC);

COMMIT;
