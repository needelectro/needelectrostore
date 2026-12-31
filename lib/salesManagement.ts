// NEED ELECTRO ERP — Sales Edit, Inventory Delta, Accounting & Eligibility Engine

export interface EditableSaleItemInput {
  id?: string;
  productId: string | null;
  productName: string;
  sku: string;
  category?: string;
  quantity: number;
  unitPrice: number;
  discount?: number;
  warrantyMonths?: number;
  isSerialized?: boolean;
  serialNumbers?: string[];
  description?: string | null;
  taxPercent?: number;
}

export interface CalculatedSaleTotals {
  normalizedItems: Array<{
    productId: string | null;
    productName: string;
    sku: string;
    category: string;
    quantity: number;
    unitPrice: number;
    discount: number;
    total: number;
    warrantyMonths: number;
    isSerialized: boolean;
    serialNumbers: string[];
    description: string | null;
    taxPercent: number;
    taxAmount: number;
  }>;
  subtotal: number;
  itemDiscountsTotal: number;
  overallDiscount: number;
  vatPercent: number;
  vatAmount: number;
  deliveryCharge: number;
  serviceCharge: number;
  otherCharges: number;
  grandTotal: number;
  netPaidAmount: number;
  dueAmount: number;
  excessPaidAmount: number;
}

export interface ProductStockDelta {
  productId: string;
  productName: string;
  previousQty: number;
  updatedQty: number;
  delta: number; // positive => deduct additional stock; negative => return stock to inventory
}

export interface SerialDeltaResult {
  removed: Array<{ productId: string; serialNumber: string }>;
  added: Array<{ productId: string; serialNumber: string; warrantyMonths: number }>;
  unchanged: Array<{ productId: string; serialNumber: string }>;
  duplicateSerials: string[];
}

export const INACTIVE_SALE_STATUSES = ['CANCELLED', 'VOID', 'DELETED'] as const;

export function isInactiveSaleStatus(status?: string | null, isDeleted?: boolean): boolean {
  if (isDeleted) return true;
  const s = String(status || '').toUpperCase();
  return s === 'CANCELLED' || s === 'VOID' || s === 'DELETED';
}

export function calculateInvoiceTotals(params: {
  items: EditableSaleItemInput[];
  overallDiscount?: number;
  vatPercent?: number;
  vatAmount?: number;
  deliveryCharge?: number;
  serviceCharge?: number;
  otherCharges?: number;
  paidAmount?: number;
  refundedAmount?: number;
  customerCreditAmount?: number;
}): CalculatedSaleTotals {
  let subtotal = 0;
  let itemDiscountsTotal = 0;

  const normalizedItems = (params.items || []).map((item) => {
    const qty = Math.max(1, Math.round(Number(item.quantity || 1)));
    const unitPrice = Math.max(0, Number(item.unitPrice || 0));
    const discount = Math.max(0, Number(item.discount || 0));
    const taxPercent = Math.max(0, Number(item.taxPercent || 0));
    const lineBeforeTax = Math.max(0, unitPrice * qty - discount);
    const taxAmount = taxPercent > 0 ? Math.round((lineBeforeTax * taxPercent) / 100) : 0;
    const total = Math.max(0, lineBeforeTax + taxAmount);

    subtotal += total;
    itemDiscountsTotal += discount;

    const cleanSerials = Array.isArray(item.serialNumbers)
      ? item.serialNumbers.map((s) => String(s || '').trim()).filter(Boolean)
      : [];

    return {
      productId: item.productId || null,
      productName: String(item.productName || 'Item').trim(),
      sku: String(item.sku || 'N/A').trim(),
      category: String(item.category || 'General').trim(),
      quantity: qty,
      unitPrice,
      discount,
      total,
      warrantyMonths: Math.max(0, Number(item.warrantyMonths || 0)),
      isSerialized: Boolean(item.isSerialized || cleanSerials.length > 0),
      serialNumbers: cleanSerials,
      description: item.description ? String(item.description) : null,
      taxPercent,
      taxAmount,
    };
  });

  const overallDiscount = Math.max(0, Number(params.overallDiscount || 0));
  const deliveryCharge = Math.max(0, Number(params.deliveryCharge || 0));
  const serviceCharge = Math.max(0, Number(params.serviceCharge || 0));
  const otherCharges = Math.max(0, Number(params.otherCharges || 0));
  const vatPercent = Math.max(0, Number(params.vatPercent || 0));

  const taxableBase = Math.max(0, subtotal - overallDiscount);
  const vatAmount =
    vatPercent > 0
      ? Math.round((taxableBase * vatPercent) / 100)
      : Math.max(0, Number(params.vatAmount || 0));

  const grandTotal = Math.max(
    0,
    taxableBase + vatAmount + deliveryCharge + serviceCharge + otherCharges
  );

  const paid = Math.max(0, Number(params.paidAmount || 0));
  const refunded = Math.max(0, Number(params.refundedAmount || 0));
  const credited = Math.max(0, Number(params.customerCreditAmount || 0));
  const netPaidAmount = Math.max(0, paid - refunded - credited);

  const dueAmount = Math.max(0, grandTotal - netPaidAmount);
  const excessPaidAmount = Math.max(0, netPaidAmount - grandTotal);

  return {
    normalizedItems,
    subtotal,
    itemDiscountsTotal,
    overallDiscount,
    vatPercent,
    vatAmount,
    deliveryCharge,
    serviceCharge,
    otherCharges,
    grandTotal,
    netPaidAmount,
    dueAmount,
    excessPaidAmount,
  };
}

/**
 * Compute exact net stock change per productId between old and new invoice items.
 * Guarantees zero duplicate stock movements when unchanged items stay in the invoice.
 */
export function computeProductStockDeltas(
  oldItems: Array<{ productId?: string | null; productName?: string; quantity: number }>,
  newItems: Array<{ productId?: string | null; productName?: string; quantity: number }>
): ProductStockDelta[] {
  const oldMap = new Map<string, { qty: number; name: string }>();
  const newMap = new Map<string, { qty: number; name: string }>();

  for (const item of oldItems) {
    if (!item.productId) continue;
    const prev = oldMap.get(item.productId) || { qty: 0, name: item.productName || item.productId };
    prev.qty += Number(item.quantity || 0);
    oldMap.set(item.productId, prev);
  }

  for (const item of newItems) {
    if (!item.productId) continue;
    const prev = newMap.get(item.productId) || { qty: 0, name: item.productName || item.productId };
    prev.qty += Number(item.quantity || 0);
    newMap.set(item.productId, prev);
  }

  const allProductIds = new Set<string>([...oldMap.keys(), ...newMap.keys()]);
  const deltas: ProductStockDelta[] = [];

  for (const productId of allProductIds) {
    const oldEntry = oldMap.get(productId);
    const newEntry = newMap.get(productId);
    const previousQty = oldEntry?.qty || 0;
    const updatedQty = newEntry?.qty || 0;
    const delta = updatedQty - previousQty;

    if (delta !== 0) {
      deltas.push({
        productId,
        productName: newEntry?.name || oldEntry?.name || productId,
        previousQty,
        updatedQty,
        delta,
      });
    }
  }

  return deltas;
}

/**
 * Compute serial-number additions, removals, and duplicate checks across edited items.
 */
export function computeSerialDeltas(
  oldItems: Array<{ productId?: string | null; serialNumbers?: any }>,
  newItems: Array<{ productId?: string | null; serialNumbers?: string[]; warrantyMonths?: number }>
): SerialDeltaResult {
  const oldMap = new Map<string, string>(); // serial -> productId
  for (const item of oldItems) {
    if (!item.productId || !Array.isArray(item.serialNumbers)) continue;
    for (const rawSn of item.serialNumbers) {
      const sn = String(rawSn || '').trim();
      if (sn) oldMap.set(sn, item.productId);
    }
  }

  const newMap = new Map<string, { productId: string; warrantyMonths: number }>();
  const duplicateSerials: string[] = [];

  for (const item of newItems) {
    if (!item.productId || !Array.isArray(item.serialNumbers)) continue;
    for (const rawSn of item.serialNumbers) {
      const sn = String(rawSn || '').trim();
      if (!sn) continue;
      if (newMap.has(sn)) {
        duplicateSerials.push(sn);
      } else {
        newMap.set(sn, { productId: item.productId, warrantyMonths: Number(item.warrantyMonths || 0) });
      }
    }
  }

  const removed: Array<{ productId: string; serialNumber: string }> = [];
  const added: Array<{ productId: string; serialNumber: string; warrantyMonths: number }> = [];
  const unchanged: Array<{ productId: string; serialNumber: string }> = [];

  for (const [sn, oldPid] of oldMap.entries()) {
    const newEntry = newMap.get(sn);
    if (!newEntry || newEntry.productId !== oldPid) {
      removed.push({ productId: oldPid, serialNumber: sn });
    } else {
      unchanged.push({ productId: oldPid, serialNumber: sn });
    }
  }

  for (const [sn, newEntry] of newMap.entries()) {
    const oldPid = oldMap.get(sn);
    if (!oldPid || oldPid !== newEntry.productId) {
      added.push({
        productId: newEntry.productId,
        serialNumber: sn,
        warrantyMonths: newEntry.warrantyMonths,
      });
    }
  }

  return { removed, added, unchanged, duplicateSerials };
}

export function deriveActiveSaleStatus(params: {
  saleType: string;
  dueAmount: number;
  netPaidAmount: number;
  currentStatus?: string;
}): string {
  if (params.saleType === 'EMI') return 'EMI';
  if (params.dueAmount <= 0) return 'PAID';
  if (params.netPaidAmount > 0) return 'PARTIALLY_PAID';
  return 'DUE';
}

export function formatSaleRecord(s: any) {
  const custBalance = Number(s.customer?.currentBalance || 0);
  const subtotal = Number(s.subtotal || 0);
  const overallDiscount = Number(s.overallDiscount || 0);
  const vatAmount = Number(s.vatAmount || 0);
  const vatPercent = Number(s.vatPercent || 0);
  const deliveryCharge = Number(s.deliveryCharge || 0);
  const serviceCharge = Number(s.serviceCharge || 0);
  const otherCharges = Number(s.otherCharges || 0);
  const grandTotal = Number(s.grandTotal || 0);
  const paidAmount = Number(s.paidAmount || 0);
  const dueAmount = Number(s.dueAmount || 0);
  const previousDue = Number(s.previousDue || custBalance);
  const totalDue = Number(s.totalDue || previousDue + dueAmount);
  const changeAmount = Number(s.changeAmount || 0);

  return {
    id: s.id,
    invoiceNumber: s.invoiceNumber,
    customerId: s.customerId,
    customerName: s.customerName,
    customerPhone: s.customerPhone,
    customerEmail: s.customerEmail || s.customer?.email || '',
    customerAddress: s.billingAddress || s.customer?.address || '',
    customerType: s.customerType || 'RETAIL',
    customerCode: s.customer?.customerId || '',
    billingAddress: s.billingAddress || s.customer?.address || '',
    shippingAddress: s.shippingAddress || s.billingAddress || s.customer?.address || '',
    branchId: s.branchId,
    branchName: s.branch?.name || '',
    date: s.date instanceof Date ? s.date.toISOString().split('T')[0] : String(s.date || '').split('T')[0],
    createdAt: s.createdAt instanceof Date ? s.createdAt.toISOString() : String(s.createdAt || ''),
    updatedAt: s.updatedAt instanceof Date ? s.updatedAt.toISOString() : String(s.updatedAt || ''),
    subtotal,
    overallDiscount,
    vatAmount,
    vatPercent,
    deliveryCharge,
    serviceCharge,
    otherCharges,
    grandTotal,
    paidAmount,
    dueAmount,
    previousDue,
    totalDue,
    changeAmount,
    payments: Array.isArray(s.payments) ? s.payments : [],
    saleType: s.saleType,
    emiAccountId: s.emiAccountId,
    emiAccount: s.emiAccount || null,
    status: s.isDeleted ? 'DELETED' : s.status,
    salespersonId: s.salespersonId,
    salespersonName: s.salespersonName,
    notes: s.notes || '',
    metadata: s.metadata || null,
    version: Number(s.version || 1),
    isEdited: Boolean(s.isEdited),
    editedAt: s.editedAt instanceof Date ? s.editedAt.toISOString() : s.editedAt || null,
    lastModifiedBy: s.lastModifiedBy || null,
    lastModifiedById: s.lastModifiedById || null,
    originalGrandTotal: s.originalGrandTotal !== null && s.originalGrandTotal !== undefined ? Number(s.originalGrandTotal) : grandTotal,
    excessPaidAmount: Number(s.excessPaidAmount || 0),
    refundedAmount: Number(s.refundedAmount || 0),
    customerCreditAmount: Number(s.customerCreditAmount || 0),
    isDeleted: Boolean(s.isDeleted),
    deletedAt: s.deletedAt instanceof Date ? s.deletedAt.toISOString() : s.deletedAt || null,
    deletedBy: s.deletedBy || null,
    deletionReason: s.deletionReason || null,
    stockRestoredOnDelete: Boolean(s.stockRestoredOnDelete),
    cancelledAt: s.cancelledAt instanceof Date ? s.cancelledAt.toISOString() : s.cancelledAt || null,
    cancelledBy: s.cancelledBy || null,
    cancellationReason: s.cancellationReason || null,
    items: (s.items || []).map((item: any) => ({
      id: item.id,
      productId: item.productId,
      productName: item.productName,
      sku: item.sku,
      category: item.category,
      brand: item.product?.brand || '',
      model: item.product?.model || '',
      specs: item.product?.specs || item.specs || null,
      product: item.product || null,
      quantity: item.quantity,
      unitPrice: Number(item.unitPrice),
      discount: Number(item.discount),
      total: Number(item.total),
      warrantyMonths: item.warrantyMonths,
      isSerialized: item.isSerialized,
      serialNumbers: Array.isArray(item.serialNumbers) ? item.serialNumbers : [],
      description: item.description || '',
      taxPercent: Number(item.taxPercent || 0),
      taxAmount: Number(item.taxAmount || 0),
    })),
  };
}
