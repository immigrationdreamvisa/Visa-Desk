-- VisaDesk (Office Visa Case Hub) - Single Source of Truth Portal Migration
-- Extends 001_initial_schema.sql for authorized office-branded client portals
-- Safe additive migration: preserves existing sites, accounts, form versions, and cases.
-- Apply with: psql "$PGDATABASE" -f migrations/002_portal_single_source_of_truth.sql

BEGIN;

-- 1. Allow 'configured' connection status when Owner Admin explicitly authorizes a portal
ALTER TABLE sites DROP CONSTRAINT IF EXISTS sites_connection_status_check;
ALTER TABLE sites
  ADD CONSTRAINT sites_connection_status_check
  CHECK (connection_status IN ('disconnected', 'configured'));

ALTER TABLE sites
  ADD COLUMN IF NOT EXISTS portal_read_access_json JSONB;

ALTER TABLE sites
  ADD COLUMN IF NOT EXISTS portal_api_config_json JSONB;

-- 2. Support password-reset requirement flag for migrated legacy portal accounts
--    whose legacy hash algorithm is not directly supported without plaintext access.
ALTER TABLE accounts
  ADD COLUMN IF NOT EXISTS requires_password_reset BOOLEAN NOT NULL DEFAULT FALSE;

-- 3. Support 'approved' hub status + frozen client-visible published snapshot + documents
ALTER TABLE visa_cases DROP CONSTRAINT IF EXISTS visa_cases_status_check;
ALTER TABLE visa_cases
  ADD CONSTRAINT visa_cases_status_check
  CHECK (status IN ('draft', 'in_review', 'approved', 'shared'));

ALTER TABLE visa_cases
  ADD COLUMN IF NOT EXISTS documents_json JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE visa_cases
  ADD COLUMN IF NOT EXISTS published_snapshot_json JSONB;

-- Backfill published_snapshot_json for already-shared cases from approved persisted columns only
UPDATE visa_cases
SET published_snapshot_json = jsonb_build_object(
  'officeReference', office_reference,
  'visaCategory', visa_category,
  'applicationType', application_type,
  'fieldValues', field_values_json,
  'checklist', checklist_json,
  'documents', documents_json,
  'latestOfficeUpdate', '',
  'publishedBy', COALESCE(shared_by, created_by),
  'publishedAt', COALESCE(shared_at, updated_at)
)
WHERE is_shared_with_client = TRUE
  AND published_snapshot_json IS NULL;

CREATE INDEX IF NOT EXISTS idx_visa_cases_portal_published
  ON visa_cases (site_id, client_account_id, is_shared_with_client)
  WHERE is_shared_with_client = TRUE;

COMMIT;

-- ROLLBACK PROCEDURE (manual):
-- BEGIN;
-- DROP INDEX IF EXISTS idx_visa_cases_portal_published;
-- ALTER TABLE visa_cases DROP COLUMN IF EXISTS published_snapshot_json;
-- ALTER TABLE visa_cases DROP COLUMN IF EXISTS documents_json;
-- ALTER TABLE accounts DROP COLUMN IF EXISTS requires_password_reset;
-- ALTER TABLE sites DROP COLUMN IF EXISTS portal_read_access_json;
-- ALTER TABLE sites DROP COLUMN IF EXISTS portal_api_config_json;
-- COMMIT;
