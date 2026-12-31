// NEED ELECTRO ERP — Immutable Sales Activity & Payment History Endpoint
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth';
import { formatSaleRecord } from '@/lib/salesManagement';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const user = await requireAuth(req);
  if (user instanceof NextResponse) return user;

  const canViewHistory =
    user.role === 'SUPER_ADMIN' ||
    user.role === 'ADMIN' ||
    hasPermission(user, 'sales', 'view_history') ||
    hasPermission(user, 'sales', 'view');

  if (!canViewHistory) {
    return NextResponse.json(
      { success: false, error: 'Access denied. Requires sales.view_history permission.' },
      { status: 403 }
    );
  }

  try {
    const sale = await prisma.sale.findFirst({
      where: { OR: [{ id: params.id }, { invoiceNumber: params.id }] },
      include: { items: true, customer: true, branch: true },
    });

    const targetSaleId = sale?.id || params.id;
    const targetInv = sale?.invoiceNumber || params.id;

    const [activityLogs, legacyAuditLogs, ledgerEntries] = await Promise.all([
      prisma.saleActivityLog.findMany({
        where: { OR: [{ saleId: targetSaleId }, { invoiceNumber: targetInv }] },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.auditLog.findMany({
        where: { recordId: targetSaleId },
        orderBy: { timestamp: 'desc' },
        take: 50,
      }),
      prisma.ledgerEntry.findMany({
        where: { referenceNumber: targetInv },
        orderBy: { date: 'desc' },
        take: 50,
      }),
    ]);

    return NextResponse.json({
      success: true,
      data: {
        sale: sale ? formatSaleRecord(sale) : null,
        activityLogs: activityLogs.map((l) => ({
          id: l.id,
          saleId: l.saleId,
          invoiceNumber: l.invoiceNumber,
          action: l.action,
          previousValues: l.previousValues,
          updatedValues: l.updatedValues,
          previousTotal: l.previousTotal !== null ? Number(l.previousTotal) : null,
          revisedTotal: l.revisedTotal !== null ? Number(l.revisedTotal) : null,
          stockAdjustments: l.stockAdjustments,
          paymentAdjustments: l.paymentAdjustments,
          reason: l.reason,
          performedById: l.performedById,
          performedByName: l.performedByName,
          performedByRole: l.performedByRole,
          createdAt: l.createdAt.toISOString(),
        })),
        legacyAuditLogs: legacyAuditLogs.map((a) => ({
          id: a.id,
          action: a.action,
          module: a.module,
          userName: a.userName,
          details: a.details,
          timestamp: a.timestamp.toISOString(),
        })),
        payments: Array.isArray(sale?.payments) ? sale.payments : [],
        ledgerEntries: ledgerEntries.map((e) => ({
          id: e.id,
          date: e.date.toISOString(),
          partyType: e.partyType,
          referenceType: e.referenceType,
          referenceNumber: e.referenceNumber,
          description: e.description,
          debit: Number(e.debit),
          credit: Number(e.credit),
          status: e.status,
          paymentMethod: e.paymentMethod,
          performedBy: e.performedBy,
        })),
      },
    });
  } catch (err: any) {
    console.error('Sale activity history error:', err);
    return NextResponse.json({ success: false, error: err?.message || 'Failed to load sale history.' }, { status: 500 });
  }
}
