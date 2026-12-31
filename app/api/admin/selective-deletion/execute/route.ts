// NEED ELECTRO ERP — Selective Permanent Deletion: Secure Execution Endpoint
import { NextRequest, NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/lib/auth';
import { executeDeletionBatch } from '@/lib/selectiveDeletion/engine';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const admin = await requireSuperAdmin(req);
  if (admin instanceof NextResponse) return admin;

  try {
    const body = await req.json();
    const ipAddress =
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      req.headers.get('x-real-ip') ||
      null;
    const userAgent = req.headers.get('user-agent') || null;

    const report = await executeDeletionBatch(
      {
        batchId: String(body?.batchId || ''),
        approvalToken: String(body?.approvalToken || ''),
        scopeHash: String(body?.scopeHash || ''),
        selection: body?.selection || {},
        password: String(body?.password || ''),
        confirmationPhrase: String(body?.confirmationPhrase || ''),
      },
      admin,
      { ipAddress, userAgent }
    );

    const httpStatus = report.status === 'BLOCKED' && !report.backup.verified ? 500 : 200;

    return NextResponse.json(
      {
        success: report.completeSuccess,
        partial: report.status === 'PARTIAL',
        data: report,
        ...(report.failureReasons.length > 0 && !report.completeSuccess
          ? { error: report.failureReasons[0] }
          : {}),
      },
      { status: httpStatus }
    );
  } catch (err: any) {
    const status = typeof err?.httpStatus === 'number' ? err.httpStatus : 500;
    console.error('Selective deletion execution error:', err);
    return NextResponse.json(
      {
        success: false,
        code: err?.code || 'EXECUTION_ERROR',
        error: err?.message || 'Selective permanent deletion failed.',
      },
      { status }
    );
  }
}
