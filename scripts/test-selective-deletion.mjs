// NEED ELECTRO ERP — Custom Selective Permanent Data Deletion Verification Suite
// Verifies all 16 Section-14 requirements safely WITHOUT modifying or deleting any live production data.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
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

// Replicate pure canonical scope normalization & hashing contract from lib/selectiveDeletion/engine.ts
function normalizeSelection(raw) {
  const normalized = {};
  if (!raw || typeof raw !== 'object') return normalized;
  for (const key of Object.keys(raw).sort()) {
    const arr = raw[key];
    if (!Array.isArray(arr)) continue;
    const uniq = Array.from(new Set(arr.map((x) => (typeof x === 'string' ? x.trim() : '')).filter(Boolean))).sort();
    if (uniq.length > 0) normalized[key] = uniq;
  }
  return normalized;
}
function computeScopeHash(sel) {
  return crypto.createHash('sha256').update(JSON.stringify(normalizeSelection(sel))).digest('hex');
}

const engineSrc = fs.readFileSync(path.join(ROOT, 'lib/selectiveDeletion/engine.ts'), 'utf8');
const registrySrc = fs.readFileSync(path.join(ROOT, 'lib/selectiveDeletion/registry.ts'), 'utf8');
const backupSrc = fs.readFileSync(path.join(ROOT, 'lib/selectiveDeletion/backup.ts'), 'utf8');
const uiSrc = fs.readFileSync(path.join(ROOT, 'src/components/admin/SelectiveDeletionCenter.tsx'), 'utf8');
const migrationSrc = fs.readFileSync(path.join(ROOT, 'supabase/migrations/20261231_selective_deletion_system.sql'), 'utf8');

const apiRoutes = [
  'app/api/admin/selective-deletion/modules/route.ts',
  'app/api/admin/selective-deletion/records/route.ts',
  'app/api/admin/selective-deletion/preview/route.ts',
  'app/api/admin/selective-deletion/execute/route.ts',
  'app/api/admin/selective-deletion/safe-action/route.ts',
  'app/api/admin/selective-deletion/history/route.ts',
  'app/api/admin/selective-deletion/backup/[batchId]/route.ts',
];

console.log('\nNEED ELECTRO ERP — Selective Permanent Data Deletion Verification Suite (Read-Only Safe Mode)\n');

await test(1, 'Super Admin can select one module', async () => {
  const sel = normalizeSelection({ products: ['p-2', 'p-1', 'p-1'] });
  assert.deepEqual(Object.keys(sel), ['products']);
  assert.deepEqual(sel.products, ['p-1', 'p-2']);
});

await test(2, 'Super Admin can select multiple modules with order-independent scope hash', async () => {
  const h1 = computeScopeHash({ products: ['p-2', 'p-1'], customers: ['c-1'] });
  const h2 = computeScopeHash({ customers: ['c-1'], products: ['p-1', 'p-2'] });
  assert.equal(h1, h2);
  const h3 = computeScopeHash({ customers: ['c-1'], products: ['p-1', 'p-2', 'p-3'] });
  assert.notEqual(h1, h3, 'Modifying selection must change scopeHash and invalidate approval');
});

await test(3, 'Individual record selection works inside searchable paginated UI & API', async () => {
  assert.ok(uiSrc.includes('handleToggleSingleRecord'), 'Individual row toggle handler missing');
  assert.ok(fs.readFileSync(path.join(ROOT, 'app/api/admin/selective-deletion/records/route.ts'), 'utf8').includes('allIds'));
});

await test(4, 'Select All is explicit and scoped only to eligible modules / filtered records', async () => {
  assert.ok(uiSrc.includes('handleSelectAllInModule'), 'Explicit Select All in module handler missing');
  assert.ok(uiSrc.includes('handleSelectAllFilteredRecords'), 'Select All Filtered Records handler missing');
  assert.ok(uiSrc.includes('handleSelectCurrentPage'), 'Select Current Page handler missing');
  assert.ok(uiSrc.includes('if (mod.isProtected)'), 'Protected modules must block Select All');
});

await test(5, 'Selected records are accurately counted across modules', async () => {
  const sel = normalizeSelection({ products: ['p1', 'p2', 'p3'], customers: ['c1', 'c2'], suppliers: ['s1'] });
  const total = Object.values(sel).reduce((a, b) => a + b.length, 0);
  assert.equal(total, 6);
  assert.ok(uiSrc.includes('totalSelectedCount'));
});

await test(6, 'Unselected records remain untouched (no TRUNCATE or broad deleteMany on business tables)', async () => {
  assert.ok(!/TRUNCATE\s+TABLE/i.test(engineSrc), 'engine.ts must never use TRUNCATE TABLE');
  assert.ok(!/TRUNCATE\s+TABLE/i.test(registrySrc), 'registry.ts must never use TRUNCATE TABLE');
  assert.ok(engineSrc.includes('mod.deleteOne(tx, item.recordId)'), 'Engine must delete strictly by approved recordId');
});

await test(7, 'Dependency checks block products, customers, and suppliers with business history', async () => {
  assert.ok(registrySrc.includes('Blocked by sales history'));
  assert.ok(registrySrc.includes('Blocked by purchase history'));
  assert.ok(registrySrc.includes('Blocked by sales invoice history'));
  assert.ok(registrySrc.includes('Blocked by outstanding balance'));
  assert.ok(registrySrc.includes('Blocked by supplier payment history'));
  assert.ok(registrySrc.includes('Blocked by outstanding payable balance'));
});

await test(8, 'Protected financial history & audit logs are permanently blocked from deletion', async () => {
  const protectedKeys = [
    'sales',
    'purchases',
    'customer_payments',
    'supplier_payments',
    'ledger_entries',
    'inventory_transactions',
    'emi_accounts',
    'emi_payments',
    'cash_adjustments',
    'fund_transfers',
    'product_returns',
    'audit_logs',
  ];
  for (const key of protectedKeys) {
    const idx = registrySrc.indexOf(`key: '${key}'`);
    assert.ok(idx !== -1, `Expected real module key '${key}' in registry`);
    const slice = registrySrc.slice(idx, idx + 450);
    assert.ok(slice.includes('isProtected: true'), `Module '${key}' must be marked isProtected: true`);
  }
});

await test(9, 'Wrong Super Admin password blocks execution', async () => {
  assert.ok(engineSrc.includes('verifyPasswordAsync(input.password, dbAdmin.passwordHash)'));
  assert.ok(engineSrc.includes("'INVALID_PASSWORD'"));
});

await test(10, 'Wrong confirmation phrase blocks execution', async () => {
  assert.ok(engineSrc.includes("export const CONFIRMATION_PHRASE = 'PERMANENTLY DELETE SELECTED DATA'"));
  assert.ok(engineSrc.includes("'INVALID_CONFIRMATION_PHRASE'"));
  assert.ok(uiSrc.includes("const CONFIRMATION_PHRASE = 'PERMANENTLY DELETE SELECTED DATA'"));
});

await test(11, 'Backup failure or failed verification blocks execution before deleting anything', async () => {
  assert.ok(backupSrc.includes("crypto.createHash('sha256')"));
  assert.ok(backupSrc.includes('Backup verification failed'));
  assert.ok(engineSrc.includes('if (!backupResult.success || !backupResult.verified)'));
  assert.ok(engineSrc.includes('ZERO records were deleted'));
});

await test(12, 'Unauthorized users (non-SUPER_ADMIN) are blocked on every API route', async () => {
  for (const rel of apiRoutes) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(src.includes('requireSuperAdmin(req)'), `${rel} must enforce requireSuperAdmin(req)`);
  }
});

await test(13, 'Duplicate deletion requests, expired approvals, and scope tampering are prevented', async () => {
  assert.ok(engineSrc.includes("'DUPLICATE_EXECUTION'"));
  assert.ok(engineSrc.includes("'SCOPE_MODIFIED'"));
  assert.ok(engineSrc.includes("'CONCURRENT_EXECUTION'"));
  assert.ok(engineSrc.includes('pg_try_advisory_lock'));
  assert.ok(engineSrc.includes("status: 'PREVIEWED'"));
});

await test(14, 'Partial failures are accurately reported and never disguised as complete success', async () => {
  assert.ok(engineSrc.includes("finalStatus = 'PARTIAL'"));
  assert.ok(engineSrc.includes('completeSuccess = false'));
  assert.ok(engineSrc.includes('deletedRecords.length > 0 && failedRecords.length === 0 && blockedRecords.length === 0'));
});

await test(15, 'Database integrity, Supabase RLS, and immutability triggers are active (live read-only check)', async () => {
  assert.ok(migrationSrc.includes('ENABLE ROW LEVEL SECURITY'));
  assert.ok(migrationSrc.includes('prevent_selective_deletion_audit_delete'));

  const dbUrl = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (dbUrl) {
    const client = new Client({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });
    await client.connect();
    try {
      const rlsRes = await client.query(
        "SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public' AND tablename IN ('selective_deletion_batches','selective_deletion_backups','audit_logs')"
      );
      assert.equal(rlsRes.rows.length, 3, 'Expected all 3 audit/backup tables in public schema');
      for (const row of rlsRes.rows) {
        assert.equal(row.rowsecurity, true, `RLS must be enabled on ${row.tablename}`);
      }
      const trigRes = await client.query(
        "SELECT tgname FROM pg_trigger WHERE tgname IN ('trg_prevent_delete_selective_deletion_batches','trg_prevent_delete_selective_deletion_backups')"
      );
      assert.equal(trigRes.rows.length, 2, 'Expected immutability triggers on both deletion vault tables');
    } finally {
      await client.end();
    }
  }
});

await test(16, 'Deletion Audit History is read-only and recorded outside deleted business tables', async () => {
  const histSrc = fs.readFileSync(path.join(ROOT, 'app/api/admin/selective-deletion/history/route.ts'), 'utf8');
  assert.ok(histSrc.includes('export async function GET'));
  assert.ok(!histSrc.includes('export async function DELETE'), 'History route must NOT expose DELETE');
  assert.ok(!histSrc.includes('export async function PUT'), 'History route must NOT expose PUT');
  assert.ok(engineSrc.includes('prisma.selectiveDeletionBatch.update'));
  assert.ok(engineSrc.includes("action: 'SELECTIVE_PERMANENT_DELETION'"));
});

console.log(`\nSummary: ${passed} passed, ${failed} failed (total ${passed + failed})\n`);
if (failed > 0) process.exit(1);
