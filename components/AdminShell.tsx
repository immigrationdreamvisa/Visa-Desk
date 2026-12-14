'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Users,
  FileText,
  Settings,
  UserCog,
  Plus,
  ExternalLink,
  LogOut,
  Building2,
  AlertTriangle,
  Menu,
  X,
  ChevronRight,
} from 'lucide-react';
import { useHub } from './HubProvider';
import { VisaDeskLogo } from './VisaDeskLogo';

interface AdminShellProps {
  pageTitle: string;
  pageSubtitle?: string;
  breadcrumbSection?: string;
  headerAction?: React.ReactNode;
  hideDefaultHeader?: boolean;
  canvasClassName?: string;
  children: React.ReactNode;
}

export function AdminShell({
  pageTitle,
  pageSubtitle,
  breadcrumbSection,
  headerAction,
  hideDefaultHeader = false,
  canvasClassName,
  children,
}: AdminShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, token, sessionReady, sites, selectedSite, selectedSiteId, selectSite, logout } =
    useHub();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    if (!sessionReady) return;
    if (user?.role === 'client') {
      void logout().finally(() => {
        router.replace('/admin/login');
      });
      return;
    }
    if (!token || !user) {
      router.replace('/admin/login');
    }
  }, [sessionReady, token, user, router, logout]);

  if (!sessionReady || !token || !user || user.role === 'client') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F6FB]">
        <p className="text-sm text-[#625E73]">Checking admin session…</p>
      </div>
    );
  }

  const activeSites = sites.filter((s) => s.status === 'active');
  const archivedCount = sites.filter((s) => s.status === 'archived').length;

  const navItems = [
    { href: '/admin', label: 'Overview', icon: LayoutDashboard },
    { href: '/admin/visas', label: 'Manage Visas', icon: FileText },
    { href: '/admin/accounts', label: 'Account Management', icon: Users },
    { href: '/admin/user-info', label: 'User Info', icon: UserCog },
    { href: '/admin/settings', label: 'Settings', icon: Settings },
  ];

  const handleLogout = async () => {
    await logout();
    router.push('/admin/login');
  };

  const sidebarBody = (onNavigate?: () => void) => (
    <div className="flex flex-col h-full bg-[#171523] text-white">
      {/* Compact Logo Strip */}
      <div className="h-14 px-4 flex items-center justify-between border-b border-[#27233B] shrink-0">
        <Link href="/admin" onClick={onNavigate} className="inline-flex items-center">
          <VisaDeskLogo variant="sidebar" />
        </Link>
        {onNavigate && (
          <button
            type="button"
            onClick={onNavigate}
            aria-label="Close navigation"
            className="lg:hidden p-1.5 rounded-[10px] text-[#B9B4CF] hover:text-white hover:bg-[#242038]"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Compact Active Site Selector at Top of Dark Sidebar */}
      <div className="px-3.5 py-3 border-b border-[#27233B]">
        <div className="flex items-center justify-between mb-1.5">
          <label
            htmlFor={onNavigate ? 'mobile-sidebar-site-switcher' : 'sidebar-site-switcher'}
            className="text-[11px] font-semibold uppercase tracking-wider text-[#9A94B8]"
          >
            Active Site
          </label>
          {user.role === 'owner_admin' && (
            <Link
              href="/admin/sites/new"
              onClick={onNavigate}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#B8AEFF] hover:text-white whitespace-nowrap"
            >
              <Plus className="w-3 h-3" />
              <span>Add Site</span>
            </Link>
          )}
        </div>

        {sites.length === 0 ? (
          <p className="text-xs text-[#9A94B8] py-1">No sites added yet</p>
        ) : (
          <select
            id={onNavigate ? 'mobile-sidebar-site-switcher' : 'sidebar-site-switcher'}
            value={selectedSiteId || ''}
            onChange={(e) => {
              selectSite(e.target.value || null);
              if (onNavigate) onNavigate();
            }}
            className="w-full h-9 px-2.5 text-sm font-medium bg-[#221F35] border border-[#322D4C] rounded-[10px] text-white focus:outline-none focus:ring-2 focus:ring-[#5944DF]"
          >
            {activeSites.map((s) => (
              <option key={s.id} value={s.id} className="bg-[#171523] text-white">
                {s.displayName}
              </option>
            ))}
            {archivedCount > 0 && (
              <optgroup label="Archived Sites (Read-only)" className="bg-[#171523] text-[#9A94B8]">
                {sites
                  .filter((s) => s.status === 'archived')
                  .map((s) => (
                    <option key={s.id} value={s.id} className="bg-[#171523] text-white">
                      {s.displayName} (Archived)
                    </option>
                  ))}
              </optgroup>
            )}
          </select>
        )}
      </div>

      {/* Compact Primary Navigation */}
      <nav className="flex-1 px-2.5 py-3 space-y-0.5 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            item.href === '/admin' ? pathname === '/admin' : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              className={`flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-[10px] transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-[#5944DF] text-white'
                  : 'text-[#C2BDD9] hover:bg-[#231F36] hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Compact Account Footer */}
      <div className="p-3 border-t border-[#27233B] space-y-2 shrink-0">
        <div className="px-2.5 py-1.5 rounded-[10px] bg-[#211D33] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate">{user.loginId}</p>
            <p className="text-[11px] text-[#9A94B8]">
              {user.role === 'owner_admin' ? 'Owner Admin' : 'Employee Admin'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Logout"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#D6D2EA] bg-[#2B2642] border border-[#383256] rounded-[8px] hover:bg-[#373054] hover:text-white transition-colors shrink-0"
          >
            <LogOut className="w-3 h-3" />
            <span>Logout</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F6F4FC] text-[#191827]">
      {/* Persistent Desktop Obsidian Sidebar (Viewport-height sticky & compact width) */}
      <aside className="hidden lg:flex lg:flex-col lg:sticky lg:top-0 lg:h-screen w-56 shrink-0 border-r border-[#27233B]">
        {sidebarBody()}
      </aside>

      {/* Collapsible Mobile Sidebar Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#171523]/60"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 max-w-[82vw] h-full shadow-lg">
            {sidebarBody(() => setMobileNavOpen(false))}
          </aside>
        </div>
      )}

      {/* Main Content Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Utility & Status Bar */}
        <header className="bg-white border-b border-[#E7E4EE] px-4 sm:px-6 lg:px-8 shrink-0">
          <div className="max-w-7xl mx-auto h-14 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden p-2 -ml-2 rounded-[10px] text-[#191827] hover:bg-[#F7F6FB]"
              >
                <Menu className="w-5 h-5" />
              </button>

              <Link href="/admin" className="lg:hidden shrink-0">
                <VisaDeskLogo variant="light" className="h-6" />
              </Link>

              {selectedSite ? (
                <div className="hidden sm:flex items-center gap-2.5 min-w-0 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#191827] truncate">
                    <Building2 className="w-3.5 h-3.5 text-[#5944DF] shrink-0" />
                    <span>{selectedSite.displayName}</span>
                  </span>
                  <span className="text-[#D4CFE3]" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono text-[#625E73] truncate tabular-nums">
                    {selectedSite.hostname}
                  </span>
                  <span className="text-[#D4CFE3]" aria-hidden="true">
                    ·
                  </span>
                  {/* Form status (strictly separate from live sync status) */}
                  {selectedSite.activeFormVersion ? (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 tabular-nums whitespace-nowrap">
                      Form v{selectedSite.activeFormVersion.versionNumber} Active
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap">
                      <AlertTriangle className="w-3 h-3" />
                      <span>Form not configured</span>
                    </span>
                  )}
                  {/* Live sync status (never fakes Synced) */}
                  {selectedSite.liveSyncAvailable ? (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#EEEAFE] text-[#4936C9] border border-[#D8D0FC] whitespace-nowrap">
                      Portal API Connected
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#F7F6FB] text-[#625E73] border border-[#E7E4EE] whitespace-nowrap">
                      Live sync unavailable
                    </span>
                  )}
                </div>
              ) : (
                <span className="hidden sm:inline text-xs text-[#625E73]">
                  No sites added yet
                </span>
              )}
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {selectedSite && (
                <a
                  href={selectedSite.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#625E73] bg-white border border-[#E7E4EE] rounded-[10px] hover:text-[#191827] hover:border-[#D4CFE3] whitespace-nowrap"
                  title="Opens saved HTTPS URL in a new tab"
                >
                  <span>Open Site</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              {user.role === 'owner_admin' && (
                <Link
                  href="/admin/sites/new"
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#5944DF] bg-[#EEEAFE] border border-[#DDD5FE] rounded-[10px] hover:bg-[#E4DEFE] whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Site</span>
                </Link>
              )}
            </div>
          </div>
        </header>

        {/* Main Page Canvas */}
        <main className={`flex-1 px-4 sm:px-6 lg:px-8 py-5 lg:py-6 ${canvasClassName || ''}`}>
          <div className="max-w-7xl mx-auto space-y-5">
            {!hideDefaultHeader && (
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-[#625E73] mb-1.5">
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
                    <span className="text-[#191827] font-semibold">
                      {breadcrumbSection || pageTitle}
                    </span>
                  </div>
                  <h1 className="font-[var(--font-display)] text-[28px] lg:text-[36px] font-extrabold tracking-[-0.02em] leading-[1.12] text-[#191827]">
                    {pageTitle}
                  </h1>
                  {pageSubtitle && (
                    <p className="mt-1.5 text-sm text-[#625E73] max-w-3xl leading-relaxed">
                      {pageSubtitle}
                    </p>
                  )}
                </div>

                {headerAction && <div className="shrink-0">{headerAction}</div>}
              </div>
            )}

            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
