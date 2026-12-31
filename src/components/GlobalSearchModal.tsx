import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useERP } from '../services/erpStore';
import {
  Search, X, Laptop, User, FileText, Calendar, Hash,
  Wrench, Truck, ArrowRight, ShieldCheck, CheckCircle2,
  Compass, ShoppingBag
} from 'lucide-react';

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigateToModule: (moduleName: string, targetId?: string) => void;
}

const ERP_SEARCH_MODULES: Array<{ id: string; label: string; group: string; keywords: string[] }> = [
  { id: 'dashboard', label: 'Dashboard', group: '01. Main Workspace', keywords: ['home', 'overview', 'kpi'] },
  { id: 'pos', label: 'POS / Billing', group: '01. Main Workspace', keywords: ['billing', 'terminal', 'sale', 'invoice', 'counter'] },
  { id: 'sales', label: 'Sales & Invoices', group: '01. Main Workspace', keywords: ['orders', 'invoices', 'sales'] },
  { id: 'products', label: 'Product Catalog', group: '01. Main Workspace', keywords: ['items', 'sku', 'catalog'] },
  { id: 'purchases', label: 'Purchase Inflow', group: '01. Main Workspace', keywords: ['po', 'procurement', 'restock'] },
  { id: 'inventory', label: 'Inventory & Serials', group: '01. Main Workspace', keywords: ['stock', 'serial', 'warehouse'] },
  { id: 'quotations', label: 'Sales Quotations', group: '01. Main Workspace', keywords: ['quote', 'estimate'] },
  { id: 'returns', label: 'Returns & RMA', group: '01. Main Workspace', keywords: ['rma', 'refund', 'return'] },
  { id: 'emi', label: 'Laptop EMI System', group: '01. Main Workspace', keywords: ['installment', 'emi', 'due'] },
  { id: 'cash_management', label: 'Cash & Liquidity', group: '02. Finance & Accounts', keywords: ['cash', 'drawer', 'bank', 'liquidity'] },
  { id: 'accounting', label: 'Accounting & P&L', group: '02. Finance & Accounts', keywords: ['profit', 'loss', 'p&l', 'investments'] },
  { id: 'ledgers', label: 'Customer & Supplier Ledgers', group: '02. Finance & Accounts', keywords: ['ledger', 'receivables', 'payables'] },
  { id: 'expenses', label: 'Expense Manager', group: '02. Finance & Accounts', keywords: ['expense', 'voucher', 'cost'] },
  { id: 'reports', label: 'Reports & Analytics', group: '02. Finance & Accounts', keywords: ['reports', 'analytics', 'export'] },
  { id: 'customers', label: 'Customer CRM', group: '03. People & Services', keywords: ['clients', 'customers', 'crm'] },
  { id: 'suppliers', label: 'Suppliers', group: '03. People & Services', keywords: ['vendors', 'suppliers'] },
  { id: 'service', label: 'Service & Repair', group: '03. People & Services', keywords: ['repair', 'jobs', 'workshop'] },
  { id: 'warranty', label: 'Warranty & Claims', group: '03. People & Services', keywords: ['warranty', 'claims'] },
  { id: 'employees', label: 'Employees & Technicians', group: '03. People & Services', keywords: ['staff', 'technicians', 'salary'] },
  { id: 'popup_banners', label: 'Popup Banner Management', group: '04. Marketing', keywords: ['popup', 'banner', 'marketing', 'promotion', 'new year', 'modal'] },
  { id: 'website_orders', label: 'Online Store Orders', group: '05. Online Store & Content', keywords: ['online', 'ecommerce', 'web orders'] },
  { id: 'product_reviews', label: 'Product Reviews', group: '05. Online Store & Content', keywords: ['reviews', 'ratings'] },
  { id: 'website_management', label: 'Website Management Hub', group: '05. Online Store & Content', keywords: ['website', 'storefront'] },
  { id: 'banners', label: 'Store Banners & Hero', group: '05. Online Store & Content', keywords: ['banners', 'slider', 'hero'] },
  { id: 'gallery_updates', label: 'Gallery & Updates', group: '05. Online Store & Content', keywords: ['gallery', 'photos'] },
  { id: 'guides_cms', label: 'Guides & Content CMS', group: '05. Online Store & Content', keywords: ['guides', 'cms', 'blog'] },
  { id: 'seo_management', label: 'SEO Management', group: '05. Online Store & Content', keywords: ['seo', 'meta'] },
  { id: 'branches', label: 'Branches & Transfers', group: '06. System & Administration', keywords: ['branches', 'transfers'] },
  { id: 'roles', label: 'Roles & RBAC', group: '06. System & Administration', keywords: ['roles', 'permissions', 'rbac'] },
  { id: 'control_center', label: 'System Control Center', group: '06. System & Administration', keywords: ['control', 'master', 'config'] },
  { id: 'selective_deletion', label: 'Selective Permanent Deletion', group: '06. System & Administration', keywords: ['delete', 'purge', 'cleanup', 'selective', 'data management'] },
  { id: 'audit', label: 'Audit Logs', group: '06. System & Administration', keywords: ['audit', 'logs', 'history'] },
  { id: 'legal_templates', label: 'Legal & Contract Terms', group: '06. System & Administration', keywords: ['legal', 'terms', 'contracts'] },
  { id: 'settings', label: 'System Settings', group: '06. System & Administration', keywords: ['settings', 'preferences'] },
];

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  isOpen,
  onClose,
  onNavigateToModule,
}) => {
  const { products, serials, customers, sales, purchases, emiAccounts, suppliers, services, hasPermission, currentUser } = useERP();
  const [query, setQuery] = useState('');
  const [selectedSerialDetail, setSelectedSerialDetail] = useState<any | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 40);
    } else {
      setQuery('');
      setSelectedSerialDetail(null);
      setActiveIndex(0);
    }
  }, [isOpen]);

  const q = query.trim().toLowerCase();

  // Strictly permission-gated search results across all authorized ERP entities
  const matchedModules = useMemo(() => {
    if (!q) return [];
    return ERP_SEARCH_MODULES.filter((m) => {
      if (m.id === 'selective_deletion' && currentUser?.role !== 'SUPER_ADMIN') return false;
      if (m.id === 'popup_banners') {
        const ok =
          currentUser?.role === 'SUPER_ADMIN' ||
          currentUser?.role === 'ADMIN' ||
          hasPermission('banners') ||
          hasPermission('website_management');
        if (!ok) return false;
      } else if (!hasPermission(m.id)) {
        return false;
      }
      return (
        m.label.toLowerCase().includes(q) ||
        m.group.toLowerCase().includes(q) ||
        m.keywords.some((k) => k.includes(q))
      );
    }).slice(0, 4);
  }, [q, hasPermission, currentUser?.role]);

  const matchedProducts = useMemo(() => {
    if (!q || (!hasPermission('products') && !hasPermission('inventory'))) return [];
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.sku || '').toLowerCase().includes(q) ||
          (p.brand || '').toLowerCase().includes(q) ||
          (p.category || '').toLowerCase().includes(q)
      )
      .slice(0, 4);
  }, [q, products, hasPermission]);

  const matchedSerials = useMemo(() => {
    if (!q || !hasPermission('inventory')) return [];
    return serials.filter((s) => s.serialNumber.toLowerCase().includes(q)).slice(0, 4);
  }, [q, serials, hasPermission]);

  const matchedCustomers = useMemo(() => {
    if (!q || !hasPermission('customers')) return [];
    return customers
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          (c.phone || '').toLowerCase().includes(q) ||
          (c.customerId || '').toLowerCase().includes(q)
      )
      .slice(0, 4);
  }, [q, customers, hasPermission]);

  const matchedSuppliers = useMemo(() => {
    if (!q || !hasPermission('suppliers')) return [];
    return suppliers
      .filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          (s.company || '').toLowerCase().includes(q) ||
          (s.phone || '').toLowerCase().includes(q)
      )
      .slice(0, 4);
  }, [q, suppliers, hasPermission]);

  const matchedSales = useMemo(() => {
    if (!q || !hasPermission('sales')) return [];
    return sales
      .filter(
        (s) =>
          !s.isDeleted &&
          s.status !== 'DELETED' &&
          ((s.invoiceNumber || '').toLowerCase().includes(q) ||
            (s.customerName || '').toLowerCase().includes(q) ||
            (s.customerPhone || '').toLowerCase().includes(q))
      )
      .slice(0, 4);
  }, [q, sales, hasPermission]);

  const matchedPurchases = useMemo(() => {
    if (!q || !hasPermission('purchases')) return [];
    return (purchases || [])
      .filter(
        (pu) =>
          (pu.invoiceNumber || '').toLowerCase().includes(q) ||
          (pu.supplierName || '').toLowerCase().includes(q)
      )
      .slice(0, 4);
  }, [q, purchases, hasPermission]);

  const matchedEmi = useMemo(() => {
    if (!q || !hasPermission('emi')) return [];
    return emiAccounts
      .filter(
        (e) =>
          (e.emiNumber || '').toLowerCase().includes(q) ||
          (e.customerName || '').toLowerCase().includes(q) ||
          (e.serialNumber || '').toLowerCase().includes(q)
      )
      .slice(0, 4);
  }, [q, emiAccounts, hasPermission]);

  const matchedServices = useMemo(() => {
    if (!q || !hasPermission('service')) return [];
    return services
      .filter(
        (srv) =>
          (srv.jobCardNumber || '').toLowerCase().includes(q) ||
          (srv.customerName || '').toLowerCase().includes(q) ||
          (srv.deviceOrSite || '').toLowerCase().includes(q)
      )
      .slice(0, 4);
  }, [q, services, hasPermission]);

  // Flat list of actions for keyboard Enter / Up / Down navigation
  const flatActions = useMemo(() => {
    const actions: Array<{ key: string; run: () => void }> = [];
    matchedModules.forEach((m) =>
      actions.push({
        key: `mod-${m.id}`,
        run: () => {
          onNavigateToModule(m.id);
          onClose();
        },
      })
    );
    matchedSerials.forEach((s) =>
      actions.push({
        key: `ser-${s.id}`,
        run: () => setSelectedSerialDetail(s),
      })
    );
    matchedProducts.forEach((p) =>
      actions.push({
        key: `prod-${p.id}`,
        run: () => {
          onNavigateToModule(hasPermission('products') ? 'products' : 'inventory', p.id);
          onClose();
        },
      })
    );
    matchedCustomers.forEach((c) =>
      actions.push({
        key: `cust-${c.id}`,
        run: () => {
          onNavigateToModule('customers', c.id);
          onClose();
        },
      })
    );
    matchedSuppliers.forEach((s) =>
      actions.push({
        key: `sup-${s.id}`,
        run: () => {
          onNavigateToModule('suppliers', s.id);
          onClose();
        },
      })
    );
    matchedSales.forEach((s) =>
      actions.push({
        key: `sale-${s.id}`,
        run: () => {
          onNavigateToModule('sales', s.id);
          onClose();
        },
      })
    );
    matchedPurchases.forEach((pu) =>
      actions.push({
        key: `pu-${pu.id}`,
        run: () => {
          onNavigateToModule('purchases', pu.id);
          onClose();
        },
      })
    );
    matchedEmi.forEach((e) =>
      actions.push({
        key: `emi-${e.id}`,
        run: () => {
          onNavigateToModule('emi', e.id);
          onClose();
        },
      })
    );
    matchedServices.forEach((srv) =>
      actions.push({
        key: `srv-${srv.id}`,
        run: () => {
          onNavigateToModule('service', srv.id);
          onClose();
        },
      })
    );
    return actions;
  }, [
    matchedModules,
    matchedSerials,
    matchedProducts,
    matchedCustomers,
    matchedSuppliers,
    matchedSales,
    matchedPurchases,
    matchedEmi,
    matchedServices,
    hasPermission,
    onNavigateToModule,
    onClose,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [q]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedSerialDetail) {
          setSelectedSerialDetail(null);
        } else {
          onClose();
        }
      } else if (e.key === 'ArrowDown' && flatActions.length > 0) {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % flatActions.length);
      } else if (e.key === 'ArrowUp' && flatActions.length > 0) {
        e.preventDefault();
        setActiveIndex((prev) => (prev <= 0 ? flatActions.length - 1 : prev - 1));
      } else if (e.key === 'Enter' && flatActions[activeIndex] && !selectedSerialDetail) {
        e.preventDefault();
        flatActions[activeIndex].run();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, flatActions, activeIndex, selectedSerialDetail, onClose]);

  if (!isOpen) return null;

  const totalResults = flatActions.length;
  const activeKey = flatActions[activeIndex]?.key;

  return (
    <div
      className="modal-overlay"
      style={{ alignItems: 'flex-start', paddingTop: 'clamp(0.75rem, 6vh, 4rem)', padding: '0.75rem' }}
      onClick={onClose}
    >
      <div
        className="modal-content modal-content-lg glass-popover"
        onClick={(e) => e.stopPropagation()}
        style={{
          borderRadius: '18px',
          overflow: 'hidden',
          maxHeight: 'calc(90dvh - env(safe-area-inset-bottom, 0px))',
          width: '100%',
          maxWidth: '720px',
        }}
      >
        {/* Search Input Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.65rem',
            padding: '0.9rem 1.15rem',
            borderBottom: '1px solid var(--border-color)',
            background: 'var(--bg-card)',
          }}
        >
          <Search size={19} color="#008CFF" style={{ flexShrink: 0 }} />
          <input
            ref={inputRef}
            type="text"
            placeholder="Search products, customers, suppliers, invoices, purchases, services, modules..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{
              flex: 1,
              background: 'transparent',
              border: 'none',
              outline: 'none',
              fontSize: '0.95rem',
              color: 'var(--text-primary)',
              fontFamily: 'inherit',
              padding: 0,
              boxShadow: 'none',
            }}
          />
          {query && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setQuery('')} aria-label="Clear search">
              <X size={15} />
            </button>
          )}
          <span
            style={{
              fontSize: '0.7rem',
              fontWeight: 700,
              color: 'var(--text-muted)',
              background: 'var(--bg-card-muted)',
              padding: '2px 7px',
              borderRadius: '5px',
              border: '1px solid var(--border-color)',
              flexShrink: 0,
            }}
          >
            ESC
          </span>
        </div>

        {/* Results */}
        <div style={{ maxHeight: '64vh', overflowY: 'auto', padding: '0.85rem' }}>
          {!query ? (
            <div style={{ padding: '1.75rem 1rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
              <Search size={30} color="var(--text-muted)" style={{ margin: '0 auto 0.65rem auto' }} />
              <div style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--text-primary)' }}>
                Global ERP Search
              </div>
              <div style={{ fontSize: '0.8rem', marginTop: '4px', color: 'var(--text-muted)' }}>
                Search authorized products, serial numbers, customers, suppliers, invoices, purchases, services, or jump directly to any module.
              </div>
            </div>
          ) : totalResults === 0 ? (
            <div style={{ padding: '2rem 1rem', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              No authorized records or modules match &ldquo;<strong>{query}</strong>&rdquo;.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
              {/* ERP Modules */}
              {matchedModules.length > 0 && (
                <div>
                  <div className="ne-search-group-label">
                    <Compass size={13} /> ERP Modules
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                    {matchedModules.map((m) => (
                      <div
                        key={m.id}
                        className="erp-card erp-card-interactive"
                        onClick={() => {
                          onNavigateToModule(m.id);
                          onClose();
                        }}
                        style={{
                          padding: '0.6rem 0.85rem',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          borderColor: activeKey === `mod-${m.id}` ? '#008CFF' : undefined,
                          background: activeKey === `mod-${m.id}` ? 'var(--bg-active)' : undefined,
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '0.85rem' }}>{m.label}</div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{m.group}</div>
                        </div>
                        <ArrowRight size={15} color="#008CFF" />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Serial Numbers */}
              {matchedSerials.length > 0 && (
                <div>
                  <div className="ne-search-group-label">
                    <Hash size={13} /> Serial Numbers
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                    {matchedSerials.map((s) => {
                      const prod = products.find((p) => p.id === s.productId);
                      return (
                        <div
                          key={s.id}
                          className="erp-card erp-card-interactive"
                          onClick={() => setSelectedSerialDetail(s)}
                          style={{
                            padding: '0.6rem 0.85rem',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            borderColor: activeKey === `ser-${s.id}` ? '#008CFF' : undefined,
                          }}
                        >
                          <div>
                            <div style={{ fontWeight: 700, fontSize: '0.85rem' }}>SN: {s.serialNumber}</div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                              {prod?.name || 'Serialized Product'}
                            </div>
                          </div>
                          <span className={`badge ${s.status === 'AVAILABLE' ? 'badge-success' : 'badge-info'}`}>
                            {s.status}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Products */}
              {matchedProducts.length > 0 && (
                <div>
                  <div className="ne-search-group-label">
                    <Laptop size={13} /> Products
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                    {matchedProducts.map((p) => (
                      <div
                        key={p.id}
                        className="erp-card erp-card-interactive"
                        onClick={() => {
                          onNavigateToModule(hasPermission('products') ? 'products' : 'inventory', p.id);
                          onClose();
                        }}
                        style={{
                          padding: '0.6rem 0.85rem',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          borderColor: activeKey === `prod-${p.id}` ? '#008CFF' : undefined,
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '0.85rem' }}>{p.name}</div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                            SKU: {p.sku} · {p.category}
                          </div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontWeight: 700, fontSize: '0.84rem', color: '#008CFF' }}>
                            ৳{Number(p.retailPrice || 0).toLocaleString()}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: p.currentStock <= p.minStock ? '#ef4444' : '#10b981' }}>
                            Stock: {p.currentStock}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Customers */}
              {matchedCustomers.length > 0 && (
                <div>
                  <div className="ne-search-group-label">
                    <User size={13} /> Customers
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                    {matchedCustomers.map((c) => (
                      <div
                        key={c.id}
                        className="erp-card erp-card-interactive"
                        onClick={() => {
                          onNavigateToModule('customers', c.id);
                          onClose();
                        }}
                        style={{
                          padding: '0.6rem 0.85rem',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          borderColor: activeKey === `cust-${c.id}` ? '#008CFF' : undefined,
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '0.85rem' }}>{c.name}</div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                            {c.customerId} · {c.phone}
                          </div>
                        </div>
                        <ArrowRight size={15} color="var(--text-muted)" />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Suppliers */}
              {matchedSuppliers.length > 0 && (
                <div>
                  <div className="ne-search-group-label">
                    <Truck size={13} /> Suppliers
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                    {matchedSuppliers.map((s) => (
                      <div
                        key={s.id}
                        className="erp-card erp-card-interactive"
                        onClick={() => {
                          onNavigateToModule('suppliers', s.id);
                          onClose();
                        }}
                        style={{
                          padding: '0.6rem 0.85rem',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          borderColor: activeKey === `sup-${s.id}` ? '#008CFF' : undefined,
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '0.85rem' }}>{s.name}</div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                            {s.company} · {s.phone}
                          </div>
                        </div>
                        <div style={{ fontSize: '0.78rem', fontWeight: 700, color: s.currentPayable > 0 ? '#d97706' : '#10b981' }}>
                          {s.currentPayable > 0 ? `৳${Number(s.currentPayable).toLocaleString()} due` : 'Settled'}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Sales & Invoices */}
              {matchedSales.length > 0 && (
                <div>
                  <div className="ne-search-group-label">
                    <FileText size={13} /> Sales &amp; Invoices
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                    {matchedSales.map((s) => (
                      <div
                        key={s.id}
                        className="erp-card erp-card-interactive"
                        onClick={() => {
                          onNavigateToModule('sales', s.id);
                          onClose();
                        }}
                        style={{
                          padding: '0.6rem 0.85rem',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          borderColor: activeKey === `sale-${s.id}` ? '#008CFF' : undefined,
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '0.85rem' }}>
                            {s.invoiceNumber} — {s.customerName}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                            {s.date} · {(s.items || []).length} items
                          </div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>৳{Number(s.grandTotal || 0).toLocaleString()}</div>
                          <span className="badge badge-success">{s.status || 'COMPLETED'}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Purchases */}
              {matchedPurchases.length > 0 && (
                <div>
                  <div className="ne-search-group-label">
                    <ShoppingBag size={13} /> Purchase Records
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                    {matchedPurchases.map((pu) => (
                      <div
                        key={pu.id}
                        className="erp-card erp-card-interactive"
                        onClick={() => {
                          onNavigateToModule('purchases', pu.id);
                          onClose();
                        }}
                        style={{
                          padding: '0.6rem 0.85rem',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          borderColor: activeKey === `pu-${pu.id}` ? '#008CFF' : undefined,
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '0.85rem' }}>
                            {pu.invoiceNumber} — {pu.supplierName}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                            {pu.date} · {pu.status}
                          </div>
                        </div>
                        <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>৳{Number(pu.total || 0).toLocaleString()}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* EMI Accounts */}
              {matchedEmi.length > 0 && (
                <div>
                  <div className="ne-search-group-label">
                    <Calendar size={13} /> EMI Accounts
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                    {matchedEmi.map((e) => (
                      <div
                        key={e.id}
                        className="erp-card erp-card-interactive"
                        onClick={() => {
                          onNavigateToModule('emi', e.id);
                          onClose();
                        }}
                        style={{
                          padding: '0.6rem 0.85rem',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          borderColor: activeKey === `emi-${e.id}` ? '#008CFF' : undefined,
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '0.85rem' }}>
                            {e.emiNumber} — {e.customerName}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                            {e.productName} (SN: {e.serialNumber})
                          </div>
                        </div>
                        <div style={{ fontWeight: 700, fontSize: '0.82rem', color: '#dc2626' }}>
                          ৳{Number(e.remainingBalance || 0).toLocaleString()} left
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Service Jobs */}
              {matchedServices.length > 0 && (
                <div>
                  <div className="ne-search-group-label">
                    <Wrench size={13} /> Services &amp; Repair
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                    {matchedServices.map((srv) => (
                      <div
                        key={srv.id}
                        className="erp-card erp-card-interactive"
                        onClick={() => {
                          onNavigateToModule('service', srv.id);
                          onClose();
                        }}
                        style={{
                          padding: '0.6rem 0.85rem',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          borderColor: activeKey === `srv-${srv.id}` ? '#008CFF' : undefined,
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '0.85rem' }}>
                            {srv.jobCardNumber} — {srv.customerName}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                            {srv.deviceOrSite} · {srv.serviceType}
                          </div>
                        </div>
                        <span className="badge badge-info">{srv.status}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Serial Lifecycle Detail Modal */}
        {selectedSerialDetail && (
          <div className="modal-overlay" style={{ zIndex: 11000 }} onClick={() => setSelectedSerialDetail(null)}>
            <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '520px' }}>
              <div className="modal-header">
                <div className="modal-title">
                  <ShieldCheck size={18} color="#008CFF" />
                  Serial Lifecycle: {selectedSerialDetail.serialNumber}
                </div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelectedSerialDetail(null)}>
                  <X size={16} />
                </button>
              </div>
              <div className="modal-body" style={{ fontSize: '0.85rem', lineHeight: 1.6 }}>
                <div style={{ background: 'var(--bg-card-muted)', padding: '12px', borderRadius: '10px', marginBottom: '0.85rem' }}>
                  <div><strong>Product:</strong> {products.find((p) => p.id === selectedSerialDetail.productId)?.name || 'Serialized Product'}</div>
                  <div><strong>Status:</strong> <span className={`badge ${selectedSerialDetail.status === 'AVAILABLE' ? 'badge-success' : 'badge-info'}`}>{selectedSerialDetail.status}</span></div>
                  <div><strong>Purchase Date:</strong> {selectedSerialDetail.purchaseDate}</div>
                  <div><strong>Supplier:</strong> {suppliers.find((s) => s.id === selectedSerialDetail.supplierId)?.name || 'Direct'}</div>
                </div>

                {selectedSerialDetail.status === 'SOLD' ? (
                  <div style={{ borderLeft: '3px solid #008CFF', paddingLeft: '12px' }}>
                    <div style={{ fontWeight: 700, color: '#008CFF' }}>Sale &amp; Warranty Details</div>
                    <div><strong>Invoice No:</strong> {selectedSerialDetail.saleInvoiceId}</div>
                    <div><strong>Customer:</strong> {customers.find((c) => c.id === selectedSerialDetail.customerId)?.name || 'Retail Client'}</div>
                    <div><strong>Sale Date:</strong> {selectedSerialDetail.saleDate}</div>
                    <div><strong>Warranty Valid Until:</strong> {selectedSerialDetail.warrantyEndDate || 'N/A'}</div>
                  </div>
                ) : (
                  <div style={{ color: '#10b981', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <CheckCircle2 size={16} /> Available in stock.
                  </div>
                )}
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelectedSerialDetail(null)}>
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
