'use client';

import React, { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useCustomerAuth } from '@/src/services/customerAuthContext';
import { isPopupBlockedPath, type PopupBannerDTO } from '@/lib/popupBanners';
import { PopupBannerModal } from './PopupBannerModal';

// Track banners already shown during this SPA visit so page navigation never re-triggers EVERY_VISIT popups
const shownInCurrentVisit = new Set<string>();

function getStorageKey(bannerId: string): string {
  return `ne_popup_banner_seen_v1:${bannerId}`;
}

function isBannerSuppressedByFrequency(banner: PopupBannerDTO): boolean {
  if (typeof window === 'undefined') return true;
  const key = getStorageKey(banner.id);

  // Never show the same banner repeatedly on SPA route changes within the same visit
  if (shownInCurrentVisit.has(banner.id)) {
    return true;
  }

  try {
    if (banner.displayFrequency === 'EVERY_VISIT') {
      return false;
    }

    if (banner.displayFrequency === 'ONCE_PER_SESSION') {
      return window.sessionStorage.getItem(key) === '1';
    }

    const raw = window.localStorage.getItem(key);
    if (!raw) return false;
    const lastSeenTs = Number(raw);
    if (!Number.isFinite(lastSeenTs)) return false;

    const intervalHours =
      banner.displayFrequency === 'CUSTOM_HOURS'
        ? Math.max(1, Number(banner.customIntervalHours || 24))
        : 24; // ONCE_PER_DAY default

    const intervalMs = intervalHours * 60 * 60 * 1000;
    return Date.now() - lastSeenTs < intervalMs;
  } catch {
    return false;
  }
}

function markBannerSeen(banner: PopupBannerDTO): void {
  if (typeof window === 'undefined') return;
  const key = getStorageKey(banner.id);
  shownInCurrentVisit.add(banner.id);

  try {
    if (banner.displayFrequency === 'ONCE_PER_SESSION') {
      window.sessionStorage.setItem(key, '1');
    } else if (
      banner.displayFrequency === 'ONCE_PER_DAY' ||
      banner.displayFrequency === 'CUSTOM_HOURS'
    ) {
      window.localStorage.setItem(key, String(Date.now()));
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export const WebsitePopupBanner: React.FC = () => {
  const pathname = usePathname();
  const router = useRouter();
  const { customer, isLoading: authLoading } = useCustomerAuth();

  const [activeBanner, setActiveBanner] = useState<PopupBannerDTO | null>(null);
  const [isVisible, setIsVisible] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    // Clear any pending popup timer immediately on navigation
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    // Never interrupt checkout, payment, cart, or ERP/admin routes
    if (!pathname || isPopupBlockedPath(pathname)) {
      setIsVisible(false);
      setActiveBanner(null);
      return;
    }

    // Wait briefly for customer auth check so targetAudience='LOGGED_IN_CUSTOMERS' resolves accurately
    if (authLoading) return;

    // If a popup is already visible, don't stack another popup
    if (isVisible) return;

    let cancelled = false;

    const loadEligibleBanner = async () => {
      try {
        const sp = new URLSearchParams();
        sp.set('path', pathname);
        sp.set('loggedIn', customer ? 'true' : 'false');

        const res = await fetch(`/api/popup-banners/active?${sp.toString()}`, {
          cache: 'no-store',
        });
        if (!res.ok) return;
        const json = await res.json();
        const candidate: PopupBannerDTO | null = json?.banner || null;

        if (cancelled || !candidate) return;
        if (isBannerSuppressedByFrequency(candidate)) return;

        const delayMs = Math.max(0, Number(candidate.displayDelay ?? 1000));
        timerRef.current = setTimeout(() => {
          if (cancelled) return;
          // Re-verify current path is still not checkout/blocked when timer fires
          if (typeof window !== 'undefined' && isPopupBlockedPath(window.location.pathname)) {
            return;
          }
          markBannerSeen(candidate);
          setActiveBanner(candidate);
          setIsVisible(true);
        }, delayMs);
      } catch {
        // Silent fail on network hiccup — never disrupt storefront browsing
      }
    };

    loadEligibleBanner();

    return () => {
      cancelled = true;
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [pathname, customer, authLoading, isVisible]);

  if (!isVisible || !activeBanner) return null;

  const handleClose = () => {
    setIsVisible(false);
    setActiveBanner(null);
  };

  const navigateTarget = (url: string) => {
    handleClose();
    const target = (url || '').trim();
    if (!target) return;
    if (/^https?:\/\//i.test(target)) {
      window.open(target, '_blank', 'noopener,noreferrer');
    } else {
      router.push(target);
    }
  };

  return (
    <PopupBannerModal
      banner={activeBanner}
      onClose={handleClose}
      onPrimaryAction={navigateTarget}
      onSecondaryAction={navigateTarget}
    />
  );
};
