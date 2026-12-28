/**
 * NEED ELECTRO STORE — Official 24 Product Categories & Strict Filtering Engine
 * Single source of truth for category resolution, strict Prisma where-clauses,
 * ERP normalization, and cache revalidation.
 */

export interface OfficialCategory {
  order: number;
  name: string;
  slug: string;
  /** Exact legacy DB string values that belong strictly to this category */
  dbValues: string[];
}

export const OFFICIAL_CATEGORIES: readonly OfficialCategory[] = [
  { order: 1, name: 'Laptop', slug: 'laptop', dbValues: ['Laptop', 'Laptops', 'Laptops & Computers', 'Notebook'] },
  { order: 2, name: 'Desktop Computer', slug: 'desktop-computer', dbValues: ['Desktop Computer', 'Desktop', 'Desktops', 'Computer', 'Computers'] },
  { order: 3, name: 'CCTV Camera', slug: 'cctv-camera', dbValues: ['CCTV Camera', 'CCTV', 'CCTV & Surveillance', 'CCTV & Security', 'IP Camera'] },
  { order: 4, name: 'Computer Accessories', slug: 'computer-accessories', dbValues: ['Computer Accessories', 'Computer Accesories', 'Accessories'] },
  { order: 5, name: 'Router', slug: 'router', dbValues: ['Router', 'Routers', 'Wi-Fi Router', 'WiFi Router'] },
  { order: 6, name: 'Networking Products', slug: 'networking-products', dbValues: ['Networking Products', 'Networking', 'Networking & Connectivity', 'Networking Accessories'] },
  { order: 7, name: 'Printer', slug: 'printer', dbValues: ['Printer', 'Printers'] },
  { order: 8, name: 'Scanner', slug: 'scanner', dbValues: ['Scanner', 'Scanners'] },
  { order: 9, name: 'Smartphone', slug: 'smartphone', dbValues: ['Smartphone', 'Smartphones', 'Mobile Phone'] },
  { order: 10, name: 'Tablet', slug: 'tablet', dbValues: ['Tablet', 'Tablets'] },
  { order: 11, name: 'Monitor', slug: 'monitor', dbValues: ['Monitor', 'Monitors', 'Monitor & Display'] },
  { order: 12, name: 'Computer Components', slug: 'computer-components', dbValues: ['Computer Components', 'Components', 'PC Components'] },
  { order: 13, name: 'Keyboard & Mouse', slug: 'keyboard-mouse', dbValues: ['Keyboard & Mouse', 'Keyboard and Mouse', 'Keyboard', 'Mouse'] },
  { order: 14, name: 'Headphones & Speakers', slug: 'headphones-speakers', dbValues: ['Headphones & Speakers', 'Headphones and Speakers', 'Headphones', 'Speakers', 'Audio'] },
  { order: 15, name: 'Storage Devices', slug: 'storage-devices', dbValues: ['Storage Devices', 'Storage', 'SSD', 'HDD'] },
  { order: 16, name: 'UPS & Power Backup', slug: 'ups-power-backup', dbValues: ['UPS & Power Backup', 'UPS', 'IPS', 'Power Backup'] },
  { order: 17, name: 'Cables & Connectors', slug: 'cables-connectors', dbValues: ['Cables & Connectors', 'Cables', 'Cable'] },
  { order: 18, name: 'Electrical Products', slug: 'electrical-products', dbValues: ['Electrical Products', 'Electrical', 'Electrical & Smart Devices', 'Electrical & Switchgear'] },
  { order: 19, name: 'Smart Gadgets', slug: 'smart-gadgets', dbValues: ['Smart Gadgets', 'Smart Devices', 'Gadgets'] },
  { order: 20, name: 'Office Equipment', slug: 'office-equipment', dbValues: ['Office Equipment'] },
  { order: 21, name: 'Software & Licenses', slug: 'software-licenses', dbValues: ['Software & Licenses', 'Software'] },
  { order: 22, name: 'Gaming Accessories', slug: 'gaming-accessories', dbValues: ['Gaming Accessories', 'Gaming'] },
  { order: 23, name: 'Mobile Accessories', slug: 'mobile-accessories', dbValues: ['Mobile Accessories', 'Chargers', 'Charger'] },
  { order: 24, name: 'Other Products', slug: 'other-products', dbValues: ['Other Products', 'Others', 'Other', 'General'] },
] as const;

function normalizeKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
}

function slugifyKey(value: string): string {
  return normalizeKey(value)
    .replace(/&/g, ' ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)+/g, '');
}

/**
 * Strictly resolves a URL query param, slug, or category name to one of the 24 official categories.
 * Returns null if the input does not match any official category — NEVER falls back to all products.
 */
export function resolveOfficialCategory(rawInput?: string | null): OfficialCategory | null {
  if (!rawInput || typeof rawInput !== 'string') return null;
  const cleaned = normalizeKey(rawInput);
  if (!cleaned) return null;
  const asSlug = slugifyKey(rawInput);

  for (const cat of OFFICIAL_CATEGORIES) {
    if (cat.slug === asSlug) return cat;
    if (normalizeKey(cat.name) === cleaned) return cat;
    for (const alias of cat.dbValues) {
      if (normalizeKey(alias) === cleaned || slugifyKey(alias) === asSlug) {
        return cat;
      }
    }
  }
  return null;
}

/**
 * Normalizes a category input from ERP/API into the canonical official category name.
 */
export function normalizeCategoryForStorage(rawCategory: string): string {
  const resolved = resolveOfficialCategory(rawCategory);
  return resolved ? resolved.name : rawCategory.trim();
}

/**
 * Builds a strict Prisma `where` condition matching ONLY products whose `category`
 * field belongs to the selected official category (case-insensitive exact match).
 * NEVER matches unrelated product names.
 */
export function buildStrictCategoryWhere(category: OfficialCategory) {
  return {
    OR: category.dbValues.map((val) => ({
      category: {
        equals: val,
        mode: 'insensitive' as const,
      },
    })),
  };
}

/**
 * Strict JS predicate mirroring buildStrictCategoryWhere for client/test verification.
 */
export function doesProductMatchOfficialCategory(
  productCategory: string | null | undefined,
  category: OfficialCategory
): boolean {
  if (!productCategory) return false;
  const norm = normalizeKey(productCategory);
  return category.dbValues.some((val) => normalizeKey(val) === norm);
}
