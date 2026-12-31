import React, { useState, useEffect, useMemo } from 'react';
import { useERP } from '../services/erpStore';
import {
  LayoutDashboard, ShoppingCart, ReceiptText, CalendarClock, Boxes,
  Truck, Users, PackageSearch, ShieldCheck, Wrench, Wallet,
  PieChart, BookOpen, UserCheck, GitFork, BarChart3,
  Lock, ScrollText, Settings, ChevronRight, ChevronDown, LogOut, RotateCcw,
  Sliders, Landmark, User, Globe, X, ShoppingBag, Sparkles, FileText,
  Scale, Camera, Star, Search, PanelLeftClose, PanelLeftOpen, Trash2, Megaphone
} from 'lucide-react';
import { NeedElectroLogo } from './NeedElectroLogo';
import { UserProfileModal } from './UserProfileModal';
import { ChangePasswordModal } from './auth/ChangePasswordModal';
import { useLanguage } from '../services/languageContext';

interface SidebarProps {
  activeModule: string;
  setActiveModule: (moduleName: string) => void;
  isOpen: boolean;
  onClose: () => void;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
}

interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<any>;
  badge?: string | number;
  badgeTone?: 'danger' | 'warning' | 'info';
}

interface NavGroup {
  id: string;
  code: string;
  label: string;
  defaultOpen: boolean;
  items: NavItem[];
}

const GROUPS_STORAGE_KEY = 'ne_erp_sidebar_groups_v2';

export const Sidebar: React.FC<SidebarProps> = ({
  activeModule,
  setActiveModule,
  isOpen,
  onClose,
  isCollapsed = false,
  onToggleCollapse,
}) => {
  const {
    currentUser,
    selectedBranch,
    emiAccounts,
    products,
    services,
    warrantyClaims,
    hasPermission,
    quotations,
    logout,
  } = useERP();

  const [showProfileModal, setShowProfileModal] = useState(false);
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [drawerFilter, setDrawerFilter] = useState('');
  const [hoveredTooltip, setHoveredTooltip] = useState<{ label: string; top: number } | null>(null);

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const defaults: Record<string, boolean> = {
      main: true,
      finance: true,
      people: true,
      store: false,
      system: false,
    };
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem(GROUPS_STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed && typeof parsed === 'object') return { ...defaults, ...parsed };
        }
      } catch {}
    }
    return defaults;
  });

  const toggleGroup = (groupId: string) => {
    setOpenGroups((prev) => {
      const next = { ...prev, [groupId]: !prev[groupId] };
      try {
        localStorage.setItem(GROUPS_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  useEffect(() => {
    if (!isOpen) {
      setDrawerFilter('');
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isCollapsed) setHoveredTooltip(null);
  }, [isCollapsed]);

  // Real operational count badges ONLY (no noisy decorative labels)
  const overdueCount = useMemo(
    () => emiAccounts.filter((e) => (e.installments || []).some((i) => i.status === 'OVERDUE')).length,
    [emiAccounts]
  );
  const lowStockCount = useMemo(
    () => products.filter((p) => Number(p.currentStock || 0) <= Number(p.minStock || 5)).length,
    [products]
  );
  const pendingServicesCount = useMemo(
    () => services.filter((s) => s.status === 'Pending' || s.status === 'In Progress').length,
    [services]
  );
  const pendingWarrantyCount = useMemo(
    () => (warrantyClaims || []).filter((w) => w.status === 'PENDING' || w.status === 'IN_INSPECTION').length,
    [warrantyClaims]
  );

  const { isBangla, formatNumber } = useLanguage();

  // Reorganized 5-Section Enterprise Hierarchy — preserves ALL existing modules
  const navGroups: NavGroup[] = useMemo(
    () => [
      {
        id: 'main',
        code: '01',
        label: isBangla ? 'প্রধান ওয়ার্কস্পেস' : 'MAIN WORKSPACE',
        defaultOpen: true,
        items: [
          { id: 'dashboard', label: isBangla ? 'ড্যাশবোর্ড' : 'Dashboard', icon: LayoutDashboard },
          { id: 'pos', label: isBangla ? 'পিওএস / বিলিং' : 'POS / Billing', icon: ShoppingCart },
          { id: 'sales', label: isBangla ? 'বিক্রয় ও ইনভয়েস' : 'Sales & Invoices', icon: ReceiptText },
          { id: 'products', label: isBangla ? 'পণ্য ক্যাটালগ' : 'Product Catalog', icon: PackageSearch },
          { id: 'purchases', label: isBangla ? 'ক্রয় ও স্টক ইন' : 'Purchase Inflow', icon: Truck },
          {
            id: 'inventory',
            label: isBangla ? 'ইনভেন্টরি ও সিরিয়াল' : 'Inventory & Serials',
            icon: Boxes,
            badge: lowStockCount > 0 ? formatNumber(lowStockCount) : undefined,
            badgeTone: 'warning',
          },
          {
            id: 'quotations',
            label: isBangla ? 'সেলস কোটেশন' : 'Sales Quotations',
            icon: FileText,
            badge: quotations.length > 0 ? formatNumber(quotations.length) : undefined,
            badgeTone: 'info',
          },
          { id: 'returns', label: isBangla ? 'রিটার্ন ও আরএমএ' : 'Returns & RMA', icon: RotateCcw },
          {
            id: 'emi',
            label: isBangla ? 'ল্যাপটপ ইএমআই সিস্টেম' : 'Laptop EMI System',
            icon: CalendarClock,
            badge: overdueCount > 0 ? formatNumber(overdueCount) : undefined,
            badgeTone: 'danger',
          },
        ],
      },
      {
        id: 'finance',
        code: '02',
        label: isBangla ? 'অর্থ ও হিসাবরক্ষণ' : 'FINANCE & ACCOUNTS',
        defaultOpen: true,
        items: [
          { id: 'cash_management', label: isBangla ? 'ক্যাশ ও লিকুইডিটি' : 'Cash & Liquidity', icon: Landmark },
          { id: 'accounting', label: isBangla ? 'অ্যাকাউন্টিং ও লাভ-ক্ষতি' : 'Accounting & P&L', icon: PieChart },
          { id: 'ledgers', label: isBangla ? 'গ্রাহক ও সাপ্লায়ার লেজার' : 'Customer & Supplier Ledgers', icon: BookOpen },
          { id: 'expenses', label: isBangla ? 'খরচ ব্যবস্থাপনা' : 'Expense Manager', icon: Wallet },
          { id: 'reports', label: isBangla ? 'রিপোর্ট ও অ্যানালিটিক্স' : 'Reports & Analytics', icon: BarChart3 },
        ],
      },
      {
        id: 'people',
        code: '03',
        label: isBangla ? 'গ্রাহক ও সার্ভিস' : 'PEOPLE & SERVICES',
        defaultOpen: true,
        items: [
          { id: 'customers', label: isBangla ? 'গ্রাহক সিআরএম' : 'Customer CRM', icon: Users },
          { id: 'suppliers', label: isBangla ? 'সাপ্লায়ার্স' : 'Suppliers', icon: Truck },
          {
            id: 'service',
            label: isBangla ? 'সার্ভিস ও মেরামত' : 'Service & Repair',
            icon: Wrench,
            badge: pendingServicesCount > 0 ? formatNumber(pendingServicesCount) : undefined,
            badgeTone: 'info',
          },
          {
            id: 'warranty',
            label: isBangla ? 'ওয়ারেন্টি ও ক্লেইম' : 'Warranty & Claims',
            icon: ShieldCheck,
            badge: pendingWarrantyCount > 0 ? formatNumber(pendingWarrantyCount) : undefined,
            badgeTone: 'warning',
          },
          { id: 'employees', label: isBangla ? 'কর্মচারী ও টেকনিশিয়ান' : 'Employees & Technicians', icon: UserCheck },
        ],
      },
      {
        id: 'marketing',
        code: '04',
        label: isBangla ? 'মার্কেটিং ও প্রমোশন' : 'MARKETING',
        defaultOpen: true,
        items: [
          { id: 'popup_banners', label: isBangla ? 'পপআপ ব্যানার ম্যানেজমেন্ট' : 'Popup Banner Management', icon: Megaphone, badge: 'NEW', badgeTone: 'info' },
        ],
      },
      {
        id: 'store',
        code: '05',
        label: isBangla ? 'অনলাইন স্টোর ও কনটেন্ট' : 'ONLINE STORE & CONTENT',
        defaultOpen: false,
        items: [
          { id: 'website_orders', label: isBangla ? 'অনলাইন স্টোর অর্ডার' : 'Online Store Orders', icon: ShoppingBag },
          { id: 'product_reviews', label: isBangla ? 'পণ্য রিভিউ' : 'Product Reviews', icon: Star },
          { id: 'website_management', label: isBangla ? 'ওয়েবসাইট ম্যানেজমেন্ট হাব' : 'Website Management Hub', icon: Globe },
          { id: 'banners', label: isBangla ? 'স্টোর ব্যানার ও হিরো' : 'Store Banners & Hero', icon: Sparkles },
          { id: 'gallery_updates', label: isBangla ? 'গ্যালারি ও আপডেট' : 'Gallery & Updates', icon: Camera },
          { id: 'guides_cms', label: isBangla ? 'গাইড ও কনটেন্ট সিএমএস' : 'Guides & Content CMS', icon: BookOpen },
          { id: 'seo_management', label: isBangla ? 'এসইও ম্যানেজমেন্ট' : 'SEO Management', icon: Globe },
        ],
      },
      {
        id: 'system',
        code: '06',
        label: isBangla ? 'সিস্টেম ও অ্যাডমিনিস্ট্রেশন' : 'SYSTEM & ADMINISTRATION',
        defaultOpen: false,
        items: [
          { id: 'branches', label: isBangla ? 'শাখা ও ট্রান্সফার' : 'Branches & Transfers', icon: GitFork },
          { id: 'roles', label: isBangla ? 'রোল ও আরবিএসি' : 'Roles & RBAC', icon: Lock },
          { id: 'control_center', label: isBangla ? 'সিস্টেম কন্ট্রোল সেন্টার' : 'System Control Center', icon: Sliders },
          ...(currentUser?.role === 'SUPER_ADMIN'
            ? [{ id: 'selective_deletion', label: isBangla ? 'নির্বাচিত ডেটা মুছুন' : 'Selective Deletion', icon: Trash2 }]
            : []),
          { id: 'audit', label: isBangla ? 'অডিট লগ' : 'Audit Logs', icon: ScrollText },
          { id: 'legal_templates', label: isBangla ? 'লিগ্যাল ও চুক্তি শর্তাবলী' : 'Legal & Contract Terms', icon: Scale },
          { id: 'settings', label: isBangla ? 'সিস্টেম সেটিংস' : 'System Settings', icon: Settings },
        ],
      },
    ],
    [isBangla, formatNumber, lowStockCount, quotations.length, overdueCount, pendingServicesCount, pendingWarrantyCount, currentUser?.role]
  );

  // Automatically expand the section containing the active module
  useEffect(() => {
    const ownerGroup = navGroups.find((g) => g.items.some((i) => i.id === activeModule));
    if (ownerGroup) {
      setOpenGroups((prev) => (prev[ownerGroup.id] ? prev : { ...prev, [ownerGroup.id]: true }));
    }
  }, [activeModule, navGroups]);

  const filterTerm = drawerFilter.trim().toLowerCase();

  const visibleGroups = useMemo(() => {
    return navGroups
      .map((group) => ({
        ...group,
        items: group.items.filter((item) => {
          if (item.id === 'selective_deletion' && currentUser?.role !== 'SUPER_ADMIN') return false;
          if (item.id === 'popup_banners') {
            return currentUser?.role === 'SUPER_ADMIN' || currentUser?.role === 'ADMIN' || hasPermission('banners') || hasPermission('website_management');
          }
          if (!hasPermission(item.id)) return false;
          if (!filterTerm) return true;
          return (
            item.label.toLowerCase().includes(filterTerm) ||
            item.id.toLowerCase().includes(filterTerm) ||
            group.label.toLowerCase().includes(filterTerm)
          );
        }),
      }))
      .filter((group) => group.items.length > 0);
  }, [navGroups, hasPermission, filterTerm, currentUser?.role]);

  const getBadgeStyle = (tone: NavItem['badgeTone'], isActive: boolean): React.CSSProperties => {
    if (isActive) {
      return { background: 'rgba(255,255,255,0.22)', color: '#ffffff' };
    }
    if (tone === 'danger') {
      return { background: 'rgba(239,68,68,0.12)', color: '#dc2626' };
    }
    if (tone === 'warning') {
      return { background: 'rgba(245,158,11,0.14)', color: '#d97706' };
    }
    return { background: 'rgba(0,140,255,0.12)', color: '#008CFF' };
  };

  return (
    <>
      {/* Mobile Drawer Backdrop */}
      {isOpen && (
        <div
          className="modal-overlay no-print"
          onClick={onClose}
          style={{ zIndex: 9990, display: 'block', background: 'rgba(0, 20, 46, 0.52)' }}
        />
      )}

      <aside
        aria-label="ERP Sidebar Navigation"
        className={`sidebar no-print ${isOpen ? 'sidebar-open' : ''} ${isCollapsed ? 'sidebar-collapsed' : ''}`}
        style={{
          width: isCollapsed ? 'var(--sidebar-collapsed-width)' : 'var(--sidebar-width)',
          background: 'var(--glass-sidebar)',
          backdropFilter: 'var(--glass-blur-nav)',
          WebkitBackdropFilter: 'var(--glass-blur-nav)',
          borderRight: '1px solid var(--glass-border-outer)',
          boxShadow: '2px 0 24px rgba(0, 43, 91, 0.04)',
          display: 'flex',
          flexDirection: 'column',
          height: '100vh',
          position: 'sticky',
          top: 0,
          zIndex: 95,
          flexShrink: 0,
          transition: 'width 180ms cubic-bezier(0.4, 0, 0.2, 1)',
        }}
      >
        {/* Brand Header (Single source of brand identity on desktop; drawer close button on mobile) */}
        <div
          style={{
            height: 'var(--header-height)',
            padding: isCollapsed ? '0 0.5rem' : '0 0.9rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: isCollapsed ? 'center' : 'space-between',
            borderBottom: '1px solid var(--border-color)',
            flexShrink: 0,
          }}
        >
          {isCollapsed ? (
            <button
              type="button"
              onClick={() => setActiveModule('dashboard')}
              title="NEED ELECTRO ERP"
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '10px',
                background: '#002B5B',
                border: 'none',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                padding: '6px',
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo-icon.png" alt="NEED ELECTRO" style={{ width: '22px', height: '22px', objectFit: 'contain' }} />
            </button>
          ) : (
            <div style={{ cursor: 'pointer', minWidth: 0 }} onClick={() => setActiveModule('dashboard')}>
              <NeedElectroLogo size="sm" showTagline={false} showDots={false} showSisterConcern={false} />
            </div>
          )}

          {/* Close Button for Mobile/Tablet Drawer */}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="sidebar-close-btn"
            style={{
              alignItems: 'center',
              justifyContent: 'center',
              background: 'var(--bg-card-muted)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-secondary)',
              borderRadius: '8px',
              width: '34px',
              height: '34px',
              cursor: 'pointer',
              padding: 0,
              flexShrink: 0,
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Mobile/Tablet Quick Module Filter inside Drawer */}
        {isOpen && (
          <div className="sidebar-mobile-filter" style={{ padding: '0.6rem 0.75rem', borderBottom: '1px solid var(--border-color)' }}>
            <div style={{ position: 'relative' }}>
              <Search
                size={14}
                color="var(--text-muted)"
                style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
              />
              <input
                type="text"
                value={drawerFilter}
                onChange={(e) => setDrawerFilter(e.target.value)}
                placeholder={isBangla ? 'মডিউল খুঁজুন...' : 'Find module...'}
                style={{
                  width: '100%',
                  padding: '0.45rem 0.65rem 0.45rem 2rem',
                  fontSize: '0.8rem',
                  borderRadius: '8px',
                  height: '36px',
                }}
              />
            </div>
          </div>
        )}

        {/* Navigation Groups — Strictly RBAC Filtered */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            overflowX: 'hidden',
            padding: isCollapsed ? '0.65rem 0.45rem' : '0.65rem 0.6rem',
          }}
          onScroll={() => setHoveredTooltip(null)}
        >
          {visibleGroups.map((group) => {
            const isExpanded = isCollapsed || filterTerm.length > 0 || (openGroups[group.id] ?? group.defaultOpen);
            return (
              <div key={group.id} style={{ marginBottom: isCollapsed ? '0.5rem' : '0.65rem' }}>
                {!isCollapsed ? (
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.id)}
                    aria-expanded={isExpanded}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: 'transparent',
                      border: 'none',
                      cursor: 'pointer',
                      fontSize: '0.65rem',
                      fontWeight: 800,
                      textTransform: 'uppercase',
                      letterSpacing: '0.06em',
                      color: 'var(--text-muted)',
                      padding: '0.35rem 0.55rem',
                      borderRadius: '6px',
                      marginBottom: isExpanded ? '0.2rem' : 0,
                      minHeight: '28px',
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', minWidth: 0, overflow: 'hidden' }}>
                      <span style={{ color: '#008CFF', fontWeight: 900 }}>{group.code}.</span>
                      <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {group.label}
                      </span>
                    </span>
                    {isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                  </button>
                ) : (
                  <div style={{ height: '1px', background: 'var(--border-subtle)', margin: '0.35rem 0.4rem' }} />
                )}

                {isExpanded && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const isActive = activeModule === item.id;
                      const hasBadge = item.badge !== undefined;

                      return (
                        <button
                          key={item.id}
                          type="button"
                          title={isCollapsed ? item.label : undefined}
                          aria-label={item.label}
                          aria-current={isActive ? 'page' : undefined}
                          onMouseEnter={(e) => {
                            if (!isCollapsed) return;
                            const rect = e.currentTarget.getBoundingClientRect();
                            setHoveredTooltip({ label: item.label, top: rect.top + rect.height / 2 });
                          }}
                          onMouseLeave={() => {
                            if (isCollapsed) setHoveredTooltip(null);
                          }}
                          onClick={() => {
                            setActiveModule(item.id);
                            onClose();
                          }}
                          className={`ne-sidebar-item ${isActive ? 'is-active' : ''}`}
                          style={{
                            position: 'relative',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: isCollapsed ? 'center' : 'space-between',
                            padding: isCollapsed ? '0' : '0.48rem 0.6rem',
                            width: isCollapsed ? '42px' : '100%',
                            height: isCollapsed ? '38px' : 'auto',
                            minHeight: '36px',
                            margin: isCollapsed ? '0 auto' : 0,
                            borderRadius: '9px',
                            background: isActive ? 'linear-gradient(135deg, #008CFF 0%, #0072D6 100%)' : 'transparent',
                            border: '1px solid',
                            borderColor: isActive ? 'rgba(255,255,255,0.22)' : 'transparent',
                            boxShadow: isActive ? '0 4px 14px rgba(0, 140, 255, 0.26)' : 'none',
                            color: isActive ? '#ffffff' : 'var(--text-secondary)',
                            fontWeight: isActive ? 700 : 500,
                            fontSize: '0.8rem',
                            cursor: 'pointer',
                            transition: 'background 140ms ease, color 140ms ease',
                            textAlign: 'left',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0 }}>
                            <Icon
                              size={16}
                              color={isActive ? '#ffffff' : 'var(--text-muted)'}
                              style={{ flexShrink: 0 }}
                            />
                            {!isCollapsed && (
                              <span
                                style={{
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                              >
                                {item.label}
                              </span>
                            )}
                          </div>

                          {!isCollapsed && hasBadge && (
                            <span
                              style={{
                                ...getBadgeStyle(item.badgeTone, isActive),
                                borderRadius: '999px',
                                padding: '1px 6px',
                                fontSize: '0.65rem',
                                fontWeight: 800,
                                flexShrink: 0,
                                marginLeft: '0.35rem',
                              }}
                            >
                              {item.badge}
                            </span>
                          )}

                          {isCollapsed && hasBadge && (
                            <span
                              style={{
                                position: 'absolute',
                                top: '5px',
                                right: '6px',
                                width: '7px',
                                height: '7px',
                                borderRadius: '50%',
                                background: item.badgeTone === 'danger' ? '#ef4444' : '#f59e0b',
                                border: '1.5px solid var(--bg-sidebar)',
                              }}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}

          {visibleGroups.length === 0 && (
            <div style={{ padding: '1.5rem 0.75rem', textAlign: 'center', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              No authorized modules match &ldquo;{drawerFilter}&rdquo;.
            </div>
          )}
        </div>

        {/* Desktop Collapse Toggle + Staff Profile Footer */}
        <div
          style={{
            borderTop: '1px solid var(--border-color)',
            background: 'var(--glass-surface-subtle)',
            flexShrink: 0,
            paddingBottom: 'env(safe-area-inset-bottom, 0px)',
          }}
        >
          {onToggleCollapse && (
            <div className="sidebar-collapse-footer" style={{ padding: '0.4rem 0.6rem', borderBottom: '1px solid var(--border-subtle)' }}>
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-expanded={!isCollapsed}
                title={isCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: isCollapsed ? 'center' : 'space-between',
                  gap: '0.5rem',
                  padding: '0.4rem 0.5rem',
                  borderRadius: '8px',
                  background: 'var(--bg-card-muted)',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-secondary)',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  minHeight: '32px',
                }}
              >
                {!isCollapsed && <span>{isBangla ? 'মেনু ছোট করুন' : 'Collapse Sidebar'}</span>}
                {isCollapsed ? <PanelLeftOpen size={15} color="#008CFF" /> : <PanelLeftClose size={15} color="#008CFF" />}
              </button>
            </div>
          )}

          {currentUser && (
            <div
              style={{
                padding: isCollapsed ? '0.55rem 0.4rem' : '0.55rem 0.65rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: isCollapsed ? 'center' : 'space-between',
                gap: '0.45rem',
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setShowProfileModal(true);
                  onClose();
                }}
                title={`${currentUser.name} (${currentUser.role}) — My Profile`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.55rem',
                  background: 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                  textAlign: 'left',
                  minWidth: 0,
                  flex: isCollapsed ? 'none' : 1,
                  padding: '0.15rem',
                }}
              >
                <div
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '8px',
                    background: '#002B5B',
                    color: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 800,
                    fontSize: '0.8rem',
                    flexShrink: 0,
                  }}
                >
                  {(currentUser.name || 'U').charAt(0).toUpperCase()}
                </div>
                {!isCollapsed && (
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        color: 'var(--text-primary)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {currentUser.name}
                    </div>
                    <div
                      style={{
                        fontSize: '0.66rem',
                        color: 'var(--text-muted)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {currentUser.role} · {selectedBranch?.code || selectedBranch?.name || 'HQ'}
                    </div>
                  </div>
                )}
              </button>

              {!isCollapsed && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    logout();
                  }}
                  title="Sign Out"
                  aria-label="Sign Out"
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '8px',
                    border: '1px solid var(--border-color)',
                    background: 'transparent',
                    color: 'var(--text-muted)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  <LogOut size={14} />
                </button>
              )}
            </div>
          )}
        </div>
      </aside>

      {/* Unclipped Floating Tooltip for Collapsed Desktop Sidebar */}
      {isCollapsed && hoveredTooltip && (
        <div
          role="tooltip"
          className="sidebar-floating-tooltip no-print"
          style={{
            position: 'fixed',
            left: 'calc(var(--sidebar-collapsed-width) + 8px)',
            top: `${hoveredTooltip.top}px`,
            transform: 'translateY(-50%)',
            background: '#002B5B',
            color: '#ffffff',
            fontSize: '0.74rem',
            fontWeight: 700,
            padding: '0.32rem 0.65rem',
            borderRadius: '7px',
            boxShadow: '0 6px 18px rgba(0, 43, 91, 0.28)',
            pointerEvents: 'none',
            whiteSpace: 'nowrap',
            zIndex: 9999,
          }}
        >
          {hoveredTooltip.label}
        </div>
      )}

      {showProfileModal && <UserProfileModal onClose={() => setShowProfileModal(false)} />}
      {isPasswordModalOpen && <ChangePasswordModal onClose={() => setIsPasswordModalOpen(false)} />}
    </>
  );
};
