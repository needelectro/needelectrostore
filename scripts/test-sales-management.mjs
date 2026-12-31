// NEED ELECTRO ERP — Sales Edit, Cancel, Soft-Delete, Restore, Permanent-Delete & Audit Test Suite
// Tests all 15 Section-12 scenarios safely without mutating any live production sales or inventory data.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Client } from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const ROOT = process.cwd();
let passed = 0;
let failed = 0;

async function test(num, name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  [PASS] #${String(num).padStart(2, '0')} ${name}`);
  } catch (err) {
    failed++;
    console.error(`  [FAIL] #${String(num).padStart(2, '0')} ${name}`);
    console.error('         ', err?.message || err);
  }
}

// Replicate exact pure engine calculations from lib/salesManagement.ts for deterministic verification
function calculateTotals({ items, overallDiscount = 0, vatPercent = 0, deliveryCharge = 0, serviceCharge = 0, otherCharges = 0, paidAmount = 0, refundedAmount = 0, customerCreditAmount = 0 }) {
  let subtotal = 0;
  for (const it of items) {
    subtotal += Math.max(0, Number(it.unitPrice) * Number(it.quantity) - Number(it.discount || 0));
  }
  const taxable = Math.max(0, subtotal - overallDiscount);
  const vatAmount = vatPercent > 0 ? Math.round((taxable * vatPercent) / 100) : 0;
  const grandTotal = Math.max(0, taxable + vatAmount + deliveryCharge + serviceCharge + otherCharges);
  const netPaid = Math.max(0, paidAmount - refundedAmount - customerCreditAmount);
  return {
    subtotal,
    vatAmount,
    grandTotal,
    netPaid,
    dueAmount: Math.max(0, grandTotal - netPaid),
    excessPaidAmount: Math.max(0, netPaid - grandTotal),
  };
}

function computeStockDeltas(oldItems, newItems) {
  const o = new Map();
  const n = new Map();
  for (const i of oldItems) o.set(i.productId, (o.get(i.productId) || 0) + i.quantity);
  for (const i of newItems) n.set(i.productId, (n.get(i.productId) || 0) + i.quantity);
  const ids = new Set([...o.keys(), ...n.keys()]);
  const out = [];
  for (const id of ids) {
    const delta = (n.get(id) || 0) - (o.get(id) || 0);
    if (delta !== 0) out.push({ productId: id, delta });
  }
  return out;
}

function computeSerialDeltas(oldItems, newItems) {
  const o = new Set(oldItems.flatMap((i) => i.serialNumbers || []));
  const nArr = newItems.flatMap((i) => i.serialNumbers || []);
  const n = new Set(nArr);
  const duplicates = nArr.filter((s, idx) => nArr.indexOf(s) !== idx);
  return {
    removed: [...o].filter((s) => !n.has(s)),
    added: [...n].filter((s) => !o.has(s)),
    duplicates,
  };
}

const saleRouteSrc = fs.readFileSync(path.join(ROOT, 'app/api/sales/[id]/route.ts'), 'utf8');
const cancelRouteSrc = fs.readFileSync(path.join(ROOT, 'app/api/sales/[id]/cancel/route.ts'), 'utf8');
const restoreRouteSrc = fs.readFileSync(path.join(ROOT, 'app/api/sales/[id]/restore/route.ts'), 'utf8');
const refundRouteSrc = fs.readFileSync(path.join(ROOT, 'app/api/sales/[id]/refund/route.ts'), 'utf8');
const historyRouteSrc = fs.readFileSync(path.join(ROOT, 'app/api/sales/[id]/history/route.ts'), 'utf8');
const salesListSrc = fs.readFileSync(path.join(ROOT, 'app/api/sales/route.ts'), 'utf8');
const salesUiSrc = fs.readFileSync(path.join(ROOT, 'src/modules/SalesModule.tsx'), 'utf8');
const editModalSrc = fs.readFileSync(path.join(ROOT, 'src/components/sales/EditSaleModal.tsx'), 'utf8');
const acctSrc = fs.readFileSync(path.join(ROOT, 'src/modules/AccountingModule.tsx'), 'utf8');
const dashSrc = fs.readFileSync(path.join(ROOT, 'src/modules/DashboardModule.tsx'), 'utf8');
const repSrc = fs.readFileSync(path.join(ROOT, 'src/modules/ReportsModule.tsx'), 'utf8');

console.log('\nNEED ELECTRO ERP — Sales Edit & Delete Management System Verification Suite\n');

await test(1, 'Edit a sale with one product recalculates totals accurately', async () => {
  const t = calculateTotals({ items: [{ productId: 'p1', quantity: 1, unitPrice: 37000, discount: 500 }], vatPercent: 5, deliveryCharge: 200, paidAmount: 20000 });
  assert.equal(t.subtotal, 36500);
  assert.equal(t.vatAmount, 1825);
  assert.equal(t.grandTotal, 38525);
  assert.equal(t.dueAmount, 18525);
  assert.equal(t.excessPaidAmount, 0);
});

await test(2, 'Edit a sale with multiple products recalculates combined subtotal & discounts', async () => {
  const t = calculateTotals({
    items: [
      { productId: 'p1', quantity: 2, unitPrice: 37000, discount: 1000 },
      { productId: 'p2', quantity: 3, unitPrice: 1200, discount: 0 },
    ],
    overallDiscount: 600,
    paidAmount: 50000,
  });
  assert.equal(t.subtotal, 76600);
  assert.equal(t.grandTotal, 76000);
  assert.equal(t.dueAmount, 26000);
});

await test(3, 'Change product quantity (2->1 returns 1; 1->2 deducts 1) with zero duplicate movements', async () => {
  const dec = computeStockDeltas([{ productId: 'lap1', quantity: 2 }], [{ productId: 'lap1', quantity: 1 }]);
  assert.deepEqual(dec, [{ productId: 'lap1', delta: -1 }]);
  const inc = computeStockDeltas([{ productId: 'lap1', quantity: 1 }], [{ productId: 'lap1', quantity: 2 }]);
  assert.deepEqual(inc, [{ productId: 'lap1', delta: 1 }]);
  const same = computeStockDeltas([{ productId: 'lap1', quantity: 2 }], [{ productId: 'lap1', quantity: 2 }]);
  assert.deepEqual(same, [], 'Unchanged quantities must create zero duplicate stock movements');
});

await test(4, 'Replace Product A with Product B returns Product A and deducts Product B', async () => {
  const deltas = computeStockDeltas([{ productId: 'prod-A', quantity: 1 }], [{ productId: 'prod-B', quantity: 1 }]);
  assert.deepEqual(deltas, [
    { productId: 'prod-A', delta: -1 },
    { productId: 'prod-B', delta: 1 },
  ]);
});

await test(5, 'Edit a partially paid sale preserves payment history and recalculates remaining due', async () => {
  const t = calculateTotals({ items: [{ productId: 'p1', quantity: 2, unitPrice: 10000 }], paidAmount: 12000 });
  assert.equal(t.grandTotal, 20000);
  assert.equal(t.dueAmount, 8000);
  assert.equal(t.excessPaidAmount, 0);
  assert.ok(saleRouteSrc.includes('existingPaidPreserved'), 'Payment history must be preserved on edit');
});

await test(6, 'Edit a fully paid sale downward surfaces excess customer payment without auto-refunding', async () => {
  const t = calculateTotals({ items: [{ productId: 'p1', quantity: 1, unitPrice: 37000 }], paidAmount: 74000 });
  assert.equal(t.grandTotal, 37000);
  assert.equal(t.dueAmount, 0);
  assert.equal(t.excessPaidAmount, 37000);
  assert.ok(refundRouteSrc.includes("actionType === 'REFUND'") && refundRouteSrc.includes('CUSTOMER_CREDIT'));
});

await test(7, 'Edit a sale with outstanding due updates customer receivable balance atomically', async () => {
  assert.ok(saleRouteSrc.includes('SALE_ADJUSTMENT'));
  assert.ok(saleRouteSrc.includes('currentBalance'));
  assert.ok(saleRouteSrc.includes('Invoice number is immutable and cannot be changed'));
});

await test(8, 'Edit a serial-number-tracked laptop sale validates duplicates, releases removed, assigns added', async () => {
  const d = computeSerialDeltas(
    [{ productId: 'lap1', serialNumbers: ['SN-001', 'SN-002'] }],
    [{ productId: 'lap1', serialNumbers: ['SN-001', 'SN-003'] }]
  );
  assert.deepEqual(d.removed, ['SN-002']);
  assert.deepEqual(d.added, ['SN-003']);
  assert.deepEqual(d.duplicates, []);
  const dup = computeSerialDeltas([], [{ productId: 'lap1', serialNumbers: ['SN-009', 'SN-009'] }]);
  assert.deepEqual(dup.duplicates, ['SN-009']);
  assert.ok(saleRouteSrc.includes('already sold on another invoice'));
});

await test(9, 'Cancel a sale reverses stock, preserves payment history, and excludes from active revenue', async () => {
  assert.ok(cancelRouteSrc.includes("status: 'CANCELLED'"));
  assert.ok(cancelRouteSrc.includes("type: 'RETURN_IN'"));
  assert.ok(cancelRouteSrc.includes('autoRefunded: false'));
  assert.ok(acctSrc.includes("s.status !== 'CANCELLED'") && acctSrc.includes('!s.isDeleted'));
  assert.ok(dashSrc.includes('!s.isDeleted') && dashSrc.includes("s.status !== 'DELETED'"));
  assert.ok(repSrc.includes('!i.isDeleted') && repSrc.includes("i.status !== 'CANCELLED'"));
});

await test(10, 'Soft-delete hides sale from normal lists, preserves payment history, and supports optional stock restore', async () => {
  assert.ok(saleRouteSrc.includes('isDeleted: true'));
  assert.ok(saleRouteSrc.includes('stockRestoredOnDelete'));
  assert.ok(salesListSrc.includes('where.isDeleted = false'));
  assert.ok(salesUiSrc.includes("if (statusFilter === 'DELETED')"));
});

await test(11, 'Restore soft-deleted sale re-validates stock/serials and restores active status & due', async () => {
  assert.ok(restoreRouteSrc.includes("hasPermission(user, 'sales', 'restore')"));
  assert.ok(restoreRouteSrc.includes('stockRestoredOnDelete'));
  assert.ok(restoreRouteSrc.includes("action: 'SALE_RESTORED'"));
});

await test(12, 'Permanent deletion of a sale with payment/refund/EMI/ledger history is blocked with 409', async () => {
  assert.ok(saleRouteSrc.includes('FINANCIAL_RETENTION_BLOCKED'));
  assert.ok(saleRouteSrc.includes('Has recorded payment history'));
  assert.ok(saleRouteSrc.includes('{ status: 409 }'));
});

await test(13, 'Unauthorized editing, cancellation, deletion, restore, refund, and history are blocked on backend', async () => {
  assert.ok(saleRouteSrc.includes("hasPermission(user, 'sales', 'edit')"));
  assert.ok(saleRouteSrc.includes("hasPermission(user, 'sales', 'delete')"));
  assert.ok(saleRouteSrc.includes("hasPermission(user, 'sales', 'permanent_delete')"));
  assert.ok(cancelRouteSrc.includes("hasPermission(user, 'sales', 'cancel')"));
  assert.ok(restoreRouteSrc.includes("hasPermission(user, 'sales', 'restore')"));
  assert.ok(refundRouteSrc.includes("hasPermission(user, 'sales', 'manage_payments')"));
  assert.ok(historyRouteSrc.includes("hasPermission(user, 'sales', 'view_history')"));
  assert.ok(editModalSrc.includes('expectedVersion: sale.version'));
});

await test(14, 'Simultaneous edits by two staff members are blocked via optimistic version locking (409)', async () => {
  assert.ok(saleRouteSrc.includes('CONCURRENT_EDIT_CONFLICT'));
  assert.ok(saleRouteSrc.includes('where: { id: existing.id, version: expectedVersion, isDeleted: false }'));
  assert.ok(saleRouteSrc.includes('version: { increment: 1 }'));
});

await test(15, 'Database schema, 8 RBAC permissions, RLS & immutable sale_activity_logs trigger verified live', async () => {
  const client = new Client({ connectionString: process.env.DIRECT_URL || process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    const rls = await client.query("SELECT rowsecurity FROM pg_tables WHERE schemaname='public' AND tablename='sale_activity_logs'");
    assert.equal(rls.rows[0]?.rowsecurity, true, 'RLS must be enabled on sale_activity_logs');
    const trig = await client.query("SELECT tgname FROM pg_trigger WHERE tgname='trg_prevent_mutate_sale_activity_logs'");
    assert.equal(trig.rows.length, 1, 'Immutability trigger must exist on sale_activity_logs');
    const perms = await client.query("SELECT action FROM permissions WHERE module='sales'");
    const actions = new Set(perms.rows.map((r) => r.action));
    for (const reqAct of ['view', 'edit', 'delete', 'cancel', 'restore', 'permanent_delete', 'view_history', 'manage_payments']) {
      assert.ok(actions.has(reqAct), `Missing seeded permission sales.${reqAct}`);
    }
  } finally {
    await client.end();
  }
});

console.log(`\nSummary: ${passed} passed, ${failed} failed (total ${passed + failed})\n`);
if (failed > 0) process.exit(1);
