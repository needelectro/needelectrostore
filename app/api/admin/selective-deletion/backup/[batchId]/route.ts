// NEED ELECTRO ERP — Verified Recoverable Pre-Deletion Backup Download Endpoint
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireSuperAdmin } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  { params }: { params: { batchId: string } }
) {
  const admin = await requireSuperAdmin(req);
  if (admin instanceof NextResponse) return admin;

  try {
    const backup = await prisma.selectiveDeletionBackup.findUnique({
      where: { batchId: params.batchId },
    });

    if (!backup) {
      return NextResponse.json(
        { success: false, error: `Verified backup snapshot not found for batch ${params.batchId}.` },
        { status: 404 }
      );
    }

    const body = JSON.stringify(backup.snapshotPayload, null, 2);

    return new NextResponse(body, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="${backup.filename}"`,
        'X-Backup-Checksum-SHA256': backup.checksumSha256,
        'X-Backup-Verified': String(backup.verified),
      },
    });
  } catch (err: any) {
    console.error('Selective deletion backup download error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to retrieve backup snapshot.' },
      { status: 500 }
    );
  }
}
