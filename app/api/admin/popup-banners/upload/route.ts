// NEED ELECTRO — Optimized Popup Banner Image Upload Handler (Supabase Storage + Sharp WebP)
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { uploadToStorage } from '@/lib/supabase';
import { canManagePopupBanners } from '@/lib/popupBanners';

export const dynamic = 'force-dynamic';

const ALLOWED_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/svg+xml',
]);
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export async function POST(req: NextRequest) {
  const user = await requireAuth(req);
  if (user instanceof NextResponse) return user;

  if (!canManagePopupBanners(user)) {
    return NextResponse.json(
      { success: false, error: 'Access denied. Administrator privileges required.' },
      { status: 403 }
    );
  }

  try {
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const variant = (formData.get('variant') as string) === 'mobile' ? 'mobile' : 'desktop';

    if (!file) {
      return NextResponse.json({ success: false, error: 'No image file provided.' }, { status: 400 });
    }

    if (file.size === 0) {
      return NextResponse.json({ success: false, error: 'Uploaded file is empty.' }, { status: 400 });
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      return NextResponse.json(
        { success: false, error: 'Image exceeds the maximum 5MB file size limit.' },
        { status: 400 }
      );
    }

    const mimeType = (file.type || '').toLowerCase();
    if (!ALLOWED_TYPES.has(mimeType)) {
      return NextResponse.json(
        {
          success: false,
          error: `Unsupported image format "${mimeType || 'unknown'}". Allowed: JPEG, PNG, WebP, GIF, SVG.`,
        },
        { status: 400 }
      );
    }

    const rawBuffer = Buffer.from(await file.arrayBuffer());
    let outputBuffer: Buffer = rawBuffer;
    let outputContentType = mimeType;
    let ext = (file.name.split('.').pop() || 'webp').toLowerCase();
    let width: number | undefined;
    let height: number | undefined;

    // Optimize raster images (JPEG/PNG/WebP) with Sharp for fast storefront loading
    if (mimeType === 'image/jpeg' || mimeType === 'image/jpg' || mimeType === 'image/png' || mimeType === 'image/webp') {
      try {
        const sharpMod = await import('sharp');
        const sharp = sharpMod.default;
        const maxWidth = variant === 'mobile' ? 900 : 1400;
        const maxHeight = variant === 'mobile' ? 900 : 800;

        const optimized = await sharp(rawBuffer)
          .rotate()
          .resize({
            width: maxWidth,
            height: maxHeight,
            fit: 'inside',
            withoutEnlargement: true,
          })
          .webp({ quality: 84, effort: 4 })
          .toBuffer({ resolveWithObject: true });

        outputBuffer = optimized.data;
        width = optimized.info.width;
        height = optimized.info.height;
        outputContentType = 'image/webp';
        ext = 'webp';
      } catch (sharpErr) {
        console.warn('Sharp optimization skipped, uploading original raster image:', sharpErr);
      }
    }

    const safeExt = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg'].includes(ext) ? ext : 'webp';
    const filePath = `popup-banners/${variant}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${safeExt}`;

    const upload = await uploadToStorage(filePath, outputBuffer, outputContentType);
    if (!upload.success || !upload.publicUrl) {
      return NextResponse.json(
        { success: false, error: upload.error || 'Failed to upload image to Supabase Storage.' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      publicUrl: upload.publicUrl,
      variant,
      width,
      height,
      sizeBytes: outputBuffer.byteLength,
      contentType: outputContentType,
    });
  } catch (err: any) {
    console.error('Popup banner image upload error:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Image upload failed.' },
      { status: 500 }
    );
  }
}
