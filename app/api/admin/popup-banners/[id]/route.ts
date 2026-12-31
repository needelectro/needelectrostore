// NEED ELECTRO — Admin Popup Banner Individual Item Route (GET / PUT / PATCH / DELETE)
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

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const user = await requireAuth(req);
  if (user instanceof NextResponse) return user;
  if (!canManagePopupBanners(user)) {
    return NextResponse.json({ success: false, error: 'Access denied.' }, { status: 403 });
  }

  const row = await prisma.popupBanner.findUnique({ where: { id: params.id } });
  if (!row) {
    return NextResponse.json({ success: false, error: 'Popup banner not found.' }, { status: 404 });
  }
  return NextResponse.json({ success: true, data: serializePopupBanner(row) });
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const user = await requireAuth(req);
  if (user instanceof NextResponse) return user;
  if (!canManagePopupBanners(user)) {
    return NextResponse.json({ success: false, error: 'Access denied.' }, { status: 403 });
  }

  try {
    const existing = await prisma.popupBanner.findUnique({ where: { id: params.id } });
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Popup banner not found.' }, { status: 404 });
    }

    const body = await req.json();
    const validation = validatePopupBannerPayload({
      title: body.title ?? existing.title,
      heading: body.heading ?? existing.heading,
      startAt: body.startAt !== undefined ? body.startAt : existing.startAt,
      endAt: body.endAt !== undefined ? body.endAt : existing.endAt,
      displayDelay: body.displayDelay !== undefined ? body.displayDelay : existing.displayDelay,
      overlayOpacity: body.overlayOpacity !== undefined ? body.overlayOpacity : Number(existing.overlayOpacity),
    });

    if (!validation.valid) {
      return NextResponse.json({ success: false, error: validation.error }, { status: 400 });
    }

    const updated = await prisma.popupBanner.update({
      where: { id: params.id },
      data: {
        ...(body.title !== undefined && { title: String(body.title).trim() }),
        ...(body.heading !== undefined && { heading: String(body.heading).trim() }),
        ...(body.subheading !== undefined && { subheading: body.subheading ? String(body.subheading).trim() : null }),
        ...(body.description !== undefined && { description: body.description ? String(body.description).trim() : null }),
        ...(body.desktopImageUrl !== undefined && { desktopImageUrl: body.desktopImageUrl ? String(body.desktopImageUrl).trim() : null }),
        ...(body.mobileImageUrl !== undefined && { mobileImageUrl: body.mobileImageUrl ? String(body.mobileImageUrl).trim() : null }),
        ...(body.ctaText !== undefined && { ctaText: body.ctaText ? String(body.ctaText).trim() : null }),
        ...(body.ctaUrl !== undefined && { ctaUrl: body.ctaUrl ? String(body.ctaUrl).trim() : null }),
        ...(body.secondaryCtaText !== undefined && { secondaryCtaText: body.secondaryCtaText ? String(body.secondaryCtaText).trim() : null }),
        ...(body.secondaryCtaUrl !== undefined && { secondaryCtaUrl: body.secondaryCtaUrl ? String(body.secondaryCtaUrl).trim() : null }),
        ...(body.isActive !== undefined && { isActive: Boolean(body.isActive) }),
        ...(body.startAt !== undefined && { startAt: parseNullableDate(body.startAt) }),
        ...(body.endAt !== undefined && { endAt: parseNullableDate(body.endAt) }),
        ...(body.displayFrequency !== undefined &&
          ['EVERY_VISIT', 'ONCE_PER_SESSION', 'ONCE_PER_DAY', 'CUSTOM_HOURS'].includes(body.displayFrequency) && {
            displayFrequency: body.displayFrequency,
          }),
        ...(body.customIntervalHours !== undefined && {
          customIntervalHours: Math.max(1, Math.min(8760, Number(body.customIntervalHours || 24))),
        }),
        ...(body.displayDelay !== undefined && {
          displayDelay: Math.max(0, Math.min(60000, Number(body.displayDelay))),
        }),
        ...(body.displayPages !== undefined && {
          displayPages: normalizeDisplayPages(body.displayPages) as any,
        }),
        ...(body.priority !== undefined && { priority: Number(body.priority) }),
        ...(body.showCta !== undefined && { showCta: Boolean(body.showCta) }),
        ...(body.showSecondaryCta !== undefined && { showSecondaryCta: Boolean(body.showSecondaryCta) }),
        ...(body.showCloseButton !== undefined && { showCloseButton: Boolean(body.showCloseButton) }),
        ...(body.closeOnOverlayClick !== undefined && { closeOnOverlayClick: Boolean(body.closeOnOverlayClick) }),
        ...(body.overlayOpacity !== undefined && {
          overlayOpacity: new Prisma.Decimal(
            Math.min(0.95, Math.max(0.1, Number(body.overlayOpacity))).toFixed(2)
          ),
        }),
        ...(body.animationStyle !== undefined &&
          ['SCALE_FADE', 'SLIDE_UP', 'FADE', 'ZOOM_BOUNCE'].includes(body.animationStyle) && {
            animationStyle: body.animationStyle,
          }),
        ...(body.targetAudience !== undefined && {
          targetAudience: body.targetAudience === 'LOGGED_IN_CUSTOMERS' ? 'LOGGED_IN_CUSTOMERS' : 'ALL',
        }),
        ...(body.desktopImageWidth !== undefined && { desktopImageWidth: Math.max(320, Number(body.desktopImageWidth || 1200)) }),
        ...(body.desktopImageHeight !== undefined && { desktopImageHeight: Math.max(160, Number(body.desktopImageHeight || 480)) }),
        ...(body.mobileImageWidth !== undefined && { mobileImageWidth: Math.max(240, Number(body.mobileImageWidth || 800)) }),
        ...(body.mobileImageHeight !== undefined && { mobileImageHeight: Math.max(160, Number(body.mobileImageHeight || 520)) }),
        ...(body.showLogo !== undefined && { showLogo: Boolean(body.showLogo) }),
        ...(body.themeStyle !== undefined &&
          ['FESTIVE_NEW_YEAR', 'ELECTRIC_BLUE', 'DARK_NAVY', 'LIGHT_GLASS'].includes(body.themeStyle) && {
            themeStyle: body.themeStyle,
          }),
      },
    });

    await prisma.auditLog.create({
      data: {
        id: 'audit-popup-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex'),
        userId: user.id,
        userName: user.name,
        action: 'POPUP_BANNER_UPDATED',
        module: 'MARKETING',
        recordId: updated.id,
        details: `Updated popup banner "${updated.title}" (Active: ${updated.isActive}, Priority: ${updated.priority})`,
      },
    });

    return NextResponse.json({
      success: true,
      message: 'Popup banner updated successfully.',
      data: serializePopupBanner(updated),
    });
  } catch (err: any) {
    console.error('Admin popup banner PUT error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to update popup banner.' },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const user = await requireAuth(req);
  if (user instanceof NextResponse) return user;
  if (!canManagePopupBanners(user)) {
    return NextResponse.json({ success: false, error: 'Access denied.' }, { status: 403 });
  }

  try {
    const body = await req.json();
    const updated = await prisma.popupBanner.update({
      where: { id: params.id },
      data: {
        ...(body.isActive !== undefined && { isActive: Boolean(body.isActive) }),
        ...(body.priority !== undefined && { priority: Number(body.priority) }),
      },
    });

    await prisma.auditLog.create({
      data: {
        id: 'audit-popup-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex'),
        userId: user.id,
        userName: user.name,
        action: 'POPUP_BANNER_TOGGLED',
        module: 'MARKETING',
        recordId: updated.id,
        details: `Toggled popup banner "${updated.title}" (Active: ${updated.isActive}, Priority: ${updated.priority})`,
      },
    });

    return NextResponse.json({
      success: true,
      data: serializePopupBanner(updated),
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Update failed.' }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const user = await requireAuth(req);
  if (user instanceof NextResponse) return user;
  if (!canManagePopupBanners(user)) {
    return NextResponse.json({ success: false, error: 'Access denied.' }, { status: 403 });
  }

  try {
    const existing = await prisma.popupBanner.findUnique({ where: { id: params.id } });
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Popup banner not found.' }, { status: 404 });
    }

    await prisma.popupBanner.delete({ where: { id: params.id } });

    await prisma.auditLog.create({
      data: {
        id: 'audit-popup-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex'),
        userId: user.id,
        userName: user.name,
        action: 'POPUP_BANNER_DELETED',
        module: 'MARKETING',
        recordId: existing.id,
        details: `Deleted popup banner "${existing.title}"`,
      },
    });

    return NextResponse.json({ success: true, message: `Popup banner "${existing.title}" deleted.` });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Delete failed.' }, { status: 500 });
  }
}
