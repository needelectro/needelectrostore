// NEED ELECTRO ERP — Super Admin Supplier Master Update & Delete Handler
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth';
import { Prisma } from '@prisma/client';
import { reverseTransaction } from '@/lib/accounting';

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const user = await requireAuth(req);
  if (user instanceof NextResponse) return user;

  if (!hasPermission(user, 'suppliers', 'edit') && user.role !== 'SUPER_ADMIN' && user.role !== 'ADMIN') {
    return NextResponse.json({ success: false, error: 'Access denied.' }, { status: 403 });
  }

  try {
    const body = await req.json();
    const supplier = await prisma.supplier.findUnique({ where: { id: params.id } });
    if (!supplier) {
      return NextResponse.json({ success: false, error: 'Supplier not found' }, { status: 404 });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const s = await tx.supplier.update({
        where: { id: params.id },
        data: {
          ...(body.name && { name: body.name }),
          ...(body.company && { company: body.company }),
          ...(body.code !== undefined && { code: body.code }),
          ...(body.representative !== undefined && { representative: body.representative }),
          ...(body.contactBy !== undefined && { contactBy: body.contactBy }),
          ...(body.phone !== undefined && { phone: body.phone }),
          ...(body.email !== undefined && { email: body.email }),
          ...(body.address !== undefined && { address: body.address }),
          ...(body.category !== undefined && { category: body.category }),
          ...(body.openingBalance !== undefined && { openingBalance: new Prisma.Decimal(body.openingBalance) }),
          ...(body.currentPayable !== undefined && { currentPayable: new Prisma.Decimal(body.currentPayable) }),
        },
      });

      await tx.auditLog.create({
        data: {
          id: 'audit-' + Date.now(),
          userId: user.id,
          userName: user.name,
          action: 'SUPER_ADMIN_SUPPLIER_UPDATE',
          module: 'SUPPLIERS',
          recordId: s.id,
          details: `Super Admin ${user.name} modified Supplier ${s.name} (${s.company})`,
        },
      });

      return s;
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (err: any) {
    console.error('Supplier update error:', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const user = await requireAuth(req);
  if (user instanceof NextResponse) return user;

  if (user.role !== 'SUPER_ADMIN' && user.role !== 'ADMIN') {
    return NextResponse.json({ success: false, error: 'Access denied. Only Super Admin or Admin can delete suppliers.' }, { status: 403 });
  }

  const url = new URL(req.url);
  const isForce =
    url.searchParams.get('force') === 'true' ||
    url.searchParams.get('permanent') === 'true';

  try {
    const supplier = await prisma.supplier.findUnique({ where: { id: params.id } });
    if (!supplier) {
      return NextResponse.json({ success: false, error: 'Supplier not found' }, { status: 404 });
    }

    const [purchasesCount, paymentsCount] = await Promise.all([
      prisma.purchase.count({ where: { supplierId: supplier.id } }),
      prisma.supplierPayment.count({ where: { supplierId: supplier.id } }),
    ]);

    if ((purchasesCount > 0 || paymentsCount > 0) && !isForce) {
      const parts: string[] = [];
      if (purchasesCount > 0) parts.push(`${purchasesCount} purchase record${purchasesCount === 1 ? '' : 's'}`);
      if (paymentsCount > 0) parts.push(`${paymentsCount} supplier payment${paymentsCount === 1 ? '' : 's'}`);

      return NextResponse.json(
        {
          success: false,
          requiresForce: true,
          linkedCounts: {
            purchases: purchasesCount,
            supplierPayments: paymentsCount,
          },
          error: `Supplier "${supplier.name}" has linked records (${parts.join(', ')}). Confirm force-delete to permanently remove this supplier and all linked records.`,
        },
        { status: 409 }
      );
    }

    await prisma.$transaction(async (tx) => {
      const supplierPurchases = await tx.purchase.findMany({
        where: { supplierId: supplier.id },
        include: { items: true },
      });
      const purchaseIds = supplierPurchases.map((p) => p.id);

      const supplierPayments = await tx.supplierPayment.findMany({
        where: { supplierId: supplier.id },
        select: { id: true, voucherNumber: true },
      });

      // Reverse non-cancelled purchases stock & financial ledger entries
      for (const purchase of supplierPurchases) {
        if (purchase.status !== 'CANCELLED' && purchase.status !== 'VOID') {
          for (const item of purchase.items) {
            if (item.productId) {
              await tx.product.updateMany({
                where: { id: item.productId },
                data: { currentStock: { decrement: item.quantity } },
              });
            }
          }

          await reverseTransaction(tx, {
            referenceNumber: purchase.invoiceNumber,
            reason: `Supplier ${supplier.name} force-deleted by ${user.name}`,
            performedBy: user.name,
          });
        }
      }

      for (const sp of supplierPayments) {
        await reverseTransaction(tx, {
          referenceNumber: sp.voucherNumber,
          reason: `Supplier ${supplier.name} force-deleted by ${user.name}`,
          performedBy: user.name,
        });
      }

      if (purchaseIds.length > 0) {
        await tx.productSerial.updateMany({
          where: { purchaseId: { in: purchaseIds } },
          data: { purchaseId: null, supplierId: null },
        });
        await tx.purchaseItem.deleteMany({ where: { purchaseId: { in: purchaseIds } } });
        await tx.purchase.deleteMany({ where: { id: { in: purchaseIds } } });
      }

      await tx.productSerial.updateMany({
        where: { supplierId: supplier.id },
        data: { supplierId: null },
      });
      await tx.product.updateMany({
        where: { supplierId: supplier.id },
        data: { supplierId: null },
      });
      await tx.supplierPayment.deleteMany({ where: { supplierId: supplier.id } });
      await tx.ledgerEntry.deleteMany({ where: { partyType: 'SUPPLIER', partyId: supplier.id } });
      await tx.supplier.delete({ where: { id: supplier.id } });

      await tx.auditLog.create({
        data: {
          id: 'audit-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6),
          userId: user.id,
          userName: user.name,
          action: isForce ? 'SUPER_ADMIN_SUPPLIER_FORCE_DELETE' : 'SUPER_ADMIN_SUPPLIER_DELETE',
          module: 'SUPPLIERS',
          recordId: supplier.id,
          details: `Super Admin ${user.name} deleted Supplier ${supplier.name} (${supplier.company})${
            purchaseIds.length || supplierPayments.length
              ? ` along with ${purchaseIds.length} purchase(s) and ${supplierPayments.length} payment(s)`
              : ''
          }`,
        },
      });
    }, { timeout: 20000 });

    return NextResponse.json({ success: true, message: `Supplier ${supplier.name} deleted successfully.` });
  } catch (err: any) {
    console.error('Supplier deletion error:', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
