'use client';

import React, { useEffect, useState } from 'react';
import { AdminShell } from '@/components/AdminShell';
import { useHub } from '@/components/HubProvider';
import type { AuditLogEntry } from '@/lib/types';

export default function AuditTrailPage() {
  const { selectedSite, apiFetch } = useHub();
  const [scope, setScope] = useState<'all' | 'selected'>('all');
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const query =
      scope === 'selected' && selectedSite
        ? `?siteId=${encodeURIComponent(selectedSite.id)}`
        : '';

    apiFetch<{ logs: AuditLogEntry[] }>(`/api/admin/audit${query}`)
      .then((res) => {
        if (!cancelled) {
          setLogs(res.ok && Array.isArray(res.data.logs) ? res.data.logs : []);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [scope, selectedSite, apiFetch]);

  return (
    <AdminShell
      pageTitle="Audit Trail"
      breadcrumbSection="Audit Trail"
      pageSubtitle="Operational record of account creations, password resets (passwords omitted), site changes, form updates, case edits, reviews, and approvals."
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-1 p-1 bg-[#EEEAFE]/70 rounded-[10px]">
            <button
              type="button"
              onClick={() => setScope('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-[8px] transition-colors whitespace-nowrap ${
                scope === 'all'
                  ? 'bg-white text-[#191827] shadow-[0_1px_2px_rgba(25,24,39,0.06)]'
                  : 'text-[#625E73] hover:text-[#191827]'
              }`}
            >
              All Authorized Activity
            </button>
            {selectedSite && (
              <button
                type="button"
                onClick={() => setScope('selected')}
                className={`px-3 py-1.5 text-xs font-medium rounded-[8px] transition-colors whitespace-nowrap ${
                  scope === 'selected'
                    ? 'bg-white text-[#191827] shadow-[0_1px_2px_rgba(25,24,39,0.06)]'
                    : 'text-[#625E73] hover:text-[#191827]'
                }`}
              >
                {selectedSite.displayName} Only
              </button>
            )}
          </div>

          <span className="text-xs font-mono text-[#625E73] tabular-nums">
            {logs.length} event{logs.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="bg-white border border-[#E7E4EE] rounded-[12px] overflow-hidden shadow-[0_1px_2px_rgba(25,24,39,0.04)]">
          {loading ? (
            <div className="p-10 text-center text-sm text-slate-500">Loading audit events…</div>
          ) : logs.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">No audit events recorded yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E7E4EE] bg-[#F7F6FB]/50 text-[12px] font-semibold uppercase tracking-wider text-[#625E73]">
                    <th className="py-3 px-5">Timestamp</th>
                    <th className="py-3 px-4">Actor</th>
                    <th className="py-3 px-4">Site</th>
                    <th className="py-3 px-4">Event</th>
                    <th className="py-3 px-5">Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {logs.map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-5 font-mono text-slate-500 whitespace-nowrap tabular-nums">
                        {new Date(entry.createdAt).toLocaleString()}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="font-mono font-medium text-slate-900">
                          {entry.actorLoginId}
                        </span>
                        <span className="text-slate-400"> · {entry.actorRole}</span>
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {entry.siteName || 'Hub Global'}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                        {entry.action}
                      </td>
                      <td className="py-3 px-5 text-slate-700 leading-relaxed">{entry.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
