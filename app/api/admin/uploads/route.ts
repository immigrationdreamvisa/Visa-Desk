import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import {
  getAuthorizedAccountFromRequest,
  getUploadsDir,
  resolveSafeUploadPath,
} from '@/lib/server/store';

const ALLOWED_EXT_MIME: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

export async function POST(req: NextRequest) {
  const actor = getAuthorizedAccountFromRequest(req, 'admin');
  if (!actor || actor.role === 'client') {
    return NextResponse.json({ error: 'Unauthorized: Admin access required.' }, { status: 401 });
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ error: 'Expected multipart form data upload.' }, { status: 400 });
  }

  const file = formData.get('file');
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'No file provided.' }, { status: 400 });
  }

  if (file.size <= 0 || file.size > MAX_BYTES) {
    return NextResponse.json(
      { error: 'File must be between 1 byte and 5 MB.' },
      { status: 400 }
    );
  }

  const ext = path.extname(file.name || '').toLowerCase();
  const safeMime = ALLOWED_EXT_MIME[ext];
  if (!safeMime) {
    return NextResponse.json(
      { error: 'Only PDF, PNG, JPG, or WEBP document files are allowed.' },
      { status: 400 }
    );
  }

  const storedName = `docf_${crypto.randomBytes(10).toString('hex')}${ext}`;
  const targetPath = resolveSafeUploadPath(storedName);
  if (!targetPath) {
    return NextResponse.json({ error: 'Invalid upload filename.' }, { status: 400 });
  }

  const dir = getUploadsDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  fs.writeFileSync(targetPath, buffer, { mode: 0o600 });

  return NextResponse.json(
    {
      url: `/api/documents/${storedName}`,
      fileName: path.basename(file.name).slice(0, 200),
      fileSize: buffer.length,
      mimeType: safeMime,
    },
    { status: 201 }
  );
}
