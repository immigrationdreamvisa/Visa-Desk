'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Plus,
  Archive,
  RotateCcw,
  Pencil,
  ExternalLink,
  SlidersHorizontal,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { useHub, type EnrichedSite } from '@/components/HubProvider';
import type { SiteProfile } from '@/lib/types';

export default function SiteSettingsPage() {
  const { user, sites, selectedSite, selectSite, refreshSites, apiFetch } = useHub();
  const [filter, setFilter] = useState<'all' | 'active' | 'archived'>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editUrl, setEditUrl] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const filtered = sites.filter((s) => (filter === 'all' ? true : s.status === filter));

  const startEdit = (site: EnrichedSite) => {
    setError(null);
    setNotice(null);
    setEditingId(site.id);
    setEditName(site.displayName);
    setEditUrl(site.url);
  };

  const handleSaveEdit = async (siteId: string) => {
    setError(null);
    setNotice(null);
    setBusyId(siteId);
    const res = await apiFetch<{ site: SiteProfile }>(
      `/api/admin/sites/${siteId}`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          action: 'edit',
          displayName: editName.trim(),
          url: editUrl.trim(),
        }),
      }
    );
    setBusyId(null);
    if (!res.ok) {
      setError(res.data.error || 'Could not update site profile.');
      return;
    }
    await refreshSites();
    setEditingId(null);
    setNotice('Site profile updated. Connection status remains Disconnected.');
  };

  const handleArchiveAction = async (siteId: string, action: 'archive' | 'restore') => {
    setError(null);
    setNotice(null);
    setBusyId(siteId);
    const res = await apiFetch<{ site: SiteProfile }>(
      `/api/admin/sites/${siteId}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ action }),
      }
    );
    setBusyId(null);
    if (!res.ok) {
      setError(res.data.error || 'Could not update site status.');
      return;
    }
    await refreshSites();
    setNotice(
      action === 'archive'
        ? 'Site profile archived. Existing cases and accounts are preserved; original website untouched.'
        : 'Site profile restored to active status.'
    );
  };

  return (
    <AdminShell
      pageTitle="Settings"
      breadcrumbSection="Settings"
      pageSubtitle="Edit site display names and HTTPS links, configure versioned site forms, or archive and restore profiles."
      headerAction={
        user?.role === 'owner_admin' ? (
          <Link
            href="/admin/sites/new"
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9] transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add Site</span>
          </Link>
        ) : null
      }
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-1 p-1 bg-[#EEEAFE]/70 rounded-[10px]">
            {(['all', 'active', 'archived'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-3 py-1.5 text-xs font-medium rounded-[8px] transition-colors capitalize whitespace-nowrap ${
                  filter === tab
                    ? 'bg-white text-[#191827] shadow-[0_1px_2px_rgba(25,24,39,0.06)]'
                    : 'text-[#625E73] hover:text-[#191827]'
                }`}
              >
                {tab} (
                {tab === 'all'
                  ? sites.length
                  : sites.filter((s) => s.status === tab).length}
                )
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-3.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-md"
          >
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div className="flex items-start gap-2.5 p-3.5 text-sm text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-md">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-600" />
            <span>{notice}</span>
          </div>
        )}

        {filtered.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-lg p-12 text-center">
            <p className="text-sm font-medium text-slate-900">
              {sites.length === 0 ? 'No sites added yet' : `No ${filter} sites found`}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Add an HTTPS site link manually to register a disconnected office profile.
            </p>
            {user?.role === 'owner_admin' && (
              <Link
                href="/admin/sites/new"
                className="mt-5 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Site</span>
              </Link>
            )}
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
            {filtered.map((site) => {
              const isEditing = editingId === site.id;
              return (
                <div key={site.id} className="p-6">
                  {isEditing ? (
                    <div className="space-y-4 max-w-2xl">
                      <h3 className="text-sm font-semibold text-slate-900">Edit Site Profile</h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Display Name (blank defaults to hostname)
                          </label>
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            HTTPS Website Link
                          </label>
                          <input
                            type="url"
                            value={editUrl}
                            onChange={(e) => setEditUrl(e.target.value)}
                            className="w-full h-9 px-3 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]"
                          />
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          disabled={busyId === site.id}
                          onClick={() => handleSaveEdit(site.id)}
                          className="px-4 py-1.5 text-xs font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] disabled:opacity-60"
                        >
                          {busyId === site.id ? 'Saving…' : 'Save Changes'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="px-3 py-1.5 text-xs font-medium text-slate-600 border border-slate-300 rounded-md hover:bg-slate-50"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-start justify-between gap-6">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => selectSite(site.id)}
                            className="text-left group"
                          >
                            <h3 className="text-base font-semibold text-slate-900 group-hover:text-[#5944DF]">
                              {site.displayName}
                              {selectedSite?.id === site.id && (
                                <span className="ml-2 text-xs font-semibold text-[#5944DF]">
                                  (Selected)
                                </span>
                              )}
                            </h3>
                          </button>
                          <span className="text-xs text-slate-400" aria-hidden="true">
                            ·
                          </span>
                          <span
                            className={`text-xs font-medium ${
                              site.status === 'active' ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {site.status === 'active' ? 'Site Active' : 'Archived'}
                          </span>
                          <span className="text-xs text-slate-400" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-xs text-slate-600">
                            {site.liveSyncAvailable
                              ? 'Portal API Connected'
                              : 'Live sync unavailable'}
                          </span>
                        </div>
                        <p className="text-xs font-mono text-slate-500 break-all">
                          {site.hostname} · {site.url}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 pt-1 tabular-nums">
                          <span>
                            {site.activeFormVersion
                              ? `Form v${site.activeFormVersion.versionNumber} Active (${site.activeFormVersion.label}${site.activeFormVersion.isSample ? ' · Sample form' : ''})`
                              : 'Form not configured (case creation blocked)'}
                          </span>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span>{site.clientCount} client(s)</span>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span>{site.caseCount} case(s) preserved</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {selectedSite?.id !== site.id && (
                          <button
                            type="button"
                            onClick={() => selectSite(site.id)}
                            className="px-3 py-1.5 text-xs font-semibold text-[#5944DF] bg-[#EEEAFE]/70 hover:bg-[#EEEAFE] rounded-md whitespace-nowrap"
                          >
                            Select Site
                          </button>
                        )}
                        {user?.role === 'owner_admin' && (
                          <>
                            <Link
                              href={`/admin/sites/${site.id}/form-builder`}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1E3A5F] bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 whitespace-nowrap"
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5" />
                              <span>Configure Form</span>
                            </Link>
                            <Link
                              href={`/admin/sites/${site.id}/sync-config`}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                            >
                              <span>Portal API</span>
                            </Link>
                            <button
                              type="button"
                              onClick={() => startEdit(site)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyId === site.id}
                              onClick={() =>
                                handleArchiveAction(
                                  site.id,
                                  site.status === 'active' ? 'archive' : 'restore'
                                )
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                            >
                              {site.status === 'active' ? (
                                <>
                                  <Archive className="w-3.5 h-3.5" />
                                  <span>Archive</span>
                                </>
                              ) : (
                                <>
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  <span>Restore</span>
                                </>
                              )}
                            </button>
                          </>
                        )}
                        <a
                          href={site.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                        >
                          <span>Open Site</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AdminShell>
  );
}
