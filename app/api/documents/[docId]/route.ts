import fs from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import {
  canStaffAccessSite,
  getAuthorizedAccountFromRequest,
  getStore,
  resolveSafeUploadPath,
} from '@/lib/server/store';

const MIME_BY_EXT: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ docId: string }> }
) {
  const { docId } = await context.params;
  const cleanName = path.basename(String(docId || '').trim());
  const filePath = resolveSafeUploadPath(cleanName);
  if (!filePath || !fs.existsSync(filePath)) {
    return NextResponse.json({ error: 'Document not found.' }, { status: 404 });
  }

  const actor = getAuthorizedAccountFromRequest(req, 'admin');
  if (!actor || actor.role === 'client') {
    return NextResponse.json({ error: 'Unauthorized: Admin sign in required.' }, { status: 401 });
  }

  const expectedUrl = `/api/documents/${cleanName}`;
  const store = getStore();
  const matchingCases = store.cases.filter((c) =>
    (c.documents || []).some((d) => d.url === expectedUrl)
  );

  let authorized = false;
  let downloadName = cleanName;
  let storedMime: string | undefined;

  for (const c of matchingCases) {
    const docItem = (c.documents || []).find((d) => d.url === expectedUrl);
    if (canStaffAccessSite(actor, c.siteId)) {
      authorized = true;
      downloadName = docItem?.fileName || cleanName;
      storedMime = docItem?.mimeType;
      break;
    }
  }

  if (!authorized && actor.role === 'owner_admin' && matchingCases.length === 0) {
    // Allow owner admin to preview newly uploaded file prior to case save
    authorized = true;
  }

  if (!authorized) {
    return NextResponse.json({ error: 'Forbidden: Document access denied.' }, { status: 403 });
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
    },
  });
}
