import type { CaseDocumentItem, ChecklistItem, FormFieldDef, SiteFormVersion } from './types';

export interface UrlValidationResult {
  ok: boolean;
  error?: string;
  cleanUrl?: string;
  normalizedUrl?: string;
  hostname?: string;
}

const PRIVATE_OR_LOOPBACK_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^0\.0\.0\.0$/,
  /^::1$/,
  /^\[::1\]$/,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /\.local$/i,
  /\.internal$/i,
];

export function validateSiteUrl(rawInput: string): UrlValidationResult {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Please paste an HTTPS website link.' };
  }
  if (trimmed.length > 512) {
    return { ok: false, error: 'URL must be 512 characters or fewer.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Enter a valid full URL starting with https://.' };
  }

  if (parsed.protocol !== 'https:') {
    return {
      ok: false,
      error: 'Only HTTPS links are permitted. Non-HTTPS schemes are rejected.',
    };
  }

  if (parsed.username !== '' || parsed.password !== '') {
    return {
      ok: false,
      error: 'URLs containing login credentials (username or password) are strictly rejected.',
    };
  }

  // Also reject suspicious credential query params
  const lowerSearch = parsed.search.toLowerCase();
  if (
    lowerSearch.includes('password=') ||
    lowerSearch.includes('passwd=') ||
    lowerSearch.includes('token=') ||
    lowerSearch.includes('secret=')
  ) {
    return {
      ok: false,
      error: 'URLs containing credential parameters in the query string are rejected.',
    };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || !hostname.includes('.') || hostname.startsWith('.') || hostname.endsWith('.')) {
    return { ok: false, error: 'Enter a valid public domain name (for example, https://office.example.com).' };
  }

  for (const pattern of PRIVATE_OR_LOOPBACK_HOST_PATTERNS) {
    if (pattern.test(hostname)) {
      return {
        ok: false,
        error: 'Loopback, local, and private network addresses cannot be added as office sites.',
      };
    }
  }

  const normalizedPath = parsed.pathname.replace(/\/+$/, '') || '';
  const cleanUrl = `${parsed.protocol}//${hostname}${parsed.port ? `:${parsed.port}` : ''}${normalizedPath}`;
  const normalizedUrl = cleanUrl.toLowerCase();

  return {
    ok: true,
    cleanUrl,
    normalizedUrl,
    hostname,
  };
}

export function isFieldVisible(
  field: FormFieldDef,
  fieldValues: Record<string, string | boolean | undefined>
): boolean {
  if (!field.conditionalOn) return true;
  const targetVal = fieldValues[field.conditionalOn.fieldKey];
  const strVal = typeof targetVal === 'string' ? targetVal : String(targetVal ?? '');
  if (Array.isArray(field.conditionalOn.equals)) {
    return field.conditionalOn.equals.includes(strVal);
  }
  return strVal === field.conditionalOn.equals;
}

const VALID_FIELD_KEY_REGEX = /^[a-zA-Z][a-zA-Z0-9_]{0,63}$/;
const VALID_FIELD_TYPES = new Set([
  'text',
  'textarea',
  'select',
  'date',
  'checkbox',
  'checklist',
  'documents',
]);

export function validateFormSchemaPayload(
  label: string,
  steps: string[],
  fields: FormFieldDef[]
): { ok: boolean; error?: string; sanitizedSteps?: string[]; sanitizedFields?: FormFieldDef[] } {
  const cleanLabel = (label || '').trim();
  if (cleanLabel.length < 2 || cleanLabel.length > 160) {
    return { ok: false, error: 'Form label must be between 2 and 160 characters.' };
  }

  if (!Array.isArray(steps) || steps.length < 1 || steps.length > 12) {
    return { ok: false, error: 'Form must define between 1 and 12 workflow steps.' };
  }

  const sanitizedSteps = steps.map((s) => String(s || '').trim()).filter(Boolean);
  if (sanitizedSteps.length !== steps.length) {
    return { ok: false, error: 'Every workflow step must have a non-empty name.' };
  }

  if (!Array.isArray(fields) || fields.length < 1 || fields.length > 60) {
    return { ok: false, error: 'Form must define between 1 and 60 fields.' };
  }

  const seenKeys = new Set<string>();
  const sanitizedFields: FormFieldDef[] = [];

  for (let i = 0; i < fields.length; i++) {
    const f = fields[i];
    const key = String(f.key || '').trim();
    const fieldLabel = String(f.label || '').trim();

    if (!VALID_FIELD_KEY_REGEX.test(key)) {
      return {
        ok: false,
        error: `Field key "${key}" must start with a letter and use only letters, numbers, and underscores.`,
      };
    }
    if (seenKeys.has(key)) {
      return { ok: false, error: `Duplicate field key "${key}" is not allowed.` };
    }
    seenKeys.add(key);

    if (fieldLabel.length < 1 || fieldLabel.length > 160) {
      return { ok: false, error: `Field "${key}" requires a label between 1 and 160 characters.` };
    }

    if (!VALID_FIELD_TYPES.has(f.type)) {
      return { ok: false, error: `Invalid field type "${f.type}" on "${key}".` };
    }

    const stepIndex = Number.isInteger(f.stepIndex) ? f.stepIndex : 0;
    if (stepIndex < 0 || stepIndex >= sanitizedSteps.length) {
      return { ok: false, error: `Field "${key}" references an out-of-range step index.` };
    }

    let cleanOptions: string[] | undefined;
    if (f.type === 'select') {
      cleanOptions = Array.isArray(f.options)
        ? f.options.map((o) => String(o || '').trim()).filter(Boolean)
        : [];
      if (cleanOptions.length < 1) {
        return { ok: false, error: `Dropdown field "${fieldLabel}" must include at least one choice.` };
      }
    }

    let cleanChecklistItems: string[] | undefined;
    if (f.type === 'checklist') {
      cleanChecklistItems = Array.isArray(f.defaultChecklistItems)
        ? f.defaultChecklistItems.map((c) => String(c || '').trim()).filter(Boolean).slice(0, 30)
        : [];
    }

    sanitizedFields.push({
      key,
      label: fieldLabel,
      type: f.type,
      required: Boolean(f.required),
      stepIndex,
      order: i,
      placeholder: f.placeholder ? String(f.placeholder).trim().slice(0, 160) : undefined,
      helpText: f.helpText ? String(f.helpText).trim().slice(0, 240) : undefined,
      defaultValue: f.defaultValue !== undefined ? String(f.defaultValue).slice(0, 500) : undefined,
      colSpan: f.colSpan === 2 ? 2 : f.colSpan === 1 ? 1 : undefined,
      options: cleanOptions,
      defaultChecklistItems: cleanChecklistItems,
      conditionalOn: f.conditionalOn?.fieldKey
        ? {
            fieldKey: String(f.conditionalOn.fieldKey).trim(),
            equals: Array.isArray(f.conditionalOn.equals)
              ? f.conditionalOn.equals.map((v) => String(v))
              : String(f.conditionalOn.equals ?? ''),
          }
        : undefined,
      summaryRole: f.summaryRole || 'none',
    });
  }

  for (const field of sanitizedFields) {
    if (field.conditionalOn) {
      if (!seenKeys.has(field.conditionalOn.fieldKey) || field.conditionalOn.fieldKey === field.key) {
        return {
          ok: false,
          error: `Conditional rule on "${field.label}" must reference another valid field in this form.`,
        };
      }
    }
  }

  return { ok: true, sanitizedSteps, sanitizedFields };
}

export function validateCaseAgainstFormVersion(
  formVersion: SiteFormVersion,
  rawFieldValues: Record<string, unknown>,
  rawChecklist: ChecklistItem[] | undefined,
  enforceRequired: boolean,
  rawDocuments?: CaseDocumentItem[] | undefined
): {
  ok: boolean;
  errors: Record<string, string>;
  sanitizedValues: Record<string, string | boolean>;
  sanitizedChecklist: ChecklistItem[];
  sanitizedDocuments: CaseDocumentItem[];
  derivedVisaCategory: string;
  derivedApplicationType: string;
} {
  const errors: Record<string, string> = {};
  const allowedFieldMap = new Map<string, FormFieldDef>();
  for (const f of formVersion.fields) {
    allowedFieldMap.set(f.key, f);
  }

  // Reject any unapproved / cross-site field keys (e.g., DOB injected on a form without DOB)
  for (const incomingKey of Object.keys(rawFieldValues || {})) {
    if (!allowedFieldMap.has(incomingKey)) {
      errors[incomingKey] = `Field "${incomingKey}" is not part of this site's approved form schema.`;
    }
  }

  const sanitizedValues: Record<string, string | boolean> = {};
  for (const field of formVersion.fields) {
    if (field.type === 'checklist' || field.type === 'documents') continue;
    const raw = rawFieldValues?.[field.key];
    if (field.type === 'checkbox') {
      sanitizedValues[field.key] = Boolean(raw);
    } else {
      const str = typeof raw === 'string' ? raw.trim() : raw == null ? '' : String(raw).trim();
      sanitizedValues[field.key] = str.slice(0, 2000);
    }
  }

  let derivedVisaCategory = '';
  let derivedApplicationType = '';

  for (const field of formVersion.fields) {
    if (field.type === 'checklist' || field.type === 'documents') continue;
    const visible = isFieldVisible(field, sanitizedValues);
    if (!visible) {
      // Strip values for hidden conditional fields so stale data is never saved
      sanitizedValues[field.key] = field.type === 'checkbox' ? false : '';
      continue;
    }

    const val = sanitizedValues[field.key];

    if (field.type === 'select') {
      const strVal = typeof val === 'string' ? val : '';
      if (strVal && field.options && !field.options.includes(strVal)) {
        errors[field.key] = `"${strVal}" is not an approved option for ${field.label}.`;
      }
      if (enforceRequired && field.required && !strVal) {
        errors[field.key] = `${field.label} is required before review.`;
      }
    } else if (field.type === 'checkbox') {
      if (enforceRequired && field.required && val !== true) {
        errors[field.key] = `${field.label} must be confirmed.`;
      }
    } else if (field.type === 'date') {
      const strVal = typeof val === 'string' ? val : '';
      if (strVal && !/^\d{4}-\d{2}-\d{2}$/.test(strVal)) {
        errors[field.key] = `${field.label} must be a valid YYYY-MM-DD date.`;
      }
      if (enforceRequired && field.required && !strVal) {
        errors[field.key] = `${field.label} is required before review.`;
      }
    } else {
      const strVal = typeof val === 'string' ? val : '';
      if (enforceRequired && field.required && !strVal) {
        errors[field.key] = `${field.label} is required before review.`;
      }
    }

    if (field.summaryRole === 'visaCategory' && typeof val === 'string' && val) {
      derivedVisaCategory = val;
    }
    if (field.summaryRole === 'applicationType' && typeof val === 'string' && val) {
      derivedApplicationType = val;
    }
  }

  const checklistField = formVersion.fields.find((f) => f.type === 'checklist');
  let sanitizedChecklist: ChecklistItem[] = [];
  if (Array.isArray(rawChecklist) && rawChecklist.length > 0) {
    sanitizedChecklist = rawChecklist.slice(0, 40).map((item, idx) => ({
      id: String(item.id || `chk_${idx + 1}`).slice(0, 64),
      label: String(item.label || '').trim().slice(0, 200),
      completed: Boolean(item.completed),
    })).filter((c) => c.label.length > 0);
  } else if (checklistField?.defaultChecklistItems?.length) {
    sanitizedChecklist = checklistField.defaultChecklistItems.map((label, idx) => ({
      id: `chk_${idx + 1}`,
      label,
      completed: false,
    }));
  }

  const hasDocumentsField = formVersion.fields.some((f) => f.type === 'documents');
  const sanitizeDocUrl = (rawUrl: unknown): string | undefined => {
    const s = typeof rawUrl === 'string' ? rawUrl.trim() : '';
    if (!s) return undefined;
    if (s.startsWith('/api/documents/')) return s.slice(0, 300);
    try {
      const parsed = new URL(s);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.toString().slice(0, 1000);
      }
    } catch {
      return undefined;
    }
    return undefined;
  };

  const sanitizedDocuments: CaseDocumentItem[] =
    hasDocumentsField && Array.isArray(rawDocuments)
      ? rawDocuments
          .slice(0, 50)
          .map((doc, idx) => ({
            id: String(doc.id || `doc_${idx + 1}`).slice(0, 64),
            documentName: String(doc.documentName || '').trim().slice(0, 200),
            fileName: String(doc.fileName || '').trim().slice(0, 260),
            url: sanitizeDocUrl(doc.url),
            fileSize:
              typeof doc.fileSize === 'number' && Number.isFinite(doc.fileSize) && doc.fileSize >= 0
                ? doc.fileSize
                : undefined,
            mimeType: doc.mimeType ? String(doc.mimeType).trim().slice(0, 120) : undefined,
            uploadedAt: doc.uploadedAt
              ? String(doc.uploadedAt).slice(0, 64)
              : new Date().toISOString(),
          }))
          .filter((d) => d.documentName.length > 0 || d.fileName.length > 0)
      : [];

  return {
    ok: Object.keys(errors).length === 0,
    errors,
    sanitizedValues,
    sanitizedChecklist,
    sanitizedDocuments,
    derivedVisaCategory,
    derivedApplicationType,
  };
}

export function isApprovedFieldValues(fieldValues: Record<string, string | boolean>): boolean {
  const statusStr = String(fieldValues.latestUpdateStatus ?? fieldValues.initialStatus ?? '')
    .trim()
    .toLowerCase();
  return statusStr === 'approved' || statusStr === 'approve';
}

export function isCanadaSiteProfile(site: {
  displayName?: string;
  hostname?: string;
  url?: string;
}): boolean {
  const haystack = `${site.displayName || ''} ${site.hostname || ''} ${site.url || ''}`.toLowerCase();
  return haystack.includes('canada');
}

export function isNewZealandSiteProfile(site: {
  displayName?: string;
  hostname?: string;
  url?: string;
}): boolean {
  const haystack = `${site.displayName || ''} ${site.hostname || ''} ${site.url || ''}`.toLowerCase();
  return (
    haystack.includes('newzeland') ||
    haystack.includes('new zealand') ||
    haystack.includes('new-zealand') ||
    haystack.includes('immigrationg')
  );
}

export function validatePortalApiBaseUrl(rawInput: string): UrlValidationResult {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Please enter the documented portal backend API base URL.' };
  }
  if (trimmed.length > 512) {
    return { ok: false, error: 'API base URL must be 512 characters or fewer.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Enter a valid full URL for the portal API (e.g. https://api.office-portal.com).' };
  }

  if (parsed.username !== '' || parsed.password !== '') {
    return { ok: false, error: 'API base URL must not contain embedded username or password.' };
  }

  const lowerSearch = parsed.search.toLowerCase();
  if (
    lowerSearch.includes('password=') ||
    lowerSearch.includes('token=') ||
    lowerSearch.includes('secret=') ||
    lowerSearch.includes('key=')
  ) {
    return { ok: false, error: 'API base URL must not contain credential query parameters.' };
  }

  const hostname = parsed.hostname.toLowerCase();
  const isLocalStagingHost = hostname === 'localhost' || hostname === '127.0.0.1';
  const stagingLocalAllowed =
    process.env.HUB_ALLOW_STAGING_PORTAL === 'true' ||
    process.env.ALLOW_LOCAL_PORTAL_STAGING === '1' ||
    process.env.NODE_ENV !== 'production';

  if (isLocalStagingHost) {
    if (!stagingLocalAllowed) {
      return { ok: false, error: 'Loopback API URLs are disabled in production unless staging mode is explicitly enabled.' };
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, error: 'Staging API URL must use http:// or https://.' };
    }
  } else {
    if (parsed.protocol !== 'https:') {
      return { ok: false, error: 'Portal backend API base URL must use HTTPS.' };
    }
    if (!hostname || !hostname.includes('.') || hostname.startsWith('.') || hostname.endsWith('.')) {
      return { ok: false, error: 'Enter a valid public domain for the portal backend API.' };
    }
    for (const pattern of PRIVATE_OR_LOOPBACK_HOST_PATTERNS) {
      if (pattern.test(hostname)) {
        return { ok: false, error: 'Private network IP addresses are not permitted for portal API URLs.' };
      }
    }
  }

  const normalizedPath = parsed.pathname.replace(/\/+$/, '') || '';
  const cleanUrl = `${parsed.protocol}//${hostname}${parsed.port ? `:${parsed.port}` : ''}${normalizedPath}`;
  return {
    ok: true,
    cleanUrl,
    normalizedUrl: cleanUrl.toLowerCase(),
    hostname,
  };
}

export function validateApiEndpointPath(rawPath: string, label: string): { ok: boolean; path?: string; error?: string } {
  const trimmed = (rawPath || '').trim();
  if (!trimmed || !trimmed.startsWith('/')) {
    return { ok: false, error: `${label} must be a relative endpoint path starting with "/".` };
  }
  if (trimmed.length > 256 || /\s/.test(trimmed) || trimmed.includes('://')) {
    return { ok: false, error: `${label} must be a valid relative path without spaces or URL schemes.` };
  }
  return { ok: true, path: trimmed };
}

export function isGovernmentLookalikePortal(hostname: string, portalName?: string): boolean {
  const host = (hostname || '').toLowerCase();
  const label = (portalName || '').toLowerCase();
  const govHostPatterns = [
    /(^|\.)gov(\.[a-z]{2})?$/,
    /(^|\.)gc\.ca$/,
    /(^|\.)govt\.[a-z]{2}$/,
    /\.gov\./,
    /\.govt\./,
    /\bircc\b/,
    /\buscis\b/,
    /\bhomeoffice\b/,
    /immigration\.gov/,
    /canada\.ca$/,
  ];
  if (govHostPatterns.some((re) => re.test(host))) return true;
  if (
    /\b(ircc|uscis|government of canada|immigration new zealand official|home office|official government)\b/.test(
      label
    )
  ) {
    return true;
  }
  return false;
}

export function validatePortalAllowedOrigin(rawOrigin: string): {
  ok: boolean;
  origin?: string;
  hostname?: string;
  error?: string;
} {
  const check = validatePortalApiBaseUrl(rawOrigin);
  if (!check.ok || !check.cleanUrl || !check.hostname) {
    return { ok: false, error: check.error || 'Invalid portal origin URL.' };
  }
  if (isGovernmentLookalikePortal(check.hostname)) {
    return {
      ok: false,
      error:
        'Government domains and government lookalike portal URLs cannot be authorized. Connect only clearly office-branded portals.',
    };
  }
  let parsed: URL;
  try {
    parsed = new URL(check.cleanUrl);
  } catch {
    return { ok: false, error: 'Invalid portal origin URL.' };
  }
  return {
    ok: true,
    origin: parsed.origin.toLowerCase(),
    hostname: check.hostname,
  };
}

export function sanitizeReturnToPath(rawReturnTo: string | null | undefined): string | null {
  if (!rawReturnTo) return null;
  const trimmed = rawReturnTo.trim();
  if (!trimmed.startsWith('/admin')) return null;
  if (trimmed.startsWith('//') || trimmed.includes('\\')) return null;
  return trimmed;
}
