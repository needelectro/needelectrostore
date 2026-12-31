'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Home,
  LayoutGrid,
  ShoppingBag,
  PackageSearch,
  User,
  X,
  ChevronRight,
  Layers,
} from 'lucide-react';
import { OFFICIAL_CATEGORIES } from '@/lib/officialCategories';
import { useLanguage } from '@/src/services/languageContext';
import { useCustomerAuth } from '@/src/services/customerAuthContext';

const ERP_ROUTE_PREFIXES = [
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

function isErpRoutePath(path: string | null | undefined): boolean {
  if (!path) return false;
  const normalized = path.toLowerCase();
  return ERP_ROUTE_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`)
  );
}

export const MobileBottomNav: React.FC = () => {
  const pathname = usePathname();
  const { customer } = useCustomerAuth();
  const { t, isBangla } = useLanguage();
  const [categoriesOpen, setCategoriesOpen] = useState(false);

  // Close category bottom sheet on route change
  useEffect(() => {
    setCategoriesOpen(false);
  }, [pathname]);

  const currentBrowserPath =
    typeof window !== 'undefined' ? window.location.pathname : pathname;

  // Do not render on ANY staff ERP route or when ERP shell / print modal is active
  if (
    isErpRoutePath(pathname) ||
    isErpRoutePath(currentBrowserPath) ||
    (typeof document !== 'undefined' &&
      (document.body.classList.contains('erp-active') ||
        document.body.classList.contains('has-active-print-modal')))
  ) {
    return null;
  }

  const isHome = pathname === '/';
  const isShop =
    pathname === '/shop' ||
    pathname?.startsWith('/shop') ||
    pathname?.startsWith('/product');
  const isOrders = pathname?.startsWith('/track-order') || pathname?.startsWith('/order-confirmation');
  const isAccount = pathname?.startsWith('/customer');

  return (
    <>
      {/* Touch-Friendly 24 Official Categories Bottom Sheet */}
      {categoriesOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden flex flex-col justify-end bg-[#002B5B]/50 backdrop-blur-xs"
          onClick={() => setCategoriesOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Browse Product Categories"
        >
          <div
            className="bg-white rounded-t-3xl shadow-2xl border-t border-slate-200 max-h-[82dvh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drag Handle + Header */}
            <div className="px-4 pt-3 pb-3 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-[#F4F6F8] to-white">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-[#EAF4FF] text-[#008CFF] flex items-center justify-center">
                  <LayoutGrid size={17} />
                </span>
                <div>
                  <h2 className="text-sm font-black text-[#002B5B] leading-tight">
                    {isBangla ? 'সব ক্যাটাগরি (২৪টি)' : 'All 24 Official Categories'}
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    {isBangla ? 'পণ্য দেখতে ক্যাটাগরি নির্বাচন করুন' : 'Tap any category to shop genuine products'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCategoriesOpen(false)}
                aria-label="Close categories"
                className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center active:scale-95 transition"
              >
                <X size={18} />
              </button>
            </div>

            {/* Category Grid */}
            <div className="flex-1 overflow-y-auto p-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
              <Link
                href="/shop"
                prefetch={false}
                onClick={() => setCategoriesOpen(false)}
                className="mb-3 flex items-center justify-between px-3.5 py-3 rounded-xl bg-[#002B5B] text-white font-bold text-xs shadow-xs active:scale-[0.99] transition min-h-[44px]"
              >
                <span className="flex items-center gap-2">
                  <Layers size={15} className="text-[#008CFF]" />
                  <span>{isBangla ? 'সব পণ্য দেখুন' : 'Browse All Products'}</span>
                </span>
                <ChevronRight size={15} />
              </Link>

              <div className="grid grid-cols-2 gap-2">
                {OFFICIAL_CATEGORIES.map((cat) => (
                  <Link
                    key={cat.slug}
                    href={`/shop?category=${cat.slug}`}
                    prefetch={false}
                    onClick={() => setCategoriesOpen(false)}
                    className="flex items-center justify-between gap-2 px-3 py-2.5 min-h-[44px] rounded-xl bg-[#F4F6F8] hover:bg-[#EAF4FF] border border-slate-200/80 hover:border-[#008CFF]/40 text-[#002B5B] text-xs font-semibold active:scale-[0.98] transition"
                  >
                    <span className="line-clamp-2 leading-snug">{cat.name}</span>
                    <ChevronRight size={13} className="text-slate-400 shrink-0" />
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Fixed Mobile Bottom Navigation Bar: Home | Categories | Shop | Orders | Account */}
      <nav
        data-customer-bottom-nav="true"
        aria-label="Mobile Navigation"
        className="fixed bottom-0 left-0 right-0 z-40 md:hidden no-print print:hidden bg-white/95 backdrop-blur-xl border-t border-slate-200 shadow-[0_-6px_25px_rgba(0,43,91,0.08)] pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1 transition-all duration-300"
      >
        {/* Top Brand Beam Edge */}
        <div className="absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#008CFF]/45 to-transparent pointer-events-none" />

        <div className="grid grid-cols-5 h-14 items-center max-w-lg mx-auto px-1">
          {/* 1. Home */}
          <Link
            href="/"
            aria-label={t('nav.home', 'Home')}
            className="flex items-center justify-center h-full w-full min-h-[44px] focus:outline-none"
          >
            <div className="relative flex flex-col items-center justify-center h-full w-full py-1 transition-all duration-200 active:scale-90 group select-none">
              <div
                className={`relative w-11 h-7 rounded-full flex items-center justify-center transition-all duration-300 ${
                  isHome && !categoriesOpen
                    ? 'bg-[#EAF4FF] text-[#008CFF] border border-[#008CFF]/30 shadow-xs'
                    : 'text-slate-500 group-hover:text-[#002B5B]'
                }`}
              >
                <Home
                  className={`w-[19px] h-[19px] transition-transform duration-300 ${
                    isHome && !categoriesOpen ? 'scale-110 stroke-[2.2]' : 'stroke-[1.8]'
                  }`}
                />
              </div>
              <span
                className={`text-[10px] mt-1 tracking-tight leading-none truncate max-w-full px-0.5 text-center ${
                  isHome && !categoriesOpen ? 'font-bold text-[#008CFF]' : 'font-medium text-slate-500'
                }`}
              >
                {isBangla ? 'হোম' : 'Home'}
              </span>
              {isHome && !categoriesOpen && (
                <span className="absolute -bottom-0.5 w-5 h-0.5 rounded-full bg-[#008CFF]" />
              )}
            </div>
          </Link>

          {/* 2. Categories (Opens 24-Category Bottom Sheet) */}
          <button
            type="button"
            onClick={() => setCategoriesOpen((prev) => !prev)}
            aria-label={isBangla ? 'ক্যাটাগরি' : 'Categories'}
            aria-expanded={categoriesOpen}
            className="flex items-center justify-center h-full w-full min-h-[44px] focus:outline-none"
          >
            <div className="relative flex flex-col items-center justify-center h-full w-full py-1 transition-all duration-200 active:scale-90 group select-none">
              <div
                className={`relative w-11 h-7 rounded-full flex items-center justify-center transition-all duration-300 ${
                  categoriesOpen
                    ? 'bg-[#EAF4FF] text-[#008CFF] border border-[#008CFF]/30 shadow-xs'
                    : 'text-slate-500 group-hover:text-[#002B5B]'
                }`}
              >
                <LayoutGrid
                  className={`w-[19px] h-[19px] transition-transform duration-300 ${
                    categoriesOpen ? 'scale-110 stroke-[2.2]' : 'stroke-[1.8]'
                  }`}
                />
              </div>
              <span
                className={`text-[10px] mt-1 tracking-tight leading-none truncate max-w-full px-0.5 text-center ${
                  categoriesOpen ? 'font-bold text-[#008CFF]' : 'font-medium text-slate-500'
                }`}
              >
                {isBangla ? 'ক্যাটাগরি' : 'Categories'}
              </span>
              {categoriesOpen && (
                <span className="absolute -bottom-0.5 w-5 h-0.5 rounded-full bg-[#008CFF]" />
              )}
            </div>
          </button>

          {/* 3. Shop */}
          <Link
            href="/shop"
            aria-label={isBangla ? 'শপ' : 'Shop'}
            className="flex items-center justify-center h-full w-full min-h-[44px] focus:outline-none"
          >
            <div className="relative flex flex-col items-center justify-center h-full w-full py-1 transition-all duration-200 active:scale-90 group select-none">
              <div
                className={`relative w-11 h-7 rounded-full flex items-center justify-center transition-all duration-300 ${
                  isShop && !categoriesOpen
                    ? 'bg-[#008CFF] text-white shadow-sm shadow-blue-500/30'
                    : 'bg-[#F4F6F8] text-[#002B5B] group-hover:text-[#008CFF]'
                }`}
              >
                <ShoppingBag
                  className={`w-[18px] h-[18px] transition-transform duration-300 ${
                    isShop && !categoriesOpen ? 'scale-105 stroke-[2.2]' : 'stroke-[1.9]'
                  }`}
                />
              </div>
              <span
                className={`text-[10px] mt-1 tracking-tight leading-none truncate max-w-full px-0.5 text-center ${
                  isShop && !categoriesOpen ? 'font-bold text-[#008CFF]' : 'font-semibold text-[#002B5B]'
                }`}
              >
                {isBangla ? 'শপ' : 'Shop'}
              </span>
              {isShop && !categoriesOpen && (
                <span className="absolute -bottom-0.5 w-5 h-0.5 rounded-full bg-[#008CFF]" />
              )}
            </div>
          </Link>

          {/* 4. Orders */}
          <Link
            href="/track-order"
            aria-label={isBangla ? 'অর্ডার' : 'Orders'}
            className="flex items-center justify-center h-full w-full min-h-[44px] focus:outline-none"
          >
            <div className="relative flex flex-col items-center justify-center h-full w-full py-1 transition-all duration-200 active:scale-90 group select-none">
              <div
                className={`relative w-11 h-7 rounded-full flex items-center justify-center transition-all duration-300 ${
                  isOrders && !categoriesOpen
                    ? 'bg-[#EAF4FF] text-[#008CFF] border border-[#008CFF]/30 shadow-xs'
                    : 'text-slate-500 group-hover:text-[#002B5B]'
                }`}
              >
                <PackageSearch
                  className={`w-[19px] h-[19px] transition-transform duration-300 ${
                    isOrders && !categoriesOpen ? 'scale-110 stroke-[2.2]' : 'stroke-[1.8]'
                  }`}
                />
              </div>
              <span
                className={`text-[10px] mt-1 tracking-tight leading-none truncate max-w-full px-0.5 text-center ${
                  isOrders && !categoriesOpen ? 'font-bold text-[#008CFF]' : 'font-medium text-slate-500'
                }`}
              >
                {isBangla ? 'অর্ডার' : 'Orders'}
              </span>
              {isOrders && !categoriesOpen && (
                <span className="absolute -bottom-0.5 w-5 h-0.5 rounded-full bg-[#008CFF]" />
              )}
            </div>
          </Link>

          {/* 5. Account */}
          <Link
            href={customer ? '/customer/dashboard' : '/customer/login'}
            aria-label={customer ? 'Account' : 'Login'}
            className="flex items-center justify-center h-full w-full min-h-[44px] focus:outline-none"
          >
            <div className="relative flex flex-col items-center justify-center h-full w-full py-1 transition-all duration-200 active:scale-90 group select-none">
              <div
                className={`relative w-11 h-7 rounded-full flex items-center justify-center transition-all duration-300 ${
                  isAccount && !categoriesOpen
                    ? 'bg-[#EAF4FF] text-[#008CFF] border border-[#008CFF]/30 shadow-xs'
                    : 'text-slate-500 group-hover:text-[#002B5B]'
                }`}
              >
                {customer ? (
                  <div className="w-5 h-5 rounded-full bg-gradient-to-tr from-[#008CFF] to-sky-400 flex items-center justify-center text-[10px] text-white font-black shadow-xs ring-1 ring-white">
                    {customer.name.charAt(0).toUpperCase()}
                  </div>
                ) : (
                  <User
                    className={`w-[19px] h-[19px] transition-transform duration-300 ${
                      isAccount && !categoriesOpen ? 'scale-110 stroke-[2.2]' : 'stroke-[1.8]'
                    }`}
                  />
                )}
              </div>
              <span
                className={`text-[10px] mt-1 tracking-tight leading-none truncate max-w-full px-0.5 text-center ${
                  isAccount && !categoriesOpen ? 'font-bold text-[#008CFF]' : 'font-medium text-slate-500'
                }`}
              >
                {customer
                  ? customer.name.split(' ')[0] || (isBangla ? 'অ্যাকাউন্ট' : 'Account')
                  : isBangla
                  ? 'অ্যাকাউন্ট'
                  : 'Account'}
              </span>
              {isAccount && !categoriesOpen && (
                <span className="absolute -bottom-0.5 w-5 h-0.5 rounded-full bg-[#008CFF]" />
              )}
            </div>
          </Link>
        </div>
      </nav>
    </>
  );
};

export default MobileBottomNav;
