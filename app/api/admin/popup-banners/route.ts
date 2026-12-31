// NEED ELECTRO — Admin Popup Banner Management Collection Route (GET / POST)
import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import {
  canManagePopupBanners,
  normalizeDisplayPages,
  parseNullableDate,
  serializePopupBanner,
  validatePopupBannerPayload,
} from '@/lib/popupBanners';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const user = await requireAuth(req);
  if (user instanceof NextResponse) return user;

  if (!canManagePopupBanners(user)) {
    return NextResponse.json(
      { success: false, error: 'Access denied. Administrator privileges required to manage popup banners.' },
      { status: 403 }
    );
  }

  try {
    const now = new Date();
    const rows = await prisma.popupBanner.findMany({
      orderBy: [{ priority: 'desc' }, { updatedAt: 'desc' }],
    });

    return NextResponse.json({
      success: true,
      data: rows.map((r) => serializePopupBanner(r, now)),
    });
  } catch (err: any) {
    console.error('Admin popup banners GET error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to load popup banners.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const user = await requireAuth(req);
  if (user instanceof NextResponse) return user;

  if (!canManagePopupBanners(user)) {
    return NextResponse.json(
      { success: false, error: 'Access denied. Administrator privileges required to create popup banners.' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const validation = validatePopupBannerPayload(body);
    if (!validation.valid) {
      return NextResponse.json({ success: false, error: validation.error }, { status: 400 });
    }

    const id = 'popup-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex');
    const created = await prisma.popupBanner.create({
      data: {
        id,
        title: String(body.title).trim(),
        heading: String(body.heading).trim(),
        subheading: body.subheading ? String(body.subheading).trim() : null,
        description: body.description ? String(body.description).trim() : null,
        desktopImageUrl: body.desktopImageUrl ? String(body.desktopImageUrl).trim() : null,
        mobileImageUrl: body.mobileImageUrl ? String(body.mobileImageUrl).trim() : null,
        ctaText: body.ctaText ? String(body.ctaText).trim() : null,
        ctaUrl: body.ctaUrl ? String(body.ctaUrl).trim() : null,
        secondaryCtaText: body.secondaryCtaText ? String(body.secondaryCtaText).trim() : null,
        secondaryCtaUrl: body.secondaryCtaUrl ? String(body.secondaryCtaUrl).trim() : null,
        isActive: body.isActive !== undefined ? Boolean(body.isActive) : true,
        startAt: parseNullableDate(body.startAt),
        endAt: parseNullableDate(body.endAt),
        displayFrequency: ['EVERY_VISIT', 'ONCE_PER_SESSION', 'ONCE_PER_DAY', 'CUSTOM_HOURS'].includes(body.displayFrequency)
          ? body.displayFrequency
          : 'ONCE_PER_DAY',
        customIntervalHours: Math.max(1, Math.min(8760, Number(body.customIntervalHours || 24))),
        displayDelay: Math.max(0, Math.min(60000, Number(body.displayDelay ?? 1000))),
        displayPages: normalizeDisplayPages(body.displayPages) as any,
        priority: Number(body.priority ?? 10),
        showCta: body.showCta !== false,
        showSecondaryCta: body.showSecondaryCta !== false,
        showCloseButton: body.showCloseButton !== false,
        closeOnOverlayClick: body.closeOnOverlayClick !== false,
        overlayOpacity: new Prisma.Decimal(
          Math.min(0.95, Math.max(0.1, Number(body.overlayOpacity ?? 0.65))).toFixed(2)
        ),
        animationStyle: ['SCALE_FADE', 'SLIDE_UP', 'FADE', 'ZOOM_BOUNCE'].includes(body.animationStyle)
          ? body.animationStyle
          : 'SCALE_FADE',
        targetAudience: body.targetAudience === 'LOGGED_IN_CUSTOMERS' ? 'LOGGED_IN_CUSTOMERS' : 'ALL',
        desktopImageWidth: Math.max(320, Number(body.desktopImageWidth || 1200)),
        desktopImageHeight: Math.max(160, Number(body.desktopImageHeight || 480)),
        mobileImageWidth: Math.max(240, Number(body.mobileImageWidth || 800)),
        mobileImageHeight: Math.max(160, Number(body.mobileImageHeight || 520)),
        showLogo: body.showLogo !== false,
        themeStyle: ['FESTIVE_NEW_YEAR', 'ELECTRIC_BLUE', 'DARK_NAVY', 'LIGHT_GLASS'].includes(body.themeStyle)
          ? body.themeStyle
          : 'ELECTRIC_BLUE',
        createdBy: user.name,
      },
    });

    await prisma.auditLog.create({
      data: {
        id: 'audit-popup-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex'),
        userId: user.id,
        userName: user.name,
        action: 'POPUP_BANNER_CREATED',
        module: 'MARKETING',
        recordId: created.id,
        details: `Created popup banner "${created.title}" (Heading: "${created.heading}", Priority: ${created.priority}, Active: ${created.isActive})`,
      },
    });

    return NextResponse.json({
      success: true,
      message: 'Popup banner created successfully.',
      data: serializePopupBanner(created),
    });
  } catch (err: any) {
    console.error('Admin popup banners POST error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to create popup banner.' },
      { status: 500 }
    );
  }
}
