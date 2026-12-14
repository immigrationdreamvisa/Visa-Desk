'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Info,
  RefreshCw,
} from 'lucide-react';
import type { PortalCaseSummary, PortalSessionUser, PortalSiteInfo } from '@/lib/types';
import { withPortalBasePath } from '@/lib/base-path';

interface CasesClientViewProps {
  initialUser: PortalSessionUser;
  initialSite: PortalSiteInfo | null;
  initialDisclaimer: string;
  initialCases: PortalCaseSummary[];
  initialError: string | null;
}

function DetailRow({ label, value }: { label: string; value?: string | boolean | null }) {
  if (value === undefined || value === null || value === '') return null;
  const display = typeof value === 'boolean' ? (value ? 'Yes' : 'No') : value;
  return (
    <div className="py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 border-b border-slate-100 last:border-b-0">
      <span className="text-xs font-medium text-slate-500">{label}</span>
      <span className="text-xs font-semibold text-slate-900 tabular-nums">{display}</span>
    </div>
  );
}

export function CasesClientView({
  initialUser,
  initialSite,
  initialDisclaimer,
  initialCases,
  initialError,
}: CasesClientViewProps) {
  const router = useRouter();
  const [cases, setCases] = useState<PortalCaseSummary[]>(initialCases);
  const [site, setSite] = useState<PortalSiteInfo | null>(initialSite);
  const [disclaimer, setDisclaimer] = useState(initialDisclaimer);
  const [error, setError] = useState<string | null>(initialError);
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = async () => {
    setRefreshing(true);
    setError(null);
    try {
      const res = await fetch(withPortalBasePath('/api/portal/cases'), { cache: 'no-store' });
      if (res.status === 401) {
        router.replace('/login');
        router.refresh();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Could not refresh published cases.');
        return;
      }
      setCases(Array.isArray(data.cases) ? data.cases : []);
      if (data.site) setSite(data.site);
      if (data.disclaimer) setDisclaimer(data.disclaimer);
    } catch {
      setError('Network error refreshing published cases.');
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <main className="max-w-5xl mx-auto w-full px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-[var(--font-display)] text-2xl font-extrabold text-slate-900">
              My Cases
            </h1>
            {site && (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-200">
                {site.portalName || site.displayName}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-600">
            Account: <code className="font-mono font-semibold text-slate-900">{initialUser.loginId}</code>
          </p>
        </div>

        <button
          type="button"
          onClick={handleRefresh}
          disabled={refreshing}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#4F46E5] hover:bg-[#4338CA] rounded-lg disabled:opacity-50 transition-colors shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>{refreshing ? 'Refreshing…' : 'Refresh Case Summary'}</span>
        </button>
      </div>

      <div className="flex items-start gap-2.5 p-3.5 text-xs text-slate-700 bg-slate-100 border border-slate-200 rounded-xl">
        <Info className="w-4 h-4 mt-0.5 shrink-0 text-slate-600" />
        <span>
          <strong>Office Notice:</strong> {disclaimer} Unpublished internal drafts and staff notes
          remain hidden until explicitly published by your advisor.
        </span>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 p-3.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-xl"
        >
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {cases.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <ClipboardList className="w-8 h-8 mx-auto text-slate-400" />
          <h2 className="text-sm font-semibold text-slate-900">
            No Published Office Case Summaries Yet
          </h2>
          <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
            Your case may still be in internal draft review. Once your office advisor publishes a
            summary to your account, refresh this page to see it.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {cases.map((item) => {
            const vr = item.visaRecord;
            const fullName = [vr?.givenNames, vr?.familyName].filter(Boolean).join(' ');
            const extraEntries = Object.entries(vr?.extraFields || {}).filter(
              ([, v]) => v !== '' && v !== false && v !== null
            );

            return (
              <article
                key={item.id}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs"
              >
                <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                        {item.officeReference}
                      </span>
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {item.statusLabel}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">
                      {item.visaCategory || 'Office Case'} &bull;{' '}
                      <span className="uppercase">{item.applicationType}</span>
                      {fullName ? ` — ${fullName}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 tabular-nums">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>
                      Published{' '}
                      {item.sharedAt ? new Date(item.sharedAt).toLocaleString() : 'recently'}
                    </span>
                  </div>
                </div>

                <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-1">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                      Published Case Details
                    </h3>
                    <DetailRow label="Given Names" value={vr?.givenNames} />
                    <DetailRow label="Family Name" value={vr?.familyName} />
                    <DetailRow label="Application Type" value={vr?.applicationType || item.applicationType} />
                    <DetailRow label="Visa Category" value={vr?.visaType || item.visaCategory} />
                    <DetailRow label="Application Number" value={vr?.applicationNumber} />
                    <DetailRow label="UCI" value={vr?.uci} />
                    <DetailRow label="Receive Date" value={vr?.receiveDate} />
                    <DetailRow label="Document Review Date" value={vr?.documentReviewDate} />
                    <DetailRow label="Biometrics Number" value={vr?.biometricsNumber} />
                    <DetailRow
                      label="Biometrics Enrolment Date"
                      value={vr?.dateOfBiometricsEnrolment}
                    />
                    <DetailRow label="Biometrics Expiry Date" value={vr?.biometricsExpiryDate} />
                    <DetailRow
                      label="Medical Examination Pass Date"
                      value={vr?.medicalExaminationPassDate}
                    />
                    {extraEntries.map(([key, val]) => (
                      <DetailRow key={key} label={key} value={val} />
                    ))}
                  </div>

                  <div className="space-y-4">
                    <div className="p-4 bg-indigo-50/60 border border-indigo-100 rounded-lg space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-indigo-950">
                          Latest Office Update
                        </span>
                        {vr?.latestUpdate?.status && (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-white text-indigo-700 border border-indigo-200">
                            {vr.latestUpdate.status}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-800 leading-relaxed whitespace-pre-wrap">
                        {vr?.latestUpdate?.content || 'No office update message published yet.'}
                      </p>
                      {vr?.latestUpdate?.date && (
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          Update date: {vr.latestUpdate.date}
                        </div>
                      )}
                    </div>

                    {item.checklistTotalCount > 0 && (
                      <div className="border border-slate-200 rounded-lg p-4 space-y-2">
                        <div className="flex items-center justify-between text-xs font-semibold text-slate-800">
                          <span>Office Checklist</span>
                          <span className="tabular-nums text-slate-500">
                            {item.checklistCompletedCount} / {item.checklistTotalCount}
                          </span>
                        </div>
                        <ul className="space-y-1.5">
                          {item.checklist.map((chk) => (
                            <li
                              key={chk.id}
                              className="flex items-center gap-2 text-xs text-slate-700"
                            >
                              <CheckCircle2
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  chk.completed ? 'text-emerald-600' : 'text-slate-300'
                                }`}
                              />
                              <span className={chk.completed ? '' : 'text-slate-500'}>
                                {chk.label}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
