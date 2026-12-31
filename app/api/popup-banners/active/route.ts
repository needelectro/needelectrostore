// NEED ELECTRO — Public Active Popup Banner Resolver
// Dynamically loads active, non-expired, scheduled banners ordered by priority.
// Never returns more than one banner; returns null if none is eligible.
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  doesBannerMatchPath,
  isPopupBlockedPath,
  normalizeDisplayPages,
  serializePopupBanner,
} from '@/lib/popupBanners';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const pathname = (searchParams.get('path') || '/').trim() || '/';
    const loggedInParam = searchParams.get('loggedIn');
    const hasCustomerCookie = Boolean(req.cookies.get('nec_customer_session')?.value);
    const isLoggedInCustomer = loggedInParam === 'true' || hasCustomerCookie;

    // Never show promotional popups during checkout, payment, cart, or ERP routes
    if (isPopupBlockedPath(pathname)) {
      return NextResponse.json({ success: true, banner: null });
    }

    const now = new Date();

    const candidates = await prisma.popupBanner.findMany({
      where: {
        isActive: true,
        AND: [
          { OR: [{ startAt: null }, { startAt: { lte: now } }] },
          { OR: [{ endAt: null }, { endAt: { gte: now } }] },
        ],
      },
      orderBy: [{ priority: 'desc' }, { updatedAt: 'desc' }],
      take: 25,
    });

    for (const row of candidates) {
      // Enforce target audience
      if (row.targetAudience === 'LOGGED_IN_CUSTOMERS' && !isLoggedInCustomer) {
        continue;
      }

      // Enforce page targeting rules
      const displayPages = normalizeDisplayPages(row.displayPages);
      if (!doesBannerMatchPath(displayPages, pathname)) {
        continue;
      }

      return NextResponse.json(
        {
          success: true,
          banner: serializePopupBanner(row, now),
        },
        {
          headers: {
            'Cache-Control': 'no-store, max-age=0',
          },
        }
      );
    }

    return NextResponse.json(
      { success: true, banner: null },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    console.error('Active popup banner fetch error:', err);
    return NextResponse.json({ success: true, banner: null });
  }
}
