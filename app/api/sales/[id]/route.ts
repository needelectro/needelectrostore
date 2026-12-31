// NEED ELECTRO ERP — Sale View, Atomic Edit, Soft-Delete & Restricted Permanent-Delete Handler
import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission, authenticateRequest } from '@/lib/auth';
import { Prisma } from '@prisma/client';
import {
  calculateInvoiceTotals,
  computeProductStockDeltas,
  computeSerialDeltas,
  deriveActiveSaleStatus,
  formatSaleRecord,
  isInactiveSaleStatus,
} from '@/lib/salesManagement';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  let user: any = await authenticateRequest(req);
  if (!user && process.env.NODE_ENV !== 'production') {
    user = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN' } });
  }
  if (!user) {
    return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
  }
  if (!hasPermission(user, 'sales', 'view') && user.role !== 'SUPER_ADMIN' && user.role !== 'ADMIN') {
    return NextResponse.json({ success: false, error: 'Access denied: sales.view permission required.' }, { status: 403 });
  }

  const sale = await prisma.sale.findFirst({
    where: {
      OR: [{ id: params.id }, { invoiceNumber: params.id }],
    },
    include: {
      items: { include: { product: true } },
      customer: true,
      branch: true,
      emiAccount: { include: { installments: true, payments: true } },
    },
  });

  if (!sale) {
    return NextResponse.json({ success: false, error: 'Invoice not found' }, { status: 404 });
  }

  return NextResponse.json({ success: true, data: formatSaleRecord(sale) });
}

/**
 * PUT /api/sales/[id] — Atomic Sales Edit & Correction Engine
 * - Enforces sales.edit RBAC
 * - Enforces immutable invoiceNumber (Rule 8)
 * - Enforces optimistic concurrency locking via version (Rule 7)
 * - Computes exact net inventory & serial deltas (prevents duplicate stock movements & negative stock)
 * - Preserves existing payment history; calculates remaining due or customer excess payment
 * - Records immutable before/after SaleActivityLog + AuditLog
 */
export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const user = await requireAuth(req);
  if (user instanceof NextResponse) return user;

  const canEdit =
    user.role === 'SUPER_ADMIN' ||
    user.role === 'ADMIN' ||
    hasPermission(user, 'sales', 'edit');

  if (!canEdit) {
    return NextResponse.json(
      { success: false, error: 'Access denied. Requires sales.edit permission.' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const reason = String(body.reason || body.editReason || '').trim();
    if (!reason) {
      return NextResponse.json(
        { success: false, error: 'A modification reason is required to edit a sale.' },
        { status: 400 }
      );
    }

    const existing = await prisma.sale.findUnique({
      where: { id: params.id },
      include: { items: true, customer: true, branch: true },
    });

    if (!existing) {
      return NextResponse.json({ success: false, error: 'Sale record not found.' }, { status: 404 });
    }

    if (isInactiveSaleStatus(existing.status, existing.isDeleted)) {
      return NextResponse.json(
        {
          success: false,
          error: `Cannot edit invoice ${existing.invoiceNumber} because its current status is ${existing.isDeleted ? 'DELETED' : existing.status}.`,
        },
        { status: 400 }
      );
    }

    // Rule 8: Invoice numbers must remain immutable
    if (body.invoiceNumber && String(body.invoiceNumber).trim() !== existing.invoiceNumber) {
      return NextResponse.json(
        { success: false, error: 'Invoice number is immutable and cannot be changed.' },
        { status: 400 }
      );
    }

    // Rule 7: Optimistic concurrency locking
    const expectedVersion =
      body.expectedVersion !== undefined
        ? Number(body.expectedVersion)
        : body.version !== undefined
          ? Number(body.version)
          : existing.version;

    if (expectedVersion !== existing.version) {
      return NextResponse.json(
        {
          success: false,
          code: 'CONCURRENT_EDIT_CONFLICT',
          error: `Concurrency conflict: Invoice ${existing.invoiceNumber} was modified by ${existing.lastModifiedBy || 'another user'} (version ${existing.version}). Please refresh before saving.`,
        },
        { status: 409 }
      );
    }

    // Resolve line items (must have at least 1 item)
    const incomingItems = Array.isArray(body.items) ? body.items : existing.items.map((i) => ({
      id: i.id,
      productId: i.productId,
      productName: i.productName,
      sku: i.sku,
      category: i.category,
      quantity: i.quantity,
      unitPrice: Number(i.unitPrice),
      discount: Number(i.discount),
      warrantyMonths: i.warrantyMonths,
      isSerialized: i.isSerialized,
      serialNumbers: Array.isArray(i.serialNumbers) ? (i.serialNumbers as string[]) : [],
      description: i.description,
      taxPercent: Number(i.taxPercent || 0),
    }));

    if (incomingItems.length === 0) {
      return NextResponse.json(
        { success: false, error: 'An invoice must contain at least one product item.' },
        { status: 400 }
      );
    }

    // Recalculate all totals authoritatively on the backend (preserving existing payment history!)
    const existingPaid = Number(existing.paidAmount || 0);
    const existingRefunded = Number(existing.refundedAmount || 0);
    const existingCredit = Number(existing.customerCreditAmount || 0);

    const calc = calculateInvoiceTotals({
      items: incomingItems,
      overallDiscount: body.overallDiscount !== undefined ? Number(body.overallDiscount) : Number(existing.overallDiscount),
      vatPercent: body.vatPercent !== undefined ? Number(body.vatPercent) : Number(existing.vatPercent),
      vatAmount: body.vatAmount !== undefined ? Number(body.vatAmount) : Number(existing.vatAmount),
      deliveryCharge: body.deliveryCharge !== undefined ? Number(body.deliveryCharge) : Number(existing.deliveryCharge),
      serviceCharge: body.serviceCharge !== undefined ? Number(body.serviceCharge) : Number(existing.serviceCharge),
      otherCharges: body.otherCharges !== undefined ? Number(body.otherCharges) : Number(existing.otherCharges),
      paidAmount: existingPaid,
      refundedAmount: existingRefunded,
      customerCreditAmount: existingCredit,
    });

    // Compute exact net stock & serial deltas
    const stockDeltas = computeProductStockDeltas(existing.items, calc.normalizedItems);
    const serialDeltas = computeSerialDeltas(existing.items, calc.normalizedItems);

    if (serialDeltas.duplicateSerials.length > 0) {
      return NextResponse.json(
        {
          success: false,
          error: `Duplicate serial number(s) in invoice: ${serialDeltas.duplicateSerials.join(', ')}.`,
        },
        { status: 400 }
      );
    }

    // Validate serial count matches quantity for serialized items that supply serials
    for (const item of calc.normalizedItems) {
      if (item.serialNumbers.length > 0 && item.serialNumbers.length !== item.quantity) {
        return NextResponse.json(
          {
            success: false,
            error: `Serial count mismatch for "${item.productName}": ${item.serialNumbers.length} serial(s) provided for quantity ${item.quantity}.`,
          },
          { status: 400 }
        );
      }
    }

    const targetCustomerId = body.customerId || existing.customerId;
    const targetBranchId = body.branchId || existing.branchId;
    const targetDate = body.date ? new Date(body.date) : existing.date;
    const oldDue = Number(existing.dueAmount || 0);
    const newDue = calc.dueAmount;
    const oldGrandTotal = Number(existing.grandTotal || 0);

    const newStatus = deriveActiveSaleStatus({
      saleType: existing.saleType,
      dueAmount: newDue,
      netPaidAmount: calc.netPaidAmount,
      currentStatus: existing.status,
    });

    // Snapshot previous state for immutable activity log
    const previousValues = {
      customerId: existing.customerId,
      customerName: existing.customerName,
      customerPhone: existing.customerPhone,
      customerType: existing.customerType,
      billingAddress: existing.billingAddress,
      shippingAddress: existing.shippingAddress,
      branchId: existing.branchId,
      date: existing.date.toISOString().split('T')[0],
      salespersonName: existing.salespersonName,
      subtotal: Number(existing.subtotal),
      overallDiscount: Number(existing.overallDiscount),
      vatPercent: Number(existing.vatPercent),
      vatAmount: Number(existing.vatAmount),
      deliveryCharge: Number(existing.deliveryCharge),
      serviceCharge: Number(existing.serviceCharge),
      otherCharges: Number(existing.otherCharges),
      grandTotal: oldGrandTotal,
      paidAmount: existingPaid,
      dueAmount: oldDue,
      excessPaidAmount: Number(existing.excessPaidAmount || 0),
      status: existing.status,
      notes: existing.notes,
      items: existing.items.map((i) => ({
        productId: i.productId,
        productName: i.productName,
        sku: i.sku,
        quantity: i.quantity,
        unitPrice: Number(i.unitPrice),
        discount: Number(i.discount),
        total: Number(i.total),
        serialNumbers: Array.isArray(i.serialNumbers) ? i.serialNumbers : [],
      })),
    };

    const result = await prisma.$transaction(
      async (tx) => {
        // 1. Atomic Optimistic Concurrency Claim
        const claimed = await tx.sale.updateMany({
          where: { id: existing.id, version: expectedVersion, isDeleted: false },
          data: { version: { increment: 1 } },
        });
        if (claimed.count === 0) {
          throw new Error('CONCURRENT_EDIT_CONFLICT');
        }

        // 2. Validate & apply exact net product stock deltas (zero duplicate movements!)
        const stockAdjustmentsLog: any[] = [];
        for (const d of stockDeltas) {
          const prod = await tx.product.findUnique({ where: { id: d.productId } });
          if (!prod) {
            throw new Error(`Product "${d.productName}" no longer exists in catalog.`);
          }

          if (d.delta > 0) {
            // Need additional stock -> enforce sufficient availability atomically
            if (prod.currentStock < d.delta) {
              throw new Error(
                `Insufficient stock for "${prod.name}". Available: ${prod.currentStock}, Additional required: ${d.delta}.`
              );
            }
            const dec = await tx.product.updateMany({
              where: { id: prod.id, currentStock: { gte: d.delta } },
              data: { currentStock: { decrement: d.delta } },
            });
            if (dec.count === 0) {
              throw new Error(`Concurrency stock conflict for "${prod.name}". Please retry.`);
            }
          } else {
            // Return reduced/removed quantity back to inventory
            await tx.product.update({
              where: { id: prod.id },
              data: { currentStock: { increment: Math.abs(d.delta) } },
            });
          }

          const openingStock = prod.currentStock;
          const closingStock = openingStock - d.delta;

          await tx.inventoryTransaction.create({
            data: {
              id: 'itx-edit-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex'),
              transactionNumber: `ADJ-${existing.invoiceNumber}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
              date: new Date(),
              type: d.delta > 0 ? 'SALE_OUT' : 'RETURN_IN',
              productId: prod.id,
              productName: prod.name,
              branchId: targetBranchId,
              quantity: Math.abs(d.delta),
              unitCost: prod.costPrice,
              totalValue: new Prisma.Decimal(Number(prod.costPrice) * Math.abs(d.delta)),
              openingStock,
              closingStock,
              referenceType: 'SALE_EDIT',
              referenceId: existing.id,
              notes: `Sale ${existing.invoiceNumber} edited (${d.previousQty} → ${d.updatedQty}): ${reason}`,
              createdBy: user.name,
            },
          });

          stockAdjustmentsLog.push({
            productId: prod.id,
            productName: prod.name,
            previousQty: d.previousQty,
            updatedQty: d.updatedQty,
            delta: d.delta,
            action: d.delta > 0 ? 'DEDUCTED' : 'RETURNED',
            openingStock,
            closingStock,
          });
        }

        // 3. Validate & synchronize serial numbers
        for (const added of serialDeltas.added) {
          const existingSerial = await tx.productSerial.findUnique({
            where: { serialNumber: added.serialNumber },
          });
          if (
            existingSerial &&
            existingSerial.status === 'SOLD' &&
            existingSerial.saleInvoiceId &&
            existingSerial.saleInvoiceId !== existing.id
          ) {
            throw new Error(
              `Serial number "${added.serialNumber}" is already sold on another invoice.`
            );
          }
          const warrantyStart = new Date();
          const warrantyEnd = new Date();
          warrantyEnd.setMonth(warrantyEnd.getMonth() + added.warrantyMonths);

          if (existingSerial) {
            await tx.productSerial.update({
              where: { serialNumber: added.serialNumber },
              data: {
                status: 'SOLD',
                productId: added.productId,
                saleInvoiceId: existing.id,
                saleDate: targetDate,
                customerId: targetCustomerId,
                warrantyStartDate: added.warrantyMonths > 0 ? warrantyStart : null,
                warrantyEndDate: added.warrantyMonths > 0 ? warrantyEnd : null,
              },
            });
          } else {
            const prod = await tx.product.findUnique({ where: { id: added.productId } });
            await tx.productSerial.create({
              data: {
                id: 'sn-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex'),
                serialNumber: added.serialNumber,
                productId: added.productId,
                branchId: targetBranchId,
                status: 'SOLD',
                saleInvoiceId: existing.id,
                saleDate: targetDate,
                customerId: targetCustomerId,
                purchaseCost: prod?.costPrice || new Prisma.Decimal(0),
                warrantyStartDate: added.warrantyMonths > 0 ? warrantyStart : null,
                warrantyEndDate: added.warrantyMonths > 0 ? warrantyEnd : null,
              },
            });
          }
        }

        for (const rem of serialDeltas.removed) {
          await tx.productSerial.updateMany({
            where: {
              serialNumber: rem.serialNumber,
              OR: [{ saleInvoiceId: existing.id }, { saleInvoiceId: existing.invoiceNumber }],
            },
            data: {
              status: 'AVAILABLE',
              saleInvoiceId: null,
              saleDate: null,
              customerId: null,
              warrantyStartDate: null,
              warrantyEndDate: null,
            },
          });
        }

        if (targetCustomerId !== existing.customerId && serialDeltas.unchanged.length > 0) {
          await tx.productSerial.updateMany({
            where: {
              serialNumber: { in: serialDeltas.unchanged.map((u) => u.serialNumber) },
              saleInvoiceId: existing.id,
            },
            data: { customerId: targetCustomerId },
          });
        }

        // 4. Replace SaleItems cleanly
        await tx.saleItem.deleteMany({ where: { saleId: existing.id } });
        for (const item of calc.normalizedItems) {
          await tx.saleItem.create({
            data: {
              id: 'si-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex'),
              saleId: existing.id,
              productId: item.productId,
              productName: item.productName,
              sku: item.sku,
              category: item.category,
              quantity: item.quantity,
              unitPrice: new Prisma.Decimal(item.unitPrice),
              discount: new Prisma.Decimal(item.discount),
              total: new Prisma.Decimal(item.total),
              warrantyMonths: item.warrantyMonths,
              isSerialized: item.isSerialized,
              serialNumbers: item.serialNumbers,
              description: item.description,
              taxPercent: new Prisma.Decimal(item.taxPercent),
              taxAmount: new Prisma.Decimal(item.taxAmount),
            },
          });
        }

        // 5. Synchronize Customer Receivable Balance WITHOUT altering historical payment records
        const paymentAdjustmentsLog: any = {
          originalGrandTotal: Number(existing.originalGrandTotal ?? oldGrandTotal),
          previousGrandTotal: oldGrandTotal,
          revisedGrandTotal: calc.grandTotal,
          existingPaidPreserved: existingPaid,
          refundedAmount: existingRefunded,
          customerCreditAmount: existingCredit,
          previousDue: oldDue,
          revisedDue: newDue,
          excessPaidAmount: calc.excessPaidAmount,
        };

        if (targetCustomerId !== existing.customerId) {
          // Move due obligation from previous customer to new customer
          if (oldDue > 0) {
            const oldCust = await tx.customer.update({
              where: { id: existing.customerId },
              data: { currentBalance: { decrement: new Prisma.Decimal(oldDue) } },
            });
            await tx.ledgerEntry.create({
              data: {
                id: 'led-edit-old-' + Date.now() + '-' + crypto.randomBytes(2).toString('hex'),
                date: new Date(),
                partyType: 'CUSTOMER',
                partyId: existing.customerId,
                referenceType: 'SALE_ADJUSTMENT',
                referenceNumber: existing.invoiceNumber,
                description: `Invoice ${existing.invoiceNumber} reassigned to another customer (Reason: ${reason})`,
                debit: new Prisma.Decimal(0),
                credit: new Prisma.Decimal(oldDue),
                runningBalance: oldCust.currentBalance,
                status: 'COMPLETED',
                performedBy: user.name,
              },
            });
          }
          if (newDue > 0) {
            const newCust = await tx.customer.update({
              where: { id: targetCustomerId },
              data: { currentBalance: { increment: new Prisma.Decimal(newDue) } },
            });
            await tx.ledgerEntry.create({
              data: {
                id: 'led-edit-new-' + Date.now() + '-' + crypto.randomBytes(2).toString('hex'),
                date: new Date(),
                partyType: 'CUSTOMER',
                partyId: targetCustomerId,
                referenceType: 'SALE_ADJUSTMENT',
                referenceNumber: existing.invoiceNumber,
                description: `Invoice ${existing.invoiceNumber} assigned on edit (Due: ৳${newDue}, Reason: ${reason})`,
                debit: new Prisma.Decimal(newDue),
                credit: new Prisma.Decimal(0),
                runningBalance: newCust.currentBalance,
                status: 'COMPLETED',
                performedBy: user.name,
              },
            });
          }
        } else if (newDue !== oldDue) {
          const diff = newDue - oldDue;
          const updatedCust = await tx.customer.update({
            where: { id: targetCustomerId },
            data: {
              currentBalance: {
                [diff > 0 ? 'increment' : 'decrement']: new Prisma.Decimal(Math.abs(diff)),
              },
            },
          });
          await tx.ledgerEntry.create({
            data: {
              id: 'led-edit-' + Date.now() + '-' + crypto.randomBytes(2).toString('hex'),
              date: new Date(),
              partyType: 'CUSTOMER',
              partyId: targetCustomerId,
              referenceType: 'SALE_ADJUSTMENT',
              referenceNumber: existing.invoiceNumber,
              description: `Invoice ${existing.invoiceNumber} edited (Total ৳${oldGrandTotal} → ৳${calc.grandTotal}, Due ৳${oldDue} → ৳${newDue}). Reason: ${reason}`,
              debit: diff > 0 ? new Prisma.Decimal(diff) : new Prisma.Decimal(0),
              credit: diff < 0 ? new Prisma.Decimal(Math.abs(diff)) : new Prisma.Decimal(0),
              runningBalance: updatedCust.currentBalance,
              status: 'COMPLETED',
              performedBy: user.name,
            },
          });
        }

        // 6. Update Sale Header (preserving invoiceNumber, payments, paidAmount)
        const now = new Date();
        const updatedSale = await tx.sale.update({
          where: { id: existing.id },
          data: {
            customerId: targetCustomerId,
            customerName: body.customerName ? String(body.customerName).trim() : existing.customerName,
            customerPhone: body.customerPhone ? String(body.customerPhone).trim() : existing.customerPhone,
            customerEmail: body.customerEmail !== undefined ? body.customerEmail || null : existing.customerEmail,
            customerType: body.customerType ? String(body.customerType) : existing.customerType,
            billingAddress: body.billingAddress !== undefined ? body.billingAddress || null : existing.billingAddress,
            shippingAddress: body.shippingAddress !== undefined ? body.shippingAddress || null : existing.shippingAddress,
            branchId: targetBranchId,
            date: targetDate,
            salespersonId: body.salespersonId !== undefined ? body.salespersonId || null : existing.salespersonId,
            salespersonName: body.salespersonName !== undefined ? body.salespersonName || null : existing.salespersonName,
            subtotal: new Prisma.Decimal(calc.subtotal),
            overallDiscount: new Prisma.Decimal(calc.overallDiscount),
            vatPercent: new Prisma.Decimal(calc.vatPercent),
            vatAmount: new Prisma.Decimal(calc.vatAmount),
            deliveryCharge: new Prisma.Decimal(calc.deliveryCharge),
            serviceCharge: new Prisma.Decimal(calc.serviceCharge),
            otherCharges: new Prisma.Decimal(calc.otherCharges),
            grandTotal: new Prisma.Decimal(calc.grandTotal),
            dueAmount: new Prisma.Decimal(newDue),
            excessPaidAmount: new Prisma.Decimal(calc.excessPaidAmount),
            originalGrandTotal: existing.originalGrandTotal ?? new Prisma.Decimal(oldGrandTotal),
            status: newStatus,
            notes: body.notes !== undefined ? String(body.notes) : existing.notes,
            metadata:
              body.deliveryInfo !== undefined || body.preferredPaymentMethod !== undefined
                ? {
                    ...((existing.metadata as Record<string, any>) || {}),
                    ...(body.deliveryInfo !== undefined ? { deliveryInfo: body.deliveryInfo } : {}),
                    ...(body.preferredPaymentMethod !== undefined
                      ? { preferredPaymentMethod: body.preferredPaymentMethod }
                      : {}),
                  }
                : (existing.metadata as any),
            isEdited: true,
            editedAt: now,
            lastModifiedBy: user.name,
            lastModifiedById: user.id,
          },
          include: {
            items: { include: { product: true } },
            customer: true,
            branch: true,
          },
        });

        const updatedValues = {
          customerId: updatedSale.customerId,
          customerName: updatedSale.customerName,
          customerPhone: updatedSale.customerPhone,
          customerType: updatedSale.customerType,
          billingAddress: updatedSale.billingAddress,
          shippingAddress: updatedSale.shippingAddress,
          branchId: updatedSale.branchId,
          date: updatedSale.date.toISOString().split('T')[0],
          salespersonName: updatedSale.salespersonName,
          subtotal: calc.subtotal,
          overallDiscount: calc.overallDiscount,
          vatPercent: calc.vatPercent,
          vatAmount: calc.vatAmount,
          deliveryCharge: calc.deliveryCharge,
          serviceCharge: calc.serviceCharge,
          otherCharges: calc.otherCharges,
          grandTotal: calc.grandTotal,
          paidAmount: existingPaid,
          dueAmount: newDue,
          excessPaidAmount: calc.excessPaidAmount,
          status: newStatus,
          notes: updatedSale.notes,
          items: calc.normalizedItems,
        };

        // 7. Immutable SaleActivityLog + AuditLog
        await tx.saleActivityLog.create({
          data: {
            id: 'salog-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex'),
            saleId: existing.id,
            invoiceNumber: existing.invoiceNumber,
            action: 'SALE_EDITED',
            previousValues,
            updatedValues,
            previousTotal: new Prisma.Decimal(oldGrandTotal),
            revisedTotal: new Prisma.Decimal(calc.grandTotal),
            stockAdjustments: {
              products: stockAdjustmentsLog,
              serialsAdded: serialDeltas.added.map((a) => a.serialNumber),
              serialsRemoved: serialDeltas.removed.map((r) => r.serialNumber),
            },
            paymentAdjustments: paymentAdjustmentsLog,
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
            action: 'SALE_EDITED',
            module: 'SALES',
            recordId: existing.id,
            details: `Invoice ${existing.invoiceNumber} edited by ${user.name}. Total: ৳${oldGrandTotal} → ৳${calc.grandTotal}, Due: ৳${oldDue} → ৳${newDue}, Excess Paid: ৳${calc.excessPaidAmount}. Stock adjustments: ${stockAdjustmentsLog.length}. Reason: ${reason}`,
          },
        });

        return { updatedSale, stockAdjustmentsLog, paymentAdjustmentsLog };
      },
      { timeout: 25000 }
    );

    return NextResponse.json({
      success: true,
      message: `Invoice ${existing.invoiceNumber} updated with synchronized inventory & accounting.`,
      data: formatSaleRecord(result.updatedSale),
      stockAdjustments: result.stockAdjustmentsLog,
      paymentAdjustments: result.paymentAdjustmentsLog,
    });
  } catch (err: any) {
    if (err?.message === 'CONCURRENT_EDIT_CONFLICT') {
      return NextResponse.json(
        {
          success: false,
          code: 'CONCURRENT_EDIT_CONFLICT',
          error: 'Another staff member modified this invoice simultaneously. Please refresh and try again.',
        },
        { status: 409 }
      );
    }
    const status =
      err?.message?.includes('Insufficient stock') ||
      err?.message?.includes('Serial number') ||
      err?.message?.includes('not found')
        ? 400
        : 500;
    console.error('Sale edit error:', err);
    return NextResponse.json({ success: false, error: err?.message || 'Sale update failed.' }, { status });
  }
}

/**
 * DELETE /api/sales/[id] — Soft Delete (Default) or Restricted Permanent Delete
 * Option A (mode='SOFT'): Hides from active lists, preserves transaction & payment history,
 *   optionally restores eligible stock, reverses unpaid due, allows Restore later.
 * Option B (mode='PERMANENT'): Elevated permission + second confirmation + strict financial retention guard
 *   (BLOCKS permanent delete if payments, refunds, EMI, returns, or ledger entries exist!).
 */
export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const user = await requireAuth(req);
  if (user instanceof NextResponse) return user;

  let body: any = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const url = new URL(req.url);
  const mode = String(body.mode || url.searchParams.get('mode') || 'SOFT').toUpperCase();
  const reason = String(body.reason || url.searchParams.get('reason') || '').trim();
  const restoreStock = body.restoreStock !== false;
  const confirmationPhrase = String(body.confirmationPhrase || '').trim();

  if (mode === 'PERMANENT') {
    const canPermDelete =
      user.role === 'SUPER_ADMIN' ||
      (user.role === 'ADMIN' && hasPermission(user, 'sales', 'permanent_delete'));

    if (!canPermDelete) {
      return NextResponse.json(
        { success: false, error: 'Access denied. Elevated sales.permanent_delete permission required.' },
        { status: 403 }
      );
    }
  } else {
    const canSoftDelete =
      user.role === 'SUPER_ADMIN' ||
      user.role === 'ADMIN' ||
      hasPermission(user, 'sales', 'delete');

    if (!canSoftDelete) {
      return NextResponse.json(
        { success: false, error: 'Access denied. Requires sales.delete permission.' },
        { status: 403 }
      );
    }
  }

  if (!reason) {
    return NextResponse.json(
      { success: false, error: 'A deletion reason is required.' },
      { status: 400 }
    );
  }

  try {
    const sale = await prisma.sale.findUnique({
      where: { id: params.id },
      include: { items: true, emiAccount: true, customer: true },
    });

    if (!sale) {
      return NextResponse.json({ success: false, error: 'Sale record not found.' }, { status: 404 });
    }

    // -----------------------------------------------------------------------
    // OPTION B: RESTRICTED PERMANENT DELETION
    // -----------------------------------------------------------------------
    if (mode === 'PERMANENT') {
      if (confirmationPhrase !== sale.invoiceNumber && confirmationPhrase !== 'PERMANENTLY DELETE') {
        return NextResponse.json(
          {
            success: false,
            error: `Second confirmation failed. Type "${sale.invoiceNumber}" to confirm permanent deletion.`,
          },
          { status: 400 }
        );
      }

      // Check financial, payment, EMI, return, and ledger dependencies
      const [ledgerCount, returnCount, customerPayCount] = await Promise.all([
        prisma.ledgerEntry.count({
          where: { referenceNumber: sale.invoiceNumber, partyType: 'ACCOUNT', status: 'COMPLETED' },
        }),
        prisma.productReturn.count({
          where: { OR: [{ saleInvoiceId: sale.id }, { saleInvoiceId: sale.invoiceNumber }] },
        }),
        prisma.customerPayment.count({
          where: { reference: { contains: sale.invoiceNumber } },
        }),
      ]);

      const paymentsArr = Array.isArray(sale.payments) ? (sale.payments as any[]) : [];
      const paidAmt = Number(sale.paidAmount || 0);
      const refundedAmt = Number(sale.refundedAmount || 0);
      const creditAmt = Number(sale.customerCreditAmount || 0);

      const blockingReasons: string[] = [];
      if (paidAmt > 0 || paymentsArr.length > 0 || customerPayCount > 0) {
        blockingReasons.push(`Has recorded payment history (৳${paidAmt.toLocaleString()})`);
      }
      if (refundedAmt > 0 || creditAmt > 0) {
        blockingReasons.push(`Has recorded refund/credit history (৳${(refundedAmt + creditAmt).toLocaleString()})`);
      }
      if (ledgerCount > 0) {
        blockingReasons.push(`Linked to ${ledgerCount} active accounting ledger entr${ledgerCount === 1 ? 'y' : 'ies'}`);
      }
      if (sale.emiAccount) {
        blockingReasons.push(`Linked to EMI contract ${sale.emiAccount.emiNumber}`);
      }
      if (returnCount > 0) {
        blockingReasons.push(`Linked to ${returnCount} return/RMA record(s)`);
      }

      if (blockingReasons.length > 0) {
        return NextResponse.json(
          {
            success: false,
            code: 'FINANCIAL_RETENTION_BLOCKED',
            blockingReasons,
            error: `Permanent deletion blocked for financial/audit compliance: ${blockingReasons.join('; ')}. Use Cancel Sale or Soft Delete instead to preserve financial history.`,
          },
          { status: 409 }
        );
      }

      await prisma.$transaction(async (tx) => {
        const shouldRestoreStock =
          !sale.stockRestoredOnDelete &&
          sale.status !== 'CANCELLED' &&
          sale.status !== 'VOID';

        const stockLog: any[] = [];
        if (shouldRestoreStock) {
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
                    id: 'itx-pdel-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex'),
                    transactionNumber: `PDEL-${sale.invoiceNumber}-${item.id.slice(-4)}`,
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
                    referenceType: 'SALE_PERMANENT_DELETE',
                    referenceId: sale.invoiceNumber,
                    notes: `Stock restored on permanent deletion of unpaid invoice ${sale.invoiceNumber}: ${reason}`,
                    createdBy: user.name,
                  },
                });
                stockLog.push({ productId: prod.id, productName: item.productName, returned: item.quantity });
              }
            }
          }
          await tx.productSerial.updateMany({
            where: { OR: [{ saleInvoiceId: sale.id }, { saleInvoiceId: sale.invoiceNumber }] },
            data: { status: 'AVAILABLE', saleInvoiceId: null, saleDate: null, customerId: null },
          });
        }

        // Reverse unpaid customer due if still active
        const dueAmt = Number(sale.dueAmount || 0);
        if (dueAmt > 0 && !sale.isDeleted && sale.status !== 'CANCELLED' && sale.status !== 'VOID') {
          await tx.customer.update({
            where: { id: sale.customerId },
            data: { currentBalance: { decrement: new Prisma.Decimal(dueAmt) } },
          });
        }

        // Record immutable activity log BEFORE removing row
        await tx.saleActivityLog.create({
          data: {
            id: 'salog-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex'),
            saleId: sale.id,
            invoiceNumber: sale.invoiceNumber,
            action: 'SALE_PERMANENTLY_DELETED',
            previousValues: {
              customerName: sale.customerName,
              grandTotal: Number(sale.grandTotal),
              paidAmount: Number(sale.paidAmount),
              dueAmount: Number(sale.dueAmount),
              items: sale.items.map((i) => ({ productName: i.productName, qty: i.quantity, total: Number(i.total) })),
            },
            previousTotal: sale.grandTotal,
            revisedTotal: new Prisma.Decimal(0),
            stockAdjustments: stockLog,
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
            action: 'SALE_PERMANENTLY_DELETED',
            module: 'SALES',
            recordId: sale.id,
            details: `Permanently deleted unpaid invoice ${sale.invoiceNumber} (${sale.customerName}, ৳${sale.grandTotal}). Reason: ${reason}`,
          },
        });

        await tx.saleItem.deleteMany({ where: { saleId: sale.id } });
        await tx.sale.delete({ where: { id: sale.id } });
      });

      return NextResponse.json({
        success: true,
        mode: 'PERMANENT',
        message: `Invoice ${sale.invoiceNumber} permanently deleted.`,
      });
    }

    // -----------------------------------------------------------------------
    // OPTION A: SOFT DELETE (RECOMMENDED DEFAULT)
    // -----------------------------------------------------------------------
    if (sale.isDeleted) {
      return NextResponse.json(
        { success: false, error: `Invoice ${sale.invoiceNumber} is already soft-deleted.` },
        { status: 400 }
      );
    }

    const expectedVersion = body.expectedVersion !== undefined ? Number(body.expectedVersion) : sale.version;
    if (expectedVersion !== sale.version) {
      return NextResponse.json(
        { success: false, code: 'CONCURRENT_EDIT_CONFLICT', error: 'Invoice was modified by another user. Refresh and retry.' },
        { status: 409 }
      );
    }

    const paidAmt = Number(sale.paidAmount || 0);
    const refundedAmt = Number(sale.refundedAmount || 0);
    const creditAmt = Number(sale.customerCreditAmount || 0);
    const netPaid = Math.max(0, paidAmt - refundedAmt - creditAmt);
    const dueAmt = Number(sale.dueAmount || 0);
    const alreadyInactive = sale.status === 'CANCELLED' || sale.status === 'VOID';

    await prisma.$transaction(async (tx) => {
      const claimed = await tx.sale.updateMany({
        where: { id: sale.id, version: expectedVersion, isDeleted: false },
        data: { version: { increment: 1 } },
      });
      if (claimed.count === 0) throw new Error('CONCURRENT_EDIT_CONFLICT');

      const stockLog: any[] = [];
      const shouldRestoreNow = restoreStock && !alreadyInactive && !sale.stockRestoredOnDelete;

      if (shouldRestoreNow) {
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
                  id: 'itx-sdel-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex'),
                  transactionNumber: `SDEL-${sale.invoiceNumber}-${item.id.slice(-4)}`,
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
                  referenceType: 'SALE_SOFT_DELETE',
                  referenceId: sale.id,
                  notes: `Stock restored on soft-delete of ${sale.invoiceNumber}: ${reason}`,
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
      }

      // Reverse unpaid customer due (if active); preserve ALL payment records!
      if (dueAmt > 0 && !alreadyInactive) {
        const cust = await tx.customer.update({
          where: { id: sale.customerId },
          data: { currentBalance: { decrement: new Prisma.Decimal(dueAmt) } },
        });
        await tx.ledgerEntry.create({
          data: {
            id: 'led-sdel-' + Date.now() + '-' + crypto.randomBytes(2).toString('hex'),
            date: new Date(),
            partyType: 'CUSTOMER',
            partyId: sale.customerId,
            referenceType: 'SALE_SOFT_DELETE',
            referenceNumber: sale.invoiceNumber,
            description: `Unpaid receivable reversed on soft-delete of ${sale.invoiceNumber}. Reason: ${reason}`,
            debit: new Prisma.Decimal(0),
            credit: new Prisma.Decimal(dueAmt),
            runningBalance: cust.currentBalance,
            status: 'COMPLETED',
            performedBy: user.name,
          },
        });
      }

      const now = new Date();
      await tx.sale.update({
        where: { id: sale.id },
        data: {
          isDeleted: true,
          status: 'DELETED',
          deletedAt: now,
          deletedBy: user.name,
          deletionReason: reason,
          stockRestoredOnDelete: shouldRestoreNow || sale.stockRestoredOnDelete,
          excessPaidAmount: new Prisma.Decimal(netPaid),
          lastModifiedBy: user.name,
          lastModifiedById: user.id,
        },
      });

      await tx.saleActivityLog.create({
        data: {
          id: 'salog-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex'),
          saleId: sale.id,
          invoiceNumber: sale.invoiceNumber,
          action: 'SALE_SOFT_DELETED',
          previousValues: { status: sale.status, grandTotal: Number(sale.grandTotal), dueAmount: dueAmt, paidAmount: paidAmt },
          updatedValues: { status: 'DELETED', isDeleted: true, stockRestored: shouldRestoreNow, excessPaidAmount: netPaid },
          previousTotal: sale.grandTotal,
          revisedTotal: new Prisma.Decimal(0),
          stockAdjustments: stockLog,
          paymentAdjustments: {
            preservedPaidAmount: paidAmt,
            unpaidDueReversed: alreadyInactive ? 0 : dueAmt,
            excessPaidFlagged: netPaid,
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
          action: 'SALE_SOFT_DELETED',
          module: 'SALES',
          recordId: sale.id,
          details: `Soft-deleted invoice ${sale.invoiceNumber} (${sale.customerName}). Stock restored: ${shouldRestoreNow}. Payment history preserved (৳${paidAmt}). Reason: ${reason}`,
        },
      });
    });

    return NextResponse.json({
      success: true,
      mode: 'SOFT',
      message: `Invoice ${sale.invoiceNumber} soft-deleted. Payment history & audit trail preserved${netPaid > 0 ? `. Note: Customer has ৳${netPaid.toLocaleString()} paid — record a refund or store credit if applicable.` : '.'}`,
    });
  } catch (err: any) {
    if (err?.message === 'CONCURRENT_EDIT_CONFLICT') {
      return NextResponse.json({ success: false, code: 'CONCURRENT_EDIT_CONFLICT', error: 'Concurrent edit detected. Refresh and retry.' }, { status: 409 });
    }
    console.error('Sale delete error:', err);
    return NextResponse.json({ success: false, error: err?.message || 'Delete failed.' }, { status: 500 });
  }
}
