'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import type { SessionUser, SiteProfile } from '@/lib/types';

export interface EnrichedSite extends SiteProfile {
  liveSyncAvailable?: boolean;
  activeFormVersion: {
    id: string;
    versionNumber: number;
    label: string;
    isSample: boolean;
    fieldCount: number;
    stepCount: number;
  } | null;
  draftFormVersion?: {
    id: string;
    versionNumber: number;
    label: string;
    fieldCount: number;
  } | null;
  clientCount: number;
  caseCount: number;
  sharedCaseCount: number;
}

export interface ClientSiteInfo {
  id: string;
  displayName: string;
  hostname: string;
}

interface HubContextValue {
  token: string | null;
  sessionReady: boolean;
  user: SessionUser | null;
  clientSite: ClientSiteInfo | null;
  sites: EnrichedSite[];
  sitesLoading: boolean;
  sitesError: string | null;
  selectedSiteId: string | null;
  selectedSite: EnrichedSite | null;
  setSession: (token: string, user: SessionUser, clientSite?: ClientSiteInfo | null) => void;
  logout: () => Promise<void>;
  selectSite: (siteId: string | null) => void;
  refreshSites: (preferredSiteId?: string | null) => Promise<EnrichedSite[]>;
  apiFetch: <T = unknown>(url: string, init?: RequestInit) => Promise<{ ok: boolean; status: number; data: T & { error?: string; fieldErrors?: Record<string, string> } }>;
}

const HubContext = createContext<HubContextValue | null>(null);

class HubErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Unexpected workspace error.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
          <div className="max-w-lg w-full bg-white border border-slate-200 rounded-lg p-8">
            <h1 className="text-xl font-semibold text-slate-900">Workspace Recovery</h1>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              An unexpected error interrupted this screen. You can reset the view below without
              affecting saved office records.
            </p>
            <p className="mt-4 text-xs font-mono text-red-700 bg-red-50 border border-red-200 rounded p-3 break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="mt-5 px-4 py-2 text-sm font-medium text-white bg-[#1E3A5F] rounded-md hover:bg-[#162C49] transition-colors"
            >
              Return to View
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function HubProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // Hold session Bearer token strictly in React memory (never localStorage or sessionStorage)
  // Hydrate cleanly from HttpOnly session cookie across page reloads / dev hot reloads
  const [token, setToken] = useState<string | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [clientSite, setClientSite] = useState<ClientSiteInfo | null>(null);

  const [sites, setSites] = useState<EnrichedSite[]>([]);
  const [sitesLoading, setSitesLoading] = useState(false);
  const [sitesError, setSitesError] = useState<string | null>(null);
  const [selectedSiteId, setSelectedSiteIdState] = useState<string | null>(null);

  const selectSite = useCallback((nextId: string | null) => {
    setSelectedSiteIdState(nextId);
    try {
      if (typeof window !== 'undefined') {
        if (nextId) window.sessionStorage.setItem('ovh_selected_site_id', nextId);
        else window.sessionStorage.removeItem('ovh_selected_site_id');
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const tokenRef = useRef<string | null>(token);
  const userRef = useRef<SessionUser | null>(user);
  const hydratedScopeRef = useRef<'admin' | 'client' | null>(null);

  useEffect(() => {
    tokenRef.current = token;
    userRef.current = user;
  }, [token, user]);

  const currentScope: 'admin' | 'client' = pathname?.startsWith('/client') ? 'client' : 'admin';

  useEffect(() => {
    if (
      hydratedScopeRef.current === currentScope &&
      userRef.current &&
      userRef.current.role !== 'client' &&
      currentScope !== 'client'
    ) {
      setSessionReady(true);
      return;
    }

    let cancelled = false;
    (async () => {
      if (currentScope === 'client') {
        await Promise.resolve();
        if (cancelled) return;
        hydratedScopeRef.current = null;
        tokenRef.current = null;
        userRef.current = null;
        setToken(null);
        setUser(null);
        setClientSite(null);
        setSites([]);
        setSessionReady(true);
        return;
      }
      try {
        const res = await fetch(`/api/auth/me?scope=${currentScope}`, {
          credentials: 'same-origin',
        });
        if (cancelled) return;
        if (!res.ok) {
          hydratedScopeRef.current = null;
          tokenRef.current = null;
          userRef.current = null;
          setToken(null);
          setUser(null);
          setClientSite(null);
          setSites([]);
          return;
        }
        const json = (await res.json()) as {
          user?: SessionUser;
          site?: ClientSiteInfo | null;
        };
        if (!cancelled && json.user) {
          hydratedScopeRef.current = currentScope;
          userRef.current = json.user;
          if (json.user.role !== 'client') {
            setSitesLoading(true);
          }
          setToken((prev) => {
            const next = prev || 'cookie-session';
            tokenRef.current = next;
            return next;
          });
          setUser(json.user);
          setClientSite(json.site || null);
        }
      } catch {
        // Ignore network errors during hydration
      } finally {
        if (!cancelled) setSessionReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [currentScope]);

  const apiFetch = useCallback(
    async <T = unknown,>(
      url: string,
      init?: RequestInit
    ): Promise<{
      ok: boolean;
      status: number;
      data: T & { error?: string; fieldErrors?: Record<string, string> };
    }> => {
      const headers = new Headers(init?.headers || {});
      const activeToken = tokenRef.current;
      if (activeToken && activeToken !== 'cookie-session') {
        headers.set('Authorization', `Bearer ${activeToken}`);
      }
      if (init?.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      const res = await fetch(url, {
        ...init,
        credentials: 'same-origin',
        headers,
      });

      let data: Record<string, unknown> = {};
      try {
        data = await res.json();
      } catch {
        data = {};
      }

      if (res.status === 401 && activeToken && !url.startsWith('/api/auth/')) {
        // Session was invalidated (e.g., admin password reset) -> clear in-memory session immediately
        hydratedScopeRef.current = null;
        setToken(null);
        setUser(null);
        setClientSite(null);
        setSites([]);
        selectSite(null);
      }

      return {
        ok: res.ok,
        status: res.status,
        data: data as T & { error?: string; fieldErrors?: Record<string, string> },
      };
    },
    [selectSite]
  );

  const refreshSites = useCallback(
    async (preferredSiteId?: string | null): Promise<EnrichedSite[]> => {
      const activeToken = tokenRef.current;
      const activeUser = userRef.current;
      if (!activeToken || !activeUser || activeUser.role === 'client') {
        setSites([]);
        return [];
      }
      setSitesLoading(true);
      setSitesError(null);
      try {
        const headers: Record<string, string> = {};
        if (activeToken && activeToken !== 'cookie-session') {
          headers.Authorization = `Bearer ${activeToken}`;
        }
        const res = await fetch('/api/admin/sites', {
          credentials: 'same-origin',
          headers,
        });
        if (!res.ok) {
          const errJson = (await res.json().catch(() => ({}))) as { error?: string };
          setSitesError(errJson.error || `Failed to load site profiles (HTTP ${res.status}).`);
          return [];
        }
        const json = (await res.json()) as { sites?: EnrichedSite[] };
        const loaded = Array.isArray(json.sites) ? json.sites : [];
        setSites(loaded);

        setSelectedSiteIdState((prev) => {
          let stored: string | null = null;
          try {
            stored =
              typeof window !== 'undefined'
                ? window.sessionStorage.getItem('ovh_selected_site_id')
                : null;
          } catch {
            stored = null;
          }
          const candidate =
            preferredSiteId !== undefined ? preferredSiteId : prev || stored;
          const resolved =
            candidate && loaded.some((s) => s.id === candidate)
              ? candidate
              : (loaded.find((s) => s.status === 'active')?.id ?? loaded[0]?.id ?? null);
          try {
            if (typeof window !== 'undefined' && resolved) {
              window.sessionStorage.setItem('ovh_selected_site_id', resolved);
            }
          } catch {}
          return resolved;
        });

        return loaded;
      } catch {
        setSitesError('Network error while loading site profiles.');
        return [];
      } finally {
        setSitesLoading(false);
      }
    },
    []
  );

  const userId = user?.id ?? null;
  const userRole = user?.role ?? null;

  useEffect(() => {
    if (!token || !userId || !userRole || userRole === 'client') return;
    let cancelled = false;
    (async () => {
      await Promise.resolve();
      if (cancelled) return;
      setSitesLoading(true);
      setSitesError(null);
      try {
        const headers: Record<string, string> = {};
        if (token && token !== 'cookie-session') {
          headers.Authorization = `Bearer ${token}`;
        }
        const res = await fetch('/api/admin/sites', {
          credentials: 'same-origin',
          headers,
        });
        if (cancelled) return;
        if (!res.ok) {
          const errJson = (await res.json().catch(() => ({}))) as { error?: string };
          setSitesError(errJson.error || `Failed to load site profiles (HTTP ${res.status}).`);
          return;
        }
        const json = (await res.json()) as { sites?: EnrichedSite[] };
        const loaded = Array.isArray(json.sites) ? json.sites : [];
        if (cancelled) return;
        setSites(loaded);
        setSelectedSiteIdState((prev) => {
          let stored: string | null = null;
          try {
            stored =
              typeof window !== 'undefined'
                ? window.sessionStorage.getItem('ovh_selected_site_id')
                : null;
          } catch {
            stored = null;
          }
          const candidate = prev || stored;
          const resolved =
            candidate && loaded.some((s) => s.id === candidate)
              ? candidate
              : (loaded.find((s) => s.status === 'active')?.id ?? loaded[0]?.id ?? null);
          try {
            if (typeof window !== 'undefined' && resolved) {
              window.sessionStorage.setItem('ovh_selected_site_id', resolved);
            }
          } catch {}
          return resolved;
        });
      } catch {
        if (!cancelled) {
          setSitesError('Network error while loading site profiles.');
        }
      } finally {
        if (!cancelled) setSitesLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, userId, userRole]);

  const setSession = useCallback(
    (newToken: string, newUser: SessionUser, newClientSite: ClientSiteInfo | null = null) => {
      hydratedScopeRef.current = newUser.role === 'client' ? 'client' : 'admin';
      tokenRef.current = newToken;
      userRef.current = newUser;
      setToken(newToken);
      setSessionReady(true);
      setUser(newUser);
      setClientSite(newClientSite);
      if (newUser.role === 'client') {
        setSites([]);
        selectSite(null);
      } else {
        setSitesLoading(true);
      }
    },
    [selectSite]
  );

  const logout = useCallback(async () => {
    const scope = userRef.current?.role === 'client' ? 'client' : 'admin';
    const activeToken = tokenRef.current;
    try {
      const headers: Record<string, string> = {};
      if (activeToken && activeToken !== 'cookie-session') {
        headers.Authorization = `Bearer ${activeToken}`;
      }
      await fetch(`/api/auth/logout?scope=${scope}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers,
      });
    } catch {
      // Ignore network errors on sign-out
    }
    hydratedScopeRef.current = null;
    tokenRef.current = null;
    userRef.current = null;
    setToken(null);
    setUser(null);
    setClientSite(null);
    setSites([]);
    setSitesError(null);
    selectSite(null);
  }, [selectSite]);

  const selectedSite = sites.find((s) => s.id === selectedSiteId) || null;

  return (
    <HubErrorBoundary>
      <HubContext.Provider
        value={{
          token,
          sessionReady,
          user,
          clientSite,
          sites,
          sitesLoading,
          sitesError,
          selectedSiteId,
          selectedSite,
          setSession,
          logout,
          selectSite,
          refreshSites,
          apiFetch,
        }}
      >
        {children}
      </HubContext.Provider>
    </HubErrorBoundary>
  );
}

export function useHub() {
  const ctx = useContext(HubContext);
  if (!ctx) {
    throw new Error('useHub must be used within HubProvider');
  }
  return ctx;
}
