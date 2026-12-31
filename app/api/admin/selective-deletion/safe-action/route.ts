// NEED ELECTRO ERP — Safe Non-Destructive Alternative Action for Protected/Dependent Records
// Supports archiving/discontinuing products, suspending customers, or deactivating config entities.
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireSuperAdmin } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const admin = await requireSuperAdmin(req);
  if (admin instanceof NextResponse) return admin;

  try {
    const body = await req.json();
    const moduleKey = String(body?.moduleKey || '');
    const recordId = String(body?.recordId || '');

    if (!moduleKey || !recordId) {
      return NextResponse.json({ success: false, error: 'moduleKey and recordId are required.' }, { status: 400 });
    }

    let message = '';

    switch (moduleKey) {
      case 'products': {
        const updated = await prisma.product.update({
          where: { id: recordId },
          data: { status: 'DISCONTINUED', isPublished: false, isFeatured: false },
        });
        message = `Product "${updated.name}" safely archived (status set to DISCONTINUED & unpublished). Historical invoices remain intact.`;
        break;
      }
      case 'customers': {
        const updated = await prisma.customer.update({
          where: { id: recordId },
          data: { status: 'SUSPENDED' },
        });
        message = `Customer "${updated.name}" safely suspended. Financial and invoice history remains intact.`;
        break;
      }
      case 'categories_config': {
        const updated = await prisma.categoryConfig.update({
          where: { id: recordId },
          data: { isActive: false },
        });
        message = `Category "${updated.name}" deactivated.`;
        break;
      }
      case 'brands_config': {
        const updated = await prisma.brandConfig.update({
          where: { id: recordId },
          data: { isActive: false },
        });
        message = `Brand "${updated.name}" deactivated.`;
        break;
      }
      case 'branches': {
        const updated = await prisma.branch.update({
          where: { id: recordId },
          data: { active: false },
        });
        message = `Branch "${updated.name}" deactivated.`;
        break;
      }
      case 'coupons': {
        const updated = await prisma.coupon.update({
          where: { id: recordId },
          data: { isActive: false },
        });
        message = `Coupon "${updated.code}" deactivated.`;
        break;
      }
      default:
        return NextResponse.json(
          { success: false, error: `Safe archive/deactivate is not applicable to module "${moduleKey}". Use Void/Cancel/Reverse in the respective ERP module.` },
          { status: 400 }
        );
    }

    await prisma.auditLog.create({
      data: {
        id: 'audit-safe-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
        userId: admin.id,
        userName: admin.name,
        action: 'SAFE_ARCHIVE_ALTERNATIVE',
        module: moduleKey.toUpperCase(),
        recordId,
        details: `Super Admin ${admin.name} performed safe archive/deactivation instead of permanent delete: ${message}`,
      },
    });

    return NextResponse.json({ success: true, message });
  } catch (err: any) {
    console.error('Safe archive alternative error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Safe archive action failed.' },
      { status: 500 }
    );
  }
}
