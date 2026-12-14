'use client';

import React from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Calendar,
  ExternalLink,
  FileText,
  Lock,
  Pencil,
  UserCheck,
} from 'lucide-react';
import type { SiteFormVersion, VisaCaseRecord } from '@/lib/types';

interface CaseFilledDetailsProps {
  visaCase: VisaCaseRecord;
  formVersion?: SiteFormVersion | null;
  siteName?: string;
  liveSyncAvailable?: boolean;
  onInlineEdit?: () => void;
  isEditingInline?: boolean;
  onApprove?: () => void;
  approving?: boolean;
}

function formatFallbackLabel(key: string): string {
  return key
    .replace(/([A-Z])/g, ' $1')
    .replace(/_/g, ' ')
    .replace(/^./, (ch) => ch.toUpperCase())
    .trim();
}

const DATE_OR_TIMELINE_KEYS = new Set([
  'biometricsNumber',
  'biometricsEnrolmentDate',
  'dateOfBiometricsEnrolment',
  'biometricsExpiryDate',
  'receiveDate',
  'medicalExamPassDate',
  'medicalExaminationPassDate',
  'documentReviewDate',
  'validUntilDate',
  'plannedDepartureDate',
  'officeIntakeDate',
  'targetOfficeReviewDate',
]);

const UPDATE_KEYS = new Set([
  'latestUpdateDate',
  'latestUpdateStatus',
  'latestUpdateContent',
  'initialStatus',
  'officeUpdateNote',
]);

export function CaseFilledDetails({
  visaCase,
  formVersion,
  siteName,
  liveSyncAvailable = false,
  onInlineEdit,
  isEditingInline = false,
  onApprove,
  approving = false,
}: CaseFilledDetailsProps) {
  const fieldMetaMap = new Map<string, { label: string; type: string; order: number }>();
  if (formVersion?.fields) {
    formVersion.fields.forEach((f, idx) => {
      fieldMetaMap.set(f.key, { label: f.label, type: f.type, order: idx });
    });
  }

  const allFilled = Object.entries(visaCase.fieldValues || {})
    .filter(([, value]) => {
      if (typeof value === 'boolean') return value;
      return String(value ?? '').trim().length > 0;
    })
    .map(([key, value]) => {
      const meta = fieldMetaMap.get(key);
      return {
        key,
        label: meta?.label || formatFallbackLabel(key),
        type: meta?.type || 'text',
        order: meta?.order ?? 999,
        value: typeof value === 'boolean' ? 'Confirmed' : String(value).trim(),
      };
    })
    .sort((a, b) => a.order - b.order);

  const applicantFields = allFilled.filter(
    (f) => !UPDATE_KEYS.has(f.key) && f.type !== 'date' && !DATE_OR_TIMELINE_KEYS.has(f.key)
  );
  const timelineFields = allFilled.filter(
    (f) => !UPDATE_KEYS.has(f.key) && (f.type === 'date' || DATE_OR_TIMELINE_KEYS.has(f.key))
  );
  const updateFields = allFilled.filter((f) => UPDATE_KEYS.has(f.key));

  const fv = visaCase.fieldValues || {};
  const applicantName =
    [fv.givenName, fv.familyName].filter(Boolean).join(' ').trim() ||
    String(fv.fullLegalName || '').trim();
  const docs = visaCase.documents || [];
  const doneChecklist = visaCase.checklist.filter((c) => c.completed).length;

  return (
    <div className="bg-white border border-[#E7E4EE] rounded-[12px] overflow-hidden shadow-[0_1px_2px_rgba(25,24,39,0.04)]">
      {/* Compact Header Strip */}
      <div className="px-5 py-3.5 bg-[#F7F6FB] border-b border-[#E7E4EE] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs min-w-0">
          <span className="font-mono font-bold text-[#191827] tabular-nums">
            {visaCase.officeReference}
          </span>
          {applicantName && (
            <>
              <span className="text-[#D4CFE3]">·</span>
              <span className="font-semibold text-[#191827] text-sm">{applicantName}</span>
            </>
          )}
          <span className="text-[#D4CFE3]">·</span>
          <span className="font-mono font-semibold text-[#5944DF]">{visaCase.clientLoginId}</span>
          {siteName && (
            <span className="px-2 py-0.5 text-[11px] font-medium bg-white text-[#625E73] border border-[#E7E4EE] rounded-[6px]">
              {siteName}
            </span>
          )}
          {visaCase.status === 'approved' ? (
            <span className="px-2.5 py-0.5 text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full">
              {visaCase.isSharedWithClient ? 'Approved · Shared' : 'Approved'}
            </span>
          ) : visaCase.status === 'shared' && visaCase.isSharedWithClient ? (
            <span className="px-2.5 py-0.5 text-[11px] font-semibold bg-[#EEEAFE] text-[#4936C9] border border-[#DDD5FE] rounded-full">
              Shared
            </span>
          ) : visaCase.status === 'in_review' ? (
            <span className="px-2.5 py-0.5 text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 rounded-full">
              In Review
            </span>
          ) : (
            <span className="px-2.5 py-0.5 text-[11px] font-semibold bg-white text-[#625E73] border border-[#E7E4EE] rounded-full">
              Draft
            </span>
          )}
          <span className="text-[11px] text-[#625E73] tabular-nums">
            · {visaCase.visaCategory} ({visaCase.applicationType})
            {visaCase.checklist.length > 0
              ? ` · Checklist ${doneChecklist}/${visaCase.checklist.length}`
              : ''}
            {' · '}
            {liveSyncAvailable ? visaCase.syncStatus || 'Saved in Hub' : 'Live sync unavailable'}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onApprove && visaCase.status !== 'approved' && (
            <button
              type="button"
              onClick={onApprove}
              disabled={approving}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-emerald-600 rounded-md hover:bg-emerald-700 disabled:opacity-60 whitespace-nowrap cursor-pointer"
            >
              {approving ? 'Approving…' : 'Approve'}
            </button>
          )}
          {onInlineEdit && (
            <button
              type="button"
              onClick={onInlineEdit}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-100 whitespace-nowrap"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>{isEditingInline ? 'Close Editor' : 'Edit Details'}</span>
            </button>
          )}
          <Link
            href={`/admin/visas/${visaCase.id}`}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#5944DF] rounded-[8px] hover:bg-[#4936C9] whitespace-nowrap"
          >
            <span>Open / Edit Case</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* Body Sections — One-Line Key/Value Rows */}
      <div className="p-4 space-y-3">
        {allFilled.length === 0 && docs.length === 0 ? (
          <p className="text-xs italic text-slate-500">No form fields filled in this record yet.</p>
        ) : (
          <div
            className={
              applicantFields.length > 0 &&
              (timelineFields.length > 0 || updateFields.length > 0)
                ? 'grid grid-cols-1 lg:grid-cols-2 gap-3'
                : 'grid grid-cols-1 gap-3'
            }
          >
            {/* Section 1: Applicant & Visa Info */}
            {applicantFields.length > 0 && (
              <div className="border border-[#E7E4EE] rounded-[10px] overflow-hidden">
                <div className="px-3 py-1.5 bg-[#F7F6FB] border-b border-[#E7E4EE] flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#625E73]">
                  <UserCheck className="w-3.5 h-3.5 text-[#5944DF]" />
                  <span>Applicant &amp; Visa Information</span>
                </div>
                <div className="divide-y divide-[#E7E4EE]/70 text-xs">
                  {applicantFields.map((item) => (
                    <div
                      key={item.key}
                      className="px-3 py-1.5 flex items-center justify-between gap-4 hover:bg-[#F7F6FB]/70"
                    >
                      <span className="text-[#625E73] whitespace-nowrap shrink-0">
                        {item.label}:
                      </span>
                      <span
                        title={item.value}
                        className="font-medium text-[#191827] truncate text-right"
                      >
                        {item.value}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Section 2: Dates, Biometrics & Updates */}
            {(timelineFields.length > 0 || updateFields.length > 0) && (
              <div className="border border-[#E7E4EE] rounded-[10px] overflow-hidden">
                <div className="px-3 py-1.5 bg-[#F7F6FB] border-b border-[#E7E4EE] flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#625E73]">
                  <Calendar className="w-3.5 h-3.5 text-[#5944DF]" />
                  <span>Timeline &amp; Status Updates</span>
                </div>
                <div className="divide-y divide-[#E7E4EE]/70 text-xs">
                  {timelineFields.map((item) => (
                    <div
                      key={item.key}
                      className="px-3 py-1.5 flex items-center justify-between gap-4 hover:bg-[#F7F6FB]/70"
                    >
                      <span className="text-[#625E73] whitespace-nowrap shrink-0">
                        {item.label}:
                      </span>
                      <span
                        title={item.value}
                        className="font-mono font-medium text-[#191827] tabular-nums truncate text-right"
                      >
                        {item.value}
                      </span>
                    </div>
                  ))}
                  {updateFields.map((item) => (
                    <div
                      key={item.key}
                      className="px-3 py-1.5 flex items-center justify-between gap-4 hover:bg-[#F7F6FB]/70"
                    >
                      <span className="text-[#625E73] whitespace-nowrap shrink-0">
                        {item.label}:
                      </span>
                      <span
                        title={item.value}
                        className="font-medium text-[#191827] truncate text-right"
                      >
                        {item.value}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Section 3: Documents & Staff Note (Compact One-Line Strips) */}
        {docs.length > 0 && (
          <div className="px-3 py-2 border border-[#E7E4EE] rounded-[10px] bg-[#F7F6FB]/60 flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#191827] shrink-0">
              <FileText className="w-3.5 h-3.5 text-[#5944DF]" />
              <span>Documents ({docs.length}):</span>
            </span>
            {docs.map((doc) => (
              <span
                key={doc.id}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-[#E7E4EE] rounded-[8px] text-xs"
              >
                <span className="font-medium text-[#191827]">{doc.documentName}</span>
                {doc.url && (
                  <a
                    href={doc.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-0.5 text-[#5944DF] font-semibold hover:underline"
                  >
                    <span>View</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </span>
            ))}
          </div>
        )}

        {visaCase.internalStaffNotes && (
          <div className="px-3 py-2 bg-amber-50/70 border border-amber-200/80 rounded-md text-xs text-amber-950 flex items-center gap-2">
            <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
            <span className="font-semibold shrink-0">Staff Note:</span>
            <span className="truncate" title={visaCase.internalStaffNotes}>
              {visaCase.internalStaffNotes}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
