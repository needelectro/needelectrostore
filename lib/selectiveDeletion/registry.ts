// NEED ELECTRO ERP — Authoritative Selective Deletion Module Registry
// Grounded strictly in prisma/schema.prisma models. Zero dummy modules or invented tables.
import { prisma } from '@/lib/prisma';
import type { Prisma } from '@prisma/client';
import type {
  ModuleCategoryKey,
  NormalizedSelectableRecord,
  RecordDependencyCheck,
  SafeAlternativeAction,
} from './types';

export const CATEGORY_LABELS: Record<ModuleCategoryKey, string> = {
  business_inventory: 'Business & Inventory',
  sales_customers: 'Sales & Customers',
  purchases_suppliers: 'Purchases & Suppliers',
  finance_accounts: 'Finance & Accounts',
  service_operations: 'Service & Operations',
  website_content: 'Website & Content',
  system_data: 'System Data',
};

export interface ModuleRecordQueryOptions {
  search?: string;
  status?: string;
  page?: number;
  pageSize?: number;
  allIds?: boolean;
}

export interface ModuleDefinition {
  key: string;
  name: string;
  tableName: string;
  category: ModuleCategoryKey;
  description: string;
  isProtected: boolean;
  protectionReason?: string;
  alternativeAction?: SafeAlternativeAction;
  supportsSafeArchive?: boolean;
  supportsStatusFilter?: boolean;
  count: () => Promise<number>;
  listRecords: (opts: ModuleRecordQueryOptions) => Promise<{
    records: NormalizedSelectableRecord[];
    total: number;
    allIds?: string[];
  }>;
  fetchRawByIds: (ids: string[]) => Promise<Array<{ id: string; raw: any }>>;
  evaluateDependencies: (ids: string[]) => Promise<{
    checks: RecordDependencyCheck[];
    missingIds: string[];
  }>;
  deleteOne: (tx: Prisma.TransactionClient, id: string) => Promise<void>;
}

const isoOrNull = (d: Date | string | null | undefined): string | null => {
  if (!d) return null;
  if (d instanceof Date) return d.toISOString();
  return String(d);
};

const altLabel = (action?: SafeAlternativeAction): string | undefined => {
  switch (action) {
    case 'ARCHIVE':
      return 'Archive or Discontinue instead';
    case 'DEACTIVATE':
      return 'Deactivate record instead';
    case 'SUSPEND':
      return 'Suspend account instead';
    case 'VOID':
      return 'Void invoice instead';
    case 'CANCEL':
      return 'Cancel & Reverse transaction instead';
    case 'REVERSE':
      return 'Post a Reversal entry instead';
    case 'RETAIN_FOR_AUDIT':
      return 'Protected for legal/tax/audit compliance';
    default:
      return undefined;
  }
};

function makeProtectedEvaluator(
  modKey: string,
  modName: string,
  fetchFn: (ids: string[]) => Promise<Array<{ id: string; name: string; reference: string; status: string; amount?: number }>>,
  reason: string,
  alternativeAction: SafeAlternativeAction
) {
  return async (ids: string[]) => {
    const rows = await fetchFn(ids);
    const foundMap = new Map(rows.map((r) => [r.id, r]));
    const missingIds: string[] = [];
    const checks: RecordDependencyCheck[] = [];

    for (const id of ids) {
      const row = foundMap.get(id);
      if (!row) {
        missingIds.push(id);
        continue;
      }
      checks.push({
        recordId: row.id,
        moduleKey: modKey,
        moduleName: modName,
        recordName: row.name,
        reference: row.reference,
        status: row.status,
        eligible: false,
        isProtectedRecord: true,
        reasons: [reason],
        dependencyCount: 1,
        alternativeAction,
        alternativeLabel: altLabel(alternativeAction),
        financialImpact: row.amount || 0,
      });
    }
    return { checks, missingIds };
  };
}

// Helper for paginated list queries
function paginate(opts: ModuleRecordQueryOptions) {
  const page = Math.max(1, Number(opts.page || 1));
  const pageSize = Math.min(100, Math.max(1, Number(opts.pageSize || 25)));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

export const SELECTIVE_DELETION_MODULES: ModuleDefinition[] = [
  // =========================================================================
  // 1. BUSINESS & INVENTORY
  // =========================================================================
  {
    key: 'products',
    name: 'Products',
    tableName: 'products',
    category: 'business_inventory',
    description: 'Catalog items. Eligible only if unused in sales, purchases, quotations, or stock ledger history.',
    isProtected: false,
    supportsSafeArchive: true,
    supportsStatusFilter: true,
    count: () => prisma.product.count(),
    listRecords: async (opts) => {
      const q = opts.search?.trim();
      const where: Prisma.ProductWhereInput = {
        ...(opts.status && opts.status !== 'ALL' ? { status: opts.status } : {}),
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: 'insensitive' } },
                { sku: { contains: q, mode: 'insensitive' } },
                { brand: { contains: q, mode: 'insensitive' } },
                { category: { contains: q, mode: 'insensitive' } },
                { id: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      };
      const { skip, take } = paginate(opts);
      const [total, rows, allRows] = await Promise.all([
        prisma.product.count({ where }),
        prisma.product.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
        opts.allIds ? prisma.product.findMany({ where, select: { id: true } }) : Promise.resolve(undefined),
      ]);
      return {
        total,
        allIds: allRows?.map((r) => r.id),
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'products',
          name: r.name,
          reference: r.sku,
          createdAt: isoOrNull(r.createdAt),
          status: r.status,
          identifyingInfo: `${r.brand} · ${r.category} · Stock: ${r.currentStock} · ৳${Number(r.retailPrice).toLocaleString()}`,
          amountValue: Number(r.costPrice || r.retailPrice) * Math.max(0, r.currentStock),
          isProtectedModule: false,
        })),
      };
    },
    fetchRawByIds: async (ids) => {
      const rows = await prisma.product.findMany({ where: { id: { in: ids } } });
      return rows.map((r) => ({ id: r.id, raw: r }));
    },
    evaluateDependencies: async (ids) => {
      const rows = await prisma.product.findMany({
        where: { id: { in: ids } },
        include: {
          _count: {
            select: {
              saleItems: true,
              purchaseItems: true,
              quotationItems: true,
              serials: true,
              reviews: true,
              galleryPosts: true,
            },
          },
        },
      });
      const invTxCounts = await prisma.inventoryTransaction.groupBy({
        by: ['productId'],
        where: { productId: { in: ids } },
        _count: { _all: true },
      });
      const invTxMap = new Map(invTxCounts.map((x) => [x.productId, x._count._all]));
      const foundMap = new Map(rows.map((r) => [r.id, r]));
      const missingIds: string[] = [];
      const checks: RecordDependencyCheck[] = [];

      for (const id of ids) {
        const p = foundMap.get(id);
        if (!p) {
          missingIds.push(id);
          continue;
        }
        const reasons: string[] = [];
        const invTxCount = invTxMap.get(p.id) || 0;
        if (p._count.saleItems > 0) reasons.push(`Blocked by sales history (${p._count.saleItems} sale item${p._count.saleItems > 1 ? 's' : ''})`);
        if (p._count.purchaseItems > 0) reasons.push(`Blocked by purchase history (${p._count.purchaseItems} purchase item${p._count.purchaseItems > 1 ? 's' : ''})`);
        if (invTxCount > 0) reasons.push(`Blocked by stock movement audit history (${invTxCount} ledger record${invTxCount > 1 ? 's' : ''})`);
        if (p._count.serials > 0) reasons.push(`Blocked by linked serial numbers (${p._count.serials} serial${p._count.serials > 1 ? 's' : ''})`);
        if (p._count.quotationItems > 0) reasons.push(`Blocked by sales quotation items (${p._count.quotationItems})`);
        if (p._count.reviews > 0) reasons.push(`Linked to ${p._count.reviews} customer product review${p._count.reviews > 1 ? 's' : ''}`);
        if (p._count.galleryPosts > 0) reasons.push(`Linked to ${p._count.galleryPosts} gallery post${p._count.galleryPosts > 1 ? 's' : ''}`);

        const depTotal =
          p._count.saleItems +
          p._count.purchaseItems +
          invTxCount +
          p._count.serials +
          p._count.quotationItems +
          p._count.reviews +
          p._count.galleryPosts;

        checks.push({
          recordId: p.id,
          moduleKey: 'products',
          moduleName: 'Products',
          recordName: p.name,
          reference: p.sku,
          status: p.status,
          eligible: reasons.length === 0,
          isProtectedRecord: p._count.saleItems > 0 || p._count.purchaseItems > 0 || invTxCount > 0,
          reasons,
          dependencyCount: depTotal,
          alternativeAction: reasons.length > 0 ? 'ARCHIVE' : undefined,
          alternativeLabel: reasons.length > 0 ? 'Archive / Discontinue product instead' : undefined,
          canRunSafeArchive: reasons.length > 0,
          financialImpact: Number(p.costPrice || p.retailPrice) * Math.max(0, p.currentStock),
          inventoryUnitsImpact: Math.max(0, p.currentStock),
        });
      }
      return { checks, missingIds };
    },
    deleteOne: async (tx, id) => {
      await tx.product.delete({ where: { id } });
    },
  },

  {
    key: 'categories_config',
    name: 'Product Categories',
    tableName: 'categories_config',
    category: 'business_inventory',
    description: 'Configured catalog categories not assigned to any existing product.',
    isProtected: false,
    supportsStatusFilter: false,
    count: () => prisma.categoryConfig.count(),
    listRecords: async (opts) => {
      const q = opts.search?.trim();
      const where: Prisma.CategoryConfigWhereInput = q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { code: { contains: q, mode: 'insensitive' } },
              { id: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {};
      const { skip, take } = paginate(opts);
      const [total, rows, allRows] = await Promise.all([
        prisma.categoryConfig.count({ where }),
        prisma.categoryConfig.findMany({ where, orderBy: { sortOrder: 'asc' }, skip, take }),
        opts.allIds ? prisma.categoryConfig.findMany({ where, select: { id: true } }) : Promise.resolve(undefined),
      ]);
      return {
        total,
        allIds: allRows?.map((r) => r.id),
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'categories_config',
          name: r.name,
          reference: r.code,
          createdAt: null,
          status: r.isActive ? 'ACTIVE' : 'INACTIVE',
          identifyingInfo: r.description || `Default warranty: ${r.defaultWarrantyMonths} mo`,
          isProtectedModule: false,
        })),
      };
    },
    fetchRawByIds: async (ids) => {
      const rows = await prisma.categoryConfig.findMany({ where: { id: { in: ids } } });
      return rows.map((r) => ({ id: r.id, raw: r }));
    },
    evaluateDependencies: async (ids) => {
      const rows = await prisma.categoryConfig.findMany({ where: { id: { in: ids } } });
      const foundMap = new Map(rows.map((r) => [r.id, r]));
      const missingIds: string[] = [];
      const checks: RecordDependencyCheck[] = [];

      for (const id of ids) {
        const c = foundMap.get(id);
        if (!c) {
          missingIds.push(id);
          continue;
        }
        const prodCount = await prisma.product.count({
          where: {
            OR: [
              { category: { equals: c.name, mode: 'insensitive' } },
              { category: { equals: c.code, mode: 'insensitive' } },
            ],
          },
        });
        const reasons = prodCount > 0 ? [`In use by ${prodCount} product${prodCount > 1 ? 's' : ''}`] : [];
        checks.push({
          recordId: c.id,
          moduleKey: 'categories_config',
          moduleName: 'Product Categories',
          recordName: c.name,
          reference: c.code,
          status: c.isActive ? 'ACTIVE' : 'INACTIVE',
          eligible: reasons.length === 0,
          isProtectedRecord: false,
          reasons,
          dependencyCount: prodCount,
          alternativeAction: reasons.length > 0 ? 'DEACTIVATE' : undefined,
          alternativeLabel: reasons.length > 0 ? 'Deactivate category instead' : undefined,
        });
      }
      return { checks, missingIds };
    },
    deleteOne: async (tx, id) => {
      await tx.categoryConfig.delete({ where: { id } });
    },
  },

  {
    key: 'brands_config',
    name: 'Product Brands',
    tableName: 'brands_config',
    category: 'business_inventory',
    description: 'Configured brands not currently referenced by products.',
    isProtected: false,
    count: () => prisma.brandConfig.count(),
    listRecords: async (opts) => {
      const q = opts.search?.trim();
      const where: Prisma.BrandConfigWhereInput = q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { code: { contains: q, mode: 'insensitive' } },
              { id: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {};
      const { skip, take } = paginate(opts);
      const [total, rows, allRows] = await Promise.all([
        prisma.brandConfig.count({ where }),
        prisma.brandConfig.findMany({ where, orderBy: { name: 'asc' }, skip, take }),
        opts.allIds ? prisma.brandConfig.findMany({ where, select: { id: true } }) : Promise.resolve(undefined),
      ]);
      return {
        total,
        allIds: allRows?.map((r) => r.id),
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'brands_config',
          name: r.name,
          reference: r.code,
          createdAt: null,
          status: r.isActive ? 'ACTIVE' : 'INACTIVE',
          identifyingInfo: r.website || r.description || 'Brand configuration',
          isProtectedModule: false,
        })),
      };
    },
    fetchRawByIds: async (ids) => {
      const rows = await prisma.brandConfig.findMany({ where: { id: { in: ids } } });
      return rows.map((r) => ({ id: r.id, raw: r }));
    },
    evaluateDependencies: async (ids) => {
      const rows = await prisma.brandConfig.findMany({ where: { id: { in: ids } } });
      const foundMap = new Map(rows.map((r) => [r.id, r]));
      const missingIds: string[] = [];
      const checks: RecordDependencyCheck[] = [];

      for (const id of ids) {
        const b = foundMap.get(id);
        if (!b) {
          missingIds.push(id);
          continue;
        }
        const prodCount = await prisma.product.count({
          where: {
            OR: [
              { brand: { equals: b.name, mode: 'insensitive' } },
              { brand: { equals: b.code, mode: 'insensitive' } },
            ],
          },
        });
        const reasons = prodCount > 0 ? [`In use by ${prodCount} product${prodCount > 1 ? 's' : ''}`] : [];
        checks.push({
          recordId: b.id,
          moduleKey: 'brands_config',
          moduleName: 'Product Brands',
          recordName: b.name,
          reference: b.code,
          status: b.isActive ? 'ACTIVE' : 'INACTIVE',
          eligible: reasons.length === 0,
          isProtectedRecord: false,
          reasons,
          dependencyCount: prodCount,
          alternativeAction: reasons.length > 0 ? 'DEACTIVATE' : undefined,
          alternativeLabel: reasons.length > 0 ? 'Deactivate brand instead' : undefined,
        });
      }
      return { checks, missingIds };
    },
    deleteOne: async (tx, id) => {
      await tx.brandConfig.delete({ where: { id } });
    },
  },

  {
    key: 'product_serials',
    name: 'Serial Numbers',
    tableName: 'product_serials',
    category: 'business_inventory',
    description: 'Serialized unit records. Sold, EMI-linked, or purchase-linked serials are protected.',
    isProtected: false,
    supportsStatusFilter: true,
    count: () => prisma.productSerial.count(),
    listRecords: async (opts) => {
      const q = opts.search?.trim();
      const where: Prisma.ProductSerialWhereInput = {
        ...(opts.status && opts.status !== 'ALL' ? { status: opts.status } : {}),
        ...(q
          ? {
              OR: [
                { serialNumber: { contains: q, mode: 'insensitive' } },
                { id: { contains: q, mode: 'insensitive' } },
                { product: { name: { contains: q, mode: 'insensitive' } } },
              ],
            }
          : {}),
      };
      const { skip, take } = paginate(opts);
      const [total, rows, allRows] = await Promise.all([
        prisma.productSerial.count({ where }),
        prisma.productSerial.findMany({ where, include: { product: { select: { name: true, sku: true } } }, skip, take }),
        opts.allIds ? prisma.productSerial.findMany({ where, select: { id: true } }) : Promise.resolve(undefined),
      ]);
      return {
        total,
        allIds: allRows?.map((r) => r.id),
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'product_serials',
          name: r.product?.name || 'Serialized Unit',
          reference: r.serialNumber,
          createdAt: isoOrNull(r.purchaseDate || r.saleDate),
          status: r.status,
          identifyingInfo: `SKU: ${r.product?.sku || '—'} · Cost: ৳${Number(r.purchaseCost).toLocaleString()}`,
          amountValue: Number(r.purchaseCost || 0),
          isProtectedModule: false,
        })),
      };
    },
    fetchRawByIds: async (ids) => {
      const rows = await prisma.productSerial.findMany({ where: { id: { in: ids } } });
      return rows.map((r) => ({ id: r.id, raw: r }));
    },
    evaluateDependencies: async (ids) => {
      const rows = await prisma.productSerial.findMany({
        where: { id: { in: ids } },
        include: { product: { select: { name: true } } },
      });
      const foundMap = new Map(rows.map((r) => [r.id, r]));
      const missingIds: string[] = [];
      const checks: RecordDependencyCheck[] = [];

      for (const id of ids) {
        const s = foundMap.get(id);
        if (!s) {
          missingIds.push(id);
          continue;
        }
        const reasons: string[] = [];
        if (s.status === 'SOLD' || s.saleInvoiceId) reasons.push('Protected sold serial linked to sales/warranty history');
        if (s.emiAccountId) reasons.push('Protected serial linked to an EMI contract');
        if (s.purchaseId) reasons.push('Linked to a completed purchase inflow record');
        const claimCount = await prisma.warrantyClaim.count({ where: { serialNumber: s.serialNumber } });
        if (claimCount > 0) reasons.push(`Linked to ${claimCount} warranty claim${claimCount > 1 ? 's' : ''}`);

        checks.push({
          recordId: s.id,
          moduleKey: 'product_serials',
          moduleName: 'Serial Numbers',
          recordName: s.product?.name || s.serialNumber,
          reference: s.serialNumber,
          status: s.status,
          eligible: reasons.length === 0,
          isProtectedRecord: Boolean(s.status === 'SOLD' || s.saleInvoiceId || s.emiAccountId),
          reasons,
          dependencyCount: reasons.length,
          alternativeAction: reasons.length > 0 ? 'RETAIN_FOR_AUDIT' : undefined,
          alternativeLabel: reasons.length > 0 ? 'Retain for warranty/audit compliance' : undefined,
          financialImpact: Number(s.purchaseCost || 0),
          inventoryUnitsImpact: s.status === 'AVAILABLE' ? 1 : 0,
        });
      }
      return { checks, missingIds };
    },
    deleteOne: async (tx, id) => {
      await tx.productSerial.delete({ where: { id } });
    },
  },

  {
    key: 'branches',
    name: 'Warehouses & Branches',
    tableName: 'branches',
    category: 'business_inventory',
    description: 'Store branches and warehouses without linked transactions, stock serials, or staff.',
    isProtected: false,
    count: () => prisma.branch.count(),
    listRecords: async (opts) => {
      const q = opts.search?.trim();
      const where: Prisma.BranchWhereInput = q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { code: { contains: q, mode: 'insensitive' } },
              { address: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {};
      const { skip, take } = paginate(opts);
      const [total, rows, allRows] = await Promise.all([
        prisma.branch.count({ where }),
        prisma.branch.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
        opts.allIds ? prisma.branch.findMany({ where, select: { id: true } }) : Promise.resolve(undefined),
      ]);
      return {
        total,
        allIds: allRows?.map((r) => r.id),
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'branches',
          name: r.name,
          reference: r.code,
          createdAt: isoOrNull(r.createdAt),
          status: r.active ? 'ACTIVE' : 'INACTIVE',
          identifyingInfo: `${r.isWarehouse ? 'Warehouse' : 'Branch'} · ${r.address || r.phone || '—'}`,
          isProtectedModule: false,
        })),
      };
    },
    fetchRawByIds: async (ids) => {
      const rows = await prisma.branch.findMany({ where: { id: { in: ids } } });
      return rows.map((r) => ({ id: r.id, raw: r }));
    },
    evaluateDependencies: async (ids) => {
      const rows = await prisma.branch.findMany({
        where: { id: { in: ids } },
        include: { _count: { select: { sales: true, purchases: true, serials: true, users: true } } },
      });
      const foundMap = new Map(rows.map((r) => [r.id, r]));
      const missingIds: string[] = [];
      const checks: RecordDependencyCheck[] = [];

      for (const id of ids) {
        const b = foundMap.get(id);
        if (!b) {
          missingIds.push(id);
          continue;
        }
        const [expCount, invTxCount] = await Promise.all([
          prisma.expense.count({ where: { branchId: b.id } }),
          prisma.inventoryTransaction.count({ where: { branchId: b.id } }),
        ]);
        const reasons: string[] = [];
        if (b._count.sales > 0) reasons.push(`Blocked by ${b._count.sales} sales invoice(s)`);
        if (b._count.purchases > 0) reasons.push(`Blocked by ${b._count.purchases} purchase record(s)`);
        if (b._count.serials > 0) reasons.push(`Blocked by ${b._count.serials} inventory serial(s)`);
        if (b._count.users > 0) reasons.push(`Assigned to ${b._count.users} active user(s)`);
        if (expCount > 0) reasons.push(`Linked to ${expCount} expense record(s)`);
        if (invTxCount > 0) reasons.push(`Linked to ${invTxCount} stock movement audit record(s)`);

        checks.push({
          recordId: b.id,
          moduleKey: 'branches',
          moduleName: 'Warehouses & Branches',
          recordName: b.name,
          reference: b.code,
          status: b.active ? 'ACTIVE' : 'INACTIVE',
          eligible: reasons.length === 0,
          isProtectedRecord: b._count.sales > 0 || b._count.purchases > 0 || invTxCount > 0,
          reasons,
          dependencyCount: b._count.sales + b._count.purchases + b._count.serials + b._count.users + expCount + invTxCount,
          alternativeAction: reasons.length > 0 ? 'DEACTIVATE' : undefined,
          alternativeLabel: reasons.length > 0 ? 'Deactivate branch/warehouse instead' : undefined,
        });
      }
      return { checks, missingIds };
    },
    deleteOne: async (tx, id) => {
      await tx.branch.delete({ where: { id } });
    },
  },

  {
    key: 'inventory_transactions',
    name: 'Stock Movements (Audit Ledger)',
    tableName: 'inventory_transactions',
    category: 'business_inventory',
    description: 'Immutable inventory movement ledger required for stock reconciliation and audit.',
    isProtected: true,
    protectionReason: 'Stock movement history is protected for inventory audit compliance and cannot be permanently deleted.',
    alternativeAction: 'REVERSE',
    count: () => prisma.inventoryTransaction.count(),
    listRecords: async (opts) => {
      const q = opts.search?.trim();
      const where: Prisma.InventoryTransactionWhereInput = q
        ? {
            OR: [
              { transactionNumber: { contains: q, mode: 'insensitive' } },
              { productName: { contains: q, mode: 'insensitive' } },
              { type: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {};
      const { skip, take } = paginate(opts);
      const [total, rows] = await Promise.all([
        prisma.inventoryTransaction.count({ where }),
        prisma.inventoryTransaction.findMany({ where, orderBy: { date: 'desc' }, skip, take }),
      ]);
      return {
        total,
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'inventory_transactions',
          name: r.productName,
          reference: r.transactionNumber,
          createdAt: isoOrNull(r.date),
          status: r.type,
          identifyingInfo: `Qty: ${r.quantity} · Value: ৳${Number(r.totalValue).toLocaleString()} · By ${r.createdBy}`,
          amountValue: Number(r.totalValue),
          isProtectedModule: true,
        })),
      };
    },
    fetchRawByIds: async () => [],
    evaluateDependencies: makeProtectedEvaluator(
      'inventory_transactions',
      'Stock Movements (Audit Ledger)',
      async (ids) => {
        const rows = await prisma.inventoryTransaction.findMany({ where: { id: { in: ids } } });
        return rows.map((r) => ({ id: r.id, name: r.productName, reference: r.transactionNumber, status: r.type, amount: Number(r.totalValue) }));
      },
      'Protected stock movement audit history — post an inventory adjustment or reversal instead.',
      'REVERSE'
    ),
    deleteOne: async () => {
      throw new Error('Stock movement history is protected and cannot be permanently deleted.');
    },
  },

  // =========================================================================
  // 2. SALES & CUSTOMERS
  // =========================================================================
  {
    key: 'customers',
    name: 'Customers',
    tableName: 'customers',
    category: 'sales_customers',
    description: 'Customer CRM profiles. Blocked if linked to invoices, EMI, payments, ledger, or due balances.',
    isProtected: false,
    supportsSafeArchive: true,
    supportsStatusFilter: true,
    count: () => prisma.customer.count(),
    listRecords: async (opts) => {
      const q = opts.search?.trim();
      const where: Prisma.CustomerWhereInput = {
        ...(opts.status && opts.status !== 'ALL' ? { status: opts.status } : {}),
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: 'insensitive' } },
                { phone: { contains: q, mode: 'insensitive' } },
                { customerId: { contains: q, mode: 'insensitive' } },
                { email: { contains: q, mode: 'insensitive' } },
                { id: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      };
      const { skip, take } = paginate(opts);
      const [total, rows, allRows] = await Promise.all([
        prisma.customer.count({ where }),
        prisma.customer.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
        opts.allIds ? prisma.customer.findMany({ where, select: { id: true } }) : Promise.resolve(undefined),
      ]);
      return {
        total,
        allIds: allRows?.map((r) => r.id),
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'customers',
          name: r.name,
          reference: r.customerId,
          createdAt: isoOrNull(r.createdAt),
          status: r.status,
          identifyingInfo: `${r.phone}${r.email ? ` · ${r.email}` : ''} · Balance: ৳${Number(r.currentBalance).toLocaleString()}`,
          amountValue: Number(r.currentBalance || 0),
          isProtectedModule: false,
        })),
      };
    },
    fetchRawByIds: async (ids) => {
      const rows = await prisma.customer.findMany({ where: { id: { in: ids } } });
      return rows.map((r) => ({ id: r.id, raw: r }));
    },
    evaluateDependencies: async (ids) => {
      const rows = await prisma.customer.findMany({
        where: { id: { in: ids } },
        include: {
          _count: {
            select: {
              sales: true,
              emiAccounts: true,
              customerPayments: true,
              websiteOrders: true,
              quotations: true,
              reviews: true,
            },
          },
        },
      });
      const foundMap = new Map(rows.map((r) => [r.id, r]));
      const missingIds: string[] = [];
      const checks: RecordDependencyCheck[] = [];

      for (const id of ids) {
        const c = foundMap.get(id);
        if (!c) {
          missingIds.push(id);
          continue;
        }
        const [ledgerCount, serviceCount, warrantyCount, returnCount] = await Promise.all([
          prisma.ledgerEntry.count({ where: { partyType: 'CUSTOMER', partyId: c.id } }),
          prisma.serviceJob.count({ where: { customerId: c.id } }),
          prisma.warrantyClaim.count({ where: { customerId: c.id } }),
          prisma.productReturn.count({ where: { customerId: c.id } }),
        ]);

        const reasons: string[] = [];
        const bal = Number(c.currentBalance || 0);
        if (c._count.sales > 0) reasons.push(`Blocked by sales invoice history (${c._count.sales} invoice${c._count.sales > 1 ? 's' : ''})`);
        if (c._count.emiAccounts > 0) reasons.push(`Blocked by EMI contract history (${c._count.emiAccounts})`);
        if (c._count.customerPayments > 0) reasons.push(`Blocked by payment history (${c._count.customerPayments} receipt${c._count.customerPayments > 1 ? 's' : ''})`);
        if (bal !== 0) reasons.push(`Blocked by outstanding balance (৳${bal.toLocaleString()})`);
        if (ledgerCount > 0) reasons.push(`Blocked by customer ledger history (${ledgerCount} entr${ledgerCount > 1 ? 'ies' : 'y'})`);
        if (c._count.websiteOrders > 0) reasons.push(`Linked to ${c._count.websiteOrders} online store order(s)`);
        if (serviceCount > 0) reasons.push(`Linked to ${serviceCount} service/repair job(s)`);
        if (warrantyCount > 0) reasons.push(`Linked to ${warrantyCount} warranty claim(s)`);
        if (returnCount > 0) reasons.push(`Linked to ${returnCount} return/RMA record(s)`);

        const depTotal =
          c._count.sales +
          c._count.emiAccounts +
          c._count.customerPayments +
          ledgerCount +
          c._count.websiteOrders +
          serviceCount +
          warrantyCount +
          returnCount +
          (bal !== 0 ? 1 : 0);

        checks.push({
          recordId: c.id,
          moduleKey: 'customers',
          moduleName: 'Customers',
          recordName: c.name,
          reference: c.customerId,
          status: c.status,
          eligible: reasons.length === 0,
          isProtectedRecord: c._count.sales > 0 || c._count.emiAccounts > 0 || c._count.customerPayments > 0 || ledgerCount > 0 || bal !== 0,
          reasons,
          dependencyCount: depTotal,
          alternativeAction: reasons.length > 0 ? 'SUSPEND' : undefined,
          alternativeLabel: reasons.length > 0 ? 'Suspend/Archive customer profile instead' : undefined,
          canRunSafeArchive: reasons.length > 0,
          financialImpact: Math.abs(bal),
        });
      }
      return { checks, missingIds };
    },
    deleteOne: async (tx, id) => {
      // Only eligible customers with zero financial/order/service dependencies reach here.
      // Clean own auth sessions and delete customer without touching unrelated business tables.
      await tx.customerSession.deleteMany({ where: { customerId: id } });
      await tx.reviewVote.deleteMany({ where: { customerId: id } });
      await tx.customer.delete({ where: { id } });
    },
  },

  {
    key: 'quotations',
    name: 'Sales Quotations',
    tableName: 'quotations',
    category: 'sales_customers',
    description: 'Unconverted draft/sent/expired quotations. Converted quotations linked to invoices are protected.',
    isProtected: false,
    supportsStatusFilter: true,
    count: () => prisma.quotation.count(),
    listRecords: async (opts) => {
      const q = opts.search?.trim();
      const where: Prisma.QuotationWhereInput = {
        ...(opts.status && opts.status !== 'ALL' ? { status: opts.status } : {}),
        ...(q
          ? {
              OR: [
                { quotationNumber: { contains: q, mode: 'insensitive' } },
                { customerName: { contains: q, mode: 'insensitive' } },
                { customerPhone: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      };
      const { skip, take } = paginate(opts);
      const [total, rows, allRows] = await Promise.all([
        prisma.quotation.count({ where }),
        prisma.quotation.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
        opts.allIds ? prisma.quotation.findMany({ where, select: { id: true } }) : Promise.resolve(undefined),
      ]);
      return {
        total,
        allIds: allRows?.map((r) => r.id),
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'quotations',
          name: r.customerName,
          reference: r.quotationNumber,
          createdAt: isoOrNull(r.createdAt),
          status: r.status,
          identifyingInfo: `${r.customerPhone} · Total: ৳${Number(r.grandTotal).toLocaleString()}`,
          amountValue: Number(r.grandTotal || 0),
          isProtectedModule: false,
        })),
      };
    },
    fetchRawByIds: async (ids) => {
      const rows = await prisma.quotation.findMany({ where: { id: { in: ids } }, include: { items: true } });
      return rows.map((r) => ({ id: r.id, raw: r }));
    },
    evaluateDependencies: async (ids) => {
      const rows = await prisma.quotation.findMany({ where: { id: { in: ids } } });
      const foundMap = new Map(rows.map((r) => [r.id, r]));
      const missingIds: string[] = [];
      const checks: RecordDependencyCheck[] = [];

      for (const id of ids) {
        const qt = foundMap.get(id);
        if (!qt) {
          missingIds.push(id);
          continue;
        }
        const reasons: string[] = [];
        if (qt.status === 'CONVERTED' || qt.convertedSalesOrderId) {
          reasons.push(`Converted to sales invoice ${qt.convertedInvoiceNumber || qt.convertedSalesOrderId || ''}`.trim());
        }
        checks.push({
          recordId: qt.id,
          moduleKey: 'quotations',
          moduleName: 'Sales Quotations',
          recordName: qt.customerName,
          reference: qt.quotationNumber,
          status: qt.status,
          eligible: reasons.length === 0,
          isProtectedRecord: reasons.length > 0,
          reasons,
          dependencyCount: reasons.length,
          alternativeAction: reasons.length > 0 ? 'ARCHIVE' : undefined,
          alternativeLabel: reasons.length > 0 ? 'Retain converted quotation for invoice traceability' : undefined,
          financialImpact: Number(qt.grandTotal || 0),
        });
      }
      return { checks, missingIds };
    },
    deleteOne: async (tx, id) => {
      await tx.quotationItem.deleteMany({ where: { quotationId: id } });
      await tx.quotation.delete({ where: { id } });
    },
  },

  {
    key: 'website_orders',
    name: 'Online Store Orders',
    tableName: 'website_orders',
    category: 'sales_customers',
    description: 'Website orders. Paid, delivered, or invoiced orders are protected.',
    isProtected: false,
    supportsStatusFilter: true,
    count: () => prisma.websiteOrder.count(),
    listRecords: async (opts) => {
      const q = opts.search?.trim();
      const where: Prisma.WebsiteOrderWhereInput = {
        ...(opts.status && opts.status !== 'ALL' ? { orderStatus: opts.status } : {}),
        ...(q
          ? {
              OR: [
                { orderNumber: { contains: q, mode: 'insensitive' } },
                { customerName: { contains: q, mode: 'insensitive' } },
                { customerPhone: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      };
      const { skip, take } = paginate(opts);
      const [total, rows, allRows] = await Promise.all([
        prisma.websiteOrder.count({ where }),
        prisma.websiteOrder.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
        opts.allIds ? prisma.websiteOrder.findMany({ where, select: { id: true } }) : Promise.resolve(undefined),
      ]);
      return {
        total,
        allIds: allRows?.map((r) => r.id),
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'website_orders',
          name: r.customerName,
          reference: r.orderNumber,
          createdAt: isoOrNull(r.createdAt),
          status: r.orderStatus,
          identifyingInfo: `${r.customerPhone} · ${r.paymentStatus} · ৳${Number(r.total).toLocaleString()}`,
          amountValue: Number(r.total || 0),
          isProtectedModule: false,
        })),
      };
    },
    fetchRawByIds: async (ids) => {
      const rows = await prisma.websiteOrder.findMany({ where: { id: { in: ids } } });
      return rows.map((r) => ({ id: r.id, raw: r }));
    },
    evaluateDependencies: async (ids) => {
      const rows = await prisma.websiteOrder.findMany({ where: { id: { in: ids } } });
      const foundMap = new Map(rows.map((r) => [r.id, r]));
      const missingIds: string[] = [];
      const checks: RecordDependencyCheck[] = [];

      for (const id of ids) {
        const o = foundMap.get(id);
        if (!o) {
          missingIds.push(id);
          continue;
        }
        const reasons: string[] = [];
        if (o.saleInvoiceId) reasons.push(`Linked to posted sales invoice (${o.saleInvoiceId})`);
        if (o.paymentStatus === 'PAID') reasons.push('Protected paid order with payment history');
        if (o.orderStatus === 'DELIVERED') reasons.push('Protected completed/delivered order');

        checks.push({
          recordId: o.id,
          moduleKey: 'website_orders',
          moduleName: 'Online Store Orders',
          recordName: o.customerName,
          reference: o.orderNumber,
          status: o.orderStatus,
          eligible: reasons.length === 0,
          isProtectedRecord: reasons.length > 0,
          reasons,
          dependencyCount: reasons.length,
          alternativeAction: reasons.length > 0 ? 'CANCEL' : undefined,
          alternativeLabel: reasons.length > 0 ? 'Cancel or archive fulfilled order instead' : undefined,
          financialImpact: Number(o.total || 0),
        });
      }
      return { checks, missingIds };
    },
    deleteOne: async (tx, id) => {
      await tx.websiteOrder.delete({ where: { id } });
    },
  },

  {
    key: 'sales',
    name: 'Sales Invoices',
    tableName: 'sales',
    category: 'sales_customers',
    description: 'Posted sales invoices. Protected financial & tax history — use Void / Cancel & Reverse instead.',
    isProtected: true,
    protectionReason: 'Posted sales invoices are protected business and tax compliance records and cannot be permanently deleted.',
    alternativeAction: 'VOID',
    count: () => prisma.sale.count(),
    listRecords: async (opts) => {
      const q = opts.search?.trim();
      const where: Prisma.SaleWhereInput = q
        ? {
            OR: [
              { invoiceNumber: { contains: q, mode: 'insensitive' } },
              { customerName: { contains: q, mode: 'insensitive' } },
              { customerPhone: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {};
      const { skip, take } = paginate(opts);
      const [total, rows] = await Promise.all([
        prisma.sale.count({ where }),
        prisma.sale.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
      ]);
      return {
        total,
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'sales',
          name: r.customerName,
          reference: r.invoiceNumber,
          createdAt: isoOrNull(r.date || r.createdAt),
          status: r.status,
          identifyingInfo: `${r.customerPhone} · Grand Total: ৳${Number(r.grandTotal).toLocaleString()} · Due: ৳${Number(r.dueAmount).toLocaleString()}`,
          amountValue: Number(r.grandTotal),
          isProtectedModule: true,
        })),
      };
    },
    fetchRawByIds: async () => [],
    evaluateDependencies: makeProtectedEvaluator(
      'sales',
      'Sales Invoices',
      async (ids) => {
        const rows = await prisma.sale.findMany({ where: { id: { in: ids } } });
        return rows.map((r) => ({ id: r.id, name: r.customerName, reference: r.invoiceNumber, status: r.status, amount: Number(r.grandTotal) }));
      },
      'Protected sales invoice history — use Void or Cancel & Reverse instead of permanent deletion.',
      'VOID'
    ),
    deleteOne: async () => {
      throw new Error('Posted sales invoices are protected and cannot be permanently deleted.');
    },
  },

  {
    key: 'product_returns',
    name: 'Sales Returns & RMA',
    tableName: 'product_returns',
    category: 'sales_customers',
    description: 'Customer return/refund records. Completed financial returns are protected for audit.',
    isProtected: true,
    protectionReason: 'Completed sales returns affect inventory and financial refunds and are protected audit records.',
    alternativeAction: 'CANCEL',
    count: () => prisma.productReturn.count(),
    listRecords: async (opts) => {
      const q = opts.search?.trim();
      const where: Prisma.ProductReturnWhereInput = q
        ? {
            OR: [
              { returnNumber: { contains: q, mode: 'insensitive' } },
              { customerName: { contains: q, mode: 'insensitive' } },
              { saleInvoiceId: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {};
      const { skip, take } = paginate(opts);
      const [total, rows] = await Promise.all([
        prisma.productReturn.count({ where }),
        prisma.productReturn.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
      ]);
      return {
        total,
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'product_returns',
          name: r.customerName,
          reference: r.returnNumber,
          createdAt: isoOrNull(r.date || r.createdAt),
          status: r.status,
          identifyingInfo: `${r.returnType} · Refund: ৳${Number(r.totalRefundAmount).toLocaleString()}`,
          amountValue: Number(r.totalRefundAmount),
          isProtectedModule: true,
        })),
      };
    },
    fetchRawByIds: async () => [],
    evaluateDependencies: makeProtectedEvaluator(
      'product_returns',
      'Sales Returns & RMA',
      async (ids) => {
        const rows = await prisma.productReturn.findMany({ where: { id: { in: ids } } });
        return rows.map((r) => ({ id: r.id, name: r.customerName, reference: r.returnNumber, status: r.status, amount: Number(r.totalRefundAmount) }));
      },
      'Protected sales return & refund audit record — use Cancel/Reverse instead.',
      'CANCEL'
    ),
    deleteOne: async () => {
      throw new Error('Sales return records are protected and cannot be permanently deleted.');
    },
  },

  {
    key: 'customer_payments',
    name: 'Customer Payments',
    tableName: 'customer_payments',
    category: 'sales_customers',
    description: 'Customer payment receipts. Protected financial payment history.',
    isProtected: true,
    protectionReason: 'Customer payment receipts are protected financial history — post a reversal instead.',
    alternativeAction: 'REVERSE',
    count: () => prisma.customerPayment.count(),
    listRecords: async (opts) => {
      const q = opts.search?.trim();
      const where: Prisma.CustomerPaymentWhereInput = q
        ? {
            OR: [
              { receiptNumber: { contains: q, mode: 'insensitive' } },
              { customerName: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {};
      const { skip, take } = paginate(opts);
      const [total, rows] = await Promise.all([
        prisma.customerPayment.count({ where }),
        prisma.customerPayment.findMany({ where, orderBy: { paymentDate: 'desc' }, skip, take }),
      ]);
      return {
        total,
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'customer_payments',
          name: r.customerName,
          reference: r.receiptNumber,
          createdAt: isoOrNull(r.paymentDate || r.createdAt),
          status: 'COMPLETED',
          identifyingInfo: `${r.paymentMethod} · ৳${Number(r.amount).toLocaleString()} · By ${r.collectedBy}`,
          amountValue: Number(r.amount),
          isProtectedModule: true,
        })),
      };
    },
    fetchRawByIds: async () => [],
    evaluateDependencies: makeProtectedEvaluator(
      'customer_payments',
      'Customer Payments',
      async (ids) => {
        const rows = await prisma.customerPayment.findMany({ where: { id: { in: ids } } });
        return rows.map((r) => ({ id: r.id, name: r.customerName, reference: r.receiptNumber, status: 'COMPLETED', amount: Number(r.amount) }));
      },
      'Protected customer payment receipt history — use a reversal transaction instead.',
      'REVERSE'
    ),
    deleteOne: async () => {
      throw new Error('Customer payment histories are protected and cannot be permanently deleted.');
    },
  },

  // =========================================================================
  // 3. PURCHASES & SUPPLIERS
  // =========================================================================
  {
    key: 'suppliers',
    name: 'Suppliers',
    tableName: 'suppliers',
    category: 'purchases_suppliers',
    description: 'Vendor profiles. Blocked if linked to purchases, supplier payments, payables, or catalog items.',
    isProtected: false,
    count: () => prisma.supplier.count(),
    listRecords: async (opts) => {
      const q = opts.search?.trim();
      const where: Prisma.SupplierWhereInput = q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { company: { contains: q, mode: 'insensitive' } },
              { phone: { contains: q, mode: 'insensitive' } },
              { code: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {};
      const { skip, take } = paginate(opts);
      const [total, rows, allRows] = await Promise.all([
        prisma.supplier.count({ where }),
        prisma.supplier.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
        opts.allIds ? prisma.supplier.findMany({ where, select: { id: true } }) : Promise.resolve(undefined),
      ]);
      return {
        total,
        allIds: allRows?.map((r) => r.id),
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'suppliers',
          name: r.company || r.name,
          reference: r.code || r.id.slice(0, 12),
          createdAt: isoOrNull(r.createdAt),
          status: 'ACTIVE',
          identifyingInfo: `${r.name}${r.phone ? ` · ${r.phone}` : ''} · Payable: ৳${Number(r.currentPayable).toLocaleString()}`,
          amountValue: Number(r.currentPayable || 0),
          isProtectedModule: false,
        })),
      };
    },
    fetchRawByIds: async (ids) => {
      const rows = await prisma.supplier.findMany({ where: { id: { in: ids } } });
      return rows.map((r) => ({ id: r.id, raw: r }));
    },
    evaluateDependencies: async (ids) => {
      const rows = await prisma.supplier.findMany({
        where: { id: { in: ids } },
        include: { _count: { select: { purchases: true, payments: true } } },
      });
      const foundMap = new Map(rows.map((r) => [r.id, r]));
      const missingIds: string[] = [];
      const checks: RecordDependencyCheck[] = [];

      for (const id of ids) {
        const s = foundMap.get(id);
        if (!s) {
          missingIds.push(id);
          continue;
        }
        const [ledgerCount, productCount] = await Promise.all([
          prisma.ledgerEntry.count({ where: { partyType: 'SUPPLIER', partyId: s.id } }),
          prisma.product.count({ where: { supplierId: s.id } }),
        ]);
        const payable = Number(s.currentPayable || 0);
        const reasons: string[] = [];
        if (s._count.purchases > 0) reasons.push(`Blocked by purchase history (${s._count.purchases} purchase${s._count.purchases > 1 ? 's' : ''})`);
        if (s._count.payments > 0) reasons.push(`Blocked by supplier payment history (${s._count.payments})`);
        if (payable !== 0) reasons.push(`Blocked by outstanding payable balance (৳${payable.toLocaleString()})`);
        if (ledgerCount > 0) reasons.push(`Blocked by supplier ledger history (${ledgerCount} entr${ledgerCount > 1 ? 'ies' : 'y'})`);
        if (productCount > 0) reasons.push(`Linked to ${productCount} catalog product(s)`);

        checks.push({
          recordId: s.id,
          moduleKey: 'suppliers',
          moduleName: 'Suppliers',
          recordName: s.company || s.name,
          reference: s.code || s.id.slice(0, 12),
          status: 'ACTIVE',
          eligible: reasons.length === 0,
          isProtectedRecord: s._count.purchases > 0 || s._count.payments > 0 || ledgerCount > 0 || payable !== 0,
          reasons,
          dependencyCount: s._count.purchases + s._count.payments + ledgerCount + productCount + (payable !== 0 ? 1 : 0),
          alternativeAction: reasons.length > 0 ? 'ARCHIVE' : undefined,
          alternativeLabel: reasons.length > 0 ? 'Retain supplier for purchase & ledger audit history' : undefined,
          financialImpact: Math.abs(payable),
        });
      }
      return { checks, missingIds };
    },
    deleteOne: async (tx, id) => {
      await tx.supplier.delete({ where: { id } });
    },
  },

  {
    key: 'purchases',
    name: 'Purchase Inflow & Records',
    tableName: 'purchases',
    category: 'purchases_suppliers',
    description: 'Completed supplier purchase transactions. Protected financial & stock history.',
    isProtected: true,
    protectionReason: 'Completed purchase transactions are protected business history — use Cancel & Reverse instead.',
    alternativeAction: 'CANCEL',
    count: () => prisma.purchase.count(),
    listRecords: async (opts) => {
      const q = opts.search?.trim();
      const where: Prisma.PurchaseWhereInput = q
        ? {
            OR: [
              { invoiceNumber: { contains: q, mode: 'insensitive' } },
              { supplierName: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {};
      const { skip, take } = paginate(opts);
      const [total, rows] = await Promise.all([
        prisma.purchase.count({ where }),
        prisma.purchase.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
      ]);
      return {
        total,
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'purchases',
          name: r.supplierName,
          reference: r.invoiceNumber,
          createdAt: isoOrNull(r.date || r.createdAt),
          status: r.status,
          identifyingInfo: `Total: ৳${Number(r.total).toLocaleString()} · Due: ৳${Number(r.dueAmount).toLocaleString()}`,
          amountValue: Number(r.total),
          isProtectedModule: true,
        })),
      };
    },
    fetchRawByIds: async () => [],
    evaluateDependencies: makeProtectedEvaluator(
      'purchases',
      'Purchase Inflow & Records',
      async (ids) => {
        const rows = await prisma.purchase.findMany({ where: { id: { in: ids } } });
        return rows.map((r) => ({ id: r.id, name: r.supplierName, reference: r.invoiceNumber, status: r.status, amount: Number(r.total) }));
      },
      'Protected purchase transaction history — use Cancel & Reverse instead.',
      'CANCEL'
    ),
    deleteOne: async () => {
      throw new Error('Completed purchase transactions are protected and cannot be permanently deleted.');
    },
  },

  {
    key: 'supplier_payments',
    name: 'Purchase Payments',
    tableName: 'supplier_payments',
    category: 'purchases_suppliers',
    description: 'Supplier payment vouchers. Protected financial disbursement history.',
    isProtected: true,
    protectionReason: 'Supplier payment histories are protected financial records — post a reversal instead.',
    alternativeAction: 'REVERSE',
    count: () => prisma.supplierPayment.count(),
    listRecords: async (opts) => {
      const q = opts.search?.trim();
      const where: Prisma.SupplierPaymentWhereInput = q
        ? {
            OR: [
              { voucherNumber: { contains: q, mode: 'insensitive' } },
              { supplierName: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {};
      const { skip, take } = paginate(opts);
      const [total, rows] = await Promise.all([
        prisma.supplierPayment.count({ where }),
        prisma.supplierPayment.findMany({ where, orderBy: { paymentDate: 'desc' }, skip, take }),
      ]);
      return {
        total,
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'supplier_payments',
          name: r.supplierName,
          reference: r.voucherNumber,
          createdAt: isoOrNull(r.paymentDate),
          status: 'COMPLETED',
          identifyingInfo: `${r.paymentMethod} · ৳${Number(r.amount).toLocaleString()} · By ${r.paidBy}`,
          amountValue: Number(r.amount),
          isProtectedModule: true,
        })),
      };
    },
    fetchRawByIds: async () => [],
    evaluateDependencies: makeProtectedEvaluator(
      'supplier_payments',
      'Purchase Payments',
      async (ids) => {
        const rows = await prisma.supplierPayment.findMany({ where: { id: { in: ids } } });
        return rows.map((r) => ({ id: r.id, name: r.supplierName, reference: r.voucherNumber, status: 'COMPLETED', amount: Number(r.amount) }));
      },
      'Protected supplier payment history — post a reversal instead.',
      'REVERSE'
    ),
    deleteOne: async () => {
      throw new Error('Supplier payment histories are protected and cannot be permanently deleted.');
    },
  },

  // =========================================================================
  // 4. FINANCE & ACCOUNTS
  // =========================================================================
  {
    key: 'expenses',
    name: 'Expenses',
    tableName: 'expenses',
    category: 'finance_accounts',
    description: 'Operating expense vouchers. Completed/posted expenses with ledger entries are protected.',
    isProtected: false,
    supportsStatusFilter: true,
    count: () => prisma.expense.count(),
    listRecords: async (opts) => {
      const q = opts.search?.trim();
      const where: Prisma.ExpenseWhereInput = {
        ...(opts.status && opts.status !== 'ALL' ? { status: opts.status } : {}),
        ...(q
          ? {
              OR: [
                { voucherNumber: { contains: q, mode: 'insensitive' } },
                { category: { contains: q, mode: 'insensitive' } },
                { description: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      };
      const { skip, take } = paginate(opts);
      const [total, rows, allRows] = await Promise.all([
        prisma.expense.count({ where }),
        prisma.expense.findMany({ where, orderBy: { date: 'desc' }, skip, take }),
        opts.allIds ? prisma.expense.findMany({ where, select: { id: true } }) : Promise.resolve(undefined),
      ]);
      return {
        total,
        allIds: allRows?.map((r) => r.id),
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'expenses',
          name: `${r.category} — ${r.description.slice(0, 48)}`,
          reference: r.voucherNumber,
          createdAt: isoOrNull(r.date || r.createdAt),
          status: r.status,
          identifyingInfo: `${r.paymentMethod} · ৳${Number(r.amount).toLocaleString()} · By ${r.createdBy}`,
          amountValue: Number(r.amount),
          isProtectedModule: false,
        })),
      };
    },
    fetchRawByIds: async (ids) => {
      const rows = await prisma.expense.findMany({ where: { id: { in: ids } } });
      return rows.map((r) => ({ id: r.id, raw: r }));
    },
    evaluateDependencies: async (ids) => {
      const rows = await prisma.expense.findMany({ where: { id: { in: ids } } });
      const foundMap = new Map(rows.map((r) => [r.id, r]));
      const missingIds: string[] = [];
      const checks: RecordDependencyCheck[] = [];

      for (const id of ids) {
        const e = foundMap.get(id);
        if (!e) {
          missingIds.push(id);
          continue;
        }
        const activeLedger = await prisma.ledgerEntry.count({
          where: { referenceNumber: e.voucherNumber, status: 'COMPLETED' },
        });
        const reasons: string[] = [];
        if (e.status === 'COMPLETED') reasons.push('Protected posted expense — cancel/reverse before removing');
        if (activeLedger > 0) reasons.push(`Linked to ${activeLedger} active accounting ledger entry`);

        checks.push({
          recordId: e.id,
          moduleKey: 'expenses',
          moduleName: 'Expenses',
          recordName: e.category,
          reference: e.voucherNumber,
          status: e.status,
          eligible: reasons.length === 0,
          isProtectedRecord: reasons.length > 0,
          reasons,
          dependencyCount: activeLedger + (e.status === 'COMPLETED' ? 1 : 0),
          alternativeAction: reasons.length > 0 ? 'REVERSE' : undefined,
          alternativeLabel: reasons.length > 0 ? 'Cancel & reverse expense in Accounting instead' : undefined,
          financialImpact: Number(e.amount),
        });
      }
      return { checks, missingIds };
    },
    deleteOne: async (tx, id) => {
      await tx.expense.delete({ where: { id } });
    },
  },

  {
    key: 'other_incomes',
    name: 'Income Records',
    tableName: 'other_incomes',
    category: 'finance_accounts',
    description: 'Non-sales income vouchers. Posted/completed financial income records are protected.',
    isProtected: false,
    supportsStatusFilter: true,
    count: () => prisma.otherIncome.count(),
    listRecords: async (opts) => {
      const q = opts.search?.trim();
      const where: Prisma.OtherIncomeWhereInput = {
        ...(opts.status && opts.status !== 'ALL' ? { status: opts.status } : {}),
        ...(q
          ? {
              OR: [
                { incomeNumber: { contains: q, mode: 'insensitive' } },
                { category: { contains: q, mode: 'insensitive' } },
                { description: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      };
      const { skip, take } = paginate(opts);
      const [total, rows, allRows] = await Promise.all([
        prisma.otherIncome.count({ where }),
        prisma.otherIncome.findMany({ where, orderBy: { date: 'desc' }, skip, take }),
        opts.allIds ? prisma.otherIncome.findMany({ where, select: { id: true } }) : Promise.resolve(undefined),
      ]);
      return {
        total,
        allIds: allRows?.map((r) => r.id),
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'other_incomes',
          name: `${r.category} — ${r.description.slice(0, 48)}`,
          reference: r.incomeNumber,
          createdAt: isoOrNull(r.date || r.createdAt),
          status: r.status,
          identifyingInfo: `${r.paymentMethod} · ৳${Number(r.amount).toLocaleString()}`,
          amountValue: Number(r.amount),
          isProtectedModule: false,
        })),
      };
    },
    fetchRawByIds: async (ids) => {
      const rows = await prisma.otherIncome.findMany({ where: { id: { in: ids } } });
      return rows.map((r) => ({ id: r.id, raw: r }));
    },
    evaluateDependencies: async (ids) => {
      const rows = await prisma.otherIncome.findMany({ where: { id: { in: ids } } });
      const foundMap = new Map(rows.map((r) => [r.id, r]));
      const missingIds: string[] = [];
      const checks: RecordDependencyCheck[] = [];

      for (const id of ids) {
        const inc = foundMap.get(id);
        if (!inc) {
          missingIds.push(id);
          continue;
        }
        const activeLedger = await prisma.ledgerEntry.count({
          where: { referenceNumber: inc.incomeNumber, status: 'COMPLETED' },
        });
        const reasons: string[] = [];
        if (inc.status === 'COMPLETED') reasons.push('Protected posted income record — reverse instead');
        if (activeLedger > 0) reasons.push(`Linked to ${activeLedger} active accounting ledger entry`);

        checks.push({
          recordId: inc.id,
          moduleKey: 'other_incomes',
          moduleName: 'Income Records',
          recordName: inc.category,
          reference: inc.incomeNumber,
          status: inc.status,
          eligible: reasons.length === 0,
          isProtectedRecord: reasons.length > 0,
          reasons,
          dependencyCount: activeLedger + (inc.status === 'COMPLETED' ? 1 : 0),
          alternativeAction: reasons.length > 0 ? 'REVERSE' : undefined,
          alternativeLabel: reasons.length > 0 ? 'Reverse income entry in Accounting instead' : undefined,
          financialImpact: Number(inc.amount),
        });
      }
      return { checks, missingIds };
    },
    deleteOne: async (tx, id) => {
      await tx.otherIncome.delete({ where: { id } });
    },
  },

  {
    key: 'cash_adjustments',
    name: 'Cash Transactions & Adjustments',
    tableName: 'cash_adjustments',
    category: 'finance_accounts',
    description: 'Cash inflow/outflow adjustments required for drawer reconciliation.',
    isProtected: true,
    protectionReason: 'Cash adjustment records are protected financial audit history.',
    alternativeAction: 'REVERSE',
    count: () => prisma.cashAdjustment.count(),
    listRecords: async (opts) => {
      const { skip, take } = paginate(opts);
      const [total, rows] = await Promise.all([
        prisma.cashAdjustment.count(),
        prisma.cashAdjustment.findMany({ orderBy: { date: 'desc' }, skip, take }),
      ]);
      return {
        total,
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'cash_adjustments',
          name: `${r.type} — ${r.reason}`,
          reference: r.adjustmentNumber,
          createdAt: isoOrNull(r.date || r.createdAt),
          status: r.type,
          identifyingInfo: `৳${Number(r.amount).toLocaleString()} · By ${r.performedBy}`,
          amountValue: Number(r.amount),
          isProtectedModule: true,
        })),
      };
    },
    fetchRawByIds: async () => [],
    evaluateDependencies: makeProtectedEvaluator(
      'cash_adjustments',
      'Cash Transactions & Adjustments',
      async (ids) => {
        const rows = await prisma.cashAdjustment.findMany({ where: { id: { in: ids } } });
        return rows.map((r) => ({ id: r.id, name: r.reason, reference: r.adjustmentNumber, status: r.type, amount: Number(r.amount) }));
      },
      'Protected cash reconciliation history — post an offsetting cash adjustment instead.',
      'REVERSE'
    ),
    deleteOne: async () => {
      throw new Error('Cash adjustment history is protected and cannot be permanently deleted.');
    },
  },

  {
    key: 'fund_transfers',
    name: 'Bank & Account Transfers',
    tableName: 'fund_transfers',
    category: 'finance_accounts',
    description: 'Inter-account cash/bank/MFS transfer records. Protected financial history.',
    isProtected: true,
    protectionReason: 'Bank and account transfer logs are protected financial history.',
    alternativeAction: 'REVERSE',
    count: () => prisma.fundTransfer.count(),
    listRecords: async (opts) => {
      const { skip, take } = paginate(opts);
      const [total, rows] = await Promise.all([
        prisma.fundTransfer.count(),
        prisma.fundTransfer.findMany({ orderBy: { date: 'desc' }, skip, take }),
      ]);
      return {
        total,
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'fund_transfers',
          name: `${r.fromAccountId} → ${r.toAccountId}`,
          reference: r.transferNumber,
          createdAt: isoOrNull(r.date),
          status: 'COMPLETED',
          identifyingInfo: `৳${Number(r.amount).toLocaleString()} · By ${r.transferredBy}`,
          amountValue: Number(r.amount),
          isProtectedModule: true,
        })),
      };
    },
    fetchRawByIds: async () => [],
    evaluateDependencies: makeProtectedEvaluator(
      'fund_transfers',
      'Bank & Account Transfers',
      async (ids) => {
        const rows = await prisma.fundTransfer.findMany({ where: { id: { in: ids } } });
        return rows.map((r) => ({ id: r.id, name: `${r.fromAccountId} → ${r.toAccountId}`, reference: r.transferNumber, status: 'COMPLETED', amount: Number(r.amount) }));
      },
      'Protected inter-account transfer history — post a reverse transfer instead.',
      'REVERSE'
    ),
    deleteOne: async () => {
      throw new Error('Bank and account transfer history is protected and cannot be permanently deleted.');
    },
  },

  {
    key: 'ledger_entries',
    name: 'Accounting & Ledger Entries',
    tableName: 'ledger_entries',
    category: 'finance_accounts',
    description: 'Double-entry customer, supplier, and financial account ledger records. Immutable.',
    isProtected: true,
    protectionReason: 'Accounting and ledger entries are immutable compliance records and cannot be permanently deleted.',
    alternativeAction: 'REVERSE',
    count: () => prisma.ledgerEntry.count(),
    listRecords: async (opts) => {
      const q = opts.search?.trim();
      const where: Prisma.LedgerEntryWhereInput = q
        ? {
            OR: [
              { referenceNumber: { contains: q, mode: 'insensitive' } },
              { description: { contains: q, mode: 'insensitive' } },
              { partyType: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {};
      const { skip, take } = paginate(opts);
      const [total, rows] = await Promise.all([
        prisma.ledgerEntry.count({ where }),
        prisma.ledgerEntry.findMany({ where, orderBy: { date: 'desc' }, skip, take }),
      ]);
      return {
        total,
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'ledger_entries',
          name: `${r.partyType} · ${r.referenceType}`,
          reference: r.referenceNumber,
          createdAt: isoOrNull(r.date || r.createdAt),
          status: r.status,
          identifyingInfo: `Dr ৳${Number(r.debit).toLocaleString()} / Cr ৳${Number(r.credit).toLocaleString()} · ${r.description.slice(0, 45)}`,
          amountValue: Math.max(Number(r.debit), Number(r.credit)),
          isProtectedModule: true,
        })),
      };
    },
    fetchRawByIds: async () => [],
    evaluateDependencies: makeProtectedEvaluator(
      'ledger_entries',
      'Accounting & Ledger Entries',
      async (ids) => {
        const rows = await prisma.ledgerEntry.findMany({ where: { id: { in: ids } } });
        return rows.map((r) => ({
          id: r.id,
          name: `${r.partyType} · ${r.referenceType}`,
          reference: r.referenceNumber,
          status: r.status,
          amount: Math.max(Number(r.debit), Number(r.credit)),
        }));
      },
      'Immutable accounting ledger record — post a reversal entry instead.',
      'REVERSE'
    ),
    deleteOne: async () => {
      throw new Error('Accounting and ledger entries are immutable and cannot be permanently deleted.');
    },
  },

  // =========================================================================
  // 5. SERVICE & OPERATIONS
  // =========================================================================
  {
    key: 'service_jobs',
    name: 'Service & Repair Records',
    tableName: 'service_jobs',
    category: 'service_operations',
    description: 'Technical and electrical service job cards. Paid or completed service bills are protected.',
    isProtected: false,
    supportsStatusFilter: true,
    count: () => prisma.serviceJob.count(),
    listRecords: async (opts) => {
      const q = opts.search?.trim();
      const where: Prisma.ServiceJobWhereInput = {
        ...(opts.status && opts.status !== 'ALL' ? { status: opts.status } : {}),
        ...(q
          ? {
              OR: [
                { jobCardNumber: { contains: q, mode: 'insensitive' } },
                { customerName: { contains: q, mode: 'insensitive' } },
                { deviceOrSite: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      };
      const { skip, take } = paginate(opts);
      const [total, rows, allRows] = await Promise.all([
        prisma.serviceJob.count({ where }),
        prisma.serviceJob.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
        opts.allIds ? prisma.serviceJob.findMany({ where, select: { id: true } }) : Promise.resolve(undefined),
      ]);
      return {
        total,
        allIds: allRows?.map((r) => r.id),
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'service_jobs',
          name: `${r.customerName} — ${r.deviceOrSite}`,
          reference: r.jobCardNumber,
          createdAt: isoOrNull(r.createdAt),
          status: r.status,
          identifyingInfo: `${r.serviceType} · ${r.paymentStatus} · Bill: ৳${Number(r.totalBill).toLocaleString()}`,
          amountValue: Number(r.totalBill),
          isProtectedModule: false,
        })),
      };
    },
    fetchRawByIds: async (ids) => {
      const rows = await prisma.serviceJob.findMany({ where: { id: { in: ids } } });
      return rows.map((r) => ({ id: r.id, raw: r }));
    },
    evaluateDependencies: async (ids) => {
      const rows = await prisma.serviceJob.findMany({ where: { id: { in: ids } } });
      const foundMap = new Map(rows.map((r) => [r.id, r]));
      const missingIds: string[] = [];
      const checks: RecordDependencyCheck[] = [];

      for (const id of ids) {
        const j = foundMap.get(id);
        if (!j) {
          missingIds.push(id);
          continue;
        }
        const reasons: string[] = [];
        if (j.paymentStatus === 'PAID') reasons.push('Protected paid service bill with payment history');
        if (['Completed', 'Delivered', 'COMPLETED', 'DELIVERED'].includes(j.status)) {
          reasons.push('Completed service history required for warranty tracking');
        }
        checks.push({
          recordId: j.id,
          moduleKey: 'service_jobs',
          moduleName: 'Service & Repair Records',
          recordName: `${j.customerName} — ${j.deviceOrSite}`,
          reference: j.jobCardNumber,
          status: j.status,
          eligible: reasons.length === 0,
          isProtectedRecord: reasons.length > 0,
          reasons,
          dependencyCount: reasons.length,
          alternativeAction: reasons.length > 0 ? 'ARCHIVE' : undefined,
          alternativeLabel: reasons.length > 0 ? 'Archive completed service record instead' : undefined,
          financialImpact: Number(j.totalBill),
        });
      }
      return { checks, missingIds };
    },
    deleteOne: async (tx, id) => {
      await tx.serviceJob.delete({ where: { id } });
    },
  },

  {
    key: 'warranty_claims',
    name: 'Warranty Claims',
    tableName: 'warranty_claims',
    category: 'service_operations',
    description: 'Warranty claims. Resolved or approved compliance claims are protected.',
    isProtected: false,
    supportsStatusFilter: true,
    count: () => prisma.warrantyClaim.count(),
    listRecords: async (opts) => {
      const q = opts.search?.trim();
      const where: Prisma.WarrantyClaimWhereInput = {
        ...(opts.status && opts.status !== 'ALL' ? { status: opts.status } : {}),
        ...(q
          ? {
              OR: [
                { claimNumber: { contains: q, mode: 'insensitive' } },
                { serialNumber: { contains: q, mode: 'insensitive' } },
                { customerName: { contains: q, mode: 'insensitive' } },
                { productName: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      };
      const { skip, take } = paginate(opts);
      const [total, rows, allRows] = await Promise.all([
        prisma.warrantyClaim.count({ where }),
        prisma.warrantyClaim.findMany({ where, orderBy: { claimDate: 'desc' }, skip, take }),
        opts.allIds ? prisma.warrantyClaim.findMany({ where, select: { id: true } }) : Promise.resolve(undefined),
      ]);
      return {
        total,
        allIds: allRows?.map((r) => r.id),
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'warranty_claims',
          name: `${r.productName} (${r.customerName})`,
          reference: r.claimNumber,
          createdAt: isoOrNull(r.claimDate),
          status: r.status,
          identifyingInfo: `SN: ${r.serialNumber} · Inv: ${r.invoiceNumber}`,
          isProtectedModule: false,
        })),
      };
    },
    fetchRawByIds: async (ids) => {
      const rows = await prisma.warrantyClaim.findMany({ where: { id: { in: ids } } });
      return rows.map((r) => ({ id: r.id, raw: r }));
    },
    evaluateDependencies: async (ids) => {
      const rows = await prisma.warrantyClaim.findMany({ where: { id: { in: ids } } });
      const foundMap = new Map(rows.map((r) => [r.id, r]));
      const missingIds: string[] = [];
      const checks: RecordDependencyCheck[] = [];

      for (const id of ids) {
        const w = foundMap.get(id);
        if (!w) {
          missingIds.push(id);
          continue;
        }
        const reasons: string[] = [];
        if (['RESOLVED', 'APPROVED', 'REPLACED', 'COMPLETED'].includes(w.status.toUpperCase())) {
          reasons.push('Resolved/approved warranty claim is protected for compliance');
        }
        checks.push({
          recordId: w.id,
          moduleKey: 'warranty_claims',
          moduleName: 'Warranty Claims',
          recordName: w.productName,
          reference: w.claimNumber,
          status: w.status,
          eligible: reasons.length === 0,
          isProtectedRecord: reasons.length > 0,
          reasons,
          dependencyCount: reasons.length,
          alternativeAction: reasons.length > 0 ? 'RETAIN_FOR_AUDIT' : undefined,
          alternativeLabel: reasons.length > 0 ? 'Retain resolved warranty record for compliance' : undefined,
        });
      }
      return { checks, missingIds };
    },
    deleteOne: async (tx, id) => {
      await tx.warrantyClaim.delete({ where: { id } });
    },
  },

  {
    key: 'emi_accounts',
    name: 'EMI Contracts',
    tableName: 'emi_accounts',
    category: 'service_operations',
    description: 'Laptop EMI financing contracts. Protected financial and legal agreement records.',
    isProtected: true,
    protectionReason: 'EMI contracts and schedules are protected financial/legal records and cannot be permanently deleted.',
    alternativeAction: 'CANCEL',
    count: () => prisma.eMIAccount.count(),
    listRecords: async (opts) => {
      const q = opts.search?.trim();
      const where: Prisma.EMIAccountWhereInput = q
        ? {
            OR: [
              { emiNumber: { contains: q, mode: 'insensitive' } },
              { customerName: { contains: q, mode: 'insensitive' } },
              { serialNumber: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {};
      const { skip, take } = paginate(opts);
      const [total, rows] = await Promise.all([
        prisma.eMIAccount.count({ where }),
        prisma.eMIAccount.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
      ]);
      return {
        total,
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'emi_accounts',
          name: `${r.customerName} — ${r.productName}`,
          reference: r.emiNumber,
          createdAt: isoOrNull(r.createdAt),
          status: r.status,
          identifyingInfo: `SN: ${r.serialNumber} · Remaining: ৳${Number(r.remainingBalance).toLocaleString()}`,
          amountValue: Number(r.totalPayable),
          isProtectedModule: true,
        })),
      };
    },
    fetchRawByIds: async () => [],
    evaluateDependencies: makeProtectedEvaluator(
      'emi_accounts',
      'EMI Contracts',
      async (ids) => {
        const rows = await prisma.eMIAccount.findMany({ where: { id: { in: ids } } });
        return rows.map((r) => ({ id: r.id, name: r.customerName, reference: r.emiNumber, status: r.status, amount: Number(r.totalPayable) }));
      },
      'Protected EMI contract record — settle or close contract instead.',
      'CANCEL'
    ),
    deleteOne: async () => {
      throw new Error('EMI contracts are protected and cannot be permanently deleted.');
    },
  },

  {
    key: 'emi_payments',
    name: 'EMI Collections',
    tableName: 'emi_payments',
    category: 'service_operations',
    description: 'EMI installment payment receipts. Protected financial history.',
    isProtected: true,
    protectionReason: 'EMI payment histories are protected financial records and cannot be permanently deleted.',
    alternativeAction: 'REVERSE',
    count: () => prisma.eMIPayment.count(),
    listRecords: async (opts) => {
      const { skip, take } = paginate(opts);
      const [total, rows] = await Promise.all([
        prisma.eMIPayment.count(),
        prisma.eMIPayment.findMany({ orderBy: { paymentDate: 'desc' }, skip, take }),
      ]);
      return {
        total,
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'emi_payments',
          name: `${r.customerName} (EMI ${r.emiNumber})`,
          reference: r.receiptNumber,
          createdAt: isoOrNull(r.paymentDate),
          status: 'PAID',
          identifyingInfo: `Inst #${r.installmentNumber} · ৳${Number(r.amount).toLocaleString()} · ${r.paymentMethod}`,
          amountValue: Number(r.amount),
          isProtectedModule: true,
        })),
      };
    },
    fetchRawByIds: async () => [],
    evaluateDependencies: makeProtectedEvaluator(
      'emi_payments',
      'EMI Collections',
      async (ids) => {
        const rows = await prisma.eMIPayment.findMany({ where: { id: { in: ids } } });
        return rows.map((r) => ({ id: r.id, name: r.customerName, reference: r.receiptNumber, status: 'PAID', amount: Number(r.amount) }));
      },
      'Protected EMI payment receipt history — post a reversal instead.',
      'REVERSE'
    ),
    deleteOne: async () => {
      throw new Error('EMI payment histories are protected and cannot be permanently deleted.');
    },
  },

  {
    key: 'technicians',
    name: 'Technicians',
    tableName: 'technicians',
    category: 'service_operations',
    description: 'Service technician profiles not assigned to any service jobs.',
    isProtected: false,
    count: () => prisma.technician.count(),
    listRecords: async (opts) => {
      const q = opts.search?.trim();
      const where: Prisma.TechnicianWhereInput = q
        ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { phone: { contains: q, mode: 'insensitive' } }] }
        : {};
      const { skip, take } = paginate(opts);
      const [total, rows, allRows] = await Promise.all([
        prisma.technician.count({ where }),
        prisma.technician.findMany({ where, orderBy: { name: 'asc' }, skip, take }),
        opts.allIds ? prisma.technician.findMany({ where, select: { id: true } }) : Promise.resolve(undefined),
      ]);
      return {
        total,
        allIds: allRows?.map((r) => r.id),
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'technicians',
          name: r.name,
          reference: r.phone,
          createdAt: null,
          status: 'ACTIVE',
          identifyingInfo: `Active jobs: ${r.activeJobsCount} · Completed: ${r.completedJobsCount}`,
          isProtectedModule: false,
        })),
      };
    },
    fetchRawByIds: async (ids) => {
      const rows = await prisma.technician.findMany({ where: { id: { in: ids } } });
      return rows.map((r) => ({ id: r.id, raw: r }));
    },
    evaluateDependencies: async (ids) => {
      const rows = await prisma.technician.findMany({ where: { id: { in: ids } } });
      const foundMap = new Map(rows.map((r) => [r.id, r]));
      const missingIds: string[] = [];
      const checks: RecordDependencyCheck[] = [];

      for (const id of ids) {
        const t = foundMap.get(id);
        if (!t) {
          missingIds.push(id);
          continue;
        }
        const jobCount = await prisma.serviceJob.count({ where: { assignedTechnicianId: t.id } });
        const reasons = jobCount > 0 ? [`Assigned to ${jobCount} service job(s)`] : [];
        checks.push({
          recordId: t.id,
          moduleKey: 'technicians',
          moduleName: 'Technicians',
          recordName: t.name,
          reference: t.phone,
          status: 'ACTIVE',
          eligible: reasons.length === 0,
          isProtectedRecord: false,
          reasons,
          dependencyCount: jobCount,
          alternativeAction: reasons.length > 0 ? 'DEACTIVATE' : undefined,
          alternativeLabel: reasons.length > 0 ? 'Reassign jobs before deletion' : undefined,
        });
      }
      return { checks, missingIds };
    },
    deleteOne: async (tx, id) => {
      await tx.technician.delete({ where: { id } });
    },
  },

  {
    key: 'employees',
    name: 'Employees',
    tableName: 'employees',
    category: 'service_operations',
    description: 'HR employee records without attendance logs or linked user accounts.',
    isProtected: false,
    supportsStatusFilter: true,
    count: () => prisma.employee.count(),
    listRecords: async (opts) => {
      const q = opts.search?.trim();
      const where: Prisma.EmployeeWhereInput = {
        ...(opts.status && opts.status !== 'ALL' ? { status: opts.status } : {}),
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: 'insensitive' } },
                { email: { contains: q, mode: 'insensitive' } },
                { phone: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      };
      const { skip, take } = paginate(opts);
      const [total, rows, allRows] = await Promise.all([
        prisma.employee.count({ where }),
        prisma.employee.findMany({ where, orderBy: { joinedDate: 'desc' }, skip, take }),
        opts.allIds ? prisma.employee.findMany({ where, select: { id: true } }) : Promise.resolve(undefined),
      ]);
      return {
        total,
        allIds: allRows?.map((r) => r.id),
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'employees',
          name: r.name,
          reference: r.email,
          createdAt: isoOrNull(r.joinedDate),
          status: r.status,
          identifyingInfo: `${r.role}${r.designation ? ` · ${r.designation}` : ''} · ${r.phone}`,
          isProtectedModule: false,
        })),
      };
    },
    fetchRawByIds: async (ids) => {
      const rows = await prisma.employee.findMany({ where: { id: { in: ids } } });
      return rows.map((r) => ({ id: r.id, raw: r }));
    },
    evaluateDependencies: async (ids) => {
      const rows = await prisma.employee.findMany({ where: { id: { in: ids } } });
      const foundMap = new Map(rows.map((r) => [r.id, r]));
      const missingIds: string[] = [];
      const checks: RecordDependencyCheck[] = [];

      for (const id of ids) {
        const e = foundMap.get(id);
        if (!e) {
          missingIds.push(id);
          continue;
        }
        const [attCount, userCount] = await Promise.all([
          prisma.attendance.count({ where: { employeeId: e.id } }),
          prisma.user.count({ where: { employeeId: e.id } }),
        ]);
        const reasons: string[] = [];
        if (attCount > 0) reasons.push(`Linked to ${attCount} attendance record(s)`);
        if (userCount > 0) reasons.push(`Linked to ${userCount} active ERP user account(s)`);

        checks.push({
          recordId: e.id,
          moduleKey: 'employees',
          moduleName: 'Employees',
          recordName: e.name,
          reference: e.email,
          status: e.status,
          eligible: reasons.length === 0,
          isProtectedRecord: false,
          reasons,
          dependencyCount: attCount + userCount,
          alternativeAction: reasons.length > 0 ? 'DEACTIVATE' : undefined,
          alternativeLabel: reasons.length > 0 ? 'Deactivate employee profile instead' : undefined,
        });
      }
      return { checks, missingIds };
    },
    deleteOne: async (tx, id) => {
      await tx.employee.delete({ where: { id } });
    },
  },

  {
    key: 'attendance',
    name: 'Attendance Logs',
    tableName: 'attendance',
    category: 'service_operations',
    description: 'Operational staff attendance check-in/out entries.',
    isProtected: false,
    supportsStatusFilter: true,
    count: () => prisma.attendance.count(),
    listRecords: async (opts) => {
      const q = opts.search?.trim();
      const where: Prisma.AttendanceWhereInput = {
        ...(opts.status && opts.status !== 'ALL' ? { status: opts.status } : {}),
        ...(q ? { employeeName: { contains: q, mode: 'insensitive' } } : {}),
      };
      const { skip, take } = paginate(opts);
      const [total, rows, allRows] = await Promise.all([
        prisma.attendance.count({ where }),
        prisma.attendance.findMany({ where, orderBy: { date: 'desc' }, skip, take }),
        opts.allIds ? prisma.attendance.findMany({ where, select: { id: true } }) : Promise.resolve(undefined),
      ]);
      return {
        total,
        allIds: allRows?.map((r) => r.id),
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'attendance',
          name: r.employeeName,
          reference: r.employeeId,
          createdAt: isoOrNull(r.date),
          status: r.status,
          identifyingInfo: `${r.checkInTime || '—'} → ${r.checkOutTime || '—'}`,
          isProtectedModule: false,
        })),
      };
    },
    fetchRawByIds: async (ids) => {
      const rows = await prisma.attendance.findMany({ where: { id: { in: ids } } });
      return rows.map((r) => ({ id: r.id, raw: r }));
    },
    evaluateDependencies: async (ids) => {
      const rows = await prisma.attendance.findMany({ where: { id: { in: ids } } });
      const foundMap = new Map(rows.map((r) => [r.id, r]));
      const missingIds: string[] = [];
      const checks: RecordDependencyCheck[] = [];
      for (const id of ids) {
        const a = foundMap.get(id);
        if (!a) {
          missingIds.push(id);
          continue;
        }
        checks.push({
          recordId: a.id,
          moduleKey: 'attendance',
          moduleName: 'Attendance Logs',
          recordName: a.employeeName,
          reference: a.employeeId,
          status: a.status,
          eligible: true,
          isProtectedRecord: false,
          reasons: [],
          dependencyCount: 0,
        });
      }
      return { checks, missingIds };
    },
    deleteOne: async (tx, id) => {
      await tx.attendance.delete({ where: { id } });
    },
  },

  // =========================================================================
  // 6. WEBSITE & CONTENT
  // =========================================================================
  {
    key: 'banners',
    name: 'Website Banners',
    tableName: 'banners',
    category: 'website_content',
    description: 'Storefront hero banners, promo strips, and campaign popups.',
    isProtected: false,
    count: () => prisma.banner.count(),
    listRecords: async (opts) => {
      const q = opts.search?.trim();
      const where: Prisma.BannerWhereInput = q
        ? { OR: [{ title: { contains: q, mode: 'insensitive' } }, { placement: { contains: q, mode: 'insensitive' } }] }
        : {};
      const { skip, take } = paginate(opts);
      const [total, rows, allRows] = await Promise.all([
        prisma.banner.count({ where }),
        prisma.banner.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
        opts.allIds ? prisma.banner.findMany({ where, select: { id: true } }) : Promise.resolve(undefined),
      ]);
      return {
        total,
        allIds: allRows?.map((r) => r.id),
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'banners',
          name: r.title,
          reference: r.placement,
          createdAt: isoOrNull(r.createdAt),
          status: r.isActive ? 'ACTIVE' : 'INACTIVE',
          identifyingInfo: r.subtitle || r.targetUrl || 'Storefront banner',
          isProtectedModule: false,
        })),
      };
    },
    fetchRawByIds: async (ids) => {
      const rows = await prisma.banner.findMany({ where: { id: { in: ids } } });
      return rows.map((r) => ({ id: r.id, raw: r }));
    },
    evaluateDependencies: async (ids) => {
      const rows = await prisma.banner.findMany({ where: { id: { in: ids } } });
      const foundMap = new Map(rows.map((r) => [r.id, r]));
      const missingIds: string[] = [];
      const checks: RecordDependencyCheck[] = [];
      for (const id of ids) {
        const b = foundMap.get(id);
        if (!b) {
          missingIds.push(id);
          continue;
        }
        checks.push({
          recordId: b.id,
          moduleKey: 'banners',
          moduleName: 'Website Banners',
          recordName: b.title,
          reference: b.placement,
          status: b.isActive ? 'ACTIVE' : 'INACTIVE',
          eligible: true,
          isProtectedRecord: false,
          reasons: [],
          dependencyCount: 0,
        });
      }
      return { checks, missingIds };
    },
    deleteOne: async (tx, id) => {
      await tx.banner.delete({ where: { id } });
    },
  },

  {
    key: 'popup_banners',
    name: 'Website Popup Banners',
    tableName: 'popup_banners',
    category: 'website_content',
    description: 'Dynamic promotional storefront popup banners.',
    isProtected: false,
    count: () => prisma.popupBanner.count(),
    listRecords: async (opts) => {
      const q = opts.search?.trim();
      const where: Prisma.PopupBannerWhereInput = q
        ? { OR: [{ title: { contains: q, mode: 'insensitive' } }, { heading: { contains: q, mode: 'insensitive' } }] }
        : {};
      const { skip, take } = paginate(opts);
      const [total, rows, allRows] = await Promise.all([
        prisma.popupBanner.count({ where }),
        prisma.popupBanner.findMany({ where, orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }], skip, take }),
        opts.allIds ? prisma.popupBanner.findMany({ where, select: { id: true } }) : Promise.resolve(undefined),
      ]);
      return {
        total,
        allIds: allRows?.map((r) => r.id),
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'popup_banners',
          name: r.heading || r.title,
          reference: `P#${r.priority}`,
          createdAt: isoOrNull(r.createdAt),
          status: r.isActive ? 'ACTIVE' : 'INACTIVE',
          identifyingInfo: `${r.title} · ${r.displayFrequency}`,
          isProtectedModule: false,
        })),
      };
    },
    fetchRawByIds: async (ids) => {
      const rows = await prisma.popupBanner.findMany({ where: { id: { in: ids } } });
      return rows.map((r) => ({ id: r.id, raw: r }));
    },
    evaluateDependencies: async (ids) => {
      const rows = await prisma.popupBanner.findMany({ where: { id: { in: ids } } });
      const foundMap = new Map(rows.map((r) => [r.id, r]));
      const missingIds: string[] = [];
      const checks: RecordDependencyCheck[] = [];
      for (const id of ids) {
        const b = foundMap.get(id);
        if (!b) {
          missingIds.push(id);
          continue;
        }
        checks.push({
          recordId: b.id,
          moduleKey: 'popup_banners',
          moduleName: 'Website Popup Banners',
          recordName: b.heading || b.title,
          reference: `P#${b.priority}`,
          status: b.isActive ? 'ACTIVE' : 'INACTIVE',
          eligible: true,
          isProtectedRecord: false,
          reasons: [],
          dependencyCount: 0,
        });
      }
      return { checks, missingIds };
    },
    deleteOne: async (tx, id) => {
      await tx.popupBanner.delete({ where: { id } });
    },
  },

  {
    key: 'gallery_posts',
    name: 'Gallery Images & Updates',
    tableName: 'gallery_posts',
    category: 'website_content',
    description: 'Storefront photo gallery posts and showroom updates.',
    isProtected: false,
    count: () => prisma.galleryPost.count(),
    listRecords: async (opts) => {
      const q = opts.search?.trim();
      const where: Prisma.GalleryPostWhereInput = q
        ? { OR: [{ title: { contains: q, mode: 'insensitive' } }, { slug: { contains: q, mode: 'insensitive' } }] }
        : {};
      const { skip, take } = paginate(opts);
      const [total, rows, allRows] = await Promise.all([
        prisma.galleryPost.count({ where }),
        prisma.galleryPost.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
        opts.allIds ? prisma.galleryPost.findMany({ where, select: { id: true } }) : Promise.resolve(undefined),
      ]);
      return {
        total,
        allIds: allRows?.map((r) => r.id),
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'gallery_posts',
          name: r.title,
          reference: r.slug,
          createdAt: isoOrNull(r.createdAt),
          status: r.isPublished ? 'PUBLISHED' : 'DRAFT',
          identifyingInfo: `${r.categoryName} · Views: ${r.views}`,
          isProtectedModule: false,
        })),
      };
    },
    fetchRawByIds: async (ids) => {
      const rows = await prisma.galleryPost.findMany({ where: { id: { in: ids } } });
      return rows.map((r) => ({ id: r.id, raw: r }));
    },
    evaluateDependencies: async (ids) => {
      const rows = await prisma.galleryPost.findMany({ where: { id: { in: ids } } });
      const foundMap = new Map(rows.map((r) => [r.id, r]));
      const missingIds: string[] = [];
      const checks: RecordDependencyCheck[] = [];
      for (const id of ids) {
        const g = foundMap.get(id);
        if (!g) {
          missingIds.push(id);
          continue;
        }
        checks.push({
          recordId: g.id,
          moduleKey: 'gallery_posts',
          moduleName: 'Gallery Images & Updates',
          recordName: g.title,
          reference: g.slug,
          status: g.isPublished ? 'PUBLISHED' : 'DRAFT',
          eligible: true,
          isProtectedRecord: false,
          reasons: [],
          dependencyCount: 0,
        });
      }
      return { checks, missingIds };
    },
    deleteOne: async (tx, id) => {
      await tx.galleryPost.delete({ where: { id } });
    },
  },

  {
    key: 'product_reviews',
    name: 'Website Reviews',
    tableName: 'product_reviews',
    category: 'website_content',
    description: 'Customer product reviews & ratings.',
    isProtected: false,
    supportsStatusFilter: true,
    count: () => prisma.productReview.count(),
    listRecords: async (opts) => {
      const q = opts.search?.trim();
      const where: Prisma.ProductReviewWhereInput = {
        ...(opts.status && opts.status !== 'ALL' ? { status: opts.status } : {}),
        ...(q
          ? {
              OR: [
                { customerName: { contains: q, mode: 'insensitive' } },
                { comment: { contains: q, mode: 'insensitive' } },
                { title: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      };
      const { skip, take } = paginate(opts);
      const [total, rows, allRows] = await Promise.all([
        prisma.productReview.count({ where }),
        prisma.productReview.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
        opts.allIds ? prisma.productReview.findMany({ where, select: { id: true } }) : Promise.resolve(undefined),
      ]);
      return {
        total,
        allIds: allRows?.map((r) => r.id),
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'product_reviews',
          name: `${r.customerName} (${r.rating}★)`,
          reference: r.productId.slice(0, 12),
          createdAt: isoOrNull(r.createdAt),
          status: r.status,
          identifyingInfo: r.title || r.comment.slice(0, 60),
          isProtectedModule: false,
        })),
      };
    },
    fetchRawByIds: async (ids) => {
      const rows = await prisma.productReview.findMany({ where: { id: { in: ids } }, include: { images: true, responses: true } });
      return rows.map((r) => ({ id: r.id, raw: r }));
    },
    evaluateDependencies: async (ids) => {
      const rows = await prisma.productReview.findMany({ where: { id: { in: ids } } });
      const foundMap = new Map(rows.map((r) => [r.id, r]));
      const missingIds: string[] = [];
      const checks: RecordDependencyCheck[] = [];
      for (const id of ids) {
        const rev = foundMap.get(id);
        if (!rev) {
          missingIds.push(id);
          continue;
        }
        checks.push({
          recordId: rev.id,
          moduleKey: 'product_reviews',
          moduleName: 'Website Reviews',
          recordName: `${rev.customerName} (${rev.rating}★)`,
          reference: rev.id.slice(0, 12),
          status: rev.status,
          eligible: true,
          isProtectedRecord: false,
          reasons: [],
          dependencyCount: 0,
        });
      }
      return { checks, missingIds };
    },
    deleteOne: async (tx, id) => {
      await tx.productReview.delete({ where: { id } });
    },
  },

  {
    key: 'website_pages',
    name: 'CMS Content Pages',
    tableName: 'website_pages',
    category: 'website_content',
    description: 'Dynamic CMS storefront pages.',
    isProtected: false,
    count: () => prisma.websitePage.count(),
    listRecords: async (opts) => {
      const q = opts.search?.trim();
      const where: Prisma.WebsitePageWhereInput = q
        ? { OR: [{ title: { contains: q, mode: 'insensitive' } }, { slug: { contains: q, mode: 'insensitive' } }] }
        : {};
      const { skip, take } = paginate(opts);
      const [total, rows, allRows] = await Promise.all([
        prisma.websitePage.count({ where }),
        prisma.websitePage.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
        opts.allIds ? prisma.websitePage.findMany({ where, select: { id: true } }) : Promise.resolve(undefined),
      ]);
      return {
        total,
        allIds: allRows?.map((r) => r.id),
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'website_pages',
          name: r.title,
          reference: `/${r.slug}`,
          createdAt: isoOrNull(r.createdAt),
          status: r.isPublished ? 'PUBLISHED' : 'DRAFT',
          identifyingInfo: r.seoTitle || r.slug,
          isProtectedModule: false,
        })),
      };
    },
    fetchRawByIds: async (ids) => {
      const rows = await prisma.websitePage.findMany({ where: { id: { in: ids } } });
      return rows.map((r) => ({ id: r.id, raw: r }));
    },
    evaluateDependencies: async (ids) => {
      const rows = await prisma.websitePage.findMany({ where: { id: { in: ids } } });
      const foundMap = new Map(rows.map((r) => [r.id, r]));
      const missingIds: string[] = [];
      const checks: RecordDependencyCheck[] = [];
      for (const id of ids) {
        const p = foundMap.get(id);
        if (!p) {
          missingIds.push(id);
          continue;
        }
        checks.push({
          recordId: p.id,
          moduleKey: 'website_pages',
          moduleName: 'CMS Content Pages',
          recordName: p.title,
          reference: `/${p.slug}`,
          status: p.isPublished ? 'PUBLISHED' : 'DRAFT',
          eligible: true,
          isProtectedRecord: false,
          reasons: [],
          dependencyCount: 0,
        });
      }
      return { checks, missingIds };
    },
    deleteOne: async (tx, id) => {
      await tx.websitePage.delete({ where: { id } });
    },
  },

  {
    key: 'guide_articles',
    name: 'Blog Posts & Guides',
    tableName: 'guide_articles',
    category: 'website_content',
    description: 'Knowledge hub buying guides, price articles, comparisons, and FAQs.',
    isProtected: false,
    count: () => prisma.guideArticle.count(),
    listRecords: async (opts) => {
      const q = opts.search?.trim();
      const where: Prisma.GuideArticleWhereInput = q
        ? { OR: [{ title: { contains: q, mode: 'insensitive' } }, { slug: { contains: q, mode: 'insensitive' } }] }
        : {};
      const { skip, take } = paginate(opts);
      const [total, rows, allRows] = await Promise.all([
        prisma.guideArticle.count({ where }),
        prisma.guideArticle.findMany({ where, orderBy: { publishedAt: 'desc' }, skip, take }),
        opts.allIds ? prisma.guideArticle.findMany({ where, select: { id: true } }) : Promise.resolve(undefined),
      ]);
      return {
        total,
        allIds: allRows?.map((r) => r.id),
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'guide_articles',
          name: r.title,
          reference: r.slug,
          createdAt: isoOrNull(r.publishedAt),
          status: r.isPublished ? 'PUBLISHED' : 'DRAFT',
          identifyingInfo: `${r.category} · Views: ${r.views}`,
          isProtectedModule: false,
        })),
      };
    },
    fetchRawByIds: async (ids) => {
      const rows = await prisma.guideArticle.findMany({ where: { id: { in: ids } } });
      return rows.map((r) => ({ id: r.id, raw: r }));
    },
    evaluateDependencies: async (ids) => {
      const rows = await prisma.guideArticle.findMany({ where: { id: { in: ids } } });
      const foundMap = new Map(rows.map((r) => [r.id, r]));
      const missingIds: string[] = [];
      const checks: RecordDependencyCheck[] = [];
      for (const id of ids) {
        const a = foundMap.get(id);
        if (!a) {
          missingIds.push(id);
          continue;
        }
        checks.push({
          recordId: a.id,
          moduleKey: 'guide_articles',
          moduleName: 'Blog Posts & Guides',
          recordName: a.title,
          reference: a.slug,
          status: a.isPublished ? 'PUBLISHED' : 'DRAFT',
          eligible: true,
          isProtectedRecord: false,
          reasons: [],
          dependencyCount: 0,
        });
      }
      return { checks, missingIds };
    },
    deleteOne: async (tx, id) => {
      await tx.guideArticle.delete({ where: { id } });
    },
  },

  {
    key: 'coupons',
    name: 'Promotional Coupons',
    tableName: 'coupons',
    category: 'website_content',
    description: 'Discount coupons. Used coupons with redemption history are protected (deactivate instead).',
    isProtected: false,
    count: () => prisma.coupon.count(),
    listRecords: async (opts) => {
      const q = opts.search?.trim();
      const where: Prisma.CouponWhereInput = q
        ? { OR: [{ code: { contains: q, mode: 'insensitive' } }, { description: { contains: q, mode: 'insensitive' } }] }
        : {};
      const { skip, take } = paginate(opts);
      const [total, rows, allRows] = await Promise.all([
        prisma.coupon.count({ where }),
        prisma.coupon.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
        opts.allIds ? prisma.coupon.findMany({ where, select: { id: true } }) : Promise.resolve(undefined),
      ]);
      return {
        total,
        allIds: allRows?.map((r) => r.id),
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'coupons',
          name: r.description || r.code,
          reference: r.code,
          createdAt: isoOrNull(r.createdAt),
          status: r.isActive ? 'ACTIVE' : 'INACTIVE',
          identifyingInfo: `${r.discountType}: ${Number(r.discountValue)} · Uses: ${r.usageCount}`,
          isProtectedModule: false,
        })),
      };
    },
    fetchRawByIds: async (ids) => {
      const rows = await prisma.coupon.findMany({ where: { id: { in: ids } } });
      return rows.map((r) => ({ id: r.id, raw: r }));
    },
    evaluateDependencies: async (ids) => {
      const rows = await prisma.coupon.findMany({ where: { id: { in: ids } } });
      const foundMap = new Map(rows.map((r) => [r.id, r]));
      const missingIds: string[] = [];
      const checks: RecordDependencyCheck[] = [];
      for (const id of ids) {
        const c = foundMap.get(id);
        if (!c) {
          missingIds.push(id);
          continue;
        }
        const reasons = c.usageCount > 0 ? [`Coupon has been redeemed ${c.usageCount} time(s) — deactivate instead`] : [];
        checks.push({
          recordId: c.id,
          moduleKey: 'coupons',
          moduleName: 'Promotional Coupons',
          recordName: c.description || c.code,
          reference: c.code,
          status: c.isActive ? 'ACTIVE' : 'INACTIVE',
          eligible: reasons.length === 0,
          isProtectedRecord: c.usageCount > 0,
          reasons,
          dependencyCount: c.usageCount,
          alternativeAction: reasons.length > 0 ? 'DEACTIVATE' : undefined,
          alternativeLabel: reasons.length > 0 ? 'Deactivate coupon instead' : undefined,
        });
      }
      return { checks, missingIds };
    },
    deleteOne: async (tx, id) => {
      await tx.coupon.delete({ where: { id } });
    },
  },

  // =========================================================================
  // 7. SYSTEM DATA
  // =========================================================================
  {
    key: 'notification_templates_config',
    name: 'Notification Templates',
    tableName: 'notification_templates_config',
    category: 'system_data',
    description: 'SMS / WhatsApp / Email notification templates.',
    isProtected: false,
    count: () => prisma.notificationTemplateConfig.count(),
    listRecords: async (opts) => {
      const q = opts.search?.trim();
      const where: Prisma.NotificationTemplateConfigWhereInput = q
        ? { OR: [{ title: { contains: q, mode: 'insensitive' } }, { code: { contains: q, mode: 'insensitive' } }] }
        : {};
      const { skip, take } = paginate(opts);
      const [total, rows, allRows] = await Promise.all([
        prisma.notificationTemplateConfig.count({ where }),
        prisma.notificationTemplateConfig.findMany({ where, orderBy: { code: 'asc' }, skip, take }),
        opts.allIds ? prisma.notificationTemplateConfig.findMany({ where, select: { id: true } }) : Promise.resolve(undefined),
      ]);
      return {
        total,
        allIds: allRows?.map((r) => r.id),
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'notification_templates_config',
          name: r.title,
          reference: r.code,
          createdAt: null,
          status: r.isActive ? 'ACTIVE' : 'INACTIVE',
          identifyingInfo: r.templateEn.slice(0, 60),
          isProtectedModule: false,
        })),
      };
    },
    fetchRawByIds: async (ids) => {
      const rows = await prisma.notificationTemplateConfig.findMany({ where: { id: { in: ids } } });
      return rows.map((r) => ({ id: r.id, raw: r }));
    },
    evaluateDependencies: async (ids) => {
      const rows = await prisma.notificationTemplateConfig.findMany({ where: { id: { in: ids } } });
      const foundMap = new Map(rows.map((r) => [r.id, r]));
      const missingIds: string[] = [];
      const checks: RecordDependencyCheck[] = [];
      for (const id of ids) {
        const t = foundMap.get(id);
        if (!t) {
          missingIds.push(id);
          continue;
        }
        checks.push({
          recordId: t.id,
          moduleKey: 'notification_templates_config',
          moduleName: 'Notification Templates',
          recordName: t.title,
          reference: t.code,
          status: t.isActive ? 'ACTIVE' : 'INACTIVE',
          eligible: true,
          isProtectedRecord: false,
          reasons: [],
          dependencyCount: 0,
        });
      }
      return { checks, missingIds };
    },
    deleteOne: async (tx, id) => {
      await tx.notificationTemplateConfig.delete({ where: { id } });
    },
  },

  {
    key: 'customer_sessions',
    name: 'Customer Sessions (Temporary)',
    tableName: 'customer_sessions',
    category: 'system_data',
    description: 'Temporary storefront customer login session tokens.',
    isProtected: false,
    count: () => prisma.customerSession.count(),
    listRecords: async (opts) => {
      const { skip, take } = paginate(opts);
      const [total, rows, allRows] = await Promise.all([
        prisma.customerSession.count(),
        prisma.customerSession.findMany({ orderBy: { createdAt: 'desc' }, skip, take }),
        opts.allIds ? prisma.customerSession.findMany({ select: { id: true } }) : Promise.resolve(undefined),
      ]);
      return {
        total,
        allIds: allRows?.map((r) => r.id),
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'customer_sessions',
          name: `Customer Session (${r.customerId.slice(0, 12)})`,
          reference: r.id.slice(0, 14),
          createdAt: isoOrNull(r.createdAt),
          status: r.isRevoked ? 'REVOKED' : r.expiresAt < new Date() ? 'EXPIRED' : 'ACTIVE',
          identifyingInfo: `IP: ${r.ipAddress || '—'} · Expires: ${r.expiresAt.toLocaleDateString()}`,
          isProtectedModule: false,
        })),
      };
    },
    fetchRawByIds: async (ids) => {
      const rows = await prisma.customerSession.findMany({ where: { id: { in: ids } } });
      return rows.map((r) => ({ id: r.id, raw: r }));
    },
    evaluateDependencies: async (ids) => {
      const rows = await prisma.customerSession.findMany({ where: { id: { in: ids } } });
      const foundMap = new Map(rows.map((r) => [r.id, r]));
      const missingIds: string[] = [];
      const checks: RecordDependencyCheck[] = [];
      for (const id of ids) {
        const s = foundMap.get(id);
        if (!s) {
          missingIds.push(id);
          continue;
        }
        checks.push({
          recordId: s.id,
          moduleKey: 'customer_sessions',
          moduleName: 'Customer Sessions (Temporary)',
          recordName: `Session ${s.id.slice(0, 12)}`,
          reference: s.customerId,
          status: s.isRevoked ? 'REVOKED' : 'ACTIVE',
          eligible: true,
          isProtectedRecord: false,
          reasons: [],
          dependencyCount: 0,
        });
      }
      return { checks, missingIds };
    },
    deleteOne: async (tx, id) => {
      await tx.customerSession.delete({ where: { id } });
    },
  },

  {
    key: 'product_shares',
    name: 'Product Share Analytics',
    tableName: 'product_shares',
    category: 'system_data',
    description: 'Storefront product share click telemetry events.',
    isProtected: false,
    count: () => prisma.productShare.count(),
    listRecords: async (opts) => {
      const { skip, take } = paginate(opts);
      const [total, rows, allRows] = await Promise.all([
        prisma.productShare.count(),
        prisma.productShare.findMany({ orderBy: { createdAt: 'desc' }, skip, take }),
        opts.allIds ? prisma.productShare.findMany({ select: { id: true } }) : Promise.resolve(undefined),
      ]);
      return {
        total,
        allIds: allRows?.map((r) => r.id),
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'product_shares',
          name: `Share via ${r.method}`,
          reference: r.productSku || r.productId.slice(0, 12),
          createdAt: isoOrNull(r.createdAt),
          status: r.method.toUpperCase(),
          identifyingInfo: `IP: ${r.ipAddress || '—'} · Ref: ${r.referrer || 'direct'}`,
          isProtectedModule: false,
        })),
      };
    },
    fetchRawByIds: async (ids) => {
      const rows = await prisma.productShare.findMany({ where: { id: { in: ids } } });
      return rows.map((r) => ({ id: r.id, raw: r }));
    },
    evaluateDependencies: async (ids) => {
      const rows = await prisma.productShare.findMany({ where: { id: { in: ids } } });
      const foundMap = new Map(rows.map((r) => [r.id, r]));
      const missingIds: string[] = [];
      const checks: RecordDependencyCheck[] = [];
      for (const id of ids) {
        const s = foundMap.get(id);
        if (!s) {
          missingIds.push(id);
          continue;
        }
        checks.push({
          recordId: s.id,
          moduleKey: 'product_shares',
          moduleName: 'Product Share Analytics',
          recordName: `Share via ${s.method}`,
          reference: s.productSku || s.productId,
          status: s.method.toUpperCase(),
          eligible: true,
          isProtectedRecord: false,
          reasons: [],
          dependencyCount: 0,
        });
      }
      return { checks, missingIds };
    },
    deleteOne: async (tx, id) => {
      await tx.productShare.delete({ where: { id } });
    },
  },

  {
    key: 'audit_logs',
    name: 'System Audit Logs',
    tableName: 'audit_logs',
    category: 'system_data',
    description: 'Compliance and security audit trail. Permanently protected and immutable.',
    isProtected: true,
    protectionReason: 'Audit logs are permanently protected for legal and security compliance and can never be deleted.',
    alternativeAction: 'RETAIN_FOR_AUDIT',
    count: () => prisma.auditLog.count(),
    listRecords: async (opts) => {
      const q = opts.search?.trim();
      const where: Prisma.AuditLogWhereInput = q
        ? {
            OR: [
              { action: { contains: q, mode: 'insensitive' } },
              { module: { contains: q, mode: 'insensitive' } },
              { userName: { contains: q, mode: 'insensitive' } },
              { details: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {};
      const { skip, take } = paginate(opts);
      const [total, rows] = await Promise.all([
        prisma.auditLog.count({ where }),
        prisma.auditLog.findMany({ where, orderBy: { timestamp: 'desc' }, skip, take }),
      ]);
      return {
        total,
        records: rows.map((r) => ({
          id: r.id,
          moduleKey: 'audit_logs',
          name: `${r.module} · ${r.action}`,
          reference: r.recordId,
          createdAt: isoOrNull(r.timestamp),
          status: 'IMMUTABLE',
          identifyingInfo: `${r.userName} · ${r.details.slice(0, 60)}`,
          isProtectedModule: true,
        })),
      };
    },
    fetchRawByIds: async () => [],
    evaluateDependencies: makeProtectedEvaluator(
      'audit_logs',
      'System Audit Logs',
      async (ids) => {
        const rows = await prisma.auditLog.findMany({ where: { id: { in: ids } } });
        return rows.map((r) => ({ id: r.id, name: r.action, reference: r.recordId, status: 'IMMUTABLE' }));
      },
      'Audit logs are strictly protected for security and legal compliance and cannot be deleted.',
      'RETAIN_FOR_AUDIT'
    ),
    deleteOne: async () => {
      throw new Error('System audit logs are immutable and cannot be permanently deleted.');
    },
  },
];

export const MODULE_REGISTRY_MAP = new Map<string, ModuleDefinition>(
  SELECTIVE_DELETION_MODULES.map((m) => [m.key, m])
);

export function getModuleDefinition(key: string): ModuleDefinition | undefined {
  return MODULE_REGISTRY_MAP.get(key);
}
