// NEED ELECTRO ERP — Explicit Sale Refund / Customer Credit Handler (Never Auto-Refunds!)
import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth';
import { Prisma } from '@prisma/client';
import { recordAccountMovement } from '@/lib/accounting';
import { formatSaleRecord } from '@/lib/salesManagement';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const user = await requireAuth(req);
  if (user instanceof NextResponse) return user;

  const canManagePayments =
    user.role === 'SUPER_ADMIN' ||
    user.role === 'ADMIN' ||
    hasPermission(user, 'sales', 'manage_payments');

  if (!canManagePayments) {
    return NextResponse.json(
      { success: false, error: 'Access denied. Requires sales.manage_payments permission.' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const actionType = String(body.actionType || 'REFUND').toUpperCase(); // 'REFUND' | 'CUSTOMER_CREDIT'
    const amount = Number(body.amount || 0);
    const paymentMethod = String(body.paymentMethod || 'Cash');
    const accountId = body.accountId ? String(body.accountId) : undefined;
    const reference = body.reference ? String(body.reference).trim() : '';
    const reason = String(body.reason || '').trim();

    if (!['REFUND', 'CUSTOMER_CREDIT'].includes(actionType)) {
      return NextResponse.json({ success: false, error: 'actionType must be REFUND or CUSTOMER_CREDIT.' }, { status: 400 });
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ success: false, error: 'Amount must be greater than 0.' }, { status: 400 });
    }
    if (!reason) {
      return NextResponse.json({ success: false, error: 'A reason is required for refund or customer credit.' }, { status: 400 });
    }

    const sale = await prisma.sale.findUnique({
      where: { id: params.id },
      include: { items: true, customer: true, branch: true },
    });

    if (!sale) {
      return NextResponse.json({ success: false, error: 'Sale record not found.' }, { status: 404 });
    }

    const excessAvailable = Number(sale.excessPaidAmount || 0);
    if (excessAvailable <= 0) {
      return NextResponse.json(
        { success: false, error: 'This invoice has no excess customer payment eligible for refund or credit.' },
        { status: 400 }
      );
    }
    if (amount > excessAvailable) {
      return NextResponse.json(
        { success: false, error: `Amount (৳${amount}) exceeds available excess payment (৳${excessAvailable}).` },
        { status: 400 }
      );
    }

    const voucherRef =
      reference ||
      `${actionType === 'REFUND' ? 'REF' : 'CRD'}-${sale.invoiceNumber}-${Date.now().toString().slice(-4)}`;

    const updated = await prisma.$transaction(async (tx) => {
      const existingPayments = Array.isArray(sale.payments) ? (sale.payments as any[]) : [];
      const newEntry = {
        type: actionType,
        method: actionType === 'REFUND' ? paymentMethod : 'Customer Credit',
        amount: -amount,
        accountId: actionType === 'REFUND' ? accountId || 'acc-1' : null,
        ref: voucherRef,
        date: new Date().toISOString(),
        recordedBy: user.name,
        notes: reason,
      };

      const newExcess = Math.max(0, excessAvailable - amount);
      const newRefunded = Number(sale.refundedAmount || 0) + (actionType === 'REFUND' ? amount : 0);
      const newCredited = Number(sale.customerCreditAmount || 0) + (actionType === 'CUSTOMER_CREDIT' ? amount : 0);

      if (actionType === 'REFUND') {
        await recordAccountMovement(tx, {
          accountId: accountId || 'acc-1',
          paymentMethod,
          referenceType: 'SALE_REFUND',
          referenceNumber: voucherRef,
          amount,
          direction: 'OUTFLOW',
          description: `Refund disbursed (${paymentMethod}) for edited/cancelled invoice ${sale.invoiceNumber} to ${sale.customerName}. Reason: ${reason}`,
          performedBy: user.name,
          relatedTransactionId: sale.id,
        });

        await tx.ledgerEntry.create({
          data: {
            id: 'led-ref-' + Date.now() + '-' + crypto.randomBytes(2).toString('hex'),
            date: new Date(),
            partyType: 'CUSTOMER',
            partyId: sale.customerId,
            referenceType: 'SALE_REFUND',
            referenceNumber: voucherRef,
            description: `Cash/Bank refund (৳${amount}) for invoice ${sale.invoiceNumber}. Reason: ${reason}`,
            debit: new Prisma.Decimal(amount),
            credit: new Prisma.Decimal(0),
            runningBalance: sale.customer?.currentBalance || new Prisma.Decimal(0),
            status: 'COMPLETED',
            paymentMethod,
            performedBy: user.name,
          },
        });
      } else {
        // Apply as customer credit (reduces customer's currentBalance / creates credit balance)
        const updatedCust = await tx.customer.update({
          where: { id: sale.customerId },
          data: { currentBalance: { decrement: new Prisma.Decimal(amount) } },
        });
        await tx.ledgerEntry.create({
          data: {
            id: 'led-crd-' + Date.now() + '-' + crypto.randomBytes(2).toString('hex'),
            date: new Date(),
            partyType: 'CUSTOMER',
            partyId: sale.customerId,
            referenceType: 'CUSTOMER_CREDIT',
            referenceNumber: voucherRef,
            description: `Customer credit (৳${amount}) issued from excess payment on ${sale.invoiceNumber}. Reason: ${reason}`,
            debit: new Prisma.Decimal(0),
            credit: new Prisma.Decimal(amount),
            runningBalance: updatedCust.currentBalance,
            status: 'COMPLETED',
            performedBy: user.name,
          },
        });
      }

      const updatedSale = await tx.sale.update({
        where: { id: sale.id },
        data: {
          payments: [...existingPayments, newEntry],
          refundedAmount: new Prisma.Decimal(newRefunded),
          customerCreditAmount: new Prisma.Decimal(newCredited),
          excessPaidAmount: new Prisma.Decimal(newExcess),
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
          action: actionType === 'REFUND' ? 'SALE_REFUND_RECORDED' : 'SALE_CREDIT_RECORDED',
          previousValues: { excessPaidAmount: excessAvailable, refundedAmount: Number(sale.refundedAmount || 0), customerCreditAmount: Number(sale.customerCreditAmount || 0) },
          updatedValues: { excessPaidAmount: newExcess, refundedAmount: newRefunded, customerCreditAmount: newCredited },
          previousTotal: sale.grandTotal,
          revisedTotal: sale.grandTotal,
          paymentAdjustments: {
            actionType,
            amount,
            method: actionType === 'REFUND' ? paymentMethod : 'Customer Credit',
            voucherRef,
            remainingExcess: newExcess,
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
          action: actionType === 'REFUND' ? 'SALE_REFUND_RECORDED' : 'SALE_CREDIT_RECORDED',
          module: 'SALES',
          recordId: sale.id,
          details: `${actionType === 'REFUND' ? 'Recorded refund' : 'Issued customer credit'} of ৳${amount} on invoice ${sale.invoiceNumber} (${voucherRef}). Reason: ${reason}`,
        },
      });

      return updatedSale;
    });

    return NextResponse.json({
      success: true,
      message: `${actionType === 'REFUND' ? 'Refund' : 'Customer credit'} of ৳${amount.toLocaleString()} recorded (${voucherRef}).`,
      data: formatSaleRecord(updated),
    });
  } catch (err: any) {
    console.error('Sale refund/credit error:', err);
    return NextResponse.json({ success: false, error: err?.message || 'Failed to record refund/credit.' }, { status: 500 });
  }
}
