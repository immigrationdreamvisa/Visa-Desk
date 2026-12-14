export interface PortalSessionUser {
  id: string;
  loginId: string;
  role: 'client';
  siteId: string;
}

export interface PortalSiteInfo {
  id: string;
  displayName: string;
  hostname: string;
  portalName: string;
}

export interface PortalVisaRecordSummary {
  _id: string;
  applicationType: string;
  clientLoginId: string;
  familyName: string;
  givenNames: string;
  visaorigin: string;
  visaType: string;
  recordSection: string;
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

export interface PortalCaseSummary {
  id: string;
  siteId: string;
  siteName: string;
  siteHostname: string;
  officeReference: string;
  visaCategory: string;
  applicationType: string;
  statusLabel: string;
  visaRecord: PortalVisaRecordSummary;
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
