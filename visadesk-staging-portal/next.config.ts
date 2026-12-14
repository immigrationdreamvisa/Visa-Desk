import path from 'node:path';
import type { NextConfig } from 'next';

const portalBasePath = (process.env.PORTAL_BASE_PATH ?? '/portal').replace(/\/+$/, '');

const nextConfig: NextConfig = {
  basePath: portalBasePath || undefined,
  env: {
    NEXT_PUBLIC_PORTAL_BASE_PATH: portalBasePath,
  },
  outputFileTracingRoot: path.join(__dirname),
};

export default nextConfig;
