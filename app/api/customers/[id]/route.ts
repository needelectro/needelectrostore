// NEED ELECTRO ERP — Customer Individual Route Handler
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

  if (!hasPermission(user, 'customers', 'edit') && user.role !== 'SUPER_ADMIN' && user.role !== 'ADMIN') {
    return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 });
  }

  const updates = await req.json();

  const customer = await prisma.customer.findUnique({ where: { id: params.id } });
  if (!customer) {
    return NextResponse.json({ success: false, error: 'Customer not found' }, { status: 404 });
  }

  await prisma.customer.update({
    where: { id: params.id },
    data: {
      ...(updates.name && { name: updates.name }),
      ...(updates.phone && { phone: updates.phone }),
      ...(updates.email !== undefined && { email: updates.email }),
      ...(updates.address !== undefined && { address: updates.address }),
      ...(updates.nid !== undefined && { nid: updates.nid }),
      ...(updates.guarantor && { guarantor: updates.guarantor }),
      ...(updates.notes !== undefined && { notes: updates.notes }),
      ...(updates.creditLimit !== undefined && { creditLimit: new Prisma.Decimal(updates.creditLimit) }),
    },
  });

  return NextResponse.json({ success: true, message: 'Customer updated successfully' });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const user = await requireAuth(req);
  if (user instanceof NextResponse) return user;

  if (user.role !== 'SUPER_ADMIN' && user.role !== 'ADMIN') {
    return NextResponse.json({ success: false, error: 'Access denied. Only Super Admin or Admin can delete customers.' }, { status: 403 });
  }

  const url = new URL(req.url);
  const isForce =
    url.searchParams.get('force') === 'true' ||
    url.searchParams.get('permanent') === 'true';

  try {
    const customer = await prisma.customer.findUnique({ where: { id: params.id } });
    if (!customer) {
      return NextResponse.json({ success: false, error: 'Customer not found' }, { status: 404 });
    }

    const [salesCount, emiCount, paymentsCount] = await Promise.all([
      prisma.sale.count({ where: { customerId: customer.id } }),
      prisma.eMIAccount.count({ where: { customerId: customer.id } }),
      prisma.customerPayment.count({ where: { customerId: customer.id } }),
    ]);

    if ((salesCount > 0 || emiCount > 0 || paymentsCount > 0) && !isForce) {
      const parts: string[] = [];
      if (salesCount > 0) parts.push(`${salesCount} sale invoice${salesCount === 1 ? '' : 's'}`);
      if (emiCount > 0) parts.push(`${emiCount} EMI account${emiCount === 1 ? '' : 's'}`);
      if (paymentsCount > 0) parts.push(`${paymentsCount} customer payment${paymentsCount === 1 ? '' : 's'}`);

      return NextResponse.json(
        {
          success: false,
          requiresForce: true,
          linkedCounts: {
            sales: salesCount,
            emiAccounts: emiCount,
            customerPayments: paymentsCount,
          },
          error: `Customer "${customer.name}" has linked records (${parts.join(', ')}). Confirm force-delete to permanently remove this customer and all linked records, or merge into another customer first.`,
        },
        { status: 409 }
      );
    }

    await prisma.$transaction(async (tx) => {
      // 1. Load all sales and EMI accounts linked to this customer
      const customerSales = await tx.sale.findMany({
        where: { customerId: customer.id },
        include: { items: true },
      });
      const saleIds = customerSales.map((s) => s.id);
      const invoiceNumbers = customerSales.map((s) => s.invoiceNumber);

      const linkedEmis = await tx.eMIAccount.findMany({
        where: {
          OR: [
            { customerId: customer.id },
            ...(saleIds.length > 0 ? [{ saleInvoiceId: { in: saleIds } }] : []),
          ],
        },
        select: { id: true, emiNumber: true },
      });
      const emiIds = linkedEmis.map((e) => e.id);

      const customerPayments = await tx.customerPayment.findMany({
        where: { customerId: customer.id },
        select: { id: true, receiptNumber: true },
      });

      const emiPayments =
        emiIds.length > 0
          ? await tx.eMIPayment.findMany({
              where: {
                OR: [{ emiAccountId: { in: emiIds } }, { customerId: customer.id }],
              },
              select: { id: true, receiptNumber: true },
            })
          : await tx.eMIPayment.findMany({
              where: { customerId: customer.id },
              select: { id: true, receiptNumber: true },
            });

      // 2. Restore stock and reverse active financial movements for non-cancelled sales
      for (const sale of customerSales) {
        if (sale.status !== 'CANCELLED' && sale.status !== 'VOID') {
          for (const item of sale.items) {
            if (item.productId) {
              await tx.product.updateMany({
                where: { id: item.productId },
                data: { currentStock: { increment: item.quantity } },
              });
            }
          }

          await reverseTransaction(tx, {
            referenceNumber: sale.invoiceNumber,
            reason: `Customer ${customer.name} (${customer.phone}) force-deleted by ${user.name}`,
            performedBy: user.name,
          });
        }
      }

      // 3. Reverse financial movements for deleted customer/EMI payment receipts
      for (const cp of customerPayments) {
        await reverseTransaction(tx, {
          referenceNumber: cp.receiptNumber,
          reason: `Customer ${customer.name} force-deleted by ${user.name}`,
          performedBy: user.name,
        });
      }
      for (const ep of emiPayments) {
        await reverseTransaction(tx, {
          referenceNumber: ep.receiptNumber,
          reason: `Customer ${customer.name} force-deleted by ${user.name}`,
          performedBy: user.name,
        });
      }

      // 4. Release/unlink serialized inventory tied to this customer or deleted sales
      const serialSaleRefs = [...saleIds, ...invoiceNumbers];
      if (serialSaleRefs.length > 0) {
        await tx.productSerial.updateMany({
          where: { saleInvoiceId: { in: serialSaleRefs } },
          data: {
            status: 'AVAILABLE',
            saleInvoiceId: null,
            saleDate: null,
            customerId: null,
            emiAccountId: null,
          },
        });
      }
      await tx.productSerial.updateMany({
        where: {
          OR: [
            { customerId: customer.id },
            ...(emiIds.length > 0 ? [{ emiAccountId: { in: emiIds } }] : []),
          ],
        },
        data: {
          customerId: null,
          emiAccountId: null,
        },
      });

      // 5. Delete child records in strict foreign-key order
      if (emiIds.length > 0) {
        await tx.eMIPayment.deleteMany({
          where: { OR: [{ emiAccountId: { in: emiIds } }, { customerId: customer.id }] },
        });
        await tx.eMIInstallment.deleteMany({ where: { emiAccountId: { in: emiIds } } });
        await tx.eMIAccount.deleteMany({ where: { id: { in: emiIds } } });
      }

      if (customerPayments.length > 0) {
        await tx.customerPayment.deleteMany({ where: { customerId: customer.id } });
      }

      if (saleIds.length > 0) {
        await tx.saleItem.deleteMany({ where: { saleId: { in: saleIds } } });
        await tx.sale.deleteMany({ where: { id: { in: saleIds } } });
      }

      // 6. Unlink optional relations & clean auth/review/ledger references
      await tx.websiteOrder.updateMany({ where: { customerId: customer.id }, data: { customerId: null } });
      await tx.quotation.updateMany({ where: { customerId: customer.id }, data: { customerId: null } });
      await tx.productReview.updateMany({ where: { customerId: customer.id }, data: { customerId: null } });
      await tx.reviewReport.updateMany({ where: { customerId: customer.id }, data: { customerId: null } });
      await tx.reviewVote.deleteMany({ where: { customerId: customer.id } });
      await tx.customerSession.deleteMany({ where: { customerId: customer.id } });
      await tx.ledgerEntry.deleteMany({ where: { partyType: 'CUSTOMER', partyId: customer.id } });

      // 7. Delete customer profile
      await tx.customer.delete({ where: { id: customer.id } });

      // 8. Record audit log
      await tx.auditLog.create({
        data: {
          id: 'audit-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6),
          userId: user.id,
          userName: user.name,
          action: isForce ? 'SUPER_ADMIN_CUSTOMER_FORCE_DELETE' : 'SUPER_ADMIN_CUSTOMER_DELETE',
          module: 'CUSTOMERS',
          recordId: customer.id,
          details: `Super Admin ${user.name} deleted Customer ${customer.name} (${customer.phone})${
            saleIds.length || emiIds.length || customerPayments.length
              ? ` along with ${saleIds.length} sale(s), ${emiIds.length} EMI account(s), and ${customerPayments.length} payment(s)`
              : ''
          }`,
        },
      });
    }, { timeout: 20000 });

    return NextResponse.json({
      success: true,
      message: `Customer ${customer.name} deleted successfully.`,
    });
  } catch (err: any) {
    console.error('Customer deletion error:', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
