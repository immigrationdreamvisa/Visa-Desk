export const PORTAL_BASE_PATH = (process.env.NEXT_PUBLIC_PORTAL_BASE_PATH ?? '/portal').replace(
  /\/+$/,
  ''
);

export function withPortalBasePath(pathname: string): string {
  const clean = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return `${PORTAL_BASE_PATH}${clean}`;
}
