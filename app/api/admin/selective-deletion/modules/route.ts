// NEED ELECTRO ERP — Selective Permanent Deletion: Live Modules & Counts Endpoint
import { NextRequest, NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/lib/auth';
import { listModulesWithLiveCounts } from '@/lib/selectiveDeletion/engine';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const admin = await requireSuperAdmin(req);
  if (admin instanceof NextResponse) return admin;

  try {
    const modules = await listModulesWithLiveCounts();
    return NextResponse.json({
      success: true,
      data: modules,
      fetchedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    console.error('Selective deletion modules error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to load ERP data modules.' },
      { status: 500 }
    );
  }
}
