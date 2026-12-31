import React, { useState } from 'react';
import { useERP } from '../services/erpStore';
import {
  Search, Sun, Moon, Bell, Building, ShoppingCart,
  AlertTriangle, Clock, Wrench, ChevronDown, Lock,
  LogOut, KeyRound, Globe, Menu, PanelLeftClose,
  PanelLeftOpen, ShieldCheck, User
} from 'lucide-react';
import { NeedElectroLogo } from './NeedElectroLogo';
import { ChangePasswordModal } from './auth/ChangePasswordModal';
import { UserProfileModal } from './UserProfileModal';

interface HeaderProps {
  onOpenSearch: () => void;
  onNavigateToModule: (moduleName: string, targetId?: string) => void;
  toggleSidebar: () => void;
  isSidebarCollapsed?: boolean;
  onToggleSidebarCollapse?: () => void;
  onViewLanding?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  onOpenSearch,
  onNavigateToModule,
  toggleSidebar,
  isSidebarCollapsed = false,
  onToggleSidebarCollapse,
  onViewLanding,
}) => {
  const {
    settings,
    updateSettings,
    branches,
    selectedBranch,
    setSelectedBranchId,
    currentUser,
    emiAccounts,
    products,
    services,
    warrantyClaims,
    lockSession,
    logout,
    hasPermission,
  } = useERP();

  const [showNotifications, setShowNotifications] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);

  // Live operational alerts strictly scoped by user permissions
  const overdueEmi = hasPermission('emi')
    ? emiAccounts.filter((e) => (e.installments || []).some((i) => i.status === 'OVERDUE'))
    : [];
  const dueTodayEmi = hasPermission('emi')
    ? emiAccounts.filter((e) => (e.installments || []).some((i) => i.status === 'DUE_TODAY'))
    : [];
  const lowStockProds = hasPermission('inventory')
    ? products.filter((p) => Number(p.currentStock || 0) <= Number(p.minStock || 5))
    : [];
  const pendingJobs = hasPermission('service')
    ? services.filter((s) => s.status === 'Pending')
    : [];
  const pendingWarranties = hasPermission('warranty')
    ? (warrantyClaims || []).filter((w) => w.status === 'PENDING' || w.status === 'IN_INSPECTION')
    : [];

  const totalNotifications =
    overdueEmi.length + dueTodayEmi.length + lowStockProds.length + pendingJobs.length + pendingWarranties.length;

  const toggleTheme = () => {
    updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' });
  };

  return (
    <header
      className="header no-print"
      style={{
        height: 'var(--header-height)',
        background: 'var(--glass-header)',
        backdropFilter: 'var(--glass-blur-nav)',
        WebkitBackdropFilter: 'var(--glass-blur-nav)',
        borderBottom: '1px solid var(--glass-border-outer)',
        boxShadow: '0 4px 20px rgba(0, 43, 91, 0.04)',
        padding: '0 1rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '0.75rem',
        position: 'sticky',
        top: 0,
        zIndex: 50,
        overflow: 'visible',
      }}
    >
      {/* Click-outside backdrop for popovers */}
      {(showNotifications || showUserMenu) && (
        <div
          onClick={() => {
            setShowNotifications(false);
            setShowUserMenu(false);
          }}
          style={{ position: 'fixed', inset: 0, zIndex: 9998, background: 'transparent' }}
        />
      )}

      {/* Left: Mobile Drawer Trigger + Mobile Logo / Desktop Sidebar Collapse Control */}
      <div className="header-brand-wrap" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
        <button
          type="button"
          className="btn btn-ghost btn-sm mobile-hamburger-btn"
          onClick={toggleSidebar}
          aria-label="Open Navigation Menu"
          style={{
            display: 'none',
            alignItems: 'center',
            justifyContent: 'center',
            minWidth: '38px',
            minHeight: '38px',
            padding: '0.4rem',
            borderRadius: '8px',
          }}
          title="Open Navigation Menu"
        >
          <Menu size={19} />
        </button>

        {/* Mobile/Tablet Logo (hidden on desktop where sidebar already displays brand logo) */}
        <div className="header-mobile-logo" style={{ cursor: 'pointer' }} onClick={() => onNavigateToModule('dashboard')}>
          <NeedElectroLogo size="sm" showTagline={false} showSisterConcern={false} />
        </div>

        {/* Desktop Sidebar Collapse Toggle */}
        {onToggleSidebarCollapse && (
          <button
            type="button"
            className="btn btn-ghost btn-sm desktop-collapse-btn"
            onClick={onToggleSidebarCollapse}
            aria-label={isSidebarCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
            aria-expanded={!isSidebarCollapsed}
            title={isSidebarCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
            style={{
              width: '34px',
              height: '34px',
              padding: 0,
              borderRadius: '8px',
              border: '1px solid var(--border-color)',
              background: 'var(--bg-card)',
              color: 'var(--text-secondary)',
            }}
          >
            {isSidebarCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>
        )}
      </div>

      {/* Center: Clean Global Search Bar */}
      <div
        className="header-center-actions"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
          flex: 1,
          minWidth: 0,
          maxWidth: '420px',
        }}
      >
        <button
          type="button"
          onClick={onOpenSearch}
          className="header-search-bar"
          aria-label="Global ERP Search (Ctrl+K)"
          style={{
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            background: 'var(--bg-input)',
            border: '1px solid var(--border-color)',
            borderRadius: '9px',
            padding: '0.4rem 0.7rem',
            height: '36px',
            cursor: 'pointer',
            color: 'var(--text-muted)',
            fontSize: '0.8rem',
            textAlign: 'left',
            transition: 'border-color 140ms ease, background 140ms ease',
          }}
          title="Search products, customers, invoices, suppliers, modules (Ctrl+K)"
        >
          <Search size={15} style={{ flexShrink: 0, color: 'var(--text-muted)' }} />
          <span
            className="quick-search-text"
            style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
          >
            Search products, customers, invoices, modules...
          </span>
          <kbd
            className="quick-search-kbd"
            style={{
              fontSize: '0.65rem',
              fontWeight: 700,
              background: 'var(--bg-card)',
              border: '1px solid var(--border-color)',
              padding: '1px 5px',
              borderRadius: '4px',
              color: 'var(--text-muted)',
              flexShrink: 0,
            }}
          >
            Ctrl+K
          </kbd>
        </button>
      </div>

      {/* Right: Branch Selector, Quick POS, Theme Toggle, Notifications, User Profile */}
      <div
        className="header-right-utilities"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.45rem',
          flexShrink: 0,
          marginLeft: 'auto',
        }}
      >
        {/* Branch Selector */}
        <div
          className="header-branch-pill"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.35rem',
            background: 'var(--bg-card)',
            padding: '0 0.55rem',
            height: '34px',
            borderRadius: '8px',
            border: '1px solid var(--border-color)',
            flexShrink: 0,
            maxWidth: '190px',
          }}
          title={`Active Branch: ${selectedBranch.name}`}
        >
          <Building size={14} color="#008CFF" style={{ flexShrink: 0 }} />
          <select
            aria-label="Select Branch"
            value={selectedBranch.id}
            onChange={(e) => setSelectedBranchId(e.target.value)}
            className="header-branch-select"
            style={{
              background: 'transparent',
              border: 'none',
              outline: 'none',
              color: 'var(--text-primary)',
              fontSize: '0.78rem',
              fontWeight: 600,
              cursor: 'pointer',
              padding: '0',
              height: '30px',
              maxWidth: '145px',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
            }}
          >
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} ({b.code})
              </option>
            ))}
          </select>
        </div>

        {/* Quick POS Terminal Access */}
        {hasPermission('pos') && (
          <button
            type="button"
            className="header-pos-btn"
            onClick={() => onNavigateToModule('pos')}
            title="Open POS / Billing"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              height: '34px',
              padding: '0 0.75rem',
              borderRadius: '8px',
              background: '#008CFF',
              color: '#ffffff',
              border: 'none',
              fontSize: '0.78rem',
              fontWeight: 700,
              cursor: 'pointer',
              flexShrink: 0,
              boxShadow: '0 1px 4px rgba(0, 140, 255, 0.25)',
            }}
          >
            <ShoppingCart size={14} style={{ flexShrink: 0 }} />
            <span className="pos-btn-text">POS</span>
          </button>
        )}

        {/* Theme Toggle (Light / Dark) */}
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={toggleTheme}
          style={{
            width: '34px',
            height: '34px',
            padding: 0,
            borderRadius: '8px',
            border: '1px solid var(--border-color)',
            background: 'var(--bg-card)',
          }}
          title={`Switch to ${settings.theme === 'dark' ? 'Light' : 'Dark'} mode`}
          aria-label="Toggle color theme"
        >
          {settings.theme === 'dark' ? <Sun size={16} color="#f59e0b" /> : <Moon size={16} color="#002B5B" />}
        </button>

        {/* Notifications Bell */}
        <div style={{ position: 'relative' }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              setShowNotifications(!showNotifications);
              setShowUserMenu(false);
            }}
            aria-label="Notifications"
            title={totalNotifications > 0 ? `${totalNotifications} active alerts` : 'Notifications'}
            style={{
              width: '34px',
              height: '34px',
              padding: 0,
              position: 'relative',
              borderRadius: '8px',
              border: '1px solid var(--border-color)',
              background: 'var(--bg-card)',
            }}
          >
            <Bell size={16} />
            {totalNotifications > 0 && (
              <span
                style={{
                  position: 'absolute',
                  top: '-4px',
                  right: '-4px',
                  minWidth: '17px',
                  height: '17px',
                  padding: '0 4px',
                  borderRadius: '999px',
                  background: '#ef4444',
                  color: '#ffffff',
                  fontSize: '0.62rem',
                  fontWeight: 800,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  border: '2px solid var(--bg-card)',
                }}
              >
                {totalNotifications > 99 ? '99+' : totalNotifications}
              </span>
            )}
          </button>

          {showNotifications && (
            <div
              className="erp-card glass-popover"
              style={{
                position: 'fixed',
                top: 'calc(var(--header-height, 54px) + 6px)',
                right: '12px',
                width: '340px',
                maxWidth: 'calc(100vw - 24px)',
                zIndex: 9999,
                padding: 0,
                borderRadius: '14px',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  padding: '0.75rem 1rem',
                  borderBottom: '1px solid var(--border-color)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <span style={{ fontWeight: 800, fontSize: '0.82rem', color: 'var(--text-primary)' }}>
                  Operational Alerts
                </span>
                <span className="badge badge-neutral" style={{ fontSize: '0.68rem' }}>
                  {totalNotifications} active
                </span>
              </div>

              <div style={{ maxHeight: '320px', overflowY: 'auto' }}>
                {overdueEmi.map((e) => (
                  <div
                    key={e.id}
                    onClick={() => {
                      onNavigateToModule('emi', e.id);
                      setShowNotifications(false);
                    }}
                    style={{
                      padding: '0.7rem 1rem',
                      borderBottom: '1px solid var(--border-subtle)',
                      cursor: 'pointer',
                      display: 'flex',
                      gap: '0.6rem',
                      alignItems: 'flex-start',
                    }}
                  >
                    <AlertTriangle size={15} color="#ef4444" style={{ marginTop: '2px', flexShrink: 0 }} />
                    <div style={{ fontSize: '0.78rem', minWidth: 0 }}>
                      <div style={{ fontWeight: 700, color: '#dc2626' }}>Overdue EMI</div>
                      <div style={{ color: 'var(--text-secondary)' }}>
                        {e.customerName} ({e.emiNumber})
                      </div>
                    </div>
                  </div>
                ))}

                {dueTodayEmi.map((e) => (
                  <div
                    key={e.id}
                    onClick={() => {
                      onNavigateToModule('emi', e.id);
                      setShowNotifications(false);
                    }}
                    style={{
                      padding: '0.7rem 1rem',
                      borderBottom: '1px solid var(--border-subtle)',
                      cursor: 'pointer',
                      display: 'flex',
                      gap: '0.6rem',
                      alignItems: 'flex-start',
                    }}
                  >
                    <Clock size={15} color="#d97706" style={{ marginTop: '2px', flexShrink: 0 }} />
                    <div style={{ fontSize: '0.78rem', minWidth: 0 }}>
                      <div style={{ fontWeight: 700, color: '#d97706' }}>EMI Due Today</div>
                      <div style={{ color: 'var(--text-secondary)' }}>
                        {e.customerName} ({e.emiNumber})
                      </div>
                    </div>
                  </div>
                ))}

                {lowStockProds.slice(0, 6).map((p) => (
                  <div
                    key={p.id}
                    onClick={() => {
                      onNavigateToModule('inventory', p.id);
                      setShowNotifications(false);
                    }}
                    style={{
                      padding: '0.7rem 1rem',
                      borderBottom: '1px solid var(--border-subtle)',
                      cursor: 'pointer',
                      display: 'flex',
                      gap: '0.6rem',
                      alignItems: 'flex-start',
                    }}
                  >
                    <AlertTriangle size={15} color="#d97706" style={{ marginTop: '2px', flexShrink: 0 }} />
                    <div style={{ fontSize: '0.78rem', minWidth: 0 }}>
                      <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                        {p.currentStock <= 0 ? 'Out of Stock' : 'Low Stock'}
                      </div>
                      <div style={{ color: 'var(--text-secondary)' }}>
                        {p.name} — {p.currentStock} left (min {p.minStock})
                      </div>
                    </div>
                  </div>
                ))}

                {pendingJobs.slice(0, 5).map((s) => (
                  <div
                    key={s.id}
                    onClick={() => {
                      onNavigateToModule('service', s.id);
                      setShowNotifications(false);
                    }}
                    style={{
                      padding: '0.7rem 1rem',
                      borderBottom: '1px solid var(--border-subtle)',
                      cursor: 'pointer',
                      display: 'flex',
                      gap: '0.6rem',
                      alignItems: 'flex-start',
                    }}
                  >
                    <Wrench size={15} color="#008CFF" style={{ marginTop: '2px', flexShrink: 0 }} />
                    <div style={{ fontSize: '0.78rem', minWidth: 0 }}>
                      <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>Pending Service</div>
                      <div style={{ color: 'var(--text-secondary)' }}>
                        {s.jobCardNumber} · {s.customerName}
                      </div>
                    </div>
                  </div>
                ))}

                {pendingWarranties.slice(0, 4).map((w) => (
                  <div
                    key={w.id}
                    onClick={() => {
                      onNavigateToModule('warranty', w.id);
                      setShowNotifications(false);
                    }}
                    style={{
                      padding: '0.7rem 1rem',
                      borderBottom: '1px solid var(--border-subtle)',
                      cursor: 'pointer',
                      display: 'flex',
                      gap: '0.6rem',
                      alignItems: 'flex-start',
                    }}
                  >
                    <ShieldCheck size={15} color="#008CFF" style={{ marginTop: '2px', flexShrink: 0 }} />
                    <div style={{ fontSize: '0.78rem', minWidth: 0 }}>
                      <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>Pending Warranty Claim</div>
                      <div style={{ color: 'var(--text-secondary)' }}>
                        {w.claimNumber} · {w.productName}
                      </div>
                    </div>
                  </div>
                ))}

                {totalNotifications === 0 && (
                  <div style={{ padding: '1.75rem 1rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                    All clear — no pending operational alerts.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* User Profile Dropdown */}
        <div style={{ position: 'relative' }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              setShowUserMenu(!showUserMenu);
              setShowNotifications(false);
            }}
            aria-label="User Profile Menu"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0 0.45rem',
              height: '34px',
              borderRadius: '8px',
              border: '1px solid var(--border-color)',
              background: 'var(--bg-card)',
            }}
          >
            <div
              style={{
                width: '24px',
                height: '24px',
                borderRadius: '6px',
                background: '#002B5B',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 800,
                fontSize: '0.72rem',
              }}
            >
              {currentUser?.name?.charAt(0)?.toUpperCase() || 'A'}
            </div>
            <div className="user-text-lg" style={{ textAlign: 'left', lineHeight: 1.15 }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                {currentUser?.name?.split(' ')?.[0] || 'Admin'}
              </div>
              <div style={{ fontSize: '0.62rem', color: '#008CFF', fontWeight: 700 }}>
                {currentUser?.role || 'STAFF'}
              </div>
            </div>
            <ChevronDown size={13} color="var(--text-muted)" />
          </button>

          {showUserMenu && (
            <div
              className="erp-card glass-popover"
              style={{
                position: 'fixed',
                top: 'calc(var(--header-height, 54px) + 6px)',
                right: '12px',
                width: '260px',
                maxWidth: 'calc(100vw - 24px)',
                zIndex: 9999,
                padding: '0.65rem',
                borderRadius: '14px',
              }}
            >
              <div style={{ padding: '0.25rem 0.4rem 0.65rem', borderBottom: '1px solid var(--border-color)', marginBottom: '0.45rem' }}>
                <div style={{ fontWeight: 800, fontSize: '0.84rem', color: 'var(--text-primary)' }}>
                  {currentUser?.name || 'Administrator'}
                </div>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                  {currentUser?.email || 'admin@needelectro.com'}
                </div>
                <div style={{ display: 'flex', gap: '6px', alignItems: 'center', marginTop: '6px' }}>
                  <span className="badge badge-info" style={{ fontSize: '0.65rem' }}>
                    {currentUser?.role || 'STAFF'}
                  </span>
                  <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>{selectedBranch?.name}</span>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <button
                  type="button"
                  onClick={() => {
                    setShowUserMenu(false);
                    setShowProfileModal(true);
                  }}
                  className="ne-dropdown-item"
                >
                  <User size={14} color="#008CFF" />
                  <span>My Profile &amp; Account</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowUserMenu(false);
                    lockSession();
                  }}
                  className="ne-dropdown-item"
                >
                  <Lock size={14} color="#d97706" />
                  <span>Lock Terminal Screen</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowUserMenu(false);
                    setIsPasswordModalOpen(true);
                  }}
                  className="ne-dropdown-item"
                >
                  <KeyRound size={14} color="#10b981" />
                  <span>Change Password</span>
                </button>

                {onViewLanding && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowUserMenu(false);
                      onViewLanding();
                    }}
                    className="ne-dropdown-item"
                  >
                    <Globe size={14} color="#008CFF" />
                    <span>View Public Storefront</span>
                  </button>
                )}

                <div style={{ height: '1px', background: 'var(--border-subtle)', margin: '0.3rem 0' }} />

                <button
                  type="button"
                  onClick={() => {
                    setShowUserMenu(false);
                    logout();
                  }}
                  className="ne-dropdown-item is-danger"
                >
                  <LogOut size={14} color="#ef4444" />
                  <span style={{ fontWeight: 700 }}>Sign Out</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {isPasswordModalOpen && <ChangePasswordModal onClose={() => setIsPasswordModalOpen(false)} />}
      {showProfileModal && <UserProfileModal onClose={() => setShowProfileModal(false)} />}
    </header>
  );
};
