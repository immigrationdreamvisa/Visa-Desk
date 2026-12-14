'use client';

import React from 'react';
import Link from 'next/link';
import {
  FilePlus2,
  Plus,
  Building2,
  SlidersHorizontal,
  AlertTriangle,
  Users,
  FileText,
  ArrowRight,
  ChevronRight,
  UserCog,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { useHub } from '@/components/HubProvider';

export default function AdminDashboardPage() {
  const { user, sites, sitesLoading, selectedSite } = useHub();

  const headerAction = (() => {
    if (sites.length === 0) {
      return user?.role === 'owner_admin' ? (
        <Link
          href="/admin/sites/new"
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9] transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Add Site</span>
        </Link>
      ) : null;
    }
    if (selectedSite && !selectedSite.activeFormVersion && user?.role === 'owner_admin') {
      return (
        <Link
          href={`/admin/sites/${selectedSite.id}/form-builder?returnTo=${encodeURIComponent(`/admin/visas?siteId=${selectedSite.id}`)}`}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9] transition-colors whitespace-nowrap"
        >
          <SlidersHorizontal className="w-4 h-4" />
          <span>Configure Form</span>
        </Link>
      );
    }
    if (selectedSite) {
      return (
        <Link
          href={`/admin/user-info?siteId=${encodeURIComponent(selectedSite.id)}`}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9] transition-colors whitespace-nowrap"
        >
          <UserCog className="w-4 h-4" />
          <span>Open User Info</span>
        </Link>
      );
    }
    return null;
  })();

  return (
    <AdminShell
      pageTitle="Overview"
      breadcrumbSection="Overview"
      hideDefaultHeader
      canvasClassName="bg-[#F6F4FC]"
    >
      <div className="space-y-5">
        {/* Compact Obsidian & Iris Header Panel */}
        <section className="relative overflow-hidden bg-[#EFECFC] border border-[#DED6FA] rounded-[16px] px-5 py-5 sm:px-7 sm:py-6">
          <div
            aria-hidden="true"
            className="pointer-events-none hidden sm:block absolute inset-y-0 right-0 w-64 opacity-70"
            style={{
              backgroundImage: 'radial-gradient(#C7BAF5 1.35px, transparent 1.35px)',
              backgroundSize: '14px 14px',
              maskImage: 'linear-gradient(to left, rgba(0,0,0,0.9), transparent)',
              WebkitMaskImage: 'linear-gradient(to left, rgba(0,0,0,0.9), transparent)',
            }}
          />

          <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-[#625E73] mb-1.5">
                <Link href="/admin" className="hover:text-[#5944DF]">
                  VisaDesk
                </Link>
                {selectedSite && (
                  <>
                    <ChevronRight className="w-3.5 h-3.5 text-[#9B96B0]" />
                    <span className="truncate">{selectedSite.displayName}</span>
                  </>
                )}
                <ChevronRight className="w-3.5 h-3.5 text-[#9B96B0]" />
                <span className="text-[#191827] font-semibold">Overview</span>
              </div>
              <h1 className="font-[var(--font-display)] text-[28px] lg:text-[36px] font-extrabold tracking-[-0.02em] leading-[1.12] text-[#191827]">
                Overview
              </h1>
              <p className="mt-1.5 text-sm text-[#625E73] max-w-2xl leading-relaxed">
                Create client credentials, inspect site user counts, and manage stored visa records.
              </p>
            </div>

            {headerAction && <div className="shrink-0">{headerAction}</div>}
          </div>
        </section>

        {sitesLoading && sites.length === 0 ? (
          <div className="bg-white border border-[#E7E4EE] rounded-[16px] p-12 text-center text-sm text-[#625E73]">
            Loading authorized site profiles…
          </div>
        ) : sites.length === 0 ? (
          <div className="bg-white border border-[#E7E4EE] rounded-[16px] p-12 text-center max-w-2xl mx-auto">
            <div className="w-12 h-12 rounded-[12px] bg-[#EEEAFE] text-[#5944DF] flex items-center justify-center mx-auto">
              <Building2 className="w-6 h-6" />
            </div>
            <h2 className="mt-5 text-xl font-bold text-[#191827]">No sites added yet</h2>
            <p className="mt-2 text-sm text-[#625E73] leading-relaxed max-w-md mx-auto">
              VisaDesk starts empty with zero preloaded sites. Add an HTTPS link to register a site
              profile and activate its form.
            </p>
            {user?.role === 'owner_admin' ? (
              <div className="mt-6">
                <Link
                  href="/admin/sites/new"
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9] transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Site</span>
                </Link>
              </div>
            ) : (
              <p className="mt-4 text-xs text-[#625E73]">
                Ask the Owner Admin to add and assign office sites to your account.
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-5">
            {/* Unconfigured Form Warning alongside Configure Form action */}
            {selectedSite && !selectedSite.activeFormVersion && (
              <div className="bg-amber-50 border border-amber-200 rounded-[14px] p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <h2 className="text-sm font-semibold text-amber-950">
                      Form not configured for {selectedSite.displayName}
                    </h2>
                    <p className="mt-0.5 text-xs text-amber-800">
                      Case creation is blocked until a site form version is published for{' '}
                      {selectedSite.displayName}.
                    </p>
                  </div>
                </div>
                {user?.role === 'owner_admin' && (
                  <Link
                    href={`/admin/sites/${selectedSite.id}/form-builder?returnTo=${encodeURIComponent(`/admin/visas?siteId=${selectedSite.id}`)}`}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9] whitespace-nowrap"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Configure Form</span>
                  </Link>
                )}
              </div>
            )}

            {/* Primary Workspace Modules */}
            <section
              aria-label="Primary Workspace Modules"
              className="grid grid-cols-1 md:grid-cols-3 gap-5"
            >
              <div className="bg-white border border-[#E7E4EE] rounded-[16px] p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-4">
                    <div className="w-10 h-10 rounded-[10px] bg-[#EEEAFE] flex items-center justify-center text-[#5944DF]">
                      <Users className="w-5 h-5" />
                    </div>
                    {selectedSite && (
                      <span className="px-2.5 py-0.5 text-xs font-mono font-semibold text-[#4936C9] bg-[#F4F1FD] border border-[#DED6FA] rounded-full tabular-nums">
                        {selectedSite.clientCount} client{selectedSite.clientCount === 1 ? '' : 's'}
                      </span>
                    )}
                  </div>
                  <h2 className="mt-4 text-lg font-bold text-[#191827]">Account Management</h2>
                  <p className="mt-1.5 text-sm text-[#625E73] leading-relaxed">
                    Create client accounts for{' '}
                    <span className="font-semibold text-[#191827]">
                      {selectedSite ? selectedSite.displayName : 'the selected site'}
                    </span>{' '}
                    and control staff roles.
                  </p>
                </div>
                <div className="mt-5 pt-4 border-t border-[#E7E4EE] flex flex-wrap items-center gap-2.5">
                  <Link
                    href="/admin/accounts/new"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9] whitespace-nowrap"
                  >
                    <span>Create Client</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                  <Link
                    href="/admin/accounts"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#191827] bg-white border border-[#E7E4EE] rounded-[10px] hover:bg-[#F6F4FC] whitespace-nowrap"
                  >
                    <span>Accounts</span>
                  </Link>
                </div>
              </div>

              <div className="bg-white border border-[#E7E4EE] rounded-[16px] p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-4">
                    <div className="w-10 h-10 rounded-[10px] bg-[#EEEAFE] flex items-center justify-center text-[#5944DF]">
                      <FileText className="w-5 h-5" />
                    </div>
                    {selectedSite && (
                      <span className="px-2.5 py-0.5 text-xs font-mono font-semibold text-[#4936C9] bg-[#F4F1FD] border border-[#DED6FA] rounded-full tabular-nums">
                        {selectedSite.clientCount} user{selectedSite.clientCount === 1 ? '' : 's'}
                      </span>
                    )}
                  </div>
                  <h2 className="mt-4 text-lg font-bold text-[#191827]">Manage Visas</h2>
                  <p className="mt-1.5 text-sm text-[#625E73] leading-relaxed">
                    Fill{' '}
                    <span className="font-semibold text-[#191827]">
                      {selectedSite ? selectedSite.displayName : 'the active site'}
                    </span>
                    ’s active visa form for a client, or open Manage Visas.
                  </p>
                </div>
                <div className="mt-5 pt-4 border-t border-[#E7E4EE] flex flex-wrap items-center gap-2.5">
                  {selectedSite && selectedSite.activeFormVersion && selectedSite.status === 'active' ? (
                    <Link
                      href={`/admin/visas/new?siteId=${encodeURIComponent(selectedSite.id)}`}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9] whitespace-nowrap"
                    >
                      <FilePlus2 className="w-3.5 h-3.5" />
                      <span>Add Visa</span>
                    </Link>
                  ) : selectedSite && user?.role === 'owner_admin' ? (
                    <Link
                      href={`/admin/sites/${selectedSite.id}/form-builder?returnTo=${encodeURIComponent(`/admin/visas/new?siteId=${selectedSite.id}`)}`}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9] whitespace-nowrap"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>Configure Form</span>
                    </Link>
                  ) : null}
                  <Link
                    href="/admin/visas"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#191827] bg-white border border-[#E7E4EE] rounded-[10px] hover:bg-[#F6F4FC] whitespace-nowrap"
                  >
                    <span>Manage Visas</span>
                  </Link>
                </div>
              </div>

              <div className="bg-white border border-[#E7E4EE] rounded-[16px] p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-4">
                    <div className="w-10 h-10 rounded-[10px] bg-[#EEEAFE] flex items-center justify-center text-[#5944DF]">
                      <UserCog className="w-5 h-5" />
                    </div>
                    {selectedSite && (
                      <span className="px-2.5 py-0.5 text-xs font-mono font-semibold text-[#4936C9] bg-[#F4F1FD] border border-[#DED6FA] rounded-full tabular-nums">
                        {selectedSite.caseCount} case{selectedSite.caseCount === 1 ? '' : 's'}
                      </span>
                    )}
                  </div>
                  <h2 className="mt-4 text-lg font-bold text-[#191827]">User Info</h2>
                  <p className="mt-1.5 text-sm text-[#625E73] leading-relaxed">
                    Open the stored user sidebar to add visa details, reset passwords, publish
                    updates, or delete records.
                  </p>
                </div>
                <div className="mt-5 pt-4 border-t border-[#E7E4EE] flex flex-wrap items-center gap-2.5">
                  <Link
                    href={
                      selectedSite
                        ? `/admin/user-info?siteId=${encodeURIComponent(selectedSite.id)}`
                        : '/admin/user-info'
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9] whitespace-nowrap"
                  >
                    <span>Open User Info</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            </section>
          </div>
        )}
      </div>
    </AdminShell>
  );
}
