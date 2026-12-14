import { NextResponse } from 'next/server';

export async function GET() {
  return NextResponse.json(
    { error: 'Client portal access is disabled on this workspace.' },
    { status: 403 }
  );
}
