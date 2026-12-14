'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  FilePlus2,
  AlertTriangle,
  AlertCircle,
  SlidersHorizontal,
  UserPlus,
  Users,
  RotateCw,
  ArrowRight,
  ChevronRight,
  Globe,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { useHub } from '@/components/HubProvider';
import type { AccountPublic, SiteFormVersion, SiteProfile } from '@/lib/types';

function ManageVisasContent() {
  const searchParams = useSearchParams();
  const querySiteId = searchParams.get('siteId');
  const queryClientId = searchParams.get('clientId');

  const {
    user,
    sites,
    sitesLoading,
    sitesError,
    selectedSite,
    selectedSiteId,
    selectSite,
    refreshSites,
    apiFetch,
  } = useHub();

  const effectiveSiteId = querySiteId || selectedSiteId || selectedSite?.id || null;

  const [loadedSite, setLoadedSite] = useState<SiteProfile | null>(null);
  const [activeForm, setActiveForm] = useState<SiteFormVersion | null>(null);
  const [siteClients, setSiteClients] = useState<AccountPublic[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    if (querySiteId && querySiteId !== selectedSiteId) {
      selectSite(querySiteId);
    }
  }, [querySiteId, selectedSiteId, selectSite]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      await Promise.resolve();
      if (cancelled) return;

      if (!effectiveSiteId) {
        if (!sitesLoading) {
          setLoadedSite(null);
          setActiveForm(null);
          setSiteClients([]);
          setLoadError(sitesError || null);
          setLoading(false);
        }
        return;
      }

      setLoading(true);
      setLoadError(null);
      try {
        const [siteRes, clientsRes] = await Promise.all([
          apiFetch<{ site: SiteProfile; activeFormVersion: SiteFormVersion | null }>(
            `/api/admin/sites/${encodeURIComponent(effectiveSiteId)}`
          ),
          apiFetch<{ accounts: AccountPublic[] }>(
            `/api/admin/accounts?siteId=${encodeURIComponent(effectiveSiteId)}&role=client`
          ),
        ]);
        if (cancelled) return;

        if (!siteRes.ok || !siteRes.data.site) {
          setLoadError(
            siteRes.data.error ||
              `Could not load form configuration for this site (HTTP ${siteRes.status}).`
          );
          return;
        }
        if (!clientsRes.ok) {
          setLoadError(
            clientsRes.data.error || 'Could not load users count for this site.'
          );
          return;
        }

        setLoadedSite(siteRes.data.site);
        setActiveForm(siteRes.data.activeFormVersion || null);
        const clients = clientsRes.data.accounts || [];
        setSiteClients(clients);
      } catch {
        if (!cancelled) {
          setLoadError('Network error while loading site form configuration.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [effectiveSiteId, sitesLoading, sitesError, queryClientId, reloadTick, apiFetch]);

  const displaySite =
    sites.find((s) => s.id === effectiveSiteId) ||
    (loadedSite
      ? {
          ...loadedSite,
          caseCount: 0,
          liveSyncAvailable: Boolean(
            loadedSite.portalApiConfig?.verifiedOfficeBranded &&
              loadedSite.portalApiConfig?.hasApprovedWriteApi &&
              loadedSite.portalApiConfig?.hasCredential
          ),
        }
      : null);

  const preservedClientId = queryClientId || '';
  const newCaseHref = effectiveSiteId
    ? `/admin/visas/new?siteId=${encodeURIComponent(effectiveSiteId)}${
        preservedClientId ? `&clientId=${encodeURIComponent(preservedClientId)}` : ''
      }`
    : '/admin/visas/new';
  const openUserInfoHref = effectiveSiteId
    ? `/admin/user-info?siteId=${encodeURIComponent(effectiveSiteId)}${
        preservedClientId ? `&accountId=${encodeURIComponent(preservedClientId)}` : ''
      }`
    : '/admin/user-info';

  const canCreateCase =
    Boolean(displaySite) &&
    displaySite!.status === 'active' &&
    Boolean(activeForm) &&
    siteClients.length > 0;

  return (
    <AdminShell
      pageTitle="Manage Visas"
      breadcrumbSection="Manage Visas"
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
                {displaySite && (
                  <>
                    <ChevronRight className="w-3.5 h-3.5 text-[#9B96B0]" />
                    <span className="truncate">{displaySite.displayName}</span>
                  </>
                )}
                <ChevronRight className="w-3.5 h-3.5 text-[#9B96B0]" />
                <span className="text-[#191827] font-semibold">Manage Visas</span>
              </div>
              <h1 className="font-[var(--font-display)] text-[28px] lg:text-[36px] font-extrabold tracking-[-0.02em] leading-[1.12] text-[#191827]">
                Manage Visas
              </h1>
              <p className="mt-1.5 text-sm text-[#625E73] max-w-2xl leading-relaxed">
                View site user counts and open <strong className="text-[#191827]">User Info</strong>{' '}
                to add or manage client visa details.
              </p>
            </div>

            {canCreateCase ? (
              <div className="shrink-0">
                <Link
                  href={newCaseHref}
                  className="inline-flex items-center justify-center gap-2 w-full sm:w-auto px-4 py-2.5 text-sm font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9] transition-colors whitespace-nowrap"
                >
                  <FilePlus2 className="w-4 h-4" />
                  <span>Add Visa</span>
                </Link>
              </div>
            ) : displaySite && !activeForm && user?.role === 'owner_admin' ? (
              <div className="shrink-0">
                <Link
                  href={`/admin/sites/${displaySite.id}/form-builder?returnTo=${encodeURIComponent(newCaseHref)}`}
                  className="inline-flex items-center justify-center gap-2 w-full sm:w-auto px-4 py-2.5 text-sm font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9] transition-colors whitespace-nowrap"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  <span>Configure Form</span>
                </Link>
              </div>
            ) : null}
          </div>
        </section>

        {loading || (sitesLoading && !effectiveSiteId) ? (
          <div className="bg-white border border-[#E7E4EE] rounded-[16px] p-12 text-center text-sm text-[#625E73]">
            Loading site summary…
          </div>
        ) : loadError ? (
          <div className="bg-white border border-red-200 rounded-[16px] p-7 max-w-2xl space-y-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-base font-semibold text-red-900">
                  Could Not Load Manage Visas Data
                </h2>
                <p className="mt-1 text-sm text-red-800">{loadError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                refreshSites(effectiveSiteId);
                setReloadTick((t) => t + 1);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9]"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        ) : !displaySite ? (
          <div className="bg-white border border-[#E7E4EE] rounded-[16px] p-12 text-center">
            <p className="text-sm font-semibold text-[#191827]">No sites added yet</p>
            <p className="mt-1 text-xs text-[#625E73]">
              Add an office site first, configure its form, and create a client account in Settings
              and Account Management.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Prerequisite Blockers */}
            {!activeForm && (
              <div className="bg-amber-50 border border-amber-200 rounded-[14px] p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <h2 className="text-sm font-semibold text-amber-950">
                      Form not configured for {displaySite.displayName}
                    </h2>
                    <p className="mt-0.5 text-xs text-amber-800">
                      Case creation is blocked until this site has a published form version.
                    </p>
                  </div>
                </div>
                {user?.role === 'owner_admin' && (
                  <Link
                    href={`/admin/sites/${displaySite.id}/form-builder?returnTo=${encodeURIComponent(newCaseHref)}`}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9] whitespace-nowrap"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Configure Form</span>
                  </Link>
                )}
              </div>
            )}

            {activeForm && siteClients.length === 0 && (
              <div className="bg-white border border-[#E7E4EE] rounded-[14px] p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-sm font-semibold text-[#191827]">
                    Create a Client Account First
                  </h2>
                  <p className="mt-0.5 text-xs text-[#625E73]">
                    No client accounts exist on {displaySite.displayName} yet. Create a client
                    account before adding visa details.
                  </p>
                </div>
                <Link
                  href="/admin/accounts/new"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9] whitespace-nowrap"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Create Client Account</span>
                </Link>
              </div>
            )}

            {/* 2 Large Summary Boxes (No Site Configure Card, No Bottom Form/User Info Section) */}
            <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-white border border-[#E7E4EE] rounded-[16px] p-7 sm:p-8 min-h-[240px] flex flex-col justify-between shadow-[0_1px_2px_rgba(25,24,39,0.04)]">
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <div className="w-12 h-12 rounded-[12px] bg-[#EEEAFE] text-[#5944DF] flex items-center justify-center shrink-0">
                      <Users className="w-6 h-6" />
                    </div>
                    <span className="px-3 py-1 text-xs font-semibold bg-[#F4F1FD] text-[#4936C9] border border-[#DED6FA] rounded-full">
                      {displaySite.displayName}
                    </span>
                  </div>
                  <p className="mt-6 text-xs font-semibold uppercase tracking-wider text-[#625E73]">
                    No. of Users
                  </p>
                  <p className="text-4xl font-extrabold text-[#191827] tabular-nums mt-1.5">
                    {siteClients.length}{' '}
                    <span className="text-base font-semibold text-[#625E73]">
                      {siteClients.length === 1 ? 'user' : 'users'}
                    </span>
                  </p>
                  <p className="mt-2 text-sm text-[#625E73]">
                    Registered client accounts scoped to {displaySite.displayName}.
                  </p>
                </div>

                <div className="mt-6 pt-4 border-t border-[#E7E4EE] flex items-center justify-between gap-3">
                  <span className="text-xs text-[#625E73]">Manage credentials</span>
                  <Link
                    href="/admin/accounts/new"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9] transition-colors whitespace-nowrap"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Create Client</span>
                  </Link>
                </div>
              </div>

              <div className="bg-white border border-[#E7E4EE] rounded-[16px] p-7 sm:p-8 min-h-[240px] flex flex-col justify-between shadow-[0_1px_2px_rgba(25,24,39,0.04)]">
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <div className="w-12 h-12 rounded-[12px] bg-[#EEEAFE] text-[#5944DF] flex items-center justify-center shrink-0">
                      <Globe className="w-6 h-6" />
                    </div>
                    <span
                      className={`px-3 py-1 text-xs font-semibold rounded-full border ${
                        displaySite.liveSyncAvailable
                          ? 'bg-[#EEEAFE] text-[#4936C9] border-[#DED6FA]'
                          : 'bg-[#F6F4FC] text-[#625E73] border-[#E7E4EE]'
                      }`}
                    >
                      {displaySite.liveSyncAvailable ? 'Portal Connected' : 'Hub Storage'}
                    </span>
                  </div>
                  <p className="mt-6 text-xs font-semibold uppercase tracking-wider text-[#625E73]">
                    Stored Records Count
                  </p>
                  <p className="text-4xl font-extrabold text-[#191827] tabular-nums mt-1.5">
                    {displaySite.caseCount}{' '}
                    <span className="text-base font-semibold text-[#625E73]">
                      {displaySite.caseCount === 1 ? 'record' : 'records'}
                    </span>
                  </p>
                  <p className="mt-2 text-sm text-[#625E73]">
                    All client personal details and visa forms are stored in User Info.
                  </p>
                </div>

                <div className="mt-6 pt-4 border-t border-[#E7E4EE] flex items-center justify-between gap-3">
                  <span className="text-xs text-[#625E73]">View &amp; manage user records</span>
                  <Link
                    href={openUserInfoHref}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#5944DF] rounded-[10px] hover:bg-[#4936C9] transition-colors whitespace-nowrap"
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

export default function ManageVisasPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#F6F4FC] text-sm text-[#625E73]">
          Loading Manage Visas…
        </div>
      }
    >
      <ManageVisasContent />
    </Suspense>
  );
}
