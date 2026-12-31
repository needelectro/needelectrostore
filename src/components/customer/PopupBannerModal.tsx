'use client';

import React, { useEffect, useState } from 'react';
import { X, Sparkles, ArrowRight } from 'lucide-react';
import { NeedElectroLogo } from '../NeedElectroLogo';
import type { PopupBannerDTO } from '@/lib/popupBanners';

interface PopupBannerModalProps {
  banner: PopupBannerDTO;
  isPreview?: boolean;
  previewDevice?: 'desktop' | 'mobile';
  onClose: () => void;
  onPrimaryAction?: (url: string) => void;
  onSecondaryAction?: (url: string) => void;
}

export const PopupBannerModal: React.FC<PopupBannerModalProps> = ({
  banner,
  isPreview = false,
  previewDevice,
  onClose,
  onPrimaryAction,
  onSecondaryAction,
}) => {
  const [viewportMobile, setViewportMobile] = useState(false);

  useEffect(() => {
    if (previewDevice) {
      setViewportMobile(previewDevice === 'mobile');
      return;
    }
    const check = () => setViewportMobile(window.innerWidth < 640);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, [previewDevice]);

  useEffect(() => {
    if (isPreview) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && banner.showCloseButton) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isPreview, banner.showCloseButton, onClose]);

  const isMobileView = previewDevice ? previewDevice === 'mobile' : viewportMobile;
  const activeImageUrl = isMobileView
    ? banner.mobileImageUrl || banner.desktopImageUrl
    : banner.desktopImageUrl || banner.mobileImageUrl;

  const isDarkTheme = banner.themeStyle === 'DARK_NAVY';
  const isFestive = banner.themeStyle === 'FESTIVE_NEW_YEAR';

  const animClass =
    banner.animationStyle === 'SLIDE_UP'
      ? 'ne-popup-anim-slide-up'
      : banner.animationStyle === 'FADE'
        ? 'ne-popup-anim-fade'
        : banner.animationStyle === 'ZOOM_BOUNCE'
          ? 'ne-popup-anim-zoom-bounce'
          : 'ne-popup-anim-scale-fade';

  const overlayBg = `rgba(0, 22, 50, ${Math.min(0.95, Math.max(0.1, Number(banner.overlayOpacity || 0.65)))})`;

  const cardSurface = isDarkTheme
    ? 'linear-gradient(180deg, #002B5B 0%, #001B3A 100%)'
    : '#FFFFFF';

  const headingColor = isDarkTheme ? '#FFFFFF' : '#002B5B';
  const subheadingColor = isDarkTheme ? '#7DD3FC' : '#008CFF';
  const bodyColor = isDarkTheme ? 'rgba(255,255,255,0.84)' : '#475569';

  const handleBackdropClick = () => {
    if (banner.closeOnOverlayClick) {
      onClose();
    }
  };

  const handlePrimaryClick = () => {
    if (onPrimaryAction) {
      onPrimaryAction(banner.ctaUrl || '/shop');
      return;
    }
    onClose();
  };

  const handleSecondaryClick = () => {
    if (onSecondaryAction) {
      onSecondaryAction(banner.secondaryCtaUrl || '');
      return;
    }
    onClose();
  };

  const cardContent = (
    <div
      role="dialog"
      aria-modal={!isPreview}
      aria-labelledby="ne-popup-heading"
      onClick={(e) => e.stopPropagation()}
      className={animClass}
      style={{
        position: 'relative',
        width: '100%',
        maxWidth: isMobileView ? '360px' : '640px',
        maxHeight: isPreview ? 'none' : '92dvh',
        overflowY: isPreview ? 'visible' : 'auto',
        borderRadius: isMobileView ? '20px' : '22px',
        background: cardSurface,
        border: isDarkTheme
          ? '1px solid rgba(56, 189, 248, 0.35)'
          : '1px solid rgba(0, 140, 255, 0.22)',
        boxShadow: '0 28px 70px rgba(0, 22, 50, 0.42), 0 0 0 1px rgba(255,255,255,0.12) inset',
        overflow: 'hidden',
        fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif",
      }}
    >
      {/* Top Festive Celebration Accent Strip */}
      <div
        style={{
          height: '4px',
          width: '100%',
          background: isFestive
            ? 'linear-gradient(90deg, #002B5B 0%, #008CFF 35%, #FCD34D 65%, #008CFF 100%)'
            : 'linear-gradient(90deg, #002B5B 0%, #008CFF 100%)',
        }}
      />

      {/* Close Button */}
      {banner.showCloseButton && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Close promotional popup"
          style={{
            position: 'absolute',
            top: '14px',
            right: '14px',
            zIndex: 20,
            width: '36px',
            height: '36px',
            borderRadius: '999px',
            background: 'rgba(0, 27, 58, 0.72)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            border: '1px solid rgba(255, 255, 255, 0.32)',
            color: '#FFFFFF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            transition: 'transform 150ms ease, background 150ms ease',
            boxShadow: '0 4px 12px rgba(0, 0, 0, 0.25)',
          }}
        >
          <X size={18} strokeWidth={2.5} />
        </button>
      )}

      {/* Hero Visual Banner Image */}
      {activeImageUrl && (
        <div
          style={{
            position: 'relative',
            width: '100%',
            background: '#002B5B',
            overflow: 'hidden',
          }}
        >
          <img
            src={activeImageUrl}
            alt={banner.heading || banner.title}
            width={isMobileView ? banner.mobileImageWidth || 800 : banner.desktopImageWidth || 1200}
            height={isMobileView ? banner.mobileImageHeight || 520 : banner.desktopImageHeight || 480}
            loading="eager"
            decoding="async"
            style={{
              width: '100%',
              height: 'auto',
              maxHeight: isMobileView ? '230px' : '270px',
              objectFit: 'cover',
              display: 'block',
            }}
          />

          {/* Official Logo Floating Pill */}
          {banner.showLogo && (
            <div
              style={{
                position: 'absolute',
                top: '14px',
                left: '14px',
                padding: '6px 12px',
                borderRadius: '12px',
                background: 'rgba(255, 255, 255, 0.94)',
                backdropFilter: 'blur(10px)',
                WebkitBackdropFilter: 'blur(10px)',
                boxShadow: '0 6px 20px rgba(0, 27, 58, 0.24)',
                border: '1px solid rgba(255,255,255,0.7)',
                display: 'inline-flex',
                alignItems: 'center',
              }}
            >
              <NeedElectroLogo size="xs" variant="full" theme="light" showTagline={false} />
            </div>
          )}

          {/* Subtle Festive Sparkle Overlay */}
          {isFestive && (
            <div
              aria-hidden="true"
              className="ne-popup-festive-shimmer"
              style={{
                position: 'absolute',
                inset: 0,
                pointerEvents: 'none',
                background:
                  'radial-gradient(circle at 20% 25%, rgba(253,230,138,0.16) 0%, transparent 40%), radial-gradient(circle at 82% 30%, rgba(56,189,248,0.2) 0%, transparent 45%)',
              }}
            />
          )}
        </div>
      )}

      {/* Body Content */}
      <div
        style={{
          padding: isMobileView ? '1.25rem 1.15rem 1.35rem' : '1.5rem 1.85rem 1.75rem',
          textAlign: 'center',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '0.55rem',
        }}
      >
        {/* If no image is set, show official logo neatly above the heading */}
        {!activeImageUrl && banner.showLogo && (
          <div style={{ marginBottom: '0.35rem' }}>
            <NeedElectroLogo
              size="sm"
              variant="full"
              theme={isDarkTheme ? 'dark' : 'light'}
              showTagline={false}
            />
          </div>
        )}

        {isFestive && (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.24rem 0.75rem',
              borderRadius: '999px',
              background: isDarkTheme ? 'rgba(0, 140, 255, 0.25)' : 'rgba(0, 140, 255, 0.1)',
              border: '1px solid rgba(0, 140, 255, 0.28)',
              color: isDarkTheme ? '#7DD3FC' : '#008CFF',
              fontSize: '0.7rem',
              fontWeight: 800,
              letterSpacing: '0.07em',
              textTransform: 'uppercase',
            }}
          >
            <Sparkles size={13} /> Special Promotion
          </span>
        )}

        <h2
          id="ne-popup-heading"
          style={{
            margin: 0,
            fontSize: isMobileView ? '1.45rem' : '1.85rem',
            fontWeight: 900,
            color: headingColor,
            lineHeight: 1.18,
            letterSpacing: '-0.02em',
          }}
        >
          {banner.heading}
        </h2>

        {banner.subheading && (
          <p
            style={{
              margin: 0,
              fontSize: isMobileView ? '0.92rem' : '1.02rem',
              fontWeight: 700,
              color: subheadingColor,
              lineHeight: 1.35,
            }}
          >
            {banner.subheading}
          </p>
        )}

        {banner.description && (
          <p
            style={{
              margin: '0.2rem 0 0',
              fontSize: isMobileView ? '0.84rem' : '0.9rem',
              color: bodyColor,
              lineHeight: 1.6,
              maxWidth: '520px',
            }}
          >
            {banner.description}
          </p>
        )}

        {/* Action Buttons */}
        {(banner.showCta || banner.showSecondaryCta) && (
          <div
            style={{
              marginTop: '0.9rem',
              width: '100%',
              display: 'flex',
              flexDirection: isMobileView ? 'column' : 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.7rem',
            }}
          >
            {banner.showCta && banner.ctaText && (
              <button
                type="button"
                onClick={handlePrimaryClick}
                style={{
                  width: isMobileView ? '100%' : 'auto',
                  minWidth: '185px',
                  padding: '0.78rem 1.45rem',
                  borderRadius: '12px',
                  border: 'none',
                  background: 'linear-gradient(135deg, #008CFF 0%, #0066CC 100%)',
                  color: '#FFFFFF',
                  fontWeight: 800,
                  fontSize: '0.9rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.45rem',
                  boxShadow: '0 10px 24px rgba(0, 140, 255, 0.34)',
                  transition: 'transform 150ms ease, box-shadow 150ms ease',
                }}
              >
                <span>{banner.ctaText}</span>
                <ArrowRight size={16} />
              </button>
            )}

            {banner.showSecondaryCta && banner.secondaryCtaText && (
              <button
                type="button"
                onClick={handleSecondaryClick}
                style={{
                  width: isMobileView ? '100%' : 'auto',
                  minWidth: '165px',
                  padding: '0.76rem 1.3rem',
                  borderRadius: '12px',
                  border: isDarkTheme
                    ? '1px solid rgba(255, 255, 255, 0.28)'
                    : '1px solid rgba(0, 43, 91, 0.18)',
                  background: isDarkTheme ? 'rgba(255, 255, 255, 0.08)' : '#F4F6F8',
                  color: isDarkTheme ? '#FFFFFF' : '#002B5B',
                  fontWeight: 700,
                  fontSize: '0.88rem',
                  cursor: 'pointer',
                  transition: 'background 150ms ease',
                }}
              >
                {banner.secondaryCtaText}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );

  if (isPreview) {
    return (
      <div
        style={{
          padding: isMobileView ? '1.25rem 0.75rem' : '2rem 1.5rem',
          borderRadius: '16px',
          background: overlayBg,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {cardContent}
      </div>
    );
  }

  return (
    <div
      onClick={handleBackdropClick}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99980,
        background: overlayBg,
        backdropFilter: 'blur(6px)',
        WebkitBackdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
    >
      {cardContent}
    </div>
  );
};
