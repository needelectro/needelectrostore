// NEED ELECTRO ERP — Selective Permanent Deletion: Impact & Dependency Preview Endpoint
import { NextRequest, NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/lib/auth';
import { generateDeletionPreview } from '@/lib/selectiveDeletion/engine';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const admin = await requireSuperAdmin(req);
  if (admin instanceof NextResponse) return admin;

  try {
    const body = await req.json();
    const selection = body?.selection;

    if (!selection || typeof selection !== 'object') {
      return NextResponse.json(
        { success: false, error: 'A valid record selection map is required.' },
        { status: 400 }
      );
    }

    const ipAddress =
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      req.headers.get('x-real-ip') ||
      null;
    const userAgent = req.headers.get('user-agent') || null;

    const preview = await generateDeletionPreview(selection, admin, {
      ipAddress,
      userAgent,
    });

    return NextResponse.json({
      success: true,
      data: preview,
    });
  } catch (err: any) {
    const status = err?.message?.includes('Select at least one') || err?.message?.includes('Unsupported') ? 400 : 500;
    console.error('Selective deletion preview error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to generate deletion impact preview.' },
      { status }
    );
  }
}
