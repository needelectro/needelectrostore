import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Megaphone,
  Plus,
  RefreshCw,
  Edit2,
  Trash2,
  Eye,
  Upload,
  Monitor,
  Smartphone,
  Calendar,
  Clock,
  CheckCircle2,
  XCircle,
  Sparkles,
  X,
  Save,
  Loader2,
  Globe,
  Users,
  Sliders,
  AlertTriangle,
  RotateCcw,
} from 'lucide-react';
import { useERP } from '../../services/erpStore';
import { api } from '../../services/api';
import { PopupBannerModal } from '../customer/PopupBannerModal';
import type {
  PopupBannerDTO,
  PopupDisplayFrequency,
  PopupDisplayPagesMode,
  PopupAnimationStyle,
  PopupTargetAudience,
  PopupThemeStyle,
} from '../../../lib/popupBanners';

const QUICK_PAGE_OPTIONS = [
  { path: '/', label: 'Homepage (/)' },
  { path: '/shop', label: 'Shop Catalog (/shop)' },
  { path: '/laptops', label: 'Laptops (/laptops)' },
  { path: '/computers', label: 'Computers (/computers)' },
  { path: '/cctv', label: 'CCTV (/cctv)' },
  { path: '/networking', label: 'Networking (/networking)' },
  { path: '/electrical-products', label: 'Electrical (/electrical-products)' },
  { path: '/services', label: 'Services (/services)' },
  { path: '/guides', label: 'Guides (/guides)' },
];

interface PopupFormState {
  id?: string;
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
  startAt: string;
  endAt: string;
  displayFrequency: PopupDisplayFrequency;
  customIntervalHours: number;
  displayDelaySeconds: number;
  displayPagesMode: PopupDisplayPagesMode;
  selectedPaths: string[];
  customPathsRaw: string;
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
}

function toDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function emptyFormState(): PopupFormState {
  return {
    title: '',
    heading: '',
    subheading: '',
    description: '',
    desktopImageUrl: '',
    mobileImageUrl: '',
    ctaText: 'Explore Products',
    ctaUrl: '/shop',
    secondaryCtaText: 'Continue Shopping',
    secondaryCtaUrl: '',
    isActive: true,
    startAt: '',
    endAt: '',
    displayFrequency: 'ONCE_PER_DAY',
    customIntervalHours: 24,
    displayDelaySeconds: 1,
    displayPagesMode: 'ALL',
    selectedPaths: ['/'],
    customPathsRaw: '',
    priority: 50,
    showCta: true,
    showSecondaryCta: true,
    showCloseButton: true,
    closeOnOverlayClick: true,
    overlayOpacity: 0.65,
    animationStyle: 'SCALE_FADE',
    targetAudience: 'ALL',
    desktopImageWidth: 1200,
    desktopImageHeight: 480,
    mobileImageWidth: 800,
    mobileImageHeight: 520,
    showLogo: true,
    themeStyle: 'ELECTRIC_BLUE',
  };
}

function dtoToForm(b: PopupBannerDTO): PopupFormState {
  const knownSet = new Set(QUICK_PAGE_OPTIONS.map((o) => o.path));
  const paths = b.displayPages?.paths || [];
  const selectedPaths = paths.filter((p) => knownSet.has(p));
  const customPaths = paths.filter((p) => !knownSet.has(p));

  return {
    id: b.id,
    title: b.title,
    heading: b.heading,
    subheading: b.subheading,
    description: b.description,
    desktopImageUrl: b.desktopImageUrl,
    mobileImageUrl: b.mobileImageUrl,
    ctaText: b.ctaText,
    ctaUrl: b.ctaUrl,
    secondaryCtaText: b.secondaryCtaText,
    secondaryCtaUrl: b.secondaryCtaUrl,
    isActive: b.isActive,
    startAt: toDatetimeLocalValue(b.startAt),
    endAt: toDatetimeLocalValue(b.endAt),
    displayFrequency: b.displayFrequency,
    customIntervalHours: b.customIntervalHours || 24,
    displayDelaySeconds: Number(((b.displayDelay ?? 1000) / 1000).toFixed(1)),
    displayPagesMode: b.displayPages?.mode || 'ALL',
    selectedPaths,
    customPathsRaw: customPaths.join(', '),
    priority: b.priority,
    showCta: b.showCta,
    showSecondaryCta: b.showSecondaryCta,
    showCloseButton: b.showCloseButton,
    closeOnOverlayClick: b.closeOnOverlayClick,
    overlayOpacity: b.overlayOpacity,
    animationStyle: b.animationStyle,
    targetAudience: b.targetAudience,
    desktopImageWidth: b.desktopImageWidth || 1200,
    desktopImageHeight: b.desktopImageHeight || 480,
    mobileImageWidth: b.mobileImageWidth || 800,
    mobileImageHeight: b.mobileImageHeight || 520,
    showLogo: b.showLogo,
    themeStyle: b.themeStyle,
  };
}

function formToPreviewDto(f: PopupFormState): PopupBannerDTO {
  const customPaths = f.customPathsRaw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return {
    id: f.id || 'preview',
    title: f.title || 'Preview Banner',
    heading: f.heading || 'Banner Heading',
    subheading: f.subheading,
    description: f.description,
    desktopImageUrl: f.desktopImageUrl,
    mobileImageUrl: f.mobileImageUrl,
    ctaText: f.ctaText,
    ctaUrl: f.ctaUrl,
    secondaryCtaText: f.secondaryCtaText,
    secondaryCtaUrl: f.secondaryCtaUrl,
    isActive: f.isActive,
    startAt: f.startAt ? new Date(f.startAt).toISOString() : null,
    endAt: f.endAt ? new Date(f.endAt).toISOString() : null,
    displayFrequency: f.displayFrequency,
    customIntervalHours: f.customIntervalHours,
    displayDelay: Math.round(f.displayDelaySeconds * 1000),
    displayPages: {
      mode: f.displayPagesMode,
      paths: Array.from(new Set([...f.selectedPaths, ...customPaths])),
    },
    priority: f.priority,
    showCta: f.showCta,
    showSecondaryCta: f.showSecondaryCta,
    showCloseButton: f.showCloseButton,
    closeOnOverlayClick: f.closeOnOverlayClick,
    overlayOpacity: f.overlayOpacity,
    animationStyle: f.animationStyle,
    targetAudience: f.targetAudience,
    desktopImageWidth: f.desktopImageWidth,
    desktopImageHeight: f.desktopImageHeight,
    mobileImageWidth: f.mobileImageWidth,
    mobileImageHeight: f.mobileImageHeight,
    showLogo: f.showLogo,
    themeStyle: f.themeStyle,
    liveStatus: f.isActive ? 'LIVE' : 'INACTIVE',
    createdBy: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export const PopupBannerManager: React.FC = () => {
  const { currentUser, hasPermission, addToast } = useERP();
  const [banners, setBanners] = useState<PopupBannerDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [form, setForm] = useState<PopupFormState>(emptyFormState());
  const [saving, setSaving] = useState(false);
  const [uploadingVariant, setUploadingVariant] = useState<'desktop' | 'mobile' | null>(null);
  const [editorPreviewMode, setEditorPreviewMode] = useState<'none' | 'desktop' | 'mobile'>('none');

  // Standalone preview modal from list
  const [previewBanner, setPreviewBanner] = useState<PopupBannerDTO | null>(null);
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');

  const canManage =
    currentUser?.role === 'SUPER_ADMIN' ||
    currentUser?.role === 'ADMIN' ||
    hasPermission('banners') ||
    hasPermission('website_management');

  const fetchBanners = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await api.popupBanners.list();
      if (res.success) {
        setBanners(res.data || []);
      }
    } catch (err: any) {
      setLoadError(err?.message || 'Failed to load popup banners.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (canManage) fetchBanners();
  }, [canManage, fetchBanners]);

  const stats = useMemo(() => {
    return {
      total: banners.length,
      live: banners.filter((b) => b.liveStatus === 'LIVE').length,
      scheduled: banners.filter((b) => b.liveStatus === 'SCHEDULED').length,
      inactiveOrExpired: banners.filter((b) => b.liveStatus === 'INACTIVE' || b.liveStatus === 'EXPIRED').length,
    };
  }, [banners]);

  const handleOpenCreate = () => {
    setForm(emptyFormState());
    setEditorPreviewMode('none');
    setEditorOpen(true);
  };

  const handleOpenEdit = (banner: PopupBannerDTO) => {
    setForm(dtoToForm(banner));
    setEditorPreviewMode('none');
    setEditorOpen(true);
  };

  const handleImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    variant: 'desktop' | 'mobile'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml'];
    if (file.type && !allowed.includes(file.type)) {
      addToast('error', 'Unsupported Format', 'Please upload a JPEG, PNG, WebP, GIF, or SVG image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      addToast('error', 'File Too Large', 'Popup banner images must be 5MB or smaller.');
      return;
    }

    setUploadingVariant(variant);
    try {
      const res = await api.popupBanners.uploadImage(file, variant);
      if (res.success && res.publicUrl) {
        setForm((prev) => ({
          ...prev,
          ...(variant === 'desktop'
            ? {
                desktopImageUrl: res.publicUrl,
                ...(res.width ? { desktopImageWidth: res.width } : {}),
                ...(res.height ? { desktopImageHeight: res.height } : {}),
              }
            : {
                mobileImageUrl: res.publicUrl,
                ...(res.width ? { mobileImageWidth: res.width } : {}),
                ...(res.height ? { mobileImageHeight: res.height } : {}),
              }),
        }));
        addToast(
          'success',
          `${variant === 'desktop' ? 'Desktop' : 'Mobile'} Image Uploaded`,
          `Optimized and stored in Supabase Storage${res.width && res.height ? ` (${res.width}×${res.height})` : ''}.`
        );
      }
    } catch (err: any) {
      addToast('error', 'Upload Failed', err?.message || 'Could not upload image.');
    } finally {
      setUploadingVariant(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.heading.trim()) {
      addToast('error', 'Required Fields', 'Please enter both Banner Title and Heading.');
      return;
    }

    const customPaths = form.customPathsRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const payload = {
      title: form.title.trim(),
      heading: form.heading.trim(),
      subheading: form.subheading.trim(),
      description: form.description.trim(),
      desktopImageUrl: form.desktopImageUrl.trim(),
      mobileImageUrl: form.mobileImageUrl.trim(),
      ctaText: form.ctaText.trim(),
      ctaUrl: form.ctaUrl.trim(),
      secondaryCtaText: form.secondaryCtaText.trim(),
      secondaryCtaUrl: form.secondaryCtaUrl.trim(),
      isActive: form.isActive,
      startAt: form.startAt ? new Date(form.startAt).toISOString() : null,
      endAt: form.endAt ? new Date(form.endAt).toISOString() : null,
      displayFrequency: form.displayFrequency,
      customIntervalHours: Math.max(1, Number(form.customIntervalHours || 24)),
      displayDelay: Math.max(0, Math.round(Number(form.displayDelaySeconds || 0) * 1000)),
      displayPages: {
        mode: form.displayPagesMode,
        paths: Array.from(new Set([...form.selectedPaths, ...customPaths])),
      },
      priority: Number(form.priority || 10),
      showCta: form.showCta,
      showSecondaryCta: form.showSecondaryCta,
      showCloseButton: form.showCloseButton,
      closeOnOverlayClick: form.closeOnOverlayClick,
      overlayOpacity: Number(form.overlayOpacity),
      animationStyle: form.animationStyle,
      targetAudience: form.targetAudience,
      desktopImageWidth: Number(form.desktopImageWidth || 1200),
      desktopImageHeight: Number(form.desktopImageHeight || 480),
      mobileImageWidth: Number(form.mobileImageWidth || 800),
      mobileImageHeight: Number(form.mobileImageHeight || 520),
      showLogo: form.showLogo,
      themeStyle: form.themeStyle,
    };

    setSaving(true);
    try {
      if (form.id) {
        const res = await api.popupBanners.update(form.id, payload);
        if (res.success) {
          addToast('success', 'Banner Updated', `"${payload.title}" saved and live on the website.`);
          setEditorOpen(false);
          await fetchBanners();
        }
      } else {
        const res = await api.popupBanners.create(payload);
        if (res.success) {
          addToast('success', 'Banner Created', `"${payload.title}" created successfully.`);
          setEditorOpen(false);
          await fetchBanners();
        }
      }
    } catch (err: any) {
      addToast('error', 'Save Failed', err?.message || 'Failed to save popup banner.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickToggle = async (b: PopupBannerDTO) => {
    try {
      const res = await api.popupBanners.toggle(b.id, { isActive: !b.isActive });
      if (res.success) {
        addToast(
          'info',
          !b.isActive ? 'Popup Activated' : 'Popup Deactivated',
          `"${b.title}" is now ${!b.isActive ? 'active' : 'disabled'}.`
        );
        await fetchBanners();
      }
    } catch (err: any) {
      addToast('error', 'Toggle Failed', err?.message || 'Could not update status.');
    }
  };

  const handleDelete = async (b: PopupBannerDTO) => {
    if (!window.confirm(`Delete popup banner "${b.title}"? This removes it permanently from the database.`)) {
      return;
    }
    try {
      const res = await api.popupBanners.remove(b.id);
      if (res.success) {
        addToast('info', 'Banner Deleted', `"${b.title}" deleted.`);
        await fetchBanners();
      }
    } catch (err: any) {
      addToast('error', 'Delete Failed', err?.message || 'Could not delete banner.');
    }
  };

  const handleResetLocalCooldown = () => {
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith('ne_popup_banner_seen_v1:'))
        .forEach((k) => localStorage.removeItem(k));
      Object.keys(sessionStorage)
        .filter((k) => k.startsWith('ne_popup_banner_seen_v1:'))
        .forEach((k) => sessionStorage.removeItem(k));
      addToast('success', 'Browser Cooldown Cleared', 'Open the website homepage in this browser to see the active popup immediately.');
    } catch {}
  };

  const frequencyLabel = (b: PopupBannerDTO) => {
    switch (b.displayFrequency) {
      case 'EVERY_VISIT':
        return 'Every visit';
      case 'ONCE_PER_SESSION':
        return 'Once per session';
      case 'CUSTOM_HOURS':
        return `Every ${b.customIntervalHours}h`;
      default:
        return 'Once per day (24h)';
    }
  };

  const pageScopeLabel = (b: PopupBannerDTO) => {
    if (b.displayPages?.mode === 'HOMEPAGE_ONLY') return 'Homepage only';
    if (b.displayPages?.mode === 'SELECTED_PAGES') {
      const count = b.displayPages.paths?.length || 0;
      return `${count} selected page${count === 1 ? '' : 's'}`;
    }
    return 'Entire website';
  };

  const statusBadgeStyle = (status: PopupBannerDTO['liveStatus']): React.CSSProperties => {
    if (status === 'LIVE') {
      return { background: 'rgba(16, 185, 129, 0.14)', color: '#047857', border: '1px solid rgba(16, 185, 129, 0.35)' };
    }
    if (status === 'SCHEDULED') {
      return { background: 'rgba(0, 140, 255, 0.12)', color: '#0066CC', border: '1px solid rgba(0, 140, 255, 0.3)' };
    }
    if (status === 'EXPIRED') {
      return { background: 'rgba(245, 158, 11, 0.15)', color: '#B45309', border: '1px solid rgba(245, 158, 11, 0.35)' };
    }
    return { background: '#F1F5F9', color: '#64748B', border: '1px solid #CBD5E1' };
  };

  if (!canManage) {
    return (
      <div className="card" style={{ padding: '2rem', textAlign: 'center' }}>
        <AlertTriangle size={36} color="#F59E0B" style={{ margin: '0 auto 0.75rem' }} />
        <h3 style={{ margin: '0 0 0.4rem', color: '#002B5B' }}>Administrator Access Required</h3>
        <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.86rem' }}>
          Only authorized NEED ELECTRO administrators can manage website popup banners.
        </p>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', width: '100%' }}>
      {/* Header Banner */}
      <div
        className="card"
        style={{
          padding: '1.25rem 1.5rem',
          borderRadius: '16px',
          background: 'linear-gradient(135deg, #002B5B 0%, #0058A8 60%, #008CFF 100%)',
          color: '#FFFFFF',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1rem',
          boxShadow: '0 10px 28px rgba(0, 43, 91, 0.16)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
          <div
            style={{
              width: '46px',
              height: '46px',
              borderRadius: '12px',
              background: 'rgba(255, 255, 255, 0.16)',
              border: '1px solid rgba(255, 255, 255, 0.28)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Megaphone size={22} color="#FFFFFF" />
          </div>
          <div>
            <div style={{ fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase', color: '#BAE6FD' }}>
              Marketing → Popup Banner Management
            </div>
            <h2 style={{ margin: '0.15rem 0 0.2rem', fontSize: '1.3rem', fontWeight: 800, color: '#FFFFFF' }}>
              Dynamic Website Popup Banner Center
            </h2>
            <p style={{ margin: 0, fontSize: '0.82rem', color: 'rgba(255,255,255,0.88)' }}>
              Create, schedule, preview, and prioritize promotional popups across the NEED ELECTRO storefront without touching code.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem' }}>
          <button
            type="button"
            onClick={handleResetLocalCooldown}
            title="Clear your own browser's seen-popup timer to re-test live display"
            style={{
              padding: '0.5rem 0.85rem',
              borderRadius: '10px',
              border: '1px solid rgba(255,255,255,0.28)',
              background: 'rgba(255,255,255,0.12)',
              color: '#FFFFFF',
              fontWeight: 600,
              fontSize: '0.78rem',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
            }}
          >
            <RotateCcw size={14} /> Reset My Test Cooldown
          </button>
          <button
            type="button"
            onClick={fetchBanners}
            disabled={loading}
            style={{
              padding: '0.5rem 0.85rem',
              borderRadius: '10px',
              border: '1px solid rgba(255,255,255,0.28)',
              background: 'rgba(255,255,255,0.12)',
              color: '#FFFFFF',
              fontWeight: 600,
              fontSize: '0.78rem',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
            }}
          >
            <RefreshCw size={14} className={loading ? 'spin-animation' : ''} /> Sync
          </button>
          <button
            type="button"
            onClick={handleOpenCreate}
            style={{
              padding: '0.55rem 1.05rem',
              borderRadius: '10px',
              border: 'none',
              background: '#FFFFFF',
              color: '#002B5B',
              fontWeight: 800,
              fontSize: '0.82rem',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              boxShadow: '0 6px 16px rgba(0, 0, 0, 0.16)',
            }}
          >
            <Plus size={16} /> Create Popup Banner
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.8rem' }}>
        {[
          { label: 'Total Popups', value: stats.total, color: '#002B5B' },
          { label: 'Currently Live', value: stats.live, color: '#047857' },
          { label: 'Scheduled Upcoming', value: stats.scheduled, color: '#008CFF' },
          { label: 'Inactive / Expired', value: stats.inactiveOrExpired, color: '#64748B' },
        ].map((k) => (
          <div key={k.label} className="card" style={{ padding: '0.9rem 1rem', borderRadius: '13px', background: '#FFFFFF' }}>
            <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>{k.label}</div>
            <div style={{ fontSize: '1.35rem', fontWeight: 900, color: k.color, marginTop: '0.15rem' }}>{k.value}</div>
          </div>
        ))}
      </div>

      {/* Banner List */}
      {loading ? (
        <div className="card" style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
          <Loader2 size={26} className="spin-animation" style={{ margin: '0 auto 0.5rem' }} />
          Loading popup banners from database…
        </div>
      ) : loadError ? (
        <div className="card" style={{ padding: '2rem', textAlign: 'center', color: '#B91C1C', border: '1px solid rgba(239, 68, 68, 0.35)' }}>
          <p style={{ margin: '0 0 0.75rem', fontWeight: 700 }}>{loadError}</p>
          <button type="button" className="btn btn-secondary btn-sm" onClick={fetchBanners}>Retry</button>
        </div>
      ) : banners.length === 0 ? (
        <div className="card" style={{ padding: '3rem 1.5rem', textAlign: 'center', background: '#FFFFFF' }}>
          <Sparkles size={36} color="#008CFF" style={{ margin: '0 auto 0.75rem' }} />
          <h3 style={{ margin: '0 0 0.4rem', color: '#002B5B' }}>No Popup Banners Configured Yet</h3>
          <p style={{ margin: '0 0 1rem', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
            Create your first promotional popup banner to greet visitors with offers, seasonal campaigns, or announcements.
          </p>
          <button type="button" className="btn btn-primary" onClick={handleOpenCreate}>
            <Plus size={16} /> Create First Popup Banner
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          {banners.map((b) => (
            <div
              key={b.id}
              className="card"
              style={{
                padding: '1.1rem 1.25rem',
                borderRadius: '15px',
                background: '#FFFFFF',
                border: b.liveStatus === 'LIVE' ? '1.5px solid rgba(0, 140, 255, 0.45)' : '1px solid var(--border-color)',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                gap: '1.1rem',
                alignItems: 'center',
              }}
            >
              {/* Thumbnail */}
              <div style={{ display: 'flex', gap: '0.85rem', alignItems: 'center', minWidth: 0 }}>
                <div
                  style={{
                    width: '132px',
                    height: '78px',
                    borderRadius: '11px',
                    overflow: 'hidden',
                    background: '#002B5B',
                    flexShrink: 0,
                    border: '1px solid rgba(0, 43, 91, 0.14)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {b.desktopImageUrl || b.mobileImageUrl ? (
                    <img
                      src={b.desktopImageUrl || b.mobileImageUrl}
                      alt={b.title}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : (
                    <Sparkles size={24} color="#60A5FA" />
                  )}
                </div>

                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', marginBottom: '0.25rem' }}>
                    <span
                      style={{
                        fontSize: '0.68rem',
                        fontWeight: 800,
                        padding: '2px 8px',
                        borderRadius: '999px',
                        ...statusBadgeStyle(b.liveStatus),
                      }}
                    >
                      {b.liveStatus}
                    </span>
                    <span
                      style={{
                        fontSize: '0.68rem',
                        fontWeight: 800,
                        padding: '2px 7px',
                        borderRadius: '6px',
                        background: '#F4F6F8',
                        color: '#002B5B',
                      }}
                    >
                      Priority #{b.priority}
                    </span>
                  </div>
                  <div style={{ fontWeight: 800, fontSize: '0.96rem', color: '#002B5B', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {b.heading}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: '#008CFF', fontWeight: 600 }}>
                    {b.subheading || b.title}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '3px' }}>
                    CTA: <strong>{b.ctaText || 'None'}</strong> ({b.ctaUrl || '—'})
                  </div>
                </div>
              </div>

              {/* Rules Metadata */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem 0.75rem', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <Clock size={13} color="#008CFF" />
                  <span>{frequencyLabel(b)} · {(b.displayDelay / 1000).toFixed(1)}s delay</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <Globe size={13} color="#008CFF" />
                  <span>{pageScopeLabel(b)}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <Users size={13} color="#008CFF" />
                  <span>{b.targetAudience === 'LOGGED_IN_CUSTOMERS' ? 'Logged-in Customers' : 'All Visitors'}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <Calendar size={13} color="#008CFF" />
                  <span>
                    {b.startAt ? new Date(b.startAt).toLocaleDateString() : 'Immediate'} →{' '}
                    {b.endAt ? new Date(b.endAt).toLocaleDateString() : 'No end'}
                  </span>
                </div>
              </div>

              {/* Actions */}
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: '0.45rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => handleQuickToggle(b)}
                  style={{
                    color: b.isActive ? '#047857' : '#64748B',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.3rem',
                  }}
                >
                  {b.isActive ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                  {b.isActive ? 'Active' : 'Disabled'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setPreviewDevice('desktop');
                    setPreviewBanner(b);
                  }}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                >
                  <Eye size={14} /> Preview
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => handleOpenEdit(b)}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                >
                  <Edit2 size={14} /> Edit
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => handleDelete(b)}
                  style={{ color: '#DC2626' }}
                  title="Delete banner"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ===================================================================== */}
      {/* STANDALONE LIVE PREVIEW MODAL */}
      {/* ===================================================================== */}
      {previewBanner && (
        <div
          className="modal-overlay"
          onClick={() => setPreviewBanner(null)}
          style={{ zIndex: 99990, padding: '1rem' }}
        >
          <div
            className="modal-content"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '820px',
              maxHeight: '94dvh',
              overflowY: 'auto',
              borderRadius: '18px',
              padding: '1.25rem',
              background: '#FFFFFF',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.6rem' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#002B5B' }}>
                  Live Popup Preview — {previewBanner.title}
                </h3>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                  Preview how visitors see this popup on Desktop and Mobile devices
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <button
                  type="button"
                  className={`btn btn-sm ${previewDevice === 'desktop' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setPreviewDevice('desktop')}
                >
                  <Monitor size={14} /> Desktop
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${previewDevice === 'mobile' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setPreviewDevice('mobile')}
                >
                  <Smartphone size={14} /> Mobile
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPreviewBanner(null)}>
                  <X size={18} />
                </button>
              </div>
            </div>

            <PopupBannerModal
              banner={previewBanner}
              isPreview
              previewDevice={previewDevice}
              onClose={() => setPreviewBanner(null)}
            />
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* CREATE / EDIT POPUP BANNER MODAL */}
      {/* ===================================================================== */}
      {editorOpen && (
        <div
          className="modal-overlay"
          onClick={() => !saving && setEditorOpen(false)}
          style={{ zIndex: 99990, padding: '1rem' }}
        >
          <div
            className="modal-content"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '940px',
              maxHeight: '94dvh',
              overflowY: 'auto',
              borderRadius: '18px',
              background: '#FFFFFF',
              padding: '1.35rem 1.5rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.85rem', marginBottom: '1.1rem', flexWrap: 'wrap', gap: '0.6rem' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.12rem', fontWeight: 800, color: '#002B5B' }}>
                  {form.id ? 'Edit Popup Banner' : 'Create New Popup Banner'}
                </h3>
                <p style={{ margin: '0.15rem 0 0', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  Configure banner content, desktop/mobile artwork, CTA buttons, scheduling, frequency, and targeting.
                </p>
              </div>
              <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center' }}>
                <button
                  type="button"
                  className={`btn btn-sm ${editorPreviewMode === 'desktop' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setEditorPreviewMode((m) => (m === 'desktop' ? 'none' : 'desktop'))}
                >
                  <Monitor size={14} /> Preview Desktop
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${editorPreviewMode === 'mobile' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setEditorPreviewMode((m) => (m === 'mobile' ? 'none' : 'mobile'))}
                >
                  <Smartphone size={14} /> Preview Mobile
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditorOpen(false)}>
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Live Preview Drawer inside Editor */}
            {editorPreviewMode !== 'none' && (
              <div style={{ marginBottom: '1.25rem' }}>
                <PopupBannerModal
                  banner={formToPreviewDto(form)}
                  isPreview
                  previewDevice={editorPreviewMode}
                  onClose={() => setEditorPreviewMode('none')}
                />
              </div>
            )}

            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {/* Section 1: Content & Branding */}
              <div style={{ padding: '1rem', borderRadius: '12px', background: '#F8FAFC', border: '1px solid #E2E8F0', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                <div style={{ fontWeight: 800, fontSize: '0.86rem', color: '#002B5B' }}>1. Banner Content & Visual Theme</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.75rem' }}>
                  <div>
                    <label className="form-label">Internal Campaign Title *</label>
                    <input
                      type="text"
                      className="form-input"
                      required
                      value={form.title}
                      onChange={(e) => setForm({ ...form, title: e.target.value })}
                      placeholder="e.g. Happy New Year 2027 Celebration"
                      style={{ width: '100%' }}
                    />
                  </div>
                  <div>
                    <label className="form-label">Popup Heading *</label>
                    <input
                      type="text"
                      className="form-input"
                      required
                      value={form.heading}
                      onChange={(e) => setForm({ ...form, heading: e.target.value })}
                      placeholder="e.g. Happy New Year 2027!"
                      style={{ width: '100%' }}
                    />
                  </div>
                  <div>
                    <label className="form-label">Subheading</label>
                    <input
                      type="text"
                      className="form-input"
                      value={form.subheading}
                      onChange={(e) => setForm({ ...form, subheading: e.target.value })}
                      placeholder="e.g. Start the New Year with Smarter Technology."
                      style={{ width: '100%' }}
                    />
                  </div>
                  <div>
                    <label className="form-label">Visual Theme Style</label>
                    <select
                      className="form-input"
                      value={form.themeStyle}
                      onChange={(e) => setForm({ ...form, themeStyle: e.target.value as PopupThemeStyle })}
                      style={{ width: '100%' }}
                    >
                      <option value="FESTIVE_NEW_YEAR">Festive New Year (Sparkles + Gold/Blue Ribbon)</option>
                      <option value="ELECTRIC_BLUE">NEED ELECTRO Electric Blue</option>
                      <option value="DARK_NAVY">Dark Navy Premium</option>
                      <option value="LIGHT_GLASS">Light Glassmorphism</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="form-label">Description</label>
                  <textarea
                    className="form-input"
                    rows={3}
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    placeholder="Promotional copy shown inside the popup..."
                    style={{ width: '100%' }}
                  />
                </div>

                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.82rem', fontWeight: 600, color: '#002B5B', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={form.showLogo}
                    onChange={(e) => setForm({ ...form, showLogo: e.target.checked })}
                  />
                  Display Official NEED ELECTRO Logo Badge
                </label>
              </div>

              {/* Section 2: Desktop & Mobile Banner Image Uploads */}
              <div style={{ padding: '1rem', borderRadius: '12px', background: '#F8FAFC', border: '1px solid #E2E8F0', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <div style={{ fontWeight: 800, fontSize: '0.86rem', color: '#002B5B' }}>
                  2. Desktop & Mobile Banner Artwork (Supabase Storage + Automatic WebP Optimization)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '0.9rem' }}>
                  {/* Desktop Image */}
                  <div style={{ padding: '0.85rem', borderRadius: '10px', background: '#FFFFFF', border: '1px solid #E2E8F0' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                      <span style={{ fontWeight: 700, fontSize: '0.82rem', color: '#002B5B', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Monitor size={14} color="#008CFF" /> Desktop Banner Image
                      </span>
                      <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer', fontSize: '0.74rem' }}>
                        <Upload size={13} /> {uploadingVariant === 'desktop' ? 'Uploading…' : form.desktopImageUrl ? 'Replace' : 'Upload'}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif,image/svg+xml"
                          style={{ display: 'none' }}
                          disabled={uploadingVariant !== null}
                          onChange={(e) => handleImageUpload(e, 'desktop')}
                        />
                      </label>
                    </div>
                    {form.desktopImageUrl && (
                      <img
                        src={form.desktopImageUrl}
                        alt="Desktop preview"
                        style={{ width: '100%', height: '110px', objectFit: 'cover', borderRadius: '8px', marginBottom: '0.5rem', background: '#002B5B' }}
                      />
                    )}
                    <input
                      type="text"
                      className="form-input"
                      value={form.desktopImageUrl}
                      onChange={(e) => setForm({ ...form, desktopImageUrl: e.target.value })}
                      placeholder="Image URL or upload above (max 5MB)"
                      style={{ width: '100%', fontSize: '0.76rem', marginBottom: '0.5rem' }}
                    />
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                      <div>
                        <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Width (px)</label>
                        <input
                          type="number"
                          className="form-input"
                          value={form.desktopImageWidth}
                          onChange={(e) => setForm({ ...form, desktopImageWidth: Number(e.target.value) })}
                          style={{ width: '100%', fontSize: '0.78rem' }}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Height (px)</label>
                        <input
                          type="number"
                          className="form-input"
                          value={form.desktopImageHeight}
                          onChange={(e) => setForm({ ...form, desktopImageHeight: Number(e.target.value) })}
                          style={{ width: '100%', fontSize: '0.78rem' }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Mobile Image */}
                  <div style={{ padding: '0.85rem', borderRadius: '10px', background: '#FFFFFF', border: '1px solid #E2E8F0' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                      <span style={{ fontWeight: 700, fontSize: '0.82rem', color: '#002B5B', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Smartphone size={14} color="#008CFF" /> Mobile Banner Image
                      </span>
                      <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer', fontSize: '0.74rem' }}>
                        <Upload size={13} /> {uploadingVariant === 'mobile' ? 'Uploading…' : form.mobileImageUrl ? 'Replace' : 'Upload'}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif,image/svg+xml"
                          style={{ display: 'none' }}
                          disabled={uploadingVariant !== null}
                          onChange={(e) => handleImageUpload(e, 'mobile')}
                        />
                      </label>
                    </div>
                    {form.mobileImageUrl && (
                      <img
                        src={form.mobileImageUrl}
                        alt="Mobile preview"
                        style={{ width: '100%', height: '110px', objectFit: 'cover', borderRadius: '8px', marginBottom: '0.5rem', background: '#002B5B' }}
                      />
                    )}
                    <input
                      type="text"
                      className="form-input"
                      value={form.mobileImageUrl}
                      onChange={(e) => setForm({ ...form, mobileImageUrl: e.target.value })}
                      placeholder="Optional mobile image URL (falls back to desktop)"
                      style={{ width: '100%', fontSize: '0.76rem', marginBottom: '0.5rem' }}
                    />
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                      <div>
                        <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Width (px)</label>
                        <input
                          type="number"
                          className="form-input"
                          value={form.mobileImageWidth}
                          onChange={(e) => setForm({ ...form, mobileImageWidth: Number(e.target.value) })}
                          style={{ width: '100%', fontSize: '0.78rem' }}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Height (px)</label>
                        <input
                          type="number"
                          className="form-input"
                          value={form.mobileImageHeight}
                          onChange={(e) => setForm({ ...form, mobileImageHeight: Number(e.target.value) })}
                          style={{ width: '100%', fontSize: '0.78rem' }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Section 3: CTA & Secondary Buttons */}
              <div style={{ padding: '1rem', borderRadius: '12px', background: '#F8FAFC', border: '1px solid #E2E8F0', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                <div style={{ fontWeight: 800, fontSize: '0.86rem', color: '#002B5B' }}>3. Call-To-Action Buttons</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.75rem' }}>
                  <div>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.78rem', fontWeight: 700, marginBottom: '0.35rem' }}>
                      <input type="checkbox" checked={form.showCta} onChange={(e) => setForm({ ...form, showCta: e.target.checked })} />
                      Show Primary CTA Button
                    </label>
                    <input
                      type="text"
                      className="form-input"
                      value={form.ctaText}
                      onChange={(e) => setForm({ ...form, ctaText: e.target.value })}
                      placeholder="e.g. Explore Products"
                      style={{ width: '100%', marginBottom: '0.45rem' }}
                    />
                    <input
                      type="text"
                      className="form-input"
                      value={form.ctaUrl}
                      onChange={(e) => setForm({ ...form, ctaUrl: e.target.value })}
                      placeholder="Destination URL e.g. /shop or /laptops"
                      style={{ width: '100%', fontSize: '0.8rem' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.78rem', fontWeight: 700, marginBottom: '0.35rem' }}>
                      <input type="checkbox" checked={form.showSecondaryCta} onChange={(e) => setForm({ ...form, showSecondaryCta: e.target.checked })} />
                      Show Secondary Button
                    </label>
                    <input
                      type="text"
                      className="form-input"
                      value={form.secondaryCtaText}
                      onChange={(e) => setForm({ ...form, secondaryCtaText: e.target.value })}
                      placeholder="e.g. Continue Shopping"
                      style={{ width: '100%', marginBottom: '0.45rem' }}
                    />
                    <input
                      type="text"
                      className="form-input"
                      value={form.secondaryCtaUrl}
                      onChange={(e) => setForm({ ...form, secondaryCtaUrl: e.target.value })}
                      placeholder="Leave blank to close popup"
                      style={{ width: '100%', fontSize: '0.8rem' }}
                    />
                  </div>
                </div>
              </div>

              {/* Section 4: Scheduling, Frequency, Targeting & Visual Behavior */}
              <div style={{ padding: '1rem', borderRadius: '12px', background: '#F8FAFC', border: '1px solid #E2E8F0', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <div style={{ fontWeight: 800, fontSize: '0.86rem', color: '#002B5B', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <Sliders size={15} color="#008CFF" /> 4. Scheduling, Frequency, Page Targeting & Behavior
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: '0.75rem' }}>
                  <div>
                    <label className="form-label">Status</label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem 0.7rem', borderRadius: '8px', background: '#FFFFFF', border: '1px solid #CBD5E1', cursor: 'pointer', fontSize: '0.82rem', fontWeight: 700 }}>
                      <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
                      {form.isActive ? 'Popup Enabled (Active)' : 'Popup Disabled'}
                    </label>
                  </div>
                  <div>
                    <label className="form-label">Display Priority (Higher = First)</label>
                    <input
                      type="number"
                      className="form-input"
                      value={form.priority}
                      onChange={(e) => setForm({ ...form, priority: Number(e.target.value) })}
                      style={{ width: '100%' }}
                    />
                  </div>
                  <div>
                    <label className="form-label">Display Delay (Seconds)</label>
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      max={60}
                      className="form-input"
                      value={form.displayDelaySeconds}
                      onChange={(e) => setForm({ ...form, displayDelaySeconds: Number(e.target.value) })}
                      style={{ width: '100%' }}
                    />
                  </div>
                  <div>
                    <label className="form-label">Target Audience</label>
                    <select
                      className="form-input"
                      value={form.targetAudience}
                      onChange={(e) => setForm({ ...form, targetAudience: e.target.value as PopupTargetAudience })}
                      style={{ width: '100%' }}
                    >
                      <option value="ALL">All Visitors</option>
                      <option value="LOGGED_IN_CUSTOMERS">Logged-in Customers Only</option>
                    </select>
                  </div>
                  <div>
                    <label className="form-label">Start Date & Time</label>
                    <input
                      type="datetime-local"
                      className="form-input"
                      value={form.startAt}
                      onChange={(e) => setForm({ ...form, startAt: e.target.value })}
                      style={{ width: '100%' }}
                    />
                  </div>
                  <div>
                    <label className="form-label">End Date & Time (Auto-Expire)</label>
                    <input
                      type="datetime-local"
                      className="form-input"
                      value={form.endAt}
                      onChange={(e) => setForm({ ...form, endAt: e.target.value })}
                      style={{ width: '100%' }}
                    />
                  </div>
                  <div>
                    <label className="form-label">Display Frequency</label>
                    <select
                      className="form-input"
                      value={form.displayFrequency}
                      onChange={(e) => setForm({ ...form, displayFrequency: e.target.value as PopupDisplayFrequency })}
                      style={{ width: '100%' }}
                    >
                      <option value="ONCE_PER_DAY">Once per Day (24h)</option>
                      <option value="ONCE_PER_SESSION">Once per Browser Session</option>
                      <option value="EVERY_VISIT">Every Visit</option>
                      <option value="CUSTOM_HOURS">Custom Interval (Hours)</option>
                    </select>
                  </div>
                  {form.displayFrequency === 'CUSTOM_HOURS' && (
                    <div>
                      <label className="form-label">Custom Interval (Hours)</label>
                      <input
                        type="number"
                        min={1}
                        max={8760}
                        className="form-input"
                        value={form.customIntervalHours}
                        onChange={(e) => setForm({ ...form, customIntervalHours: Number(e.target.value) })}
                        style={{ width: '100%' }}
                      />
                    </div>
                  )}
                </div>

                {/* Page Display Scope */}
                <div>
                  <label className="form-label">Where Should This Popup Appear? (Checkout & payment pages are always excluded)</label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.6rem' }}>
                    {(
                      [
                        { id: 'ALL', label: 'Entire Website' },
                        { id: 'HOMEPAGE_ONLY', label: 'Homepage Only (/)' },
                        { id: 'SELECTED_PAGES', label: 'Selected Pages Only' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setForm({ ...form, displayPagesMode: opt.id })}
                        style={{
                          padding: '0.42rem 0.85rem',
                          borderRadius: '8px',
                          fontSize: '0.78rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          border: '1px solid',
                          borderColor: form.displayPagesMode === opt.id ? '#008CFF' : '#CBD5E1',
                          background: form.displayPagesMode === opt.id ? 'rgba(0, 140, 255, 0.12)' : '#FFFFFF',
                          color: form.displayPagesMode === opt.id ? '#002B5B' : 'var(--text-secondary)',
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {form.displayPagesMode === 'SELECTED_PAGES' && (
                    <div style={{ padding: '0.75rem', borderRadius: '10px', background: '#FFFFFF', border: '1px solid #E2E8F0' }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', marginBottom: '0.6rem' }}>
                        {QUICK_PAGE_OPTIONS.map((p) => {
                          const checked = form.selectedPaths.includes(p.path);
                          return (
                            <label
                              key={p.path}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                padding: '0.3rem 0.65rem',
                                borderRadius: '999px',
                                fontSize: '0.74rem',
                                fontWeight: 600,
                                cursor: 'pointer',
                                background: checked ? 'rgba(0, 140, 255, 0.12)' : '#F4F6F8',
                                color: checked ? '#002B5B' : 'var(--text-secondary)',
                                border: checked ? '1px solid #008CFF' : '1px solid transparent',
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setForm((prev) => ({
                                    ...prev,
                                    selectedPaths: checked
                                      ? prev.selectedPaths.filter((x) => x !== p.path)
                                      : [...prev.selectedPaths, p.path],
                                  }))
                                }
                              />
                              {p.label}
                            </label>
                          );
                        })}
                      </div>
                      <input
                        type="text"
                        className="form-input"
                        value={form.customPathsRaw}
                        onChange={(e) => setForm({ ...form, customPathsRaw: e.target.value })}
                        placeholder="Additional custom paths (comma-separated, e.g. /about, /gallery)"
                        style={{ width: '100%', fontSize: '0.78rem' }}
                      />
                    </div>
                  )}
                </div>

                {/* Overlay, Animation & Close Behavior */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem', alignItems: 'center' }}>
                  <div>
                    <label className="form-label">Animation Style</label>
                    <select
                      className="form-input"
                      value={form.animationStyle}
                      onChange={(e) => setForm({ ...form, animationStyle: e.target.value as PopupAnimationStyle })}
                      style={{ width: '100%' }}
                    >
                      <option value="SCALE_FADE">Scale & Fade (Smooth)</option>
                      <option value="SLIDE_UP">Slide Up</option>
                      <option value="FADE">Gentle Fade</option>
                      <option value="ZOOM_BOUNCE">Festive Zoom Bounce</option>
                    </select>
                  </div>
                  <div>
                    <label className="form-label">Background Overlay Opacity ({Math.round(form.overlayOpacity * 100)}%)</label>
                    <input
                      type="range"
                      min={0.1}
                      max={0.95}
                      step={0.05}
                      value={form.overlayOpacity}
                      onChange={(e) => setForm({ ...form, overlayOpacity: Number(e.target.value) })}
                      style={{ width: '100%' }}
                    />
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', fontSize: '0.8rem', fontWeight: 600 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={form.showCloseButton}
                        onChange={(e) => setForm({ ...form, showCloseButton: e.target.checked })}
                      />
                      Show Close (×) Button
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={form.closeOnOverlayClick}
                        onChange={(e) => setForm({ ...form, closeOnOverlayClick: e.target.checked })}
                      />
                      Close When Clicking Outside Popup
                    </label>
                  </div>
                </div>
              </div>

              {/* Footer Buttons */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem', paddingTop: '0.5rem', borderTop: '1px solid var(--border-color)' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setEditorOpen(false)} disabled={saving}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving || uploadingVariant !== null} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontWeight: 800 }}>
                  {saving ? <Loader2 size={15} className="spin-animation" /> : <Save size={15} />}
                  {saving ? 'Saving…' : form.id ? 'Save Changes' : 'Publish Popup Banner'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
