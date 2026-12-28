'use client';

import React from 'react';
import Link from 'next/link';
import { PackageOpen, Phone, Search, X, Layers, ChevronLeft, ChevronRight, AlertCircle } from 'lucide-react';
import { ProductCard, ProductCardData } from '@/src/components/customer/ProductCard';
import { BUSINESS_INFO } from '@/lib/seoConfig';

interface ShopCatalogClientProps {
  initialProducts: ProductCardData[];
  searchQuery?: string;
  activeCategoryName?: string;
  activeCategorySlug?: string;
  invalidCategory?: string;
  totalCount?: number;
  currentPage?: number;
  totalPages?: number;
}

export const ShopCatalogClient: React.FC<ShopCatalogClientProps> = ({
  initialProducts,
  searchQuery,
  activeCategoryName,
  activeCategorySlug,
  invalidCategory,
  totalCount,
  currentPage = 1,
  totalPages = 1,
}) => {
  const trimmedQuery = searchQuery?.trim() || '';
  const displayCount = typeof totalCount === 'number' ? totalCount : initialProducts.length;

  const buildPageUrl = (page: number) => {
    const params = new URLSearchParams();
    if (activeCategorySlug) params.set('category', activeCategorySlug);
    if (trimmedQuery) params.set('q', trimmedQuery);
    if (page > 1) params.set('page', String(page));
    const qs = params.toString();
    return qs ? `/shop?${qs}` : '/shop';
  };

  return (
    <div className="space-y-6">
      {/* Active Category / Search Filter Bar */}
      {(activeCategoryName || trimmedQuery) && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-2xl border border-slate-200 px-4 py-3 shadow-2xs">
          <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-[#002B5B]">
            {activeCategoryName ? (
              <Layers size={15} className="text-[#008CFF] shrink-0" />
            ) : (
              <Search size={15} className="text-[#008CFF] shrink-0" />
            )}
            <span>
              Showing <strong>{displayCount}</strong> {displayCount === 1 ? 'product' : 'products'}
              {activeCategoryName && (
                <>
                  {' '}in <strong className="text-[#008CFF]">{activeCategoryName}</strong>
                </>
              )}
              {trimmedQuery && (
                <>
                  {' '}matching <strong className="text-[#008CFF]">&ldquo;{trimmedQuery}&rdquo;</strong>
                </>
              )}
            </span>
          </div>
          <Link
            href="/shop"
            className="inline-flex items-center gap-1 text-xs font-bold text-slate-600 hover:text-[#002B5B] bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded-xl transition-colors"
          >
            <X size={13} />
            <span>Browse All Products</span>
          </Link>
        </div>
      )}

      {/* Product Grid */}
      {initialProducts.length > 0 ? (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 3xl:grid-cols-6 4xl:grid-cols-7 gap-3 sm:gap-4 lg:gap-6">
            {initialProducts.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>

          {/* Pagination (Strictly within filtered result set) */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-4">
              {currentPage > 1 && (
                <Link
                  href={buildPageUrl(currentPage - 1)}
                  className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-[#008CFF] text-xs font-bold text-[#002B5B]"
                >
                  <ChevronLeft size={14} /> Previous
                </Link>
              )}
              <span className="text-xs font-semibold text-slate-600 px-3">
                Page {currentPage} of {totalPages}
              </span>
              {currentPage < totalPages && (
                <Link
                  href={buildPageUrl(currentPage + 1)}
                  className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-[#008CFF] text-xs font-bold text-[#002B5B]"
                >
                  Next <ChevronRight size={14} />
                </Link>
              )}
            </div>
          )}
        </>
      ) : (
        /* Strict Empty State — Never falls back to all products */
        <div className="bg-white rounded-2xl border border-slate-200 p-8 sm:p-12 text-center space-y-4 max-w-md mx-auto shadow-xs">
          <div className="w-14 h-14 rounded-full bg-blue-50 text-[#008CFF] flex items-center justify-center mx-auto">
            {invalidCategory ? <AlertCircle size={28} /> : <PackageOpen size={28} />}
          </div>
          <div>
            <h3 className="font-bold text-base text-[#002B5B]">
              {invalidCategory
                ? `Category "${invalidCategory}" was not found`
                : activeCategoryName
                ? `No products found in ${activeCategoryName}`
                : trimmedQuery
                ? `No products matched "${trimmedQuery}"`
                : 'No products found in this category'}
            </h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              {invalidCategory
                ? 'Please select one of our 24 official product categories or browse all products.'
                : activeCategoryName
                ? `There are currently no published products in the ${activeCategoryName} category. Browse all products or contact our showroom for stock updates.`
                : 'Try searching for another brand, model, or browse all available products in our catalog.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            <Link
              href="/shop"
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#002B5B] text-xs font-bold transition-all"
            >
              Browse All Products
            </Link>
            <a
              href={`tel:${BUSINESS_INFO.phoneClean}`}
              className="px-4 py-2 rounded-xl bg-[#008CFF] hover:bg-[#0070cc] text-white text-xs font-bold transition-all shadow-xs flex items-center gap-1.5"
            >
              <Phone size={13} />
              <span>Call Helpline: {BUSINESS_INFO.phone}</span>
            </a>
          </div>
        </div>
      )}
    </div>
  );
};
