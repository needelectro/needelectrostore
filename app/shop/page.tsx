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
  resolveOfficialCategory,
  buildStrictCategoryWhere,
} from '@/lib/officialCategories';
import { CustomerHeader } from '@/src/components/customer/CustomerHeader';
import { CustomerFooter } from '@/src/components/customer/CustomerFooter';
import { Breadcrumb } from '@/src/components/customer/Breadcrumb';
import { ShopCatalogClient } from '@/src/components/customer/ShopCatalogClient';
import type { ProductCardData } from '@/src/components/customer/ProductCard';
import { Layers, ShieldCheck, Truck, CreditCard } from 'lucide-react';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 24;

interface ShopPageProps {
  searchParams?: { q?: string; category?: string; page?: string };
}

export async function generateMetadata({ searchParams }: ShopPageProps): Promise<Metadata> {
  const query = typeof searchParams?.q === 'string' ? searchParams.q.trim() : '';
  const rawCategory = typeof searchParams?.category === 'string' ? searchParams.category.trim() : '';
  const resolvedCategory = rawCategory ? resolveOfficialCategory(rawCategory) : null;

  if (resolvedCategory) {
    return generateSeoMetadata({
      title: `${resolvedCategory.name} Price in Bangladesh | NEED ELECTRO`,
      description: `Shop genuine ${resolvedCategory.name} in Bangladesh at NEED ELECTRO (MR Plaza, Shop No: 4, Kusumbag, Moulvibazar). Official warranty and nationwide delivery.`,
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
      'Shop laptops, desktop PCs, monitors & computer accessories at NEED ELECTRO in Moulvibazar & across Bangladesh. Genuine products, official warranty & EMI.',
    path: '/shop',
    noIndex: Boolean(query) || Boolean(rawCategory),
    keywords: [
      'Computer shop in Moulvibazar',
      'Laptop shop in Moulvibazar',
      'Laptop price in Bangladesh',
      'Desktop computer price in Bangladesh',
      'HP EliteBook price in Bangladesh',
      'Computer accessories in Bangladesh',
      'CCTV camera price in Bangladesh',
      'Online shop Bangladesh',
    ],
  });
}

export default async function ShopMasterPage({ searchParams }: ShopPageProps) {
  const rawQuery = typeof searchParams?.q === 'string' ? searchParams.q.trim() : '';
  const rawCategory = typeof searchParams?.category === 'string' ? searchParams.category.trim() : '';
  const pageNum = Math.max(1, parseInt(String(searchParams?.page || '1'), 10) || 1);

  const isCategoryRequested = Boolean(rawCategory && rawCategory.toLowerCase() !== 'all');
  const resolvedCategory = isCategoryRequested ? resolveOfficialCategory(rawCategory) : null;
  const isInvalidCategory = isCategoryRequested && !resolvedCategory;

  let products: any[] = [];
  let totalCount = 0;

  // CRITICAL: Never fall back to all products when an invalid category is requested.
  if (!isInvalidCategory) {
    try {
      const andClauses: any[] = [
        { status: { in: ['ACTIVE', 'OUT_OF_STOCK'] } },
        { isPublished: true },
      ];

      if (resolvedCategory) {
        andClauses.push(buildStrictCategoryWhere(resolvedCategory));
      }

      if (rawQuery) {
        andClauses.push({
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

      const where = { AND: andClauses };

      const [rows, count] = await Promise.all([
        prisma.product.findMany({
          where,
          select: {
            id: true,
            name: true,
            sku: true,
            category: true,
            brand: true,
            model: true,
            description: true,
            imageUrl: true,
            retailPrice: true,
            emiPrice: true,
            currentStock: true,
            warrantyPeriodMonths: true,
            specs: true,
          },
          orderBy: [{ isFeatured: 'desc' }, { updatedAt: 'desc' }],
          skip: (pageNum - 1) * PAGE_SIZE,
          take: PAGE_SIZE,
        }),
        prisma.product.count({ where }),
      ]);

      products = rows;
      totalCount = count;
    } catch (err) {
      console.error('Shop master query error:', err);
    }
  }

  const mappedProducts: ProductCardData[] = products.map((p) => ({
    id: p.id,
    name: p.name,
    sku: p.sku,
    category: p.category,
    brand: p.brand,
    model: p.model,
    description: p.description,
    imageUrl: p.imageUrl,
    retailPrice: Number(p.retailPrice),
    emiPrice: p.emiPrice ? Number(p.emiPrice) : undefined,
    currentStock: p.currentStock,
    warrantyPeriodMonths: p.warrantyPeriodMonths || undefined,
    specs: p.specs,
  }));

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  const breadcrumbs = resolvedCategory
    ? [
        { name: 'Shop', path: '/shop' },
        { name: resolvedCategory.name, path: `/shop?category=${resolvedCategory.slug}` },
      ]
    : [{ name: 'Shop All Products', path: '/shop' }];

  const catalogItemListSchema = buildItemListSchema({
    name: resolvedCategory
      ? `${resolvedCategory.name} — NEED ELECTRO Store`
      : rawQuery
      ? `Search Results for "${rawQuery}" — NEED ELECTRO Store`
      : 'All Products Catalog — NEED ELECTRO Store',
    description: resolvedCategory
      ? `Genuine ${resolvedCategory.name} available at NEED ELECTRO in Moulvibazar & across Bangladesh.`
      : 'Complete catalog of laptops, desktop computers, monitors, CCTV security systems, and computer accessories at NEED ELECTRO in Moulvibazar & across Bangladesh.',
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

      {/* Hero Section */}
      <section className="py-6 sm:py-10 px-3 sm:px-4 md:px-6 bg-gradient-to-br from-white via-[#F4F6F8] to-[#EAF4FF] border-b border-slate-200/80">
        <div className="max-w-7xl 2xl:max-w-[1600px] 3xl:max-w-[2000px] 4xl:max-w-[2400px] mx-auto space-y-2.5 sm:space-y-3">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] sm:text-xs font-bold bg-[#EAF4FF] border border-[#008CFF]/20 text-[#008CFF]">
            <Layers size={13} />
            <span>
              {resolvedCategory
                ? `${resolvedCategory.name} — ${totalCount} ${totalCount === 1 ? 'Product' : 'Products'} Available`
                : `Official NEED ELECTRO Storefront — ${totalCount} ${totalCount === 1 ? 'Product' : 'Products'} Available`}
            </span>
          </div>
          <h1 className="text-xl sm:text-3xl md:text-4xl lg:text-5xl font-black text-[#002B5B] tracking-tight leading-tight">
            {heading}
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 max-w-3xl leading-relaxed">
            {resolvedCategory
              ? `Showing verified ${resolvedCategory.name} products from NEED ELECTRO (MR Plaza, Shop No: 4, Kusumbag, Moulvibazar) with official warranty and nationwide delivery across all 64 districts.`
              : 'Explore our live catalog of laptops, desktop PCs, monitors, CCTV cameras, and computer accessories. 100% genuine products with official warranty from our Moulvibazar showroom and doorstep COD across Bangladesh.'}
          </p>

          <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] sm:text-xs text-slate-600">
            <span className="flex items-center gap-1.5 bg-white px-2.5 py-1 rounded-full border border-slate-200 shadow-2xs">
              <Truck size={13} className="text-[#008CFF]" />
              <span>Doorstep COD (All 64 Districts)</span>
            </span>
            <span className="flex items-center gap-1.5 bg-white px-2.5 py-1 rounded-full border border-slate-200 shadow-2xs">
              <ShieldCheck size={13} className="text-emerald-600" />
              <span>Tested Genuine Hardware</span>
            </span>
            <span className="flex items-center gap-1.5 bg-white px-2.5 py-1 rounded-full border border-slate-200 shadow-2xs">
              <CreditCard size={13} className="text-amber-500" />
              <span>Flexible EMI Available</span>
            </span>
          </div>
        </div>
      </section>

      {/* Main Catalog */}
      <main className="max-w-7xl 2xl:max-w-[1600px] 3xl:max-w-[2000px] 4xl:max-w-[2400px] mx-auto w-full px-3 sm:px-4 md:px-6 lg:px-8 py-6 sm:py-8 pb-16 flex-1">
        <ShopCatalogClient
          initialProducts={mappedProducts}
          searchQuery={rawQuery}
          activeCategoryName={resolvedCategory?.name}
          activeCategorySlug={resolvedCategory?.slug}
          invalidCategory={isInvalidCategory ? rawCategory : undefined}
          totalCount={totalCount}
          currentPage={pageNum}
          totalPages={totalPages}
        />
      </main>

      <CustomerFooter />
    </div>
  );
}
