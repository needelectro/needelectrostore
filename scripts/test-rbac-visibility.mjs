import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();

function read(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

// 1. Sidebar hides unauthorized items completely (no Lock icon / opacity 0.65 on restricted items)
const sidebar = read('src/components/Sidebar.tsx');
assert.ok(
  sidebar.includes("items: group.items.filter(") && sidebar.includes(".filter((group) => group.items.length > 0)"),
  'Sidebar must filter out unauthorized items and empty navigation groups'
);
assert.ok(
  !sidebar.includes('opacity: isAllowed ? 1 : 0.65'),
  'Sidebar must NOT render unauthorized items as dimmed/locked'
);

// 2. Header gates POS shortcut and notifications strictly by hasPermission
const header = read('src/components/Header.tsx');
assert.ok(header.includes("hasPermission('pos')"), 'Header POS shortcut must be gated by hasPermission("pos")');
assert.ok(header.includes("hasPermission('emi')"), 'Header EMI notifications must be gated by hasPermission("emi")');
assert.ok(header.includes("hasPermission('inventory')"), 'Header Inventory notifications must be gated by hasPermission("inventory")');
assert.ok(header.includes("hasPermission('service')"), 'Header Service notifications must be gated by hasPermission("service")');

// 3. Mobile Bottom Nav in App.tsx gates every module shortcut by hasPermission
const app = read('src/App.tsx');
assert.ok(app.includes("hasPermission('dashboard')"), 'Mobile bottom nav Dashboard must be permission-gated');
assert.ok(app.includes("hasPermission('pos')"), 'Mobile bottom nav POS must be permission-gated');
assert.ok(app.includes("hasPermission('sales')"), 'Mobile bottom nav Sales must be permission-gated');
assert.ok(app.includes("hasPermission('service')"), 'Mobile bottom nav Service must be permission-gated');
assert.ok(app.includes('if (!hasPermission(activeModule))'), 'Direct URL/module access must enforce hasPermission guard');

// 4. erpStore hasPermission prevents cross-module escalation & honors explicit revocations
const store = read('src/services/erpStore.tsx');
assert.ok(!store.includes("target === 'inventory' && (perm.startsWith('inventory.') || perm.startsWith('products.'))"), 'Products permission must NOT escalate to Inventory');
assert.ok(!store.includes("target === 'ledgers' && (perm.startsWith('accounting.') || perm.startsWith('customers.')"), 'Customers permission must NOT escalate to Ledgers');
assert.ok(store.includes('revokedPermissions'), 'Revoked permissions must override granted permissions');

// 5. DashboardModule uses dynamic permissions instead of hardcoded role bypasses
const dash = read('src/modules/DashboardModule.tsx');
assert.ok(dash.includes("hasPermission('accounting')"), 'Dashboard finance visibility must use hasPermission');
assert.ok(dash.includes("hasPermission('accounting.manage_investments')"), 'Dashboard investments visibility must use hasPermission');

console.log('ALL RBAC VISIBILITY, ROUTE GUARD, AND ANTI-ESCALATION CHECKS PASSED!');
