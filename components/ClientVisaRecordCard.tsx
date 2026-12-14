'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Calendar,
  Code2,
  Download,
  ExternalLink,
  Eye,
  FileText,
  ShieldCheck,
} from 'lucide-react';
import type { ClientCaseSummary } from '@/lib/types';

interface ClientVisaRecordCardProps {
  summary: ClientCaseSummary;
  showViewFullLink?: boolean;
  defaultExpandRaw?: boolean;
}

function getSectionBadgeStyle(section: string): string {
  if (section === 'ca:LMIA') {
    return 'bg-indigo-50 text-indigo-800 border-indigo-200';
  }
  if (section === 'ca:ppr') {
    return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  }
  if (section === 'nz:visa') {
    return 'bg-sky-50 text-sky-800 border-sky-200';
  }
  return 'bg-slate-100 text-slate-800 border-slate-200';
}

function getUpdateStatusStyle(status: string): string {
  const lower = status.trim().toLowerCase();
  if (lower === 'approved' || lower === 'completed' || lower === 'passed') {
    return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  }
  if (lower === 'rejected' || lower === 'refused') {
    return 'bg-red-50 text-red-800 border-red-200';
  }
  if (lower && lower !== 'draft') {
    return 'bg-amber-50 text-amber-800 border-amber-200';
  }
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

export function ClientVisaRecordCard({
  summary,
  showViewFullLink = false,
  defaultExpandRaw = false,
}: ClientVisaRecordCardProps) {
  const [showRawJson, setShowRawJson] = useState(defaultExpandRaw);
  const [previewDocId, setPreviewDocId] = useState<string | null>(null);
  const vr = summary.visaRecord;

  const structuredPayload = {
    section: vr.recordSection,
    _id: vr._id,
    applicationType: vr.applicationType,
    userId: vr.userId,
    familyName: vr.familyName,
    givenNames: vr.givenNames,
    visaorigin: vr.visaorigin,
    visaType: vr.visaType,
    document: vr.document.map((d) => ({
      name: d.name,
      url: d.url,
      _id: d._id,
    })),
    biometricsNumber: vr.biometricsNumber,
    dateOfBiometricsEnrolment: vr.dateOfBiometricsEnrolment,
    biometricsExpiryDate: vr.biometricsExpiryDate,
    uci: vr.uci,
    applicationNumber: vr.applicationNumber,
    receiveDate: vr.receiveDate,
    medicalExaminationPassDate: vr.medicalExaminationPassDate,
    documentReviewDate: vr.documentReviewDate,
    latestUpdate: vr.latestUpdate,
    createdAt: vr.createdAt,
    updatedAt: vr.updatedAt,
  };

  return (
    <article className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center px-2.5 py-0.5 text-xs font-mono font-semibold border rounded-full ${getSectionBadgeStyle(
                vr.recordSection
              )}`}
            >
              {vr.recordSection}
            </span>
            <span className="inline-flex items-center px-2 py-0.5 text-xs font-mono bg-slate-100 text-slate-700 border border-slate-200 rounded">
              visaorigin: {vr.visaorigin}
            </span>
            {vr.latestUpdate.status && (
              <span
                className={`inline-flex items-center px-2.5 py-0.5 text-xs font-semibold border rounded-full ${getUpdateStatusStyle(
                  vr.latestUpdate.status
                )}`}
              >
                {vr.latestUpdate.status}
              </span>
            )}
          </div>

          <h2 className="text-lg font-semibold text-slate-900">
            {[vr.givenNames, vr.familyName].filter(Boolean).join(' ') || summary.visaCategory}
          </h2>
          <p className="text-xs text-slate-600">
            Office Reference: <span className="font-mono font-semibold">{summary.officeReference}</span>
            {' · '}
            Application Type: <span className="font-medium">{vr.applicationType || '—'}</span>
            {' · '}
            Visa Type: <span className="font-medium">{vr.visaType || '—'}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowRawJson((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>{showRawJson ? 'Hide Data View' : `View ${vr.recordSection} Data`}</span>
          </button>

          {showViewFullLink && (
            <Link
              href={`/client/cases/${summary.id}`}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium text-white bg-[#0F766E] rounded-md hover:bg-[#0D5F59] transition-colors whitespace-nowrap"
            >
              <span>Full Details</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
      </div>

      {/* Applicant & Application Details Grid */}
      {vr.recordSection === 'nz:visa' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div className="p-3 bg-slate-50 rounded-md border border-slate-100">
            <span className="text-slate-500 block">Full Legal Name</span>
            <span className="mt-0.5 font-semibold text-slate-900 block">
              {String(vr.extraFields.fullLegalName || vr.givenNames || '—')}
            </span>
          </div>
          <div className="p-3 bg-slate-50 rounded-md border border-slate-100">
            <span className="text-slate-500 block">Passport Number</span>
            <span className="mt-0.5 font-mono font-semibold text-slate-900 block">
              {String(vr.extraFields.passportNumber || '—')}
            </span>
          </div>
          <div className="p-3 bg-slate-50 rounded-md border border-slate-100">
            <span className="text-slate-500 block">Nationality</span>
            <span className="mt-0.5 font-semibold text-slate-900 block">
              {String(vr.extraFields.nationality || '—')}
            </span>
          </div>
          <div className="p-3 bg-slate-50 rounded-md border border-slate-100">
            <span className="text-slate-500 block">Date of Birth</span>
            <span className="mt-0.5 font-mono text-slate-900 block">
              {String(vr.extraFields.dateOfBirth || '—')}
            </span>
          </div>
          <div className="p-3 bg-slate-50 rounded-md border border-slate-100">
            <span className="text-slate-500 block">Visa Category</span>
            <span className="mt-0.5 font-semibold text-slate-900 block">
              {vr.visaType || '—'}
            </span>
          </div>
          <div className="p-3 bg-slate-50 rounded-md border border-slate-100">
            <span className="text-slate-500 block">Application Type / Status</span>
            <span className="mt-0.5 font-semibold text-slate-900 block">
              {vr.applicationType || '—'} · {String(vr.extraFields.initialStatus || vr.latestUpdate.status || 'Draft')}
            </span>
          </div>
          <div className="p-3 bg-slate-50 rounded-md border border-slate-100">
            <span className="text-slate-500 block">Employer / Company Name</span>
            <span className="mt-0.5 font-semibold text-slate-900 block">
              {String(vr.extraFields.employerName || '—')}
            </span>
          </div>
          <div className="p-3 bg-slate-50 rounded-md border border-slate-100">
            <span className="text-slate-500 block">Validity / Valid Until Date</span>
            <span className="mt-0.5 font-mono text-slate-900 block">
              {String(vr.extraFields.validUntilDate || '—')}
            </span>
          </div>
          <div className="p-3 bg-slate-50 rounded-md border border-slate-100">
            <span className="text-slate-500 block">User Account</span>
            <span className="mt-0.5 font-mono text-slate-900 block break-all">
              {vr.clientLoginId} ({vr.userId})
            </span>
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            <div className="p-3 bg-slate-50 rounded-md border border-slate-100">
              <span className="text-slate-500 block">Given Names</span>
              <span className="mt-0.5 font-semibold text-slate-900 block">
                {vr.givenNames || '—'}
              </span>
            </div>
            <div className="p-3 bg-slate-50 rounded-md border border-slate-100">
              <span className="text-slate-500 block">Family Name</span>
              <span className="mt-0.5 font-semibold text-slate-900 block">
                {vr.familyName || '—'}
              </span>
            </div>
            <div className="p-3 bg-slate-50 rounded-md border border-slate-100">
              <span className="text-slate-500 block">User ID</span>
              <span className="mt-0.5 font-mono text-slate-900 block break-all">
                {vr.clientLoginId} ({vr.userId})
              </span>
            </div>
            <div className="p-3 bg-slate-50 rounded-md border border-slate-100">
              <span className="text-slate-500 block">Application Number</span>
              <span className="mt-0.5 font-mono font-semibold text-slate-900 block">
                {vr.applicationNumber || '—'}
              </span>
            </div>
            <div className="p-3 bg-slate-50 rounded-md border border-slate-100">
              <span className="text-slate-500 block">UCI</span>
              <span className="mt-0.5 font-mono font-semibold text-slate-900 block">
                {vr.uci || '—'}
              </span>
            </div>
            <div className="p-3 bg-slate-50 rounded-md border border-slate-100">
              <span className="text-slate-500 block">Biometrics Number</span>
              <span className="mt-0.5 font-mono text-slate-900 block">
                {vr.biometricsNumber || '—'}
              </span>
            </div>
          </div>

          {/* Biometrics & Key Office Dates */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
            <div className="p-3 border border-slate-200 rounded-md">
              <span className="text-slate-500 inline-flex items-center gap-1">
                <Calendar className="w-3 h-3" /> Biometrics Enrolment
              </span>
              <span className="mt-1 font-mono text-slate-900 block">
                {vr.dateOfBiometricsEnrolment || '—'}
              </span>
            </div>
            <div className="p-3 border border-slate-200 rounded-md">
              <span className="text-slate-500 inline-flex items-center gap-1">
                <Calendar className="w-3 h-3" /> Biometrics Expiry
              </span>
              <span className="mt-1 font-mono text-slate-900 block">
                {vr.biometricsExpiryDate || '—'}
              </span>
            </div>
            <div className="p-3 border border-slate-200 rounded-md">
              <span className="text-slate-500 inline-flex items-center gap-1">
                <Calendar className="w-3 h-3" /> Receive Date
              </span>
              <span className="mt-1 font-mono text-slate-900 block">{vr.receiveDate || '—'}</span>
            </div>
            <div className="p-3 border border-slate-200 rounded-md">
              <span className="text-slate-500 inline-flex items-center gap-1">
                <Calendar className="w-3 h-3" /> Medical Exam Pass
              </span>
              <span className="mt-1 font-mono text-slate-900 block">
                {vr.medicalExaminationPassDate || '—'}
              </span>
            </div>
            <div className="p-3 border border-slate-200 rounded-md">
              <span className="text-slate-500 inline-flex items-center gap-1">
                <Calendar className="w-3 h-3" /> Document Review Date
              </span>
              <span className="mt-1 font-mono text-slate-900 block">
                {vr.documentReviewDate || '—'}
              </span>
            </div>
          </div>
        </>
      )}

      {/* Documents List */}
      <div className="space-y-2.5">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600 flex items-center gap-1.5">
          <FileText className="w-3.5 h-3.5 text-[#0F766E]" />
          <span>Documents ({vr.document.length})</span>
        </h3>
        {vr.document.length === 0 ? (
          <p className="text-xs italic text-slate-500 border border-dashed border-slate-200 rounded-md p-3">
            No documents attached to this record.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-md">
            {vr.document.map((doc) => {
              const isPreviewOpen = previewDocId === doc._id;
              const isImage = Boolean(
                doc.url && /\.(png|jpg|jpeg|webp)(\?|$)/i.test(`${doc.url} ${doc.fileName || ''}`)
              );
              const isPdf = Boolean(
                doc.url &&
                  !isImage &&
                  (/\.pdf(\?|$)/i.test(`${doc.url} ${doc.fileName || ''}`) ||
                    doc.url.startsWith('/api/documents/'))
              );
              return (
                <div key={doc._id} className="px-4 py-3 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900">{doc.name}</div>
                      {doc.fileName && <div className="text-slate-500 truncate">{doc.fileName}</div>}
                    </div>
                    {doc.url ? (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {(isPdf || isImage) && (
                          <button
                            type="button"
                            onClick={() => setPreviewDocId(isPreviewOpen ? null : doc._id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded hover:bg-slate-50"
                          >
                            <Eye className="w-3 h-3" />
                            <span>{isPreviewOpen ? 'Hide Preview' : isPdf ? 'Preview PDF' : 'Preview'}</span>
                          </button>
                        )}
                        <a
                          href={doc.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#0F766E] bg-teal-50 border border-teal-200 rounded hover:bg-teal-100"
                        >
                          <span>{isPdf ? 'Open PDF' : 'Open Document'}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                        <a
                          href={doc.url}
                          download={doc.fileName || doc.name}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded hover:bg-slate-200"
                        >
                          <Download className="w-3 h-3" />
                          <span>Download</span>
                        </a>
                      </div>
                    ) : (
                      <span className="text-slate-400">On file at office</span>
                    )}
                  </div>

                  {isPreviewOpen && doc.url && (
                    <div className="border border-slate-200 rounded-md overflow-hidden bg-slate-50">
                      {isImage ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={doc.url}
                          alt={doc.name}
                          className="max-h-[480px] w-full object-contain bg-white"
                        />
                      ) : (
                        <iframe
                          src={doc.url}
                          title={doc.name}
                          className="w-full h-[520px] bg-white"
                        />
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Latest Update */}
      <div className="p-4 rounded-md bg-teal-50/60 border border-teal-200 space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-[#0F766E] inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Latest Update</span>
          </span>
          <div className="flex items-center gap-2 font-mono text-slate-600">
            {vr.latestUpdate.date && <span>{vr.latestUpdate.date}</span>}
            {vr.latestUpdate.status && (
              <span
                className={`px-2 py-0.5 text-[11px] font-semibold border rounded-full ${getUpdateStatusStyle(
                  vr.latestUpdate.status
                )}`}
              >
                {vr.latestUpdate.status}
              </span>
            )}
          </div>
        </div>
        <p className="text-sm text-slate-800 leading-relaxed">
          {vr.latestUpdate.content || 'No latest update details posted yet.'}
        </p>
      </div>

      {/* Structured Object View (matching ca:LMIA / ca:ppr structure) */}
      {showRawJson && (
        <div className="space-y-1.5">
          <div className="text-xs font-mono font-semibold text-slate-600">
            {vr.recordSection} Structured Record
          </div>
          <pre className="p-4 text-xs font-mono bg-slate-900 text-slate-100 rounded-md overflow-x-auto leading-relaxed">
            {JSON.stringify(structuredPayload, null, 2)}
          </pre>
        </div>
      )}
    </article>
  );
}
