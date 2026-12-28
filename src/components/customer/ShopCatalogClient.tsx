'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  PackageOpen,
  Phone,
  Search,
  X,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  AlertCircle,
  ArrowUpDown,
} from 'lucide-react';
import { ProductCard, ProductCardData } from '@/src/components/customer/ProductCard';
import { BUSINESS_INFO } from '@/lib/seoConfig';

export interface ShopFacetData {
  categories: { name: string; slug: string; count: number }[];
  brands: { name: string; count: number }[];
  warranties: { months: number; count: number }[];
  conditions: { name: string; count: number }[];
  availability: { inStock: number; outOfStock: number };
  priceRange: { min: number; max: number };
  specGroups: { key: string; label: string; options: { value: string; count: number }[] }[];
}

export interface ActiveShopFilters {
  categorySlug: string;
  categoryName: string;
  invalidCategory: string;
  brands: string[];
  minPrice: string;
  maxPrice: string;
  availability: string;
  warranty: string;
  condition: string;
  sort: string;
  q: string;
  specs: Record<string, string>;
}

interface ShopCatalogClientProps {
  initialProducts: ProductCardData[];
  facets: ShopFacetData;
  activeFilters: ActiveShopFilters;
  totalCount: number;
  currentPage: number;
  totalPages: number;
}

const SORT_OPTIONS = [
  { value: 'recommended', label: 'Recommended' },
  { value: 'newest', label: 'Newest First' },
  { value: 'price-asc', label: 'Price: Low to High' },
  { value: 'price-desc', label: 'Price: High to Low' },
  { value: 'name-asc', label: 'Name: A to Z' },
  { value: 'name-desc', label: 'Name: Z to A' },
];

function formatWarrantyLabel(months: number): string {
  if (months === 0) return 'No Warranty';
  if (months === 12) return '1 Year (12 Months)';
  if (months === 24) return '2 Years (24 Months)';
  return `${months} Months`;
}

export const ShopCatalogClient: React.FC<ShopCatalogClientProps> = ({
  initialProducts,
  facets,
  activeFilters,
  totalCount,
  currentPage,
  totalPages,
}) => {
  const router = useRouter();
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [searchInput, setSearchInput] = useState(activeFilters.q);
  const [minPriceInput, setMinPriceInput] = useState(activeFilters.minPrice);
  const [maxPriceInput, setMaxPriceInput] = useState(activeFilters.maxPrice);
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    category: true,
    brand: true,
    price: true,
    availability: true,
    warranty: false,
    condition: true,
  });

  useEffect(() => {
    setSearchInput(activeFilters.q);
    setMinPriceInput(activeFilters.minPrice);
    setMaxPriceInput(activeFilters.maxPrice);
  }, [activeFilters.q, activeFilters.minPrice, activeFilters.maxPrice]);

  const navigateWithFilters = (overrides: Partial<ActiveShopFilters> & { page?: number }) => {
    const next: ActiveShopFilters = {
      ...activeFilters,
      ...overrides,
      specs: overrides.specs !== undefined ? overrides.specs : activeFilters.specs,
    };
    const params = new URLSearchParams();
    if (next.categorySlug) params.set('category', next.categorySlug);
    if (next.brands.length > 0) params.set('brand', next.brands.join(','));
    if (next.minPrice) params.set('minPrice', next.minPrice);
    if (next.maxPrice) params.set('maxPrice', next.maxPrice);
    if (next.availability) params.set('availability', next.availability);
    if (next.warranty !== '') params.set('warranty', next.warranty);
    if (next.condition) params.set('condition', next.condition);
    if (next.q.trim()) params.set('q', next.q.trim());
    if (next.sort && next.sort !== 'recommended') params.set('sort', next.sort);
    for (const [k, v] of Object.entries(next.specs || {})) {
      if (v) params.set(k, v);
    }
    if (overrides.page && overrides.page > 1) {
      params.set('page', String(overrides.page));
    }
    const qs = params.toString();
    router.push(qs ? `/shop?${qs}` : '/shop');
  };

  const toggleBrand = (brandName: string) => {
    const exists = activeFilters.brands.some((b) => b.toLowerCase() === brandName.toLowerCase());
    const nextBrands = exists
      ? activeFilters.brands.filter((b) => b.toLowerCase() !== brandName.toLowerCase())
      : [...activeFilters.brands, brandName];
    navigateWithFilters({ brands: nextBrands, page: 1 });
  };

  const toggleSection = (key: string) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleApplyPrice = (e: React.FormEvent) => {
    e.preventDefault();
    navigateWithFilters({
      minPrice: minPriceInput.trim(),
      maxPrice: maxPriceInput.trim(),
      page: 1,
    });
    setMobileDrawerOpen(false);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    navigateWithFilters({ q: searchInput, page: 1 });
  };

  // Build Active Filter Chips
  const chips: { label: string; onRemove: () => void }[] = [];
  if (activeFilters.categoryName) {
    chips.push({
      label: `Category: ${activeFilters.categoryName}`,
      onRemove: () => navigateWithFilters({ categorySlug: '', categoryName: '', specs: {}, page: 1 }),
    });
  }
  for (const b of activeFilters.brands) {
    chips.push({
      label: `Brand: ${b}`,
      onRemove: () => toggleBrand(b),
    });
  }
  if (activeFilters.minPrice || activeFilters.maxPrice) {
    const label =
      activeFilters.minPrice && activeFilters.maxPrice
        ? `Price: ৳${Number(activeFilters.minPrice).toLocaleString('en-BD')}–৳${Number(activeFilters.maxPrice).toLocaleString('en-BD')}`
        : activeFilters.minPrice
        ? `Min Price: ৳${Number(activeFilters.minPrice).toLocaleString('en-BD')}`
        : `Max Price: ৳${Number(activeFilters.maxPrice).toLocaleString('en-BD')}`;
    chips.push({
      label,
      onRemove: () => navigateWithFilters({ minPrice: '', maxPrice: '', page: 1 }),
    });
  }
  if (activeFilters.availability) {
    chips.push({
      label: activeFilters.availability === 'in-stock' ? 'In Stock Only' : 'Out of Stock',
      onRemove: () => navigateWithFilters({ availability: '', page: 1 }),
    });
  }
  if (activeFilters.warranty !== '') {
    chips.push({
      label: `Warranty: ${formatWarrantyLabel(Number(activeFilters.warranty))}`,
      onRemove: () => navigateWithFilters({ warranty: '', page: 1 }),
    });
  }
  if (activeFilters.condition) {
    chips.push({
      label: `Condition: ${activeFilters.condition}`,
      onRemove: () => navigateWithFilters({ condition: '', page: 1 }),
    });
  }
  for (const group of facets.specGroups) {
    const v = activeFilters.specs[group.key];
    if (v) {
      chips.push({
        label: `${group.label}: ${v}`,
        onRemove: () => {
          const nextSpecs = { ...activeFilters.specs };
          delete nextSpecs[group.key];
          navigateWithFilters({ specs: nextSpecs, page: 1 });
        },
      });
    }
  }
  if (activeFilters.q) {
    chips.push({
      label: `Search: "${activeFilters.q}"`,
      onRemove: () => navigateWithFilters({ q: '', page: 1 }),
    });
  }

  const activeFilterCount = chips.length;

  const renderFilterSidebarContent = () => (
    <div className="space-y-4">
      <div className="flex items-center justify-between pb-2 border-b border-slate-200">
        <span className="text-sm font-black text-[#002B5B] flex items-center gap-1.5">
          <SlidersHorizontal size={15} className="text-[#008CFF]" />
          Filters {activeFilterCount > 0 && `(${activeFilterCount})`}
        </span>
        {activeFilterCount > 0 && (
          <Link
            href="/shop"
            onClick={() => setMobileDrawerOpen(false)}
            className="text-xs font-bold text-[#008CFF] hover:underline"
          >
            Clear All
          </Link>
        )}
      </div>

      {/* A. Category Filter (All 24 Official Categories) */}
      <div className="border-b border-slate-100 pb-3">
        <button
          type="button"
          onClick={() => toggleSection('category')}
          className="w-full flex items-center justify-between text-xs font-extrabold uppercase tracking-wider text-[#002B5B] py-1"
        >
          <span>Category (24)</span>
          <ChevronDown
            size={14}
            className={`transition-transform ${openSections.category ? 'rotate-180' : ''}`}
          />
        </button>
        {openSections.category && (
          <div className="mt-2 space-y-1 max-h-60 overflow-y-auto pr-1">
            <button
              type="button"
              onClick={() => {
                navigateWithFilters({ categorySlug: '', categoryName: '', specs: {}, page: 1 });
                setMobileDrawerOpen(false);
              }}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                !activeFilters.categorySlug
                  ? 'bg-[#008CFF] text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <span>All Products</span>
            </button>
            {facets.categories.map((cat) => {
              const isSelected = activeFilters.categorySlug === cat.slug;
              return (
                <button
                  key={cat.slug}
                  type="button"
                  onClick={() => {
                    navigateWithFilters({
                      categorySlug: cat.slug,
                      categoryName: cat.name,
                      specs: {},
                      page: 1,
                    });
                    setMobileDrawerOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition ${
                    isSelected
                      ? 'bg-[#008CFF] text-white font-bold'
                      : 'text-slate-700 hover:bg-slate-100 font-medium'
                  }`}
                >
                  <span className="truncate">{cat.name}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                      isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {cat.count}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* B. Brand Filter (Multi-select, real DB brands only) */}
      {facets.brands.length > 0 && (
        <div className="border-b border-slate-100 pb-3">
          <button
            type="button"
            onClick={() => toggleSection('brand')}
            className="w-full flex items-center justify-between text-xs font-extrabold uppercase tracking-wider text-[#002B5B] py-1"
          >
            <span>Brand</span>
            <ChevronDown
              size={14}
              className={`transition-transform ${openSections.brand ? 'rotate-180' : ''}`}
            />
          </button>
          {openSections.brand && (
            <div className="mt-2 space-y-1.5 max-h-48 overflow-y-auto pr-1">
              {facets.brands.map((b) => {
                const checked = activeFilters.brands.some(
                  (sb) => sb.toLowerCase() === b.name.toLowerCase()
                );
                return (
                  <label
                    key={b.name}
                    className="flex items-center justify-between gap-2 text-xs text-slate-700 cursor-pointer hover:text-[#008CFF]"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleBrand(b.name)}
                        className="rounded border-slate-300 text-[#008CFF] focus:ring-[#008CFF]"
                      />
                      <span className="truncate font-medium">{b.name}</span>
                    </span>
                    <span className="text-[10px] text-slate-400">({b.count})</span>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* C. Price Range Filter (BDT ৳) */}
      <div className="border-b border-slate-100 pb-3">
        <button
          type="button"
          onClick={() => toggleSection('price')}
          className="w-full flex items-center justify-between text-xs font-extrabold uppercase tracking-wider text-[#002B5B] py-1"
        >
          <span>Price Range (৳)</span>
          <ChevronDown
            size={14}
            className={`transition-transform ${openSections.price ? 'rotate-180' : ''}`}
          />
        </button>
        {openSections.price && (
          <form onSubmit={handleApplyPrice} className="mt-2 space-y-2">
            {facets.priceRange.max > 0 && (
              <p className="text-[11px] text-slate-500">
                Range: ৳{facets.priceRange.min.toLocaleString('en-BD')} – ৳
                {facets.priceRange.max.toLocaleString('en-BD')}
              </p>
            )}
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                min={0}
                placeholder="Min ৳"
                value={minPriceInput}
                onChange={(e) => setMinPriceInput(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-[#008CFF]"
              />
              <input
                type="number"
                min={0}
                placeholder="Max ৳"
                value={maxPriceInput}
                onChange={(e) => setMaxPriceInput(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-[#008CFF]"
              />
            </div>
            {facets.priceRange.max > facets.priceRange.min && (
              <input
                type="range"
                min={facets.priceRange.min}
                max={facets.priceRange.max}
                step={500}
                value={maxPriceInput ? Number(maxPriceInput) : facets.priceRange.max}
                onChange={(e) => setMaxPriceInput(e.target.value)}
                aria-label="Maximum price slider"
                className="w-full accent-[#008CFF]"
              />
            )}
            <div className="flex gap-2">
              <button
                type="submit"
                className="flex-1 py-1.5 rounded-lg bg-[#008CFF] hover:bg-[#0070cc] text-white text-xs font-bold transition"
              >
                Apply
              </button>
              {(activeFilters.minPrice || activeFilters.maxPrice) && (
                <button
                  type="button"
                  onClick={() => {
                    setMinPriceInput('');
                    setMaxPriceInput('');
                    navigateWithFilters({ minPrice: '', maxPrice: '', page: 1 });
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-bold"
                >
                  Reset
                </button>
              )}
            </div>
          </form>
        )}
      </div>

      {/* D. Availability Filter */}
      <div className="border-b border-slate-100 pb-3">
        <button
          type="button"
          onClick={() => toggleSection('availability')}
          className="w-full flex items-center justify-between text-xs font-extrabold uppercase tracking-wider text-[#002B5B] py-1"
        >
          <span>Availability</span>
          <ChevronDown
            size={14}
            className={`transition-transform ${openSections.availability ? 'rotate-180' : ''}`}
          />
        </button>
        {openSections.availability && (
          <div className="mt-2 space-y-1.5">
            <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
              <span className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={activeFilters.availability === 'in-stock'}
                  onChange={() =>
                    navigateWithFilters({
                      availability: activeFilters.availability === 'in-stock' ? '' : 'in-stock',
                      page: 1,
                    })
                  }
                  className="rounded border-slate-300 text-[#008CFF]"
                />
                <span>In Stock</span>
              </span>
              <span className="text-[10px] text-slate-400">({facets.availability.inStock})</span>
            </label>
            <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
              <span className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={activeFilters.availability === 'out-of-stock'}
                  onChange={() =>
                    navigateWithFilters({
                      availability: activeFilters.availability === 'out-of-stock' ? '' : 'out-of-stock',
                      page: 1,
                    })
                  }
                  className="rounded border-slate-300 text-[#008CFF]"
                />
                <span>Out of Stock</span>
              </span>
              <span className="text-[10px] text-slate-400">({facets.availability.outOfStock})</span>
            </label>
          </div>
        )}
      </div>

      {/* E. Condition Filter (only if real condition values exist in DB) */}
      {facets.conditions.length > 0 && (
        <div className="border-b border-slate-100 pb-3">
          <button
            type="button"
            onClick={() => toggleSection('condition')}
            className="w-full flex items-center justify-between text-xs font-extrabold uppercase tracking-wider text-[#002B5B] py-1"
          >
            <span>Condition</span>
            <ChevronDown
              size={14}
              className={`transition-transform ${openSections.condition ? 'rotate-180' : ''}`}
            />
          </button>
          {openSections.condition && (
            <div className="mt-2 space-y-1.5">
              {facets.conditions.map((c) => (
                <label key={c.name} className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
                  <span className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={activeFilters.condition.toLowerCase() === c.name.toLowerCase()}
                      onChange={() =>
                        navigateWithFilters({
                          condition: activeFilters.condition.toLowerCase() === c.name.toLowerCase() ? '' : c.name,
                          page: 1,
                        })
                      }
                      className="rounded border-slate-300 text-[#008CFF]"
                    />
                    <span>{c.name}</span>
                  </span>
                  <span className="text-[10px] text-slate-400">({c.count})</span>
                </label>
              ))}
            </div>
          )}
        </div>
      )}

      {/* F. Warranty Filter (real DB warranty periods) */}
      {facets.warranties.length > 0 && (
        <div className="border-b border-slate-100 pb-3">
          <button
            type="button"
            onClick={() => toggleSection('warranty')}
            className="w-full flex items-center justify-between text-xs font-extrabold uppercase tracking-wider text-[#002B5B] py-1"
          >
            <span>Warranty</span>
            <ChevronDown
              size={14}
              className={`transition-transform ${openSections.warranty ? 'rotate-180' : ''}`}
            />
          </button>
          {openSections.warranty && (
            <div className="mt-2 space-y-1.5">
              {facets.warranties.map((w) => (
                <label key={w.months} className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
                  <span className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={activeFilters.warranty === String(w.months)}
                      onChange={() =>
                        navigateWithFilters({
                          warranty: activeFilters.warranty === String(w.months) ? '' : String(w.months),
                          page: 1,
                        })
                      }
                      className="rounded border-slate-300 text-[#008CFF]"
                    />
                    <span>{formatWarrantyLabel(w.months)}</span>
                  </span>
                  <span className="text-[10px] text-slate-400">({w.count})</span>
                </label>
              ))}
            </div>
          )}
        </div>
      )}

      {/* G. Dynamic Category-Specific Smart Filters (from real product.specs) */}
      {facets.specGroups.map((group) => (
        <div key={group.key} className="border-b border-slate-100 pb-3">
          <p className="text-xs font-extrabold uppercase tracking-wider text-[#002B5B] py-1">
            {group.label}
          </p>
          <div className="mt-1.5 space-y-1.5 max-h-40 overflow-y-auto pr-1">
            {group.options.map((opt) => {
              const isSelected =
                (activeFilters.specs[group.key] || '').toLowerCase() === opt.value.toLowerCase();
              return (
                <label key={opt.value} className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
                  <span className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => {
                        const nextSpecs = { ...activeFilters.specs };
                        if (isSelected) delete nextSpecs[group.key];
                        else nextSpecs[group.key] = opt.value;
                        navigateWithFilters({ specs: nextSpecs, page: 1 });
                      }}
                      className="rounded border-slate-300 text-[#008CFF]"
                    />
                    <span className="truncate">{opt.value}</span>
                  </span>
                  <span className="text-[10px] text-slate-400">({opt.count})</span>
                </label>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <div className="flex flex-col lg:flex-row gap-6 items-start">
      {/* Desktop Left Filter Sidebar */}
      <aside className="hidden lg:block w-64 xl:w-72 shrink-0 bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs sticky top-24">
        {renderFilterSidebarContent()}
      </aside>

      {/* Mobile Filter Drawer */}
      {mobileDrawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="absolute inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <div className="relative ml-auto w-[86vw] max-w-sm bg-white h-full flex flex-col shadow-2xl">
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-200">
              <span className="font-black text-sm text-[#002B5B]">Filter Products</span>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                aria-label="Close filters"
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">{renderFilterSidebarContent()}</div>
            <div className="p-3 border-t border-slate-200 grid grid-cols-2 gap-2 bg-slate-50">
              <Link
                href="/shop"
                onClick={() => setMobileDrawerOpen(false)}
                className="py-2.5 rounded-xl border border-slate-300 text-center text-xs font-bold text-slate-700 bg-white"
              >
                Clear All
              </Link>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                className="py-2.5 rounded-xl bg-[#008CFF] text-white text-xs font-bold"
              >
                Show Results ({totalCount})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Right Main Product Column */}
      <div className="flex-1 min-w-0 w-full space-y-4">
        {/* Toolbar: Mobile Filter Button + Search + Sort */}
        <div className="bg-white rounded-2xl border border-slate-200 p-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shadow-2xs">
          <div className="flex items-center gap-2 flex-1">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className="lg:hidden inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#EAF4FF] text-[#008CFF] border border-[#008CFF]/30 text-xs font-bold shrink-0"
            >
              <SlidersHorizontal size={14} />
              <span>Filter</span>
              {activeFilterCount > 0 && (
                <span className="bg-[#008CFF] text-white text-[10px] px-1.5 py-0.5 rounded-full">
                  {activeFilterCount}
                </span>
              )}
            </button>

            <form onSubmit={handleSearchSubmit} className="flex-1 flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
              <Search size={14} className="text-slate-400 shrink-0" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={
                  activeFilters.categoryName
                    ? `Search in ${activeFilters.categoryName}...`
                    : 'Search laptops, routers, CCTV, SKU...'
                }
                className="w-full text-xs bg-transparent text-[#002B5B] focus:outline-none"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    navigateWithFilters({ q: '', page: 1 });
                  }}
                  className="text-slate-400 hover:text-slate-600"
                  aria-label="Clear search"
                >
                  <X size={13} />
                </button>
              )}
            </form>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2">
            <span className="text-xs text-slate-500 font-semibold whitespace-nowrap">
              <strong className="text-[#002B5B]">{totalCount}</strong>{' '}
              {totalCount === 1 ? 'Product' : 'Products'}
            </span>
            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
              <ArrowUpDown size={13} className="text-slate-400 shrink-0" />
              <select
                aria-label="Sort products"
                value={activeFilters.sort}
                onChange={(e) => navigateWithFilters({ sort: e.target.value, page: 1 })}
                className="text-xs font-bold bg-transparent text-[#002B5B] focus:outline-none cursor-pointer"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Active Filter Chips */}
        {chips.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {chips.map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={chip.onRemove}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#EAF4FF] hover:bg-blue-100 text-[#002B5B] border border-[#008CFF]/30 text-xs font-semibold transition"
              >
                <span>{chip.label}</span>
                <X size={12} className="text-[#008CFF]" />
              </button>
            ))}
            <Link
              href="/shop"
              className="text-xs font-bold text-rose-600 hover:underline px-2 py-1"
            >
              Clear All
            </Link>
          </div>
        )}

        {/* Product Grid */}
        {initialProducts.length > 0 ? (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
              {initialProducts.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>

            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 pt-4">
                {currentPage > 1 && (
                  <button
                    type="button"
                    onClick={() => navigateWithFilters({ page: currentPage - 1 })}
                    className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-[#008CFF] text-xs font-bold text-[#002B5B]"
                  >
                    <ChevronLeft size={14} /> Previous
                  </button>
                )}
                <span className="text-xs font-semibold text-slate-600 px-3">
                  Page {currentPage} of {totalPages}
                </span>
                {currentPage < totalPages && (
                  <button
                    type="button"
                    onClick={() => navigateWithFilters({ page: currentPage + 1 })}
                    className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-[#008CFF] text-xs font-bold text-[#002B5B]"
                  >
                    Next <ChevronRight size={14} />
                  </button>
                )}
              </div>
            )}
          </>
        ) : (
          /* Strict Empty State */
          <div className="bg-white rounded-2xl border border-slate-200 p-8 sm:p-12 text-center space-y-4 max-w-md mx-auto shadow-xs">
            <div className="w-14 h-14 rounded-full bg-blue-50 text-[#008CFF] flex items-center justify-center mx-auto">
              {activeFilters.invalidCategory ? <AlertCircle size={28} /> : <PackageOpen size={28} />}
            </div>
            <div>
              <h3 className="font-bold text-base text-[#002B5B]">
                {activeFilters.invalidCategory
                  ? `Category "${activeFilters.invalidCategory}" was not found`
                  : 'No products found matching your filters.'}
              </h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Try adjusting or clearing your selected filters, or browse all available products in our catalog.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <Link
                href="/shop"
                className="px-4 py-2 rounded-xl bg-[#008CFF] hover:bg-[#0070cc] text-white text-xs font-bold transition-all"
              >
                Clear All Filters
              </Link>
              <a
                href={`tel:${BUSINESS_INFO.phoneClean}`}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#002B5B] text-xs font-bold transition-all flex items-center gap-1.5"
              >
                <Phone size={13} />
                <span>{BUSINESS_INFO.phone}</span>
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
