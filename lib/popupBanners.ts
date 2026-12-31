// NEED ELECTRO — Dynamic Website Popup Banner Types, Validation & Eligibility Engine

export type PopupDisplayFrequency =
  | 'EVERY_VISIT'
  | 'ONCE_PER_SESSION'
  | 'ONCE_PER_DAY'
  | 'CUSTOM_HOURS';

export type PopupDisplayPagesMode = 'ALL' | 'HOMEPAGE_ONLY' | 'SELECTED_PAGES';

export type PopupAnimationStyle = 'SCALE_FADE' | 'SLIDE_UP' | 'FADE' | 'ZOOM_BOUNCE';

export type PopupTargetAudience = 'ALL' | 'LOGGED_IN_CUSTOMERS';

export type PopupThemeStyle =
  | 'FESTIVE_NEW_YEAR'
  | 'ELECTRIC_BLUE'
  | 'DARK_NAVY'
  | 'LIGHT_GLASS';

export type PopupLiveStatus = 'LIVE' | 'SCHEDULED' | 'EXPIRED' | 'INACTIVE';

export interface PopupDisplayPagesConfig {
  mode: PopupDisplayPagesMode;
  paths: string[];
}

export interface PopupBannerDTO {
  id: string;
  title: string;
  heading: string;
  subheading: string;
  description: string;
  desktopImageUrl: string;
  mobileImageUrl: string;
  ctaText: string;
  ctaUrl: string;
  secondaryCtaText: string;
  secondaryCtaUrl: string;
  isActive: boolean;
  startAt: string | null;
  endAt: string | null;
  displayFrequency: PopupDisplayFrequency;
  customIntervalHours: number;
  displayDelay: number;
  displayPages: PopupDisplayPagesConfig;
  priority: number;
  showCta: boolean;
  showSecondaryCta: boolean;
  showCloseButton: boolean;
  closeOnOverlayClick: boolean;
  overlayOpacity: number;
  animationStyle: PopupAnimationStyle;
  targetAudience: PopupTargetAudience;
  desktopImageWidth: number;
  desktopImageHeight: number;
  mobileImageWidth: number;
  mobileImageHeight: number;
  showLogo: boolean;
  themeStyle: PopupThemeStyle;
  liveStatus: PopupLiveStatus;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

// Paths where promotional popups MUST NEVER interrupt the user
export const POPUP_BLOCKED_PREFIXES = [
  '/checkout',
  '/cart',
  '/order-confirmation',
  '/payment',
  '/admin',
  '/dashboard',
  '/erp',
  '/pos',
  '/sales',
  '/quotations',
  '/returns',
  '/emi',
  '/inventory',
  '/purchases',
  '/customers',
  '/suppliers',
  '/service',
  '/warranty',
  '/accounting',
  '/cash-management',
  '/cash_management',
  '/ledgers',
  '/expenses',
  '/reports',
  '/employees',
  '/branches',
  '/roles',
  '/audit',
  '/settings',
  '/control-center',
  '/control_center',
  '/platform-data-management',
  '/selective-deletion',
  '/marketing',
  '/popup-banners',
  '/seo-management',
  '/seo_management',
  '/website_orders',
  '/website-orders',
  '/website_management',
  '/legal-templates',
  '/legal_templates',
  '/image-recovery',
  '/image_recovery',
  '/product-reviews',
  '/product_reviews',
  '/investor',
  '/login',
];

export function isPopupBlockedPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  const clean = pathname.trim().toLowerCase();
  return POPUP_BLOCKED_PREFIXES.some(
    (prefix) => clean === prefix || clean.startsWith(`${prefix}/`)
  );
}

export function normalizeDisplayPages(raw: any): PopupDisplayPagesConfig {
  if (!raw || typeof raw !== 'object') {
    return { mode: 'ALL', paths: [] };
  }
  const mode: PopupDisplayPagesMode =
    raw.mode === 'HOMEPAGE_ONLY' || raw.mode === 'SELECTED_PAGES' ? raw.mode : 'ALL';
  const paths: string[] = Array.isArray(raw.paths)
    ? Array.from(
        new Set(
          raw.paths
            .map((p: any) => (typeof p === 'string' ? p.trim() : ''))
            .filter(Boolean)
            .map((p: string) => (p.startsWith('/') ? p : `/${p}`))
        )
      )
    : [];
  return { mode, paths };
}

export function doesBannerMatchPath(
  displayPages: PopupDisplayPagesConfig,
  pathname: string
): boolean {
  const clean = (pathname || '/').trim() || '/';
  if (isPopupBlockedPath(clean)) return false;

  if (displayPages.mode === 'ALL') return true;
  if (displayPages.mode === 'HOMEPAGE_ONLY') {
    return clean === '/' || clean === '';
  }
  if (displayPages.mode === 'SELECTED_PAGES') {
    if (!displayPages.paths || displayPages.paths.length === 0) return false;
    const lower = clean.toLowerCase();
    return displayPages.paths.some((pattern) => {
      const p = pattern.toLowerCase();
      if (p === '/') return lower === '/';
      return lower === p || lower.startsWith(`${p}/`);
    });
  }
  return true;
}

export function computeLiveStatus(
  isActive: boolean,
  startAt: Date | string | null | undefined,
  endAt: Date | string | null | undefined,
  now = new Date()
): PopupLiveStatus {
  if (!isActive) return 'INACTIVE';
  const start = startAt ? new Date(startAt) : null;
  const end = endAt ? new Date(endAt) : null;
  if (end && !Number.isNaN(end.getTime()) && end.getTime() < now.getTime()) {
    return 'EXPIRED';
  }
  if (start && !Number.isNaN(start.getTime()) && start.getTime() > now.getTime()) {
    return 'SCHEDULED';
  }
  return 'LIVE';
}

export function serializePopupBanner(row: any, now = new Date()): PopupBannerDTO {
  const startAtIso = row.startAt instanceof Date ? row.startAt.toISOString() : row.startAt || null;
  const endAtIso = row.endAt instanceof Date ? row.endAt.toISOString() : row.endAt || null;
  return {
    id: row.id,
    title: row.title || '',
    heading: row.heading || '',
    subheading: row.subheading || '',
    description: row.description || '',
    desktopImageUrl: row.desktopImageUrl || '',
    mobileImageUrl: row.mobileImageUrl || '',
    ctaText: row.ctaText || '',
    ctaUrl: row.ctaUrl || '',
    secondaryCtaText: row.secondaryCtaText || '',
    secondaryCtaUrl: row.secondaryCtaUrl || '',
    isActive: Boolean(row.isActive),
    startAt: startAtIso,
    endAt: endAtIso,
    displayFrequency: (row.displayFrequency || 'ONCE_PER_DAY') as PopupDisplayFrequency,
    customIntervalHours: Math.max(1, Number(row.customIntervalHours ?? 24)),
    displayDelay: Math.max(0, Number(row.displayDelay ?? 1000)),
    displayPages: normalizeDisplayPages(row.displayPages),
    priority: Number(row.priority ?? 10),
    showCta: row.showCta !== false,
    showSecondaryCta: row.showSecondaryCta !== false,
    showCloseButton: row.showCloseButton !== false,
    closeOnOverlayClick: row.closeOnOverlayClick !== false,
    overlayOpacity: Math.min(0.95, Math.max(0.1, Number(row.overlayOpacity ?? 0.65))),
    animationStyle: (row.animationStyle || 'SCALE_FADE') as PopupAnimationStyle,
    targetAudience: (row.targetAudience || 'ALL') as PopupTargetAudience,
    desktopImageWidth: Number(row.desktopImageWidth ?? 1200),
    desktopImageHeight: Number(row.desktopImageHeight ?? 480),
    mobileImageWidth: Number(row.mobileImageWidth ?? 800),
    mobileImageHeight: Number(row.mobileImageHeight ?? 520),
    showLogo: row.showLogo !== false,
    themeStyle: (row.themeStyle || 'FESTIVE_NEW_YEAR') as PopupThemeStyle,
    liveStatus: computeLiveStatus(Boolean(row.isActive), row.startAt, row.endAt, now),
    createdBy: row.createdBy || null,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
  };
}

export function canManagePopupBanners(user: { role: string; permissions?: string[] }): boolean {
  if (user.role === 'SUPER_ADMIN' || user.role === 'ADMIN') return true;
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  return perms.some((p) => {
    const l = p.toLowerCase();
    return (
      l === '*' ||
      l.startsWith('banners') ||
      l.startsWith('popup_banners') ||
      l.startsWith('website_management') ||
      l.startsWith('marketing')
    );
  });
}

export function parseNullableDate(value: any): Date | null {
  if (value === null || value === undefined || value === '') return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d;
}

export function validatePopupBannerPayload(body: any): { valid: boolean; error?: string } {
  const title = typeof body?.title === 'string' ? body.title.trim() : '';
  const heading = typeof body?.heading === 'string' ? body.heading.trim() : '';
  if (!title) return { valid: false, error: 'Banner internal title is required.' };
  if (!heading) return { valid: false, error: 'Banner heading is required.' };

  const startAt = parseNullableDate(body?.startAt);
  const endAt = parseNullableDate(body?.endAt);
  if (startAt && endAt && endAt.getTime() <= startAt.getTime()) {
    return { valid: false, error: 'End date/time must be after Start date/time.' };
  }

  const delay = Number(body?.displayDelay ?? 1000);
  if (Number.isNaN(delay) || delay < 0 || delay > 60000) {
    return { valid: false, error: 'Display delay must be between 0 and 60,000 ms (60 seconds).' };
  }

  const opacity = Number(body?.overlayOpacity ?? 0.65);
  if (Number.isNaN(opacity) || opacity < 0.1 || opacity > 0.95) {
    return { valid: false, error: 'Overlay opacity must be between 0.10 and 0.95.' };
  }

  return { valid: true };
}
