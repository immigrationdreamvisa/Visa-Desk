export type AccountRole = 'owner_admin' | 'employee_admin' | 'client';

export type SiteStatus = 'active' | 'archived';

export type FieldType =
  | 'text'
  | 'textarea'
  | 'select'
  | 'date'
  | 'checkbox'
  | 'checklist'
  | 'documents';

export interface FormCondition {
  fieldKey: string;
  equals: string | string[];
}

export interface FormFieldDef {
  key: string;
  label: string;
  type: FieldType;
  required: boolean;
  stepIndex: number;
  order: number;
  placeholder?: string;
  helpText?: string;
  defaultValue?: string;
  colSpan?: 1 | 2;
  options?: string[];
  defaultChecklistItems?: string[];
  conditionalOn?: FormCondition;
  /** Used to map category/type values into the summary cleanly */
  summaryRole?: 'visaCategory' | 'applicationType' | 'officeUpdateNote' | 'none';
}

export type FormVersionStatus = 'draft' | 'published';

export interface SiteFormVersion {
  id: string;
  siteId: string;
  versionNumber: number;
  label: string;
  status: FormVersionStatus;
  isSample: boolean;
  layout?: 'single_column' | 'two_column';
  steps: string[];
  fields: FormFieldDef[];
  createdBy: string;
  createdAt: string;
  updatedAt?: string;
  publishedAt?: string | null;
}

export interface PortalFieldMapping {
  hubFieldKey: string;
  portalFieldKey: string;
}

export interface PortalApiConfigPublic {
  portalType: 'none' | 'verified_office_portal';
  verifiedOfficeBranded: boolean;
  hasApprovedWriteApi: boolean;
  apiBaseUrl: string;
  authType: 'bearer_token' | 'api_key_header';
  authHeaderName: string;
  hasCredential: boolean;
  credentialHint: string | null;
  createClientEndpoint: string;
  resetPasswordEndpoint: string;
  upsertCaseEndpoint: string;
  clientFieldMapping: {
    loginIdKey: string;
    externalIdKey: string;
    siteIdKey: string;
  };
  caseFieldMappings: PortalFieldMapping[];
  updatedBy: string;
  updatedAt: string;
}

export interface PortalClientReadConfig {
  enabled: boolean;
  verifiedOfficeBranded: boolean;
  portalName: string;
  allowedOrigins: string[];
  hasPortalKey: boolean;
  portalKeyHint: string | null;
  updatedBy: string;
  updatedAt: string;
}

export interface SiteProfile {
  id: string;
  url: string;
  normalizedUrl: string;
  hostname: string;
  displayName: string;
  status: SiteStatus;
  connectionStatus: 'disconnected' | 'configured';
  activeFormVersionId: string | null;
  portalApiConfig?: PortalApiConfigPublic | null;
  portalReadAccess?: PortalClientReadConfig | null;
  createdAt: string;
  updatedAt: string;
}

export type PortalAccountSyncStatus = 'not_applicable' | 'unconfirmed' | 'confirmed' | 'failed';

export interface AccountPublic {
  id: string;
  userUid?: string;
  loginId: string;
  role: AccountRole;
  siteId: string | null;
  assignedSiteIds: string[];
  active: boolean;
  tokenVersion: number;
  portalSyncStatus?: PortalAccountSyncStatus;
  portalClientId?: string | null;
  portalConfirmedAt?: string | null;
  portalSyncError?: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ChecklistItem {
  id: string;
  label: string;
  completed: boolean;
}

export interface CaseDocumentItem {
  id: string;
  documentName: string;
  fileName: string;
  url?: string;
  fileSize?: number;
  mimeType?: string;
  uploadedAt: string;
}

export interface CaseUpdateItem {
  id: string;
  message: string;
  isSharedWithClient: boolean;
  createdBy: string;
  createdAt: string;
}

export type CaseWorkflowStatus = 'draft' | 'in_review' | 'approved' | 'shared';

export type CaseSyncStatus =
  | 'saved_in_hub'
  | 'sync_pending'
  | 'synced'
  | 'sync_failed'
  | 'live_sync_unavailable';

export interface CaseSyncLogEntry {
  id: string;
  status: 'sync_pending' | 'synced' | 'sync_failed';
  attemptNumber: number;
  httpStatus: number | null;
  portalCaseId: string | null;
  message: string;
  createdAt: string;
}

export interface PublishedCaseSnapshot {
  visaCategory: string;
  applicationType: string;
  fieldValues: Record<string, string | boolean>;
  checklist: ChecklistItem[];
  documents: CaseDocumentItem[];
  recordTag?: 'auto' | 'ca:LMIA' | 'ca:ppr' | 'ca:visa';
  sharedUpdates: {
    id: string;
    message: string;
    createdAt: string;
    label: 'Office Update';
  }[];
  publishedAt: string;
  publishedBy: string;
}

export interface VisaCaseRecord {
  id: string;
  siteId: string;
  clientAccountId: string;
  clientLoginId: string;
  officeReference: string;
  formVersionId: string;
  formVersionNumber: number;
  status: CaseWorkflowStatus;
  isSharedWithClient: boolean;
  visaCategory: string;
  applicationType: string;
  fieldValues: Record<string, string | boolean>;
  checklist: ChecklistItem[];
  documents?: CaseDocumentItem[];
  recordTag?: 'auto' | 'ca:LMIA' | 'ca:ppr' | 'ca:visa';
  updates: CaseUpdateItem[];
  internalStaffNotes: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  sharedBy: string | null;
  sharedAt: string | null;
  publishedSnapshot?: PublishedCaseSnapshot | null;
  syncStatus?: CaseSyncStatus;
  portalCaseId?: string | null;
  syncIdempotencyKey?: string;
  syncAttempts?: number;
  lastSyncAttemptAt?: string | null;
  lastSyncedAt?: string | null;
  lastSyncError?: string | null;
  syncLogs?: CaseSyncLogEntry[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ClientVisaDocumentProjection {
  _id: string;
  name: string;
  url: string;
  fileName?: string;
}

export interface ClientVisaRecordProjection {
  _id: string;
  applicationType: string;
  userId: string;
  clientLoginId: string;
  familyName: string;
  givenNames: string;
  visaorigin: string;
  visaType: string;
  recordSection: 'ca:LMIA' | 'ca:ppr' | 'ca:visa' | 'nz:visa' | 'case';
  document: ClientVisaDocumentProjection[];
  biometricsNumber: string;
  dateOfBiometricsEnrolment: string;
  biometricsExpiryDate: string;
  uci: string;
  applicationNumber: string;
  receiveDate: string;
  medicalExaminationPassDate: string;
  documentReviewDate: string;
  latestUpdate: {
    _id: string;
    date: string;
    status: string;
    content: string;
  };
  extraFields: Record<string, string | boolean>;
  createdAt: string;
  updatedAt: string;
}

/** Strict allowlist projection sent to authenticated Clients */
export interface ClientCaseSummary {
  id: string;
  siteId: string;
  siteName: string;
  siteHostname: string;
  officeReference: string;
  visaCategory: string;
  applicationType: string;
  statusLabel: string;
  visaRecord: ClientVisaRecordProjection;
  checklist: {
    id: string;
    label: string;
    completed: boolean;
  }[];
  checklistCompletedCount: number;
  checklistTotalCount: number;
  sharedUpdates: {
    id: string;
    message: string;
    createdAt: string;
    label: 'Office Update';
  }[];
  sharedAt: string;
  updatedAt: string;
  disclaimer?: string;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorLoginId: string;
  actorRole: AccountRole;
  siteId: string | null;
  siteName: string | null;
  action: string;
  targetType: 'site' | 'form' | 'account' | 'case' | 'session' | 'portal_sync';
  targetId: string;
  summary: string;
  createdAt: string;
}

export interface SessionUser {
  id: string;
  loginId: string;
  role: AccountRole;
  siteId: string | null;
  assignedSiteIds: string[];
}

export interface SampleFormTemplate {
  templateId: string;
  name: string;
  badgeText: string;
  description: string;
  isSample: true;
  scope: 'canada_only' | 'newzealand_only' | 'general';
  layout?: 'single_column' | 'two_column';
  steps: string[];
  fields: FormFieldDef[];
}

export const SAMPLE_FORM_TEMPLATES: SampleFormTemplate[] = [
  {
    templateId: 'canada_internal_reference',
    name: 'Canada — Manage Visas - Create Visa (Canada Only)',
    badgeText: 'Canada Only · Exact Canada Case Form · No DOB · Do not reuse for other sites',
    description:
      'Canada-only Manage Visas form matching the approved Canada layout: Application Type, Visa Type, Given Names, Family Name, Documents List, Biometrics, UCI, Application Number, Dates, and Latest Update (DOB omitted).',
    isSample: true,
    scope: 'canada_only',
    layout: 'single_column',
    steps: ['Create Visa'],
    fields: [
      {
        key: 'applicationType',
        label: 'Application Type',
        type: 'select',
        required: true,
        stepIndex: 0,
        order: 0,
        defaultValue: 'visa',
        options: ['visa', 'sponsorship', 'aewv'],
        summaryRole: 'applicationType',
      },
      {
        key: 'visaType',
        label: 'Visa Type',
        type: 'text',
        required: true,
        stepIndex: 0,
        order: 1,
        placeholder: 'e.g. Student, Visitor, Work',
        summaryRole: 'visaCategory',
      },
      {
        key: 'givenName',
        label: 'Given Names',
        type: 'text',
        required: true,
        stepIndex: 0,
        order: 2,
        summaryRole: 'none',
      },
      {
        key: 'familyName',
        label: 'Family Name',
        type: 'text',
        required: true,
        stepIndex: 0,
        order: 3,
        summaryRole: 'none',
      },
      {
        key: 'documents',
        label: 'Documents List',
        type: 'documents',
        required: false,
        stepIndex: 0,
        order: 4,
        summaryRole: 'none',
      },
      {
        key: 'biometricsNumber',
        label: 'Biometrics Number',
        type: 'text',
        required: false,
        stepIndex: 0,
        order: 5,
        summaryRole: 'none',
      },
      {
        key: 'biometricsEnrolmentDate',
        label: 'Date of Biometrics Enrolment',
        type: 'date',
        required: false,
        stepIndex: 0,
        order: 6,
        summaryRole: 'none',
      },
      {
        key: 'biometricsExpiryDate',
        label: 'Biometrics Expiry Date',
        type: 'date',
        required: false,
        stepIndex: 0,
        order: 7,
        summaryRole: 'none',
      },
      {
        key: 'uci',
        label: 'UCI',
        type: 'text',
        required: false,
        stepIndex: 0,
        order: 8,
        summaryRole: 'none',
      },
      {
        key: 'applicationNumber',
        label: 'Application Number',
        type: 'text',
        required: false,
        stepIndex: 0,
        order: 9,
        summaryRole: 'none',
      },
      {
        key: 'receiveDate',
        label: 'Receive Date',
        type: 'date',
        required: false,
        stepIndex: 0,
        order: 10,
        summaryRole: 'none',
      },
      {
        key: 'medicalExamPassDate',
        label: 'Medical Examination Pass Date',
        type: 'date',
        required: false,
        stepIndex: 0,
        order: 11,
        summaryRole: 'none',
      },
      {
        key: 'documentReviewDate',
        label: 'Document Review Date',
        type: 'date',
        required: false,
        stepIndex: 0,
        order: 12,
        summaryRole: 'none',
      },
      {
        key: 'latestUpdateDate',
        label: 'Latest Update Date',
        type: 'date',
        required: false,
        stepIndex: 0,
        order: 13,
        summaryRole: 'none',
      },
      {
        key: 'latestUpdateStatus',
        label: 'Latest Update Status',
        type: 'text',
        required: false,
        stepIndex: 0,
        order: 14,
        defaultValue: 'draft',
        summaryRole: 'none',
      },
      {
        key: 'latestUpdateContent',
        label: 'Latest Update Content',
        type: 'textarea',
        required: false,
        stepIndex: 0,
        order: 15,
        summaryRole: 'officeUpdateNote',
      },
    ],
  },
  {
    templateId: 'newzealand_internal_reference',
    name: 'Newzeland — Manage Visas - Create Visa Record (New Zealand Only)',
    badgeText: 'New Zealand Only · Separate 2-column NZ Visa Form · Do not reuse for Canada',
    description:
      'New Zealand Manage Visas form matching the approved NZ layout: Full Legal Name, Passport Number, Nationality, Date of Birth, Visa Category, Application Type, Initial Status, Employer / Company Name, Validity Date, and Upload Visa Document.',
    isSample: true,
    scope: 'newzealand_only',
    layout: 'two_column',
    steps: ['Create Visa Record'],
    fields: [
      {
        key: 'fullLegalName',
        label: 'Full Legal Name',
        type: 'text',
        required: true,
        stepIndex: 0,
        order: 0,
        colSpan: 2,
        placeholder: 'e.g. Johnathan Doe',
        summaryRole: 'none',
      },
      {
        key: 'passportNumber',
        label: 'Passport Number',
        type: 'text',
        required: false,
        stepIndex: 0,
        order: 1,
        colSpan: 1,
        placeholder: 'Passport No.',
        summaryRole: 'none',
      },
      {
        key: 'nationality',
        label: 'Nationality',
        type: 'text',
        required: false,
        stepIndex: 0,
        order: 2,
        colSpan: 1,
        placeholder: 'Country',
        summaryRole: 'none',
      },
      {
        key: 'dateOfBirth',
        label: 'Date of Birth',
        type: 'date',
        required: true,
        stepIndex: 0,
        order: 3,
        colSpan: 1,
        summaryRole: 'none',
      },
      {
        key: 'visaCategory',
        label: 'Visa Category',
        type: 'select',
        required: true,
        stepIndex: 0,
        order: 4,
        colSpan: 1,
        defaultValue: 'Visitor Visa',
        options: [
          'Visitor Visa',
          'Student Visa',
          'Accredited Employer Work Visa',
          'Specific Purpose Work Visa',
          'Resident Visa',
        ],
        summaryRole: 'visaCategory',
      },
      {
        key: 'applicationType',
        label: 'Application Type',
        type: 'select',
        required: true,
        stepIndex: 0,
        order: 5,
        colSpan: 1,
        defaultValue: 'visa',
        options: ['visa', 'sponsorship', 'aewv'],
        summaryRole: 'applicationType',
      },
      {
        key: 'initialStatus',
        label: 'Initial Status',
        type: 'select',
        required: false,
        stepIndex: 0,
        order: 6,
        colSpan: 1,
        defaultValue: 'Draft',
        options: ['Draft', 'In Review', 'Approved', 'Pending', 'Declined'],
        summaryRole: 'none',
      },
      {
        key: 'employerName',
        label: 'Employer / Company Name',
        type: 'text',
        required: false,
        stepIndex: 0,
        order: 7,
        colSpan: 2,
        placeholder: 'e.g. Acme Corporation',
        summaryRole: 'none',
      },
      {
        key: 'validUntilDate',
        label: 'Validity / Valid Until Date',
        type: 'date',
        required: false,
        stepIndex: 0,
        order: 8,
        colSpan: 2,
        summaryRole: 'none',
      },
      {
        key: 'documents',
        label: 'Upload Visa Document',
        type: 'documents',
        required: false,
        stepIndex: 0,
        order: 9,
        colSpan: 2,
        summaryRole: 'none',
      },
    ],
  },
  {
    templateId: 'consular_general_sample',
    name: 'Consular Mobility Intake (Sample form)',
    badgeText: 'Sample form · Distinct field schema',
    description:
      'Unverified sample schema for a second office site with separate categories, destination consulate, sponsor condition, and an approved DOB field.',
    isSample: true,
    scope: 'general',
    steps: [
      'Consular Category & Applicant Profile',
      'Travel Window & Sponsorship',
      'Consular Checklist & Office Note',
    ],
    fields: [
      {
        key: 'visaCategory',
        label: 'Consular Visa Category',
        type: 'select',
        required: true,
        stepIndex: 0,
        order: 0,
        options: [
          'Short-Stay Business (Type C)',
          'Short-Stay Tourism (Type C)',
          'National Long-Stay (Type D)',
          'Family Reunification',
        ],
        summaryRole: 'visaCategory',
      },
      {
        key: 'entryType',
        label: 'Requested Entry Scope',
        type: 'select',
        required: true,
        stepIndex: 0,
        order: 1,
        options: ['Single Entry', 'Double Entry', 'Multiple Entry'],
        summaryRole: 'applicationType',
      },
      {
        key: 'fullLegalName',
        label: 'Full Legal Name',
        type: 'text',
        required: true,
        stepIndex: 0,
        order: 2,
        placeholder: 'Full name on travel document',
        summaryRole: 'none',
      },
      {
        key: 'dateOfBirth',
        label: 'Date of Birth (Required by this site form)',
        type: 'date',
        required: true,
        stepIndex: 0,
        order: 3,
        summaryRole: 'none',
      },
      {
        key: 'plannedDepartureDate',
        label: 'Planned Departure Date',
        type: 'date',
        required: true,
        stepIndex: 1,
        order: 4,
        summaryRole: 'none',
      },
      {
        key: 'consulateOffice',
        label: 'Target Consular Mission',
        type: 'select',
        required: true,
        stepIndex: 1,
        order: 5,
        options: ['Paris Consulate', 'Berlin Mission', 'Rome Visa Desk', 'Madrid Mission'],
        summaryRole: 'none',
      },
      {
        key: 'sponsorOrganization',
        label: 'Inviting / Sponsoring Organization',
        type: 'text',
        required: true,
        stepIndex: 1,
        order: 6,
        placeholder: 'Required for Business mobility cases',
        conditionalOn: {
          fieldKey: 'visaCategory',
          equals: 'Short-Stay Business (Type C)',
        },
        summaryRole: 'none',
      },
      {
        key: 'checklist',
        label: 'Consular Packet Checklist',
        type: 'checklist',
        required: false,
        stepIndex: 2,
        order: 7,
        defaultChecklistItems: [
          'Travel medical coverage confirmed',
          'Itinerary and lodging records verified',
          'Financial means summary checked',
          'Consular appointment slot logged',
        ],
        summaryRole: 'none',
      },
      {
        key: 'officeUpdateNote',
        label: 'Initial Office Update Note',
        type: 'textarea',
        required: false,
        stepIndex: 2,
        order: 8,
        placeholder: 'Internal office summary note to share upon review approval.',
        summaryRole: 'officeUpdateNote',
      },
    ],
  },
];
