import React, { useState, useEffect } from 'react';
import { ERPProvider, useERP } from './services/erpStore';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { ToastContainer } from './components/ToastContainer';
import { A4InvoicePrint } from './components/print/A4InvoicePrint';
import { ThermalReceiptPrint } from './components/print/ThermalReceiptPrint';
import { EMIAgreementPrint } from './components/print/EMIAgreementPrint';
import { BarcodeLabelPrint } from './components/print/BarcodeLabelPrint';
import { InvestmentMemoPrint } from './components/print/InvestmentMemoPrint';
import { A4QuotationPrint } from './components/print/A4QuotationPrint';
import { LoginScreen } from './components/auth/LoginScreen';
import { LockScreenModal } from './components/auth/LockScreenModal';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { ShieldAlert, LayoutDashboard, ShoppingCart, ReceiptText, Wrench, Menu, PackageSearch, Boxes, ShoppingBag, PieChart } from 'lucide-react';

// Modules
import { DashboardModule } from './modules/DashboardModule';
import { POSModule } from './modules/POSModule';
import { SalesModule } from './modules/SalesModule';
import { EMIModule } from './modules/EMIModule';
import { InventoryModule } from './modules/InventoryModule';
import { PurchaseModule } from './modules/PurchaseModule';
import { ProductsModule } from './modules/ProductsModule';
import { CustomerModule } from './modules/CustomerModule';
import { SupplierModule } from './modules/SupplierModule';
import { ServiceModule } from './modules/ServiceModule';
import { WarrantyModule } from './modules/WarrantyModule';
import { AccountingModule } from './modules/AccountingModule';
import { CashManagementModule } from './modules/CashManagementModule';
import { LedgersModule } from './modules/LedgersModule';
import { ExpenseModule } from './modules/ExpenseModule';
import { ReportsModule } from './modules/ReportsModule';
import { EmployeeModule } from './modules/EmployeeModule';
import { BranchModule } from './modules/BranchModule';
import { RolesModule } from './modules/RolesModule';
import { AuditModule } from './modules/AuditModule';
import { SettingsModule } from './modules/SettingsModule';
import { ReturnsModule } from './modules/ReturnsModule';
import { ControlCenterModule } from './modules/ControlCenterModule';
import { WebsiteOrdersManager } from './components/admin/WebsiteOrdersManager';
import { BannersManager } from './components/admin/BannersManager';
import { GuidesCmsManager } from './components/admin/GuidesCmsManager';
import { GalleryUpdatesManager } from './components/admin/GalleryUpdatesManager';
import { WebsiteManagementHub } from './components/admin/WebsiteManagementHub';
import { ImageRecoveryManager } from './components/admin/ImageRecoveryManager';
import { LegalTemplatesModule } from './modules/LegalTemplatesModule';
import { ProductReviewsManager } from './components/admin/ProductReviewsManager';
import { PopupBannerManager } from './components/admin/PopupBannerManager';

import { InitialSetupModal } from './components/auth/InitialSetupModal';
import { LandingPage } from './components/landing/LandingPage';
import { InvestorPortal } from './components/investor/InvestorPortal';
import { parseRoute, navigateTo, navigateToUrl, getSavedActiveRoute, saveActiveRoute } from './services/router';

interface AppProps {
  initialMode?: 'landing' | 'admin';
}

interface MainAppLayoutProps {
  initialMode?: 'landing' | 'admin';
}

const MainAppLayout: React.FC<MainAppLayoutProps> = ({ initialMode }) => {
  const { 
    settings, activeInvoiceToPrint, setActiveInvoiceToPrint,
    activeThermalReceiptToPrint, setActiveThermalReceiptToPrint,
    activeEmiAgreementToPrint, setActiveEmiAgreementToPrint,
    activeBarcodeToPrint, setActiveBarcodeToPrint,
    activeInvestmentMemoToPrint, setActiveInvestmentMemoToPrint,
    activeQuotationToPrint, setActiveQuotationToPrint,
    activeQuotationToEdit, setActiveQuotationToEdit,
    isAuthenticated, isAuthInitializing, isLocked, currentUser, hasPermission, setupStatus
  } = useERP();

  const [activeModule, setActiveModule] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const parsed = parseRoute(window.location.pathname, window.location.search);
      if (parsed.module && parsed.module !== 'dashboard' && !parsed.isLanding) {
        return parsed.module;
      }
      const saved = getSavedActiveRoute();
      if (saved?.module) {
        return saved.module;
      }
      return parsed.module || 'dashboard';
    }
    return 'dashboard';
  });

  const [moduleInitialParam, setModuleInitialParam] = useState<string | undefined>(() => {
    if (typeof window !== 'undefined') {
      const parsed = parseRoute(window.location.pathname, window.location.search);
      if (parsed.param) return parsed.param;
      const saved = getSavedActiveRoute();
      if (saved?.param) return saved.param;
      return undefined;
    }
    return undefined;
  });

  // Controls display of public landing page vs staff portal login
  const [showLanding, setShowLanding] = useState<boolean>(() => {
    if (initialMode === 'admin') return false;
    if (typeof window !== 'undefined') {
      const parsed = parseRoute(window.location.pathname, window.location.search);
      const saved = getSavedActiveRoute();
      if (parsed.isProtected || parsed.isLogin || window.location.pathname.startsWith('/admin') || (saved && saved.module && saved.module !== 'dashboard')) {
        return false;
      }
      const urlParams = new URLSearchParams(window.location.search);
      if (
        urlParams.get('portal') === 'true' || 
        window.location.hash === '#login'
      ) {
        return false;
      }
      return parsed.isLanding;
    }
    return true;
  });

  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      try {
        return localStorage.getItem('ne_erp_sidebar_collapsed_v2') === 'true';
      } catch {}
    }
    return false;
  });

  const handleToggleSidebarCollapse = () => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('ne_erp_sidebar_collapsed_v2', String(next));
      } catch {}
      return next;
    });
  };

  // Sync active module and URL when authenticated so refresh always lands on exact same page
  useEffect(() => {
    if (isAuthenticated && typeof window !== 'undefined' && !showLanding) {
      const parsed = parseRoute(window.location.pathname, window.location.search);
      if (parsed.isLanding || window.location.pathname === '/admin') {
        const saved = getSavedActiveRoute();
        const targetModule = saved?.module || activeModule || 'dashboard';
        const targetParam = saved?.param || moduleInitialParam;
        navigateTo(targetModule, targetParam, true);
      } else {
        saveActiveRoute(activeModule, moduleInitialParam);
      }
    }
  }, [isAuthenticated, showLanding, activeModule, moduleInitialParam]);

  // Handle browser Back / Forward history navigation
  useEffect(() => {
    const handlePopState = () => {
      const parsed = parseRoute(window.location.pathname, window.location.search);
      setActiveModule(parsed.module);
      setModuleInitialParam(parsed.param);
      if (parsed.isProtected || parsed.isLogin || window.location.pathname.startsWith('/admin')) {
        setShowLanding(false);
      } else if (parsed.isLanding) {
        setShowLanding(true);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Redirect authenticated user away from /login or /admin/login back to destination or /dashboard
  useEffect(() => {
    if (isAuthenticated && typeof window !== 'undefined') {
      if (window.location.pathname === '/login' || window.location.pathname === '/admin/login') {
        const urlParams = new URLSearchParams(window.location.search);
        const redirectParam = urlParams.get('redirect');
        if (redirectParam && redirectParam.startsWith('/') && !redirectParam.startsWith('//')) {
          const parsed = parseRoute(redirectParam);
          setActiveModule(parsed.module);
          setModuleInitialParam(parsed.param);
          setShowLanding(false);
          navigateToUrl(redirectParam, true);
        } else {
          setActiveModule('dashboard');
          setShowLanding(false);
          navigateTo('dashboard', undefined, true);
        }
      }
    }
  }, [isAuthenticated]);

  const isPrintModalOpen = Boolean(
    activeInvoiceToPrint ||
    activeThermalReceiptToPrint ||
    activeEmiAgreementToPrint ||
    activeBarcodeToPrint ||
    activeInvestmentMemoToPrint ||
    activeQuotationToPrint
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (isPrintModalOpen) {
      document.body.classList.add('has-active-print-modal');
    } else {
      document.body.classList.remove('has-active-print-modal');
    }
    return () => {
      document.body.classList.remove('has-active-print-modal');
    };
  }, [isPrintModalOpen]);

  // Mark body with erp-active so customer storefront bottom nav never overlaps ERP dock
  useEffect(() => {
    if (!showLanding) {
      document.body.classList.add('erp-active');
    } else {
      document.body.classList.remove('erp-active');
    }
    return () => {
      document.body.classList.remove('erp-active');
    };
  }, [showLanding]);

  // Global Ctrl+K / Cmd+K listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSearchOpen(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleNavigate = (module: string, targetId?: string) => {
    setActiveModule(module);
    setModuleInitialParam(targetId);
    setShowLanding(false);
    navigateTo(module, targetId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Section 51: First installation with no Super Admin / Initial Setup not completed
  if (!setupStatus?.initialSetupCompleted) {
    return (
      <>
        <InitialSetupModal isOpen={true} />
        <ToastContainer />
      </>
    );
  }

  // Smooth authentication initialization state: prevents route flashing or premature logout
  if (isAuthInitializing) {
    return (
      <div style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '100vh',
        backgroundColor: '#090d16',
        color: '#f8fafc',
        fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
        gap: '24px',
      }}>
        <div style={{ position: 'relative', width: '100px', height: '100px' }}>
          <div style={{
            position: 'absolute',
            inset: 0,
            borderRadius: '50%',
            border: '3px solid transparent',
            borderTopColor: '#008CFF',
            borderRightColor: 'rgba(0,140,255,0.35)',
            animation: 'ne-spin 1s cubic-bezier(0.6,0.05,0.4,0.95) infinite',
          }} />
          <div style={{
            position: 'absolute',
            inset: '12px',
            borderRadius: '50%',
            background: 'linear-gradient(145deg, #0d1526 0%, #111827 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 4px 24px rgba(0,140,255,0.2)',
          }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo-icon.png"
              alt="NEED ELECTRO"
              style={{ width: '40px', height: '40px', objectFit: 'contain' }}
            />
          </div>
        </div>
        <div style={{ textAlign: 'center' }}>
          <div style={{
            fontSize: '18px',
            fontWeight: '800',
            letterSpacing: '1px',
            background: 'linear-gradient(90deg, #60a5fa, #008CFF, #3b82f6)',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            backgroundClip: 'text',
            marginBottom: '4px',
          }}>
            NEED ELECTRO ERP
          </div>
          <div style={{ color: '#64748b', fontSize: '13px', fontWeight: 500 }}>
            Restoring secure session...
          </div>
        </div>
        <style>{`
          @keyframes ne-spin {
            0% { transform: rotate(0deg); }
            100% { transform: rotate(360deg); }
          }
        `}</style>
      </div>
    );
  }

  // If user explicitly chose to view public landing page while authenticated
  if (showLanding && isAuthenticated) {
    return (
      <>
        <div style={{
          position: 'fixed',
          top: '1rem',
          right: '1.5rem',
          zIndex: 99999,
        }}>
          <button
            onClick={() => setShowLanding(false)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              background: 'linear-gradient(135deg, #0072FF 0%, #00C6FF 100%)',
              color: '#ffffff',
              border: 'none',
              borderRadius: '8px',
              padding: '0.55rem 1.15rem',
              fontSize: '0.85rem',
              fontWeight: 700,
              cursor: 'pointer',
              boxShadow: '0 4px 16px rgba(0, 114, 255, 0.45)'
            }}
          >
            ← {currentUser?.role === 'INVESTOR' ? 'Return to Investor Portal' : 'Return to ERP Dashboard'}
          </button>
        </div>
        <LandingPage onOpenLogin={() => setShowLanding(false)} />
        <ToastContainer />
      </>
    );
  }

  // If not authenticated: show Landing Page by default, or Login Screen with redirect preservation
  if (!isAuthenticated) {
    if (showLanding) {
      return (
        <>
          <LandingPage onOpenLogin={() => {
            setShowLanding(false);
            navigateToUrl('/admin/login');
          }} />
          <ToastContainer />
        </>
      );
    }

    // Preserve the original destination for login redirect
    if (typeof window !== 'undefined') {
      const parsed = parseRoute(window.location.pathname, window.location.search);
      if (
        window.location.pathname !== '/login' &&
        window.location.pathname !== '/admin/login' &&
        window.location.pathname !== '/' &&
        (parsed.isProtected || initialMode === 'admin')
      ) {
        const fullCurrentPath = window.location.pathname + window.location.search;
        const loginUrl = `/admin/login?redirect=${encodeURIComponent(fullCurrentPath)}`;
        navigateToUrl(loginUrl, true);
      }
    }

    return (
      <>
        <LoginScreen 
          onSuccessRedirect={(dest) => {
            const parsed = parseRoute(dest);
            setActiveModule(parsed.module);
            setModuleInitialParam(parsed.param);
            setShowLanding(false);
            navigateToUrl(dest, true);
          }}
          onBackToHome={() => {
            if (typeof window !== 'undefined') {
              window.location.href = '/';
            }
          }} 
        />
        <ToastContainer />
      </>
    );
  }

  // DEDICATED INVESTOR PORTAL — Strict Isolation (Zero ERP Admin exposure)
  if (currentUser?.role === 'INVESTOR') {
    return (
      <>
        <InvestorPortal onBackToLanding={() => setShowLanding(true)} />
        <ToastContainer />
      </>
    );
  }

  const renderActiveModule = () => {
    // Role-based access control check
    if (!hasPermission(activeModule)) {
      return (
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: '60vh',
          padding: '2rem',
          textAlign: 'center'
        }}>
          <div style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--radius-xl)',
            padding: '3rem 2.5rem',
            maxWidth: '520px',
            boxShadow: 'var(--shadow-lg)'
          }}>
            <div style={{
              width: '64px',
              height: '64px',
              borderRadius: '50%',
              background: 'rgba(239, 68, 68, 0.12)',
              color: '#ef4444',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 1.5rem'
            }}>
              <ShieldAlert size={32} />
            </div>
            
            <h2 style={{ fontSize: '1.4rem', fontWeight: 800, marginBottom: '0.5rem' }}>
              Access Restricted
            </h2>
            
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', lineHeight: '1.6', marginBottom: '1.5rem' }}>
              Your current account role (<strong style={{ color: 'var(--brand-primary)' }}>{currentUser?.role}</strong>) does not have authorization to view or manage the <strong style={{ color: 'var(--text-primary)' }}>{activeModule.toUpperCase()}</strong> module.
            </p>

            <div style={{
              background: 'var(--bg-card-muted)',
              border: '1px solid var(--border-color)',
              borderRadius: 'var(--radius-md)',
              padding: '0.75rem 1rem',
              fontSize: '0.8rem',
              color: 'var(--text-muted)',
              marginBottom: '1.75rem',
              textAlign: 'left'
            }}>
              💡 <em>Enterprise Security Policy:</em> If you require access to this section, contact your System Administrator or switch to a role with higher clearance via the top-right profile menu.
            </div>

            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center' }}>
              <button 
                className="btn btn-primary"
                onClick={() => handleNavigate('dashboard')}
              >
                Return to Dashboard
              </button>
            </div>
          </div>
        </div>
      );
    }

    switch (activeModule) {
      case 'dashboard':
        return <DashboardModule onNavigate={handleNavigate} />;
      case 'pos':
        return <POSModule onNavigate={handleNavigate} />;
      case 'sales':
        return <SalesModule onNavigate={handleNavigate} />;
      case 'quotations':
        return <SalesModule onNavigate={handleNavigate} initialTab="QUOTATIONS" />;
      case 'returns':
        return <ReturnsModule onNavigate={handleNavigate} />;
      case 'emi':
        return <EMIModule initialMode={moduleInitialParam} onNavigate={handleNavigate} />;
      case 'inventory':
        return <InventoryModule onNavigate={handleNavigate} />;
      case 'purchases':
        return <PurchaseModule onNavigate={handleNavigate} />;
      case 'products':
        return <ProductsModule onNavigate={handleNavigate} initialProductId={moduleInitialParam} />;
      case 'customers':
        return <CustomerModule onNavigate={handleNavigate} initialCustomerId={moduleInitialParam} />;
      case 'suppliers':
        return <SupplierModule onNavigate={handleNavigate} />;
      case 'service':
        return <ServiceModule onNavigate={handleNavigate} />;
      case 'warranty':
        return <WarrantyModule onNavigate={handleNavigate} />;
      case 'accounting':
        return <AccountingModule onNavigate={handleNavigate} />;
      case 'cash_management':
        return <CashManagementModule onNavigate={handleNavigate} />;
      case 'ledgers':
        return <LedgersModule onNavigate={handleNavigate} />;
      case 'expenses':
        return <ExpenseModule onNavigate={handleNavigate} />;
      case 'reports':
        return <ReportsModule onNavigate={handleNavigate} />;
      case 'employees':
        return <EmployeeModule onNavigate={handleNavigate} />;
      case 'branches':
        return <BranchModule onNavigate={handleNavigate} />;
      case 'roles':
        return <RolesModule onNavigate={handleNavigate} />;
      case 'audit':
        return <AuditModule onNavigate={handleNavigate} />;
      case 'settings':
        return <SettingsModule onNavigate={handleNavigate} />;
      case 'website_orders':
        return <WebsiteOrdersManager />;
      case 'banners':
        return <BannersManager />;
      case 'guides_cms':
        return <GuidesCmsManager />;
      case 'gallery_updates':
        return <GalleryUpdatesManager />;
      case 'website_management':
        return <WebsiteManagementHub onNavigate={handleNavigate} initialTab={moduleInitialParam as any} />;
      case 'control_center':
        return <ControlCenterModule onNavigate={handleNavigate} initialTab={moduleInitialParam as any} />;
      case 'selective_deletion':
        return <ControlCenterModule onNavigate={handleNavigate} initialTab="selective_deletion" />;
      case 'seo_management':
        return <ControlCenterModule onNavigate={handleNavigate} initialTab="seo" />;
      case 'legal_templates':
        return <LegalTemplatesModule onNavigate={handleNavigate} />;
      case 'image_recovery':
        return <ImageRecoveryManager onNavigate={handleNavigate} />;
      case 'product_reviews':
        return <ProductReviewsManager onNavigate={handleNavigate} />;
      case 'popup_banners':
        return <PopupBannerManager />;
      default:
        return <DashboardModule onNavigate={handleNavigate} />;
    }
  };


  const isCompactMobileRoute = activeModule === 'pos' || activeModule === 'products';

  return (
    <>
      <div className={`app-container ${isPrintModalOpen ? 'has-print-modal' : ''} ${isCompactMobileRoute ? 'mobile-compact-shell' : ''}`}>
      {/* Sidebar Navigation */}
      <Sidebar
        activeModule={activeModule}
        setActiveModule={handleNavigate}
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={handleToggleSidebarCollapse}
      />

      {/* Main Viewport */}
      <div className={`main-viewport ${isPrintModalOpen ? 'no-print' : ''}`}>
        <Header
          onOpenSearch={() => setIsSearchOpen(true)}
          onNavigateToModule={handleNavigate}
          toggleSidebar={() => setIsSidebarOpen(prev => !prev)}
          isSidebarCollapsed={isSidebarCollapsed}
          onToggleSidebarCollapse={handleToggleSidebarCollapse}
          onViewLanding={() => setShowLanding(true)}
        />

        <main
          data-module={activeModule}
          className={`content-scrollable ${isPrintModalOpen ? 'no-print' : ''} ${activeModule === 'pos' ? 'pos-active' : ''} ${isCompactMobileRoute ? `mobile-compact-mode mobile-compact-${activeModule}` : ''}`}
        >
          <ErrorBoundary fallbackTitle="Module Error">
            {renderActiveModule()}
          </ErrorBoundary>
        </main>
      </div>

      {/* Global Search Modal */}
      <GlobalSearchModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        onNavigateToModule={handleNavigate}
      />

      {/* Toast Feedback */}
      <ToastContainer />

      {/* Lock Screen Security Overlay */}
      {isLocked && <LockScreenModal />}

      {/* Mobile Bottom Quick Navigation Dock (<= 768px) — Home, POS, Products, Orders, More (RBAC-Filtered) */}
      <nav className="mobile-bottom-nav no-print" aria-label="ERP Quick Navigation">
        {[
          { id: 'dashboard', label: 'Home', icon: LayoutDashboard, highlight: false },
          { id: 'pos', label: 'POS', icon: ShoppingCart, highlight: true },
          { id: 'products', label: 'Products', icon: PackageSearch, highlight: false },
          { id: 'sales', label: 'Orders', icon: ReceiptText, highlight: false },
          { id: 'website_orders', label: 'Orders', icon: ShoppingBag, highlight: false },
          { id: 'inventory', label: 'Stock', icon: Boxes, highlight: false },
          { id: 'service', label: 'Service', icon: Wrench, highlight: false },
          { id: 'accounting', label: 'Accounts', icon: PieChart, highlight: false },
        ]
          .filter((item) => hasPermission(item.id))
          .filter((item, idx, arr) => arr.findIndex((x) => x.label === item.label) === idx)
          .slice(0, 4)
          .map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={`mobile-bottom-nav-item ${item.highlight ? 'pos-highlight' : ''} ${activeModule === item.id ? 'active' : ''}`}
                onClick={() => handleNavigate(item.id)}
                title={item.label}
              >
                <Icon size={item.highlight ? 19 : 18} />
                <span>{item.label}</span>
              </button>
            );
          })}
        <button
          type="button"
          className={`mobile-bottom-nav-item ${isSidebarOpen ? 'active' : ''}`}
          onClick={() => setIsSidebarOpen(true)}
          title="All Authorized Modules"
        >
          <Menu size={18} />
          <span>More</span>
        </button>
      </nav>
    </div>

    {/* Active Print Overlays (Rendered outside app-container for isolated paper print output) */}
    {activeInvoiceToPrint && (
      <ErrorBoundary onReset={() => setActiveInvoiceToPrint(null)}>
        <A4InvoicePrint
          sale={activeInvoiceToPrint}
          settings={settings}
          onClose={() => setActiveInvoiceToPrint(null)}
          onSwitchToThermal={() => {
            const currentSale = activeInvoiceToPrint;
            setActiveInvoiceToPrint(null);
            setActiveThermalReceiptToPrint(currentSale);
          }}
        />
      </ErrorBoundary>
    )}

    {activeThermalReceiptToPrint && (
      <ErrorBoundary onReset={() => setActiveThermalReceiptToPrint(null)}>
        <ThermalReceiptPrint
          sale={activeThermalReceiptToPrint}
          settings={settings}
          onClose={() => setActiveThermalReceiptToPrint(null)}
          onSwitchToA4={() => {
            const currentSale = activeThermalReceiptToPrint;
            setActiveThermalReceiptToPrint(null);
            setActiveInvoiceToPrint(currentSale);
          }}
        />
      </ErrorBoundary>
    )}

    {activeEmiAgreementToPrint && (
      <ErrorBoundary onReset={() => setActiveEmiAgreementToPrint(null)}>
        <EMIAgreementPrint
          account={activeEmiAgreementToPrint}
          settings={settings}
          onClose={() => setActiveEmiAgreementToPrint(null)}
        />
      </ErrorBoundary>
    )}

    {/* Barcode & Serial Label Print Overlay */}
    {activeBarcodeToPrint && (
      <ErrorBoundary onReset={() => setActiveBarcodeToPrint(null)}>
        <BarcodeLabelPrint
          product={activeBarcodeToPrint.product}
          serials={activeBarcodeToPrint.serials}
          settings={settings}
          onClose={() => setActiveBarcodeToPrint(null)}
        />
      </ErrorBoundary>
    )}

    {/* Investment Memo Print & PDF Overlay */}
    {activeInvestmentMemoToPrint && (
      <ErrorBoundary onReset={() => setActiveInvestmentMemoToPrint(null)}>
        <InvestmentMemoPrint
          investment={activeInvestmentMemoToPrint}
          settings={settings}
          onClose={() => setActiveInvestmentMemoToPrint(null)}
        />
      </ErrorBoundary>
    )}

    {/* Quotation Print & PDF Overlay */}
    {activeQuotationToPrint && (
      <ErrorBoundary onReset={() => setActiveQuotationToPrint(null)}>
        <A4QuotationPrint
          quotation={activeQuotationToPrint}
          settings={settings}
          onClose={() => setActiveQuotationToPrint(null)}
          onEdit={(q) => {
            setActiveQuotationToPrint(null);
            setActiveQuotationToEdit(q);
            handleNavigate('quotations');
          }}
        />
      </ErrorBoundary>
    )}
    </>
  );
};

export function App({ initialMode }: AppProps = {}) {
  return (
    <ERPProvider>
      <ErrorBoundary fallbackTitle="Application Error">
        <MainAppLayout initialMode={initialMode} />
      </ErrorBoundary>
    </ERPProvider>
  );
}

export default App;
