// NEED ELECTRO ERP — Products & Inventory Catalog Engine
import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { requireAuth, hasPermission } from '@/lib/auth';
import { createProductSchema } from '@/lib/validations';
import { Prisma } from '@prisma/client';
import {
  resolveOfficialCategory,
  normalizeCategoryForStorage,
  buildStrictCategoryWhere,
} from '@/lib/officialCategories';

export async function GET(req: NextRequest) {
  const user = await requireAuth(req);
  if (user instanceof NextResponse) return user;

  const { searchParams } = new URL(req.url);
  const category = searchParams.get('category');
  const brand = searchParams.get('brand');
  const query = searchParams.get('query');
  const inStockOnly = searchParams.get('inStockOnly') === 'true' || searchParams.get('stock') === 'in_stock';

  const andClauses: any[] = [];
  if (inStockOnly) {
    andClauses.push({ currentStock: { gt: 0 } });
  }
  if (category && category.toUpperCase() !== 'ALL') {
    const resolved = resolveOfficialCategory(category);
    if (resolved) {
      andClauses.push(buildStrictCategoryWhere(resolved));
    } else {
      andClauses.push({ category: { equals: category, mode: 'insensitive' } });
    }
  }
  if (brand && brand !== 'ALL') andClauses.push({ brand });
  if (query) {
    andClauses.push({
      OR: [
        { name: { contains: query, mode: 'insensitive' } },
        { sku: { contains: query, mode: 'insensitive' } },
        { model: { contains: query, mode: 'insensitive' } },
      ],
    });
  }

  const where = andClauses.length > 0 ? { AND: andClauses } : {};

  const products = await prisma.product.findMany({
    where,
    include: {
      serials: {
        where: { status: 'AVAILABLE' },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  return NextResponse.json({ success: true, data: products });
}

export async function POST(req: NextRequest) {
  const user = await requireAuth(req);
  if (user instanceof NextResponse) return user;

  if (!hasPermission(user, 'products', 'create') && user.role !== 'SUPER_ADMIN') {
    return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 });
  }

  try {
    const body = await req.json();
    const parsed = createProductSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: parsed.error.errors[0].message }, { status: 400 });
    }

    const { productData, initialSerials } = parsed.data;

    // Check SKU uniqueness
    const existing = await prisma.product.findUnique({ where: { sku: productData.sku } });
    if (existing) {
      return NextResponse.json({ success: false, error: `SKU '${productData.sku}' already exists.` }, { status: 400 });
    }

    const result = await prisma.$transaction(async (tx) => {
      const productId = 'prod-' + Date.now();
      const initialStock = initialSerials && initialSerials.length > 0 ? initialSerials.length : (productData.currentStock || 0);

      const product = await tx.product.create({
        data: {
          id: productId,
          name: productData.name,
          sku: productData.sku,
          category: normalizeCategoryForStorage(productData.category),
          brand: productData.brand,
          model: productData.model,
          description: productData.description,
          imageUrl: productData.imageUrl,
          images: productData.images || (productData.imageUrl ? [productData.imageUrl] : []),
          purchasePrice: new Prisma.Decimal(productData.purchasePrice || 0),
          costPrice: new Prisma.Decimal(productData.costPrice || 0),
          retailPrice: new Prisma.Decimal(productData.retailPrice || 0),
          wholesalePrice: new Prisma.Decimal(productData.wholesalePrice || 0),
          emiPrice: new Prisma.Decimal(productData.emiPrice || 0),
          currentStock: initialStock,
          minStock: productData.minStock || 5,
          supplierId: productData.supplierId,
          warrantyPeriodMonths: productData.warrantyPeriodMonths || 0,
          isSerialized: Boolean(productData.isSerialized),
          status: productData.status || 'ACTIVE',
          isPublished: productData.isPublished !== undefined ? productData.isPublished : true,
          isFeatured: productData.isFeatured !== undefined ? productData.isFeatured : false,
          specs: productData.specs || {},
        },
      });

      // If serialized and serials provided, insert serial numbers
      if (productData.isSerialized && initialSerials && initialSerials.length > 0) {
        for (const sn of initialSerials) {
          const serialClean = sn.trim();
          if (!serialClean) continue;

          await tx.productSerial.create({
            data: {
              id: 'sn-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6),
              serialNumber: serialClean,
              productId: product.id,
              branchId: user.branchId || 'branch-main-1',
              status: 'AVAILABLE',
              purchaseCost: new Prisma.Decimal(productData.costPrice || 0),
            },
          });
        }
      }

      // Record Initial Inventory Transaction
      if (initialStock > 0) {
        await tx.inventoryTransaction.create({
          data: {
            id: 'itx-' + Date.now(),
            transactionNumber: 'ITX-' + Date.now().toString().slice(-6),
            date: new Date(),
            type: 'PURCHASE_IN',
            productId: product.id,
            productName: product.name,
            branchId: user.branchId || 'branch-main-1',
            quantity: initialStock,
            unitCost: new Prisma.Decimal(productData.costPrice || 0),
            totalValue: new Prisma.Decimal((productData.costPrice || 0) * initialStock),
            openingStock: 0,
            closingStock: initialStock,
            referenceType: 'INITIAL_STOCK',
            referenceId: product.id,
            serialNumbers: initialSerials || [],
            notes: 'Initial inventory registration',
            createdBy: user.name,
          },
        });
      }

      // Audit Log
      await tx.auditLog.create({
        data: {
          id: 'audit-' + Date.now(),
          userId: user.id,
          userName: user.name,
          action: 'PRODUCT_CREATED',
          module: 'INVENTORY',
          recordId: product.id,
          details: `Created product ${product.name} (SKU: ${product.sku}). Initial stock: ${initialStock}`,
        },
      });

      return { product };
    });

    // FUTURE PRODUCT IMAGE POLICY:
    // If the new product has no image and automatic recovery is enabled, process asynchronously
    if (!productData.imageUrl || productData.imageUrl.trim() === '') {
      try {
        const { recoveryStateStore } = await import('@/lib/imageRecovery/stateStore');
        const { recoveryEngine } = await import('@/lib/imageRecovery/recoveryEngine');
        const recoverySettings = recoveryStateStore.getSettings();
        if (recoverySettings.autoRecoverFutureProducts) {
          setTimeout(async () => {
            try {
              await recoveryEngine.processSingleProduct(result.product, {
                userId: user.id,
                userName: user.name,
              });
            } catch (asyncErr) {
              console.error('Background image recovery error for new product:', asyncErr);
            }
          }, 500);
        }
      } catch (recoveryHookErr) {
        console.warn('Image recovery trigger notice:', recoveryHookErr);
      }
    }

    try {
      ['/shop', '/laptops', '/computers', '/cctv', '/computer-accessories', '/networking', '/electrical-products', '/smart-devices'].forEach((p) => revalidatePath(p));
    } catch {}

    return NextResponse.json({
      success: true,
      message: 'Product created successfully.',
      product: result.product,
    });
  } catch (err: any) {
    console.error('Create product error:', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
