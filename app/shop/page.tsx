import React from 'react';
import type { Metadata } from 'next';
import { prisma } from '@/lib/prisma';
import {
  generateSeoMetadata,
  buildItemListSchema,
  getProductUrlPath,
  resolveCleanImageUrl,
} from '@/lib/seoConfig';
import {
  OFFICIAL_CATEGORIES,
  resolveOfficialCategory,
  doesProductMatchOfficialCategory,
  buildStrictCategoryWhere,
} from '@/lib/officialCategories';
import { CustomerHeader } from '@/src/components/customer/CustomerHeader';
import { CustomerFooter } from '@/src/components/customer/CustomerFooter';
import { Breadcrumb } from '@/src/components/customer/Breadcrumb';
import { ShopCatalogClient, ShopFacetData } from '@/src/components/customer/ShopCatalogClient';
import type { ProductCardData } from '@/src/components/customer/ProductCard';
import { Layers, ShieldCheck, Truck, CreditCard } from 'lucide-react';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 24;

interface ShopPageProps {
  searchParams?: Record<string, string | string[] | undefined>;
}

function getParam(
  params: Record<string, string | string[] | undefined> | undefined,
  key: string
): string {
  const val = params?.[key];
  if (Array.isArray(val)) return (val[0] || '').trim();
  return typeof val === 'string' ? val.trim() : '';
}

function getMultiParam(
  params: Record<string, string | string[] | undefined> | undefined,
  key: string
): string[] {
  const raw = getParam(params, key);
  if (!raw) return [];
  return Array.from(
    new Set(
      raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
}

/** Category-specific spec keys to surface dynamically when real values exist in DB */
const CATEGORY_SPEC_ALLOWLIST: Record<string, { key: string; label: string; aliases: string[] }[]> = {
  laptop: [
    { key: 'processor', label: 'Processor', aliases: ['processor', 'cpu', 'processor model', 'processor brand'] },
    { key: 'generation', label: 'Generation', aliases: ['generation', 'processor generation', 'gen'] },
    { key: 'ram', label: 'RAM', aliases: ['ram', 'memory'] },
    { key: 'storage', label: 'Storage', aliases: ['storage', 'ssd', 'hdd', 'storage capacity'] },
    { key: 'display', label: 'Display Size', aliases: ['display', 'display size', 'screen', 'screen size'] },
    { key: 'graphics', label: 'Graphics', aliases: ['graphics', 'gpu', 'graphics card'] },
  ],
  'desktop-computer': [
    { key: 'processor', label: 'Processor', aliases: ['processor', 'cpu'] },
    { key: 'ram', label: 'RAM', aliases: ['ram', 'memory'] },
    { key: 'storage', label: 'Storage', aliases: ['storage', 'ssd', 'hdd'] },
    { key: 'graphics', label: 'Graphics Card', aliases: ['graphics', 'gpu', 'graphics card'] },
  ],
  'cctv-camera': [
    { key: 'resolution', label: 'Resolution', aliases: ['resolution', 'megapixel', 'mp'] },
    { key: 'cameraType', label: 'Camera Type', aliases: ['camera type', 'type', 'form factor'] },
    { key: 'connectivity', label: 'Connectivity', aliases: ['connectivity', 'connection', 'wifi', 'wired'] },
    { key: 'nightVision', label: 'Night Vision', aliases: ['night vision', 'ir', 'colorvu'] },
  ],
  router: [
    { key: 'wifiStandard', label: 'Wi-Fi Standard', aliases: ['wifi standard', 'wi-fi standard', 'standard', 'wireless'] },
    { key: 'band', label: 'Frequency Band', aliases: ['band', 'frequency band', 'frequency'] },
    { key: 'antennas', label: 'Antennas', aliases: ['antennas', 'antenna', 'number of antennas'] },
    { key: 'speed', label: 'Speed', aliases: ['speed', 'max speed', 'data rate'] },
  ],
  'networking-products': [
    { key: 'productType', label: 'Product Type', aliases: ['type', 'product type'] },
    { key: 'ports', label: 'Ports', aliases: ['ports', 'port count', 'lan ports'] },
    { key: 'speed', label: 'Network Speed', aliases: ['speed', 'network speed'] },
  ],
  monitor: [
    { key: 'display', label: 'Screen Size', aliases: ['display', 'screen size', 'size'] },
    { key: 'resolution', label: 'Resolution', aliases: ['resolution'] },
    { key: 'refreshRate', label: 'Refresh Rate', aliases: ['refresh rate', 'hz'] },
    { key: 'panel', label: 'Panel Type', aliases: ['panel', 'panel type'] },
  ],
  smartphone: [
    { key: 'ram', label: 'RAM', aliases: ['ram', 'memory'] },
    { key: 'storage', label: 'Storage', aliases: ['storage', 'rom'] },
    { key: 'display', label: 'Display', aliases: ['display', 'display size'] },
    { key: 'battery', label: 'Battery', aliases: ['battery', 'battery capacity'] },
  ],
  printer: [
    { key: 'printerType', label: 'Printer Type', aliases: ['printer type', 'type'] },
    { key: 'technology', label: 'Technology', aliases: ['technology', 'printing technology'] },
    { key: 'connectivity', label: 'Connectivity', aliases: ['connectivity', 'interface'] },
  ],
};

function extractSpecValue(specs: any, aliases: string[]): string | null {
  if (!specs || typeof specs !== 'object' || Array.isArray(specs)) return null;
  for (const [k, v] of Object.entries(specs)) {
    if (v === null || v === undefined || String(v).trim() === '') continue;
    const normKey = k.toLowerCase().trim();
    if (aliases.some((a) => normKey === a || normKey.includes(a))) {
      return String(v).trim();
    }
  }
  return null;
}

function buildOrderBy(sortParam: string): any[] {
  switch (sortParam) {
    case 'newest':
      return [{ createdAt: 'desc' }];
    case 'price-asc':
      return [{ retailPrice: 'asc' }, { updatedAt: 'desc' }];
    case 'price-desc':
      return [{ retailPrice: 'desc' }, { updatedAt: 'desc' }];
    case 'name-asc':
      return [{ name: 'asc' }];
    case 'name-desc':
      return [{ name: 'desc' }];
    case 'recommended':
    default:
      return [{ isFeatured: 'desc' }, { updatedAt: 'desc' }];
  }
}

export async function generateMetadata({ searchParams }: ShopPageProps): Promise<Metadata> {
  const query = getParam(searchParams, 'q');
  const rawCategory = getParam(searchParams, 'category');
  const resolvedCategory = rawCategory ? resolveOfficialCategory(rawCategory) : null;

  if (resolvedCategory) {
    return generateSeoMetadata({
      title: `${resolvedCategory.name} Price in Bangladesh | NEED ELECTRO`,
      description: `Shop genuine ${resolvedCategory.name} in Bangladesh at NEED ELECTRO (MR Plaza, Shop No 4, Kusumbag, Madhubazar, Moulvibazar). Filter by brand, price, warranty, and specs.`,
      path: `/shop?category=${resolvedCategory.slug}`,
      noIndex: Boolean(query),
      keywords: [
        `${resolvedCategory.name} price in Bangladesh`,
        `${resolvedCategory.name} shop in Moulvibazar`,
        'NEED ELECTRO',
      ],
    });
  }

  return generateSeoMetadata({
    title: query
      ? `Search: ${query} — Computer & Laptop Shop | NEED ELECTRO`
      : 'Computer & Laptop Shop in Moulvibazar & BD | NEED ELECTRO Store',
    description:
      'Shop laptops, desktop PCs, CCTV cameras, routers & computer accessories at NEED ELECTRO in Moulvibazar & across Bangladesh. Filter by brand, price, warranty & availability.',
    path: '/shop',
    noIndex: Boolean(query) || Boolean(rawCategory),
  });
}

export default async function ShopMasterPage({ searchParams }: ShopPageProps) {
  const rawQuery = getParam(searchParams, 'q');
  const rawCategory = getParam(searchParams, 'category');
  const selectedBrands = getMultiParam(searchParams, 'brand');
  const minPriceParam = getParam(searchParams, 'minPrice');
  const maxPriceParam = getParam(searchParams, 'maxPrice');
  const availability = getParam(searchParams, 'availability'); // 'in-stock' | 'out-of-stock'
  const warrantyParam = getParam(searchParams, 'warranty'); // e.g. '0', '6', '12', '24'
  const conditionParam = getParam(searchParams, 'condition');
  const sortParam = getParam(searchParams, 'sort') || 'recommended';
  const pageNum = Math.max(1, parseInt(getParam(searchParams, 'page') || '1', 10) || 1);

  const minPrice =
    minPriceParam !== '' && Number.isFinite(Number(minPriceParam))
      ? Math.max(0, Number(minPriceParam))
      : null;
  const maxPrice =
    maxPriceParam !== '' && Number.isFinite(Number(maxPriceParam))
      ? Math.max(0, Number(maxPriceParam))
      : null;

  const isCategoryRequested = Boolean(rawCategory && rawCategory.toLowerCase() !== 'all');
  const resolvedCategory = isCategoryRequested ? resolveOfficialCategory(rawCategory) : null;
  const isInvalidCategory = isCategoryRequested && !resolvedCategory;

  // Dynamic category-specific spec filters from URL
  const specDefs = resolvedCategory ? CATEGORY_SPEC_ALLOWLIST[resolvedCategory.slug] || [] : [];
  const activeSpecFilters: Record<string, string> = {};
  for (const def of specDefs) {
    const val = getParam(searchParams, def.key);
    if (val) activeSpecFilters[def.key] = val;
  }
  const hasJsonSpecFilters = Boolean(conditionParam) || Object.keys(activeSpecFilters).length > 0;

  const basePublishedWhere = {
    status: { in: ['ACTIVE', 'OUT_OF_STOCK'] as any },
    isPublished: true,
  };

  // Build strict SQL WHERE clauses for products
  const categoryScopeClauses: any[] = [basePublishedWhere];
  if (resolvedCategory) {
    categoryScopeClauses.push(buildStrictCategoryWhere(resolvedCategory));
  }
  const categoryScopeWhere = { AND: categoryScopeClauses };

  const productFilterClauses: any[] = [...categoryScopeClauses];

  if (selectedBrands.length > 0) {
    productFilterClauses.push({
      OR: selectedBrands.map((b) => ({
        brand: { equals: b, mode: 'insensitive' },
      })),
    });
  }

  if (minPrice !== null || maxPrice !== null) {
    const priceCond: any = {};
    if (minPrice !== null) priceCond.gte = minPrice;
    if (maxPrice !== null) priceCond.lte = maxPrice;
    productFilterClauses.push({ retailPrice: priceCond });
  }

  if (availability === 'in-stock') {
    productFilterClauses.push({ currentStock: { gt: 0 } });
  } else if (availability === 'out-of-stock') {
    productFilterClauses.push({ currentStock: { lte: 0 } });
  }

  if (warrantyParam !== '' && Number.isFinite(Number(warrantyParam))) {
    const wNum = Number(warrantyParam);
    if (wNum === 0) {
      productFilterClauses.push({
        OR: [{ warrantyPeriodMonths: 0 }, { warrantyPeriodMonths: null }],
      });
    } else {
      productFilterClauses.push({ warrantyPeriodMonths: wNum });
    }
  }

  if (rawQuery) {
    productFilterClauses.push({
      OR: [
        { name: { contains: rawQuery, mode: 'insensitive' } },
        { brand: { contains: rawQuery, mode: 'insensitive' } },
        { model: { contains: rawQuery, mode: 'insensitive' } },
        { sku: { contains: rawQuery, mode: 'insensitive' } },
        { category: { contains: rawQuery, mode: 'insensitive' } },
        { description: { contains: rawQuery, mode: 'insensitive' } },
      ],
    });
  }

  const fullWhere = { AND: productFilterClauses };
  const orderBy = buildOrderBy(sortParam);

  let categoryGroups: { category: string; _count: { _all: number } }[] = [];
  let facetRows: any[] = [];
  let pageRows: any[] = [];
  let totalCount = 0;

  try {
    // 1. Always fetch lightweight SQL groupBy for all 24 category counts
    const groupByPromise = prisma.product.groupBy({
      by: ['category'],
      where: basePublishedWhere,
      _count: { _all: true },
    });

    if (isInvalidCategory) {
      // STRICT: Never fall back to all products when category is invalid
      categoryGroups = (await groupByPromise) as any;
    } else {
      // 2. Fetch lightweight facet rows scoped to the selected category (NO description/imageUrl!)
      const facetPromise = prisma.product.findMany({
        where: categoryScopeWhere,
        select: {
          brand: true,
          retailPrice: true,
          currentStock: true,
          warrantyPeriodMonths: true,
          specs: specDefs.length > 0 || Boolean(conditionParam),
        },
      });

      const productSelect = {
        id: true,
        name: true,
        sku: true,
        category: true,
        brand: true,
        model: true,
        imageUrl: true,
        retailPrice: true,
        emiPrice: true,
        currentStock: true,
        warrantyPeriodMonths: true,
        specs: hasJsonSpecFilters,
      };

      if (hasJsonSpecFilters) {
        // When filtering by JSON specs/condition, fetch SQL-filtered rows and apply exact JSON filter
        const [groups, fRows, candidateRows] = await Promise.all([
          groupByPromise,
          facetPromise,
          prisma.product.findMany({
            where: fullWhere,
            select: productSelect,
            orderBy,
          }),
        ]);
        categoryGroups = groups as any;
        facetRows = fRows;

        const specFiltered = candidateRows.filter((p: any) => {
          if (conditionParam) {
            const cond = extractSpecValue(p.specs, ['condition', 'product condition']);
            if (!cond || cond.toLowerCase() !== conditionParam.toLowerCase()) return false;
          }
          for (const def of specDefs) {
            const expected = activeSpecFilters[def.key];
            if (expected) {
              const actual = extractSpecValue(p.specs, def.aliases);
              if (!actual || actual.toLowerCase() !== expected.toLowerCase()) return false;
            }
          }
          return true;
        });

        totalCount = specFiltered.length;
        const safeP = Math.min(pageNum, Math.max(1, Math.ceil(totalCount / PAGE_SIZE)));
        pageRows = specFiltered.slice((safeP - 1) * PAGE_SIZE, safeP * PAGE_SIZE);
      } else {
        // Fast SQL-native pagination: at most 24 rows transferred!
        const [groups, fRows, countRes, pRows] = await Promise.all([
          groupByPromise,
          facetPromise,
          prisma.product.count({ where: fullWhere }),
          prisma.product.findMany({
            where: fullWhere,
            select: productSelect,
            orderBy,
            skip: (pageNum - 1) * PAGE_SIZE,
            take: PAGE_SIZE,
          }),
        ]);
        categoryGroups = groups as any;
        facetRows = fRows;
        totalCount = countRes;
        pageRows = pRows;
      }
    }
  } catch (err) {
    console.error('Shop catalog query error:', err);
  }

  // Compute all 24 official category counts from tiny groupBy result
  const categoryFacets = OFFICIAL_CATEGORIES.map((cat) => {
    let count = 0;
    for (const g of categoryGroups) {
      if (doesProductMatchOfficialCategory(g.category, cat)) {
        count += Number(g._count?._all || 0);
      }
    }
    return { name: cat.name, slug: cat.slug, count };
  });

  // Compute real DB facets from scoped facetRows
  const brandCountMap = new Map<string, number>();
  const warrantyCountMap = new Map<number, number>();
  const conditionCountMap = new Map<string, number>();
  let inStockCount = 0;
  let outOfStockCount = 0;
  let priceMinBound = Infinity;
  let priceMaxBound = 0;

  const specValueMaps: Record<string, Map<string, number>> = {};
  for (const def of specDefs) {
    specValueMaps[def.key] = new Map<string, number>();
  }

  for (const p of facetRows) {
    const b = (p.brand || '').trim();
    if (b) brandCountMap.set(b, (brandCountMap.get(b) || 0) + 1);

    const w = Number(p.warrantyPeriodMonths || 0);
    warrantyCountMap.set(w, (warrantyCountMap.get(w) || 0) + 1);

    if (p.specs) {
      const cond = extractSpecValue(p.specs, ['condition', 'product condition']);
      if (cond) conditionCountMap.set(cond, (conditionCountMap.get(cond) || 0) + 1);

      for (const def of specDefs) {
        const sv = extractSpecValue(p.specs, def.aliases);
        if (sv) {
          specValueMaps[def.key].set(sv, (specValueMaps[def.key].get(sv) || 0) + 1);
        }
      }
    }

    if (Number(p.currentStock || 0) > 0) inStockCount++;
    else outOfStockCount++;

    const price = Number(p.retailPrice || 0);
    if (price > 0) {
      if (price < priceMinBound) priceMinBound = price;
      if (price > priceMaxBound) priceMaxBound = price;
    }
  }

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const safePage = Math.min(pageNum, totalPages);

  const mappedProducts: ProductCardData[] = pageRows.map((p) => ({
    id: p.id,
    name: p.name,
    sku: p.sku,
    category: p.category,
    brand: p.brand,
    model: p.model,
    imageUrl: p.imageUrl,
    retailPrice: Number(p.retailPrice),
    emiPrice: p.emiPrice ? Number(p.emiPrice) : undefined,
    currentStock: p.currentStock,
    warrantyPeriodMonths: p.warrantyPeriodMonths || undefined,
  }));

  const facets: ShopFacetData = {
    categories: categoryFacets,
    brands: Array.from(brandCountMap.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    warranties: Array.from(warrantyCountMap.entries())
      .map(([months, count]) => ({ months, count }))
      .sort((a, b) => a.months - b.months),
    conditions: Array.from(conditionCountMap.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count),
    availability: { inStock: inStockCount, outOfStock: outOfStockCount },
    priceRange: {
      min: Number.isFinite(priceMinBound) ? Math.floor(priceMinBound) : 0,
      max: priceMaxBound > 0 ? Math.ceil(priceMaxBound) : 0,
    },
    specGroups: specDefs
      .map((def) => ({
        key: def.key,
        label: def.label,
        options: Array.from(specValueMaps[def.key].entries())
          .map(([value, count]) => ({ value, count }))
          .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value)),
      }))
      .filter((g) => g.options.length > 0),
  };

  const breadcrumbs = resolvedCategory
    ? [
        { name: 'Shop', path: '/shop' },
        { name: resolvedCategory.name, path: `/shop?category=${resolvedCategory.slug}` },
      ]
    : [{ name: 'Shop All Products', path: '/shop' }];

  const catalogItemListSchema = buildItemListSchema({
    name: resolvedCategory
      ? `${resolvedCategory.name} — NEED ELECTRO Store`
      : 'All Products Catalog — NEED ELECTRO Store',
    description: resolvedCategory
      ? `Genuine ${resolvedCategory.name} available at NEED ELECTRO in Moulvibazar & across Bangladesh.`
      : 'Complete catalog of laptops, desktop computers, CCTV cameras, routers, and electronics at NEED ELECTRO.',
    url: resolvedCategory ? `/shop?category=${resolvedCategory.slug}` : '/shop',
    items: mappedProducts.map((p) => ({
      name: p.name,
      url: getProductUrlPath(p.name, p.sku),
      image: resolveCleanImageUrl(p.imageUrl),
      price: p.retailPrice,
      brand: p.brand,
      category: p.category,
    })),
  });

  const heading = isInvalidCategory
    ? `Category Not Found: "${rawCategory}"`
    : resolvedCategory && rawQuery
    ? `${resolvedCategory.name} — Search "${rawQuery}"`
    : resolvedCategory
    ? `${resolvedCategory.name} Price in Bangladesh`
    : rawQuery
    ? `Search Results for "${rawQuery}"`
    : 'Online Computer & Laptop Shop in Moulvibazar & BD';

  return (
    <div className="min-h-screen bg-[#F4F6F8] text-[#002B5B] flex flex-col">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(catalogItemListSchema) }}
      />
      <CustomerHeader />
      <Breadcrumb items={breadcrumbs} />

      {/* Compact Hero Header */}
      <section className="py-5 sm:py-8 px-3 sm:px-4 md:px-6 bg-gradient-to-br from-white via-[#F4F6F8] to-[#EAF4FF] border-b border-slate-200/80">
        <div className="max-w-7xl 2xl:max-w-[1600px] mx-auto space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] sm:text-xs font-bold bg-[#EAF4FF] border border-[#008CFF]/20 text-[#008CFF]">
            <Layers size={13} />
            <span>
              {resolvedCategory
                ? `${resolvedCategory.name} — ${totalCount} ${totalCount === 1 ? 'Product' : 'Products'} Available`
                : `Official NEED ELECTRO Storefront — ${totalCount} ${totalCount === 1 ? 'Product' : 'Products'} Available`}
            </span>
          </div>
          <h1 className="text-xl sm:text-3xl md:text-4xl font-black text-[#002B5B] tracking-tight leading-tight">
            {heading}
          </h1>
          <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] sm:text-xs text-slate-600">
            <span className="flex items-center gap-1.5 bg-white px-2.5 py-1 rounded-full border border-slate-200">
              <Truck size={13} className="text-[#008CFF]" />
              <span>Nationwide COD (All 64 Districts)</span>
            </span>
            <span className="flex items-center gap-1.5 bg-white px-2.5 py-1 rounded-full border border-slate-200">
              <ShieldCheck size={13} className="text-emerald-600" />
              <span>Verified Genuine Hardware</span>
            </span>
            <span className="flex items-center gap-1.5 bg-white px-2.5 py-1 rounded-full border border-slate-200">
              <CreditCard size={13} className="text-amber-500" />
              <span>Flexible EMI Available</span>
            </span>
          </div>
        </div>
      </section>

      {/* Main Catalog with Advanced Left Sidebar + Mobile Drawer */}
      <main className="max-w-7xl 2xl:max-w-[1600px] mx-auto w-full px-3 sm:px-4 md:px-6 lg:px-8 py-6 pb-16 flex-1">
        <ShopCatalogClient
          initialProducts={mappedProducts}
          facets={facets}
          activeFilters={{
            categorySlug: resolvedCategory?.slug || '',
            categoryName: resolvedCategory?.name || '',
            invalidCategory: isInvalidCategory ? rawCategory : '',
            brands: selectedBrands,
            minPrice: minPrice !== null ? String(minPrice) : '',
            maxPrice: maxPrice !== null ? String(maxPrice) : '',
            availability,
            warranty: warrantyParam,
            condition: conditionParam,
            sort: sortParam,
            q: rawQuery,
            specs: activeSpecFilters,
          }}
          totalCount={totalCount}
          currentPage={safePage}
          totalPages={totalPages}
        />
      </main>

      <CustomerFooter />
    </div>
  );
}
