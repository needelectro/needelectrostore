// NEED ELECTRO ERP — Restore Soft-Deleted Sale Endpoint
import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth';
import { Prisma } from '@prisma/client';
import { deriveActiveSaleStatus, formatSaleRecord } from '@/lib/salesManagement';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const user = await requireAuth(req);
  if (user instanceof NextResponse) return user;

  const canRestore =
    user.role === 'SUPER_ADMIN' ||
    user.role === 'ADMIN' ||
    hasPermission(user, 'sales', 'restore');

  if (!canRestore) {
    return NextResponse.json(
      { success: false, error: 'Access denied. Requires sales.restore permission.' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const reason = String(body.reason || 'Restored by administrator').trim();

    const sale = await prisma.sale.findUnique({
      where: { id: params.id },
      include: { items: true, customer: true, branch: true },
    });

    if (!sale) {
      return NextResponse.json({ success: false, error: 'Sale record not found.' }, { status: 404 });
    }

    if (!sale.isDeleted) {
      return NextResponse.json({ success: false, error: 'This sale is not deleted.' }, { status: 400 });
    }

    const grandTotal = Number(sale.grandTotal || 0);
    const paidAmt = Number(sale.paidAmount || 0);
    const refundedAmt = Number(sale.refundedAmount || 0);
    const creditAmt = Number(sale.customerCreditAmount || 0);
    const netPaid = Math.max(0, paidAmt - refundedAmt - creditAmt);
    const restoredDue = Math.max(0, grandTotal - netPaid);
    const restoredExcess = Math.max(0, netPaid - grandTotal);

    const restoredStatus = deriveActiveSaleStatus({
      saleType: sale.saleType,
      dueAmount: restoredDue,
      netPaidAmount: netPaid,
    });

    const restoredSale = await prisma.$transaction(async (tx) => {
      const stockLog: any[] = [];

      // If stock was restored during soft-delete, re-validate & re-deduct it now
      if (sale.stockRestoredOnDelete) {
        for (const item of sale.items) {
          if (item.productId) {
            const prod = await tx.product.findUnique({ where: { id: item.productId } });
            if (!prod) throw new Error(`Product "${item.productName}" no longer exists.`);
            if (prod.currentStock < item.quantity) {
              throw new Error(
                `Cannot restore invoice: insufficient stock for "${prod.name}" (Available: ${prod.currentStock}, Needed: ${item.quantity}).`
              );
            }
            const dec = await tx.product.updateMany({
              where: { id: prod.id, currentStock: { gte: item.quantity } },
              data: { currentStock: { decrement: item.quantity } },
            });
            if (dec.count === 0) throw new Error(`Stock concurrency conflict for "${prod.name}".`);

            await tx.inventoryTransaction.create({
              data: {
                id: 'itx-rest-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex'),
                transactionNumber: `REST-${sale.invoiceNumber}-${item.id.slice(-4)}`,
                date: new Date(),
                type: 'SALE_OUT',
                productId: prod.id,
                productName: item.productName,
                branchId: sale.branchId,
                quantity: item.quantity,
                unitCost: prod.costPrice,
                totalValue: new Prisma.Decimal(Number(prod.costPrice) * item.quantity),
                openingStock: prod.currentStock,
                closingStock: prod.currentStock - item.quantity,
                referenceType: 'SALE_RESTORE',
                referenceId: sale.id,
                notes: `Stock re-deducted on restore of ${sale.invoiceNumber}: ${reason}`,
                createdBy: user.name,
              },
            });

            stockLog.push({
              productId: prod.id,
              productName: item.productName,
              deducted: item.quantity,
              openingStock: prod.currentStock,
              closingStock: prod.currentStock - item.quantity,
            });
          }

          if (Array.isArray(item.serialNumbers) && item.serialNumbers.length > 0) {
            for (const sn of item.serialNumbers as string[]) {
              const ser = await tx.productSerial.findUnique({ where: { serialNumber: sn } });
              if (ser && ser.status === 'SOLD' && ser.saleInvoiceId !== sale.id) {
                throw new Error(`Cannot restore invoice: serial "${sn}" was already sold on another invoice.`);
              }
              if (ser) {
                await tx.productSerial.update({
                  where: { serialNumber: sn },
                  data: { status: 'SOLD', saleInvoiceId: sale.id, saleDate: sale.date, customerId: sale.customerId },
                });
              }
            }
          }
        }
      }

      // Restore customer due receivable if applicable
      if (restoredDue > 0) {
        const cust = await tx.customer.update({
          where: { id: sale.customerId },
          data: { currentBalance: { increment: new Prisma.Decimal(restoredDue) } },
        });
        await tx.ledgerEntry.create({
          data: {
            id: 'led-rest-' + Date.now() + '-' + crypto.randomBytes(2).toString('hex'),
            date: new Date(),
            partyType: 'CUSTOMER',
            partyId: sale.customerId,
            referenceType: 'SALE_RESTORE',
            referenceNumber: sale.invoiceNumber,
            description: `Receivable restored for invoice ${sale.invoiceNumber}. Reason: ${reason}`,
            debit: new Prisma.Decimal(restoredDue),
            credit: new Prisma.Decimal(0),
            runningBalance: cust.currentBalance,
            status: 'COMPLETED',
            performedBy: user.name,
          },
        });
      }

      const updated = await tx.sale.update({
        where: { id: sale.id },
        data: {
          isDeleted: false,
          deletedAt: null,
          deletedBy: null,
          deletionReason: null,
          stockRestoredOnDelete: false,
          status: restoredStatus,
          dueAmount: new Prisma.Decimal(restoredDue),
          excessPaidAmount: new Prisma.Decimal(restoredExcess),
          version: { increment: 1 },
          lastModifiedBy: user.name,
          lastModifiedById: user.id,
        },
        include: { items: { include: { product: true } }, customer: true, branch: true },
      });

      await tx.saleActivityLog.create({
        data: {
          id: 'salog-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex'),
          saleId: sale.id,
          invoiceNumber: sale.invoiceNumber,
          action: 'SALE_RESTORED',
          previousValues: { status: 'DELETED', isDeleted: true },
          updatedValues: { status: restoredStatus, isDeleted: false, dueAmount: restoredDue, excessPaidAmount: restoredExcess },
          previousTotal: new Prisma.Decimal(0),
          revisedTotal: sale.grandTotal,
          stockAdjustments: stockLog,
          paymentAdjustments: { preservedPaidAmount: paidAmt, restoredDue },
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
          action: 'SALE_RESTORED',
          module: 'SALES',
          recordId: sale.id,
          details: `Restored soft-deleted invoice ${sale.invoiceNumber} (${sale.customerName}). Reason: ${reason}`,
        },
      });

      return updated;
    });

    return NextResponse.json({
      success: true,
      message: `Invoice ${sale.invoiceNumber} restored successfully.`,
      data: formatSaleRecord(restoredSale),
    });
  } catch (err: any) {
    const status = err?.message?.includes('Cannot restore') ? 400 : 500;
    console.error('Sale restore error:', err);
    return NextResponse.json({ success: false, error: err?.message || 'Restore failed.' }, { status });
  }
}
