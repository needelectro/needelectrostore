// NEED ELECTRO ERP — Dedicated Sale Cancellation Endpoint (Preserves Payment History & Audit)
import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth';
import { Prisma } from '@prisma/client';
import { formatSaleRecord } from '@/lib/salesManagement';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const user = await requireAuth(req);
  if (user instanceof NextResponse) return user;

  const canCancel =
    user.role === 'SUPER_ADMIN' ||
    user.role === 'ADMIN' ||
    hasPermission(user, 'sales', 'cancel') ||
    hasPermission(user, 'sales', 'void');

  if (!canCancel) {
    return NextResponse.json(
      { success: false, error: 'Access denied. Requires sales.cancel permission.' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const reason = String(body.reason || '').trim();
    if (!reason) {
      return NextResponse.json({ success: false, error: 'Cancellation reason is required.' }, { status: 400 });
    }

    const sale = await prisma.sale.findUnique({
      where: { id: params.id },
      include: { items: true, customer: true, branch: true },
    });

    if (!sale) {
      return NextResponse.json({ success: false, error: 'Invoice not found.' }, { status: 404 });
    }

    if (sale.status === 'CANCELLED' || sale.status === 'VOID') {
      return NextResponse.json({ success: false, error: 'Invoice is already cancelled.' }, { status: 400 });
    }

    if (sale.isDeleted) {
      return NextResponse.json({ success: false, error: 'Cannot cancel a deleted invoice.' }, { status: 400 });
    }

    const expectedVersion = body.expectedVersion !== undefined ? Number(body.expectedVersion) : sale.version;
    if (expectedVersion !== sale.version) {
      return NextResponse.json(
        { success: false, code: 'CONCURRENT_EDIT_CONFLICT', error: 'Invoice was modified concurrently. Refresh and retry.' },
        { status: 409 }
      );
    }

    const paidAmt = Number(sale.paidAmount || 0);
    const refundedAmt = Number(sale.refundedAmount || 0);
    const creditAmt = Number(sale.customerCreditAmount || 0);
    const netPaid = Math.max(0, paidAmt - refundedAmt - creditAmt);
    const dueAmt = Number(sale.dueAmount || 0);

    const updated = await prisma.$transaction(async (tx) => {
      const claimed = await tx.sale.updateMany({
        where: { id: sale.id, version: expectedVersion, isDeleted: false },
        data: { version: { increment: 1 } },
      });
      if (claimed.count === 0) throw new Error('CONCURRENT_EDIT_CONFLICT');

      // 1. Reverse inventory movements (restore stock & release serials)
      const stockLog: any[] = [];
      for (const item of sale.items) {
        if (item.productId) {
          const prod = await tx.product.findUnique({ where: { id: item.productId } });
          if (prod) {
            await tx.product.update({
              where: { id: prod.id },
              data: { currentStock: { increment: item.quantity } },
            });
            await tx.inventoryTransaction.create({
              data: {
                id: 'itx-can-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex'),
                transactionNumber: `CAN-${sale.invoiceNumber}-${item.id.slice(-4)}`,
                date: new Date(),
                type: 'RETURN_IN',
                productId: prod.id,
                productName: item.productName,
                branchId: sale.branchId,
                quantity: item.quantity,
                unitCost: prod.costPrice,
                totalValue: new Prisma.Decimal(Number(prod.costPrice) * item.quantity),
                openingStock: prod.currentStock,
                closingStock: prod.currentStock + item.quantity,
                referenceType: 'SALE_CANCELLATION',
                referenceId: sale.id,
                notes: `Stock restored on cancellation of ${sale.invoiceNumber}: ${reason}`,
                createdBy: user.name,
              },
            });
            stockLog.push({
              productId: prod.id,
              productName: item.productName,
              returned: item.quantity,
              openingStock: prod.currentStock,
              closingStock: prod.currentStock + item.quantity,
            });
          }
        }
      }

      await tx.productSerial.updateMany({
        where: { OR: [{ saleInvoiceId: sale.id }, { saleInvoiceId: sale.invoiceNumber }] },
        data: { status: 'AVAILABLE', saleInvoiceId: null, saleDate: null, customerId: null },
      });

      // 2. Reverse unpaid customer due (DO NOT delete payment history or auto-refund!)
      if (dueAmt > 0) {
        const cust = await tx.customer.update({
          where: { id: sale.customerId },
          data: { currentBalance: { decrement: new Prisma.Decimal(dueAmt) } },
        });
        await tx.ledgerEntry.create({
          data: {
            id: 'led-can-' + Date.now() + '-' + crypto.randomBytes(2).toString('hex'),
            date: new Date(),
            partyType: 'CUSTOMER',
            partyId: sale.customerId,
            referenceType: 'SALE_CANCELLATION',
            referenceNumber: sale.invoiceNumber,
            description: `Unpaid receivable cancelled for invoice ${sale.invoiceNumber}. Reason: ${reason}`,
            debit: new Prisma.Decimal(0),
            credit: new Prisma.Decimal(dueAmt),
            runningBalance: cust.currentBalance,
            status: 'COMPLETED',
            performedBy: user.name,
          },
        });
      }

      // 3. Update sale status to CANCELLED, flagging excessPaidAmount for explicit refund/credit
      const now = new Date();
      const cancelledSale = await tx.sale.update({
        where: { id: sale.id },
        data: {
          status: 'CANCELLED',
          dueAmount: new Prisma.Decimal(0),
          excessPaidAmount: new Prisma.Decimal(netPaid),
          cancelledAt: now,
          cancelledBy: user.name,
          cancellationReason: reason,
          lastModifiedBy: user.name,
          lastModifiedById: user.id,
        },
        include: { items: { include: { product: true } }, customer: true, branch: true },
      });

      // 4. Immutable SaleActivityLog + AuditLog
      await tx.saleActivityLog.create({
        data: {
          id: 'salog-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex'),
          saleId: sale.id,
          invoiceNumber: sale.invoiceNumber,
          action: 'SALE_CANCELLED',
          previousValues: { status: sale.status, grandTotal: Number(sale.grandTotal), paidAmount: paidAmt, dueAmount: dueAmt },
          updatedValues: { status: 'CANCELLED', dueAmount: 0, excessPaidAmount: netPaid },
          previousTotal: sale.grandTotal,
          revisedTotal: new Prisma.Decimal(0),
          stockAdjustments: stockLog,
          paymentAdjustments: {
            preservedPaidAmount: paidAmt,
            unpaidDueReversed: dueAmt,
            refundableExcess: netPaid,
            autoRefunded: false,
          },
          reason,
          performedById: user.id,
          performedByName: user.name,
          performedByRole: user.role,
        },
      });

      await tx.auditLog.create({
        data: {
          id: 'audit-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex'),
          userId: user.id,
          userName: user.name,
          action: 'SALE_CANCELLED',
          module: 'SALES',
          recordId: sale.id,
          details: `Cancelled invoice ${sale.invoiceNumber} (${sale.customerName}). Stock restored. Payment history preserved (৳${paidAmt}). Reason: ${reason}`,
        },
      });

      return cancelledSale;
    });

    return NextResponse.json({
      success: true,
      message: `Invoice ${sale.invoiceNumber} cancelled. Stock restored and payment history preserved${netPaid > 0 ? `. Customer has ৳${netPaid.toLocaleString()} paid — use Refund / Customer Credit if needed.` : '.'}`,
      data: formatSaleRecord(updated),
    });
  } catch (err: any) {
    if (err?.message === 'CONCURRENT_EDIT_CONFLICT') {
      return NextResponse.json({ success: false, code: 'CONCURRENT_EDIT_CONFLICT', error: 'Concurrent edit detected. Refresh and retry.' }, { status: 409 });
    }
    console.error('Sale cancel error:', err);
    return NextResponse.json({ success: false, error: err?.message || 'Cancellation failed.' }, { status: 500 });
  }
}
