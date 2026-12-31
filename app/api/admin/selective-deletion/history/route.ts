// NEED ELECTRO ERP — Protected Read-Only Deletion Audit History Endpoint
// Ordinary administrators cannot access, modify, or delete these records.
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireSuperAdmin } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const admin = await requireSuperAdmin(req);
  if (admin instanceof NextResponse) return admin;

  try {
    const { searchParams } = new URL(req.url);
    const includePreviews = searchParams.get('includePreviews') === 'true';
    const limit = Math.min(100, Math.max(1, Number(searchParams.get('limit') || 50)));

    const rows = await prisma.selectiveDeletionBatch.findMany({
      where: includePreviews ? {} : { status: { not: 'PREVIEWED' } },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    return NextResponse.json({
      success: true,
      data: rows.map((r) => ({
        id: r.id,
        batchId: r.batchId,
        superAdminId: r.superAdminId,
        superAdminName: r.superAdminName,
        superAdminEmail: r.superAdminEmail,
        selectedModules: r.selectedModules,
        selectedRecordIds: r.selectedRecordIds,
        recordCounts: r.recordCounts,
        backupId: r.backupId,
        backupReference: r.backupReference,
        backupChecksum: r.backupChecksum,
        backupVerified: r.backupVerified,
        status: r.status,
        resultSummary: r.resultSummary,
        failureReasons: r.failureReasons,
        createdAt: r.createdAt.toISOString(),
        executedAt: r.executedAt ? r.executedAt.toISOString() : null,
        completedAt: r.completedAt ? r.completedAt.toISOString() : null,
      })),
    });
  } catch (err: any) {
    console.error('Selective deletion history error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to load deletion audit history.' },
      { status: 500 }
    );
  }
}
