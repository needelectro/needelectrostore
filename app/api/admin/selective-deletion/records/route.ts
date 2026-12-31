// NEED ELECTRO ERP — Selective Permanent Deletion: Individual Module Records Endpoint
import { NextRequest, NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/lib/auth';
import { getModuleDefinition } from '@/lib/selectiveDeletion/registry';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const admin = await requireSuperAdmin(req);
  if (admin instanceof NextResponse) return admin;

  const { searchParams } = new URL(req.url);
  const moduleKey = (searchParams.get('module') || '').trim();
  const search = searchParams.get('search') || '';
  const status = searchParams.get('status') || 'ALL';
  const page = Number(searchParams.get('page') || 1);
  const pageSize = Number(searchParams.get('pageSize') || 25);
  const allIds = searchParams.get('allIds') === 'true';

  if (!moduleKey) {
    return NextResponse.json({ success: false, error: 'Module key is required.' }, { status: 400 });
  }

  const mod = getModuleDefinition(moduleKey);
  if (!mod) {
    return NextResponse.json({ success: false, error: `Unknown module: ${moduleKey}` }, { status: 404 });
  }

  try {
    const result = await mod.listRecords({
      search,
      status,
      page,
      pageSize,
      allIds,
    });

    return NextResponse.json({
      success: true,
      module: {
        key: mod.key,
        name: mod.name,
        tableName: mod.tableName,
        isProtected: mod.isProtected,
        protectionReason: mod.protectionReason,
        alternativeAction: mod.alternativeAction,
      },
      data: result.records,
      total: result.total,
      page: Math.max(1, page),
      pageSize: Math.min(100, Math.max(1, pageSize)),
      ...(allIds ? { allIds: result.allIds || [] } : {}),
    });
  } catch (err: any) {
    console.error(`Selective deletion records error (${moduleKey}):`, err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to load module records.' },
      { status: 500 }
    );
  }
}
