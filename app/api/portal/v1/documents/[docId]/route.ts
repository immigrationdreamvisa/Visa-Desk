import fs from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { getStore, resolveSafeUploadPath } from '@/lib/server/store';
import {
  authenticatePortalClient,
  buildPortalCorsHeaders,
  portalJson,
  portalPreflightResponse,
} from '@/lib/server/portal-gateway';

const MIME_BY_EXT: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

export async function OPTIONS(req: NextRequest) {
  const siteId = req.headers.get('x-visadesk-site-id') || req.nextUrl.searchParams.get('siteId');
  return portalPreflightResponse(req, siteId);
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ docId: string }> }
) {
  const auth = authenticatePortalClient(req);
  if (!auth.ok) {
    return portalJson(req, auth.site, { error: auth.error }, auth.status);
  }

  const { client, site } = auth;
  const { docId } = await context.params;
  const cleanName = path.basename(String(docId || '').trim());
  const filePath = resolveSafeUploadPath(cleanName);
  if (!filePath || !fs.existsSync(filePath)) {
    return portalJson(req, site, { error: 'Document not found.' }, 404);
  }

  const expectedSuffix = `/api/documents/${cleanName}`;
  const store = getStore();
  let downloadName = cleanName;
  let storedMime: string | undefined;
  let authorized = false;

  for (const c of store.cases) {
    if (c.clientAccountId !== client.id || c.siteId !== site.id || !c.isSharedWithClient) {
      continue;
    }
    // Check ONLY published documents (never unpublished Save Draft additions)
    const publishedDocs = c.publishedSnapshot ? c.publishedSnapshot.documents : c.documents || [];
    const match = publishedDocs.find(
      (d) => d.url === expectedSuffix || d.url?.endsWith(expectedSuffix)
    );
    if (match) {
      authorized = true;
      downloadName = match.fileName || cleanName;
      storedMime = match.mimeType;
      break;
    }
  }

  if (!authorized) {
    return portalJson(req, site, { error: 'Forbidden: Document access denied.' }, 403);
  }

  const ext = path.extname(cleanName).toLowerCase();
  const contentType = storedMime || MIME_BY_EXT[ext] || 'application/octet-stream';
  const fileBuffer = fs.readFileSync(filePath);
  const safeDispName = path.basename(downloadName).replace(/["\r\n]/g, '_');

  return new NextResponse(fileBuffer, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Content-Disposition': `inline; filename="${safeDispName}"`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
      ...buildPortalCorsHeaders(req, site),
    },
  });
}
