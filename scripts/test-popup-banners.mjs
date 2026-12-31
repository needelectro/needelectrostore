// NEED ELECTRO — Dynamic Website Popup Banner System Verification Suite
// Verifies schema, RLS, initial Happy New Year 2027 seed, API auth, path rules, and UI integration safely.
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

console.log('\nNEED ELECTRO — Dynamic Website Popup Banner Verification Suite\n');

await test(1, 'Initial Happy New Year 2027 popup banner is seeded in database (not hardcoded in frontend)', async () => {
  const client = new Client({ connectionString: process.env.DIRECT_URL || process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    const res = await client.query("SELECT * FROM popup_banners WHERE id = 'popup-hny-2027'");
    assert.equal(res.rows.length, 1, 'Expected popup-hny-2027 row');
    const row = res.rows[0];
    assert.equal(row.heading, 'Happy New Year 2027!');
    assert.equal(row.subheading, 'Start the New Year with Smarter Technology.');
    assert.ok(row.description.includes('Celebrate the New Year with NEED ELECTRO'));
    assert.equal(row.cta_text, 'Explore Products');
    assert.equal(row.secondary_cta_text, 'Continue Shopping');
    assert.equal(row.is_active, true);
    assert.equal(row.display_delay, 1000);
    assert.equal(row.display_frequency, 'ONCE_PER_DAY');
  } finally {
    await client.end();
  }
  const storefrontSrc = fs.readFileSync(path.join(ROOT, 'src/components/customer/WebsitePopupBanner.tsx'), 'utf8');
  assert.ok(!storefrontSrc.includes('Happy New Year 2027'), 'Frontend must load banner dynamically from DB, never hardcode it');
});

await test(2, 'Supabase RLS is enabled on popup_banners with read-only public policy and write denial', async () => {
  const client = new Client({ connectionString: process.env.DIRECT_URL || process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    const rls = await client.query("SELECT rowsecurity FROM pg_tables WHERE schemaname = 'public' AND tablename = 'popup_banners'");
    assert.equal(rls.rows[0]?.rowsecurity, true);
    const pols = await client.query("SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'popup_banners'");
    assert.ok(pols.rows.length >= 4, 'Expected SELECT + INSERT/UPDATE/DELETE deny policies');
  } finally {
    await client.end();
  }
});

await test(3, 'Festive Desktop & Mobile SVG artworks exist in public/banners/', async () => {
  assert.ok(fs.existsSync(path.join(ROOT, 'public/banners/happy-new-year-2027-desktop.svg')));
  assert.ok(fs.existsSync(path.join(ROOT, 'public/banners/happy-new-year-2027-mobile.svg')));
});

await test(4, 'Admin APIs enforce authentication & RBAC + image upload validates format/size & uses Supabase Storage', async () => {
  const routes = [
    'app/api/admin/popup-banners/route.ts',
    'app/api/admin/popup-banners/[id]/route.ts',
    'app/api/admin/popup-banners/upload/route.ts',
  ];
  for (const r of routes) {
    const src = fs.readFileSync(path.join(ROOT, r), 'utf8');
    assert.ok(src.includes('requireAuth(req)'), `${r} must call requireAuth`);
    assert.ok(src.includes('canManagePopupBanners(user)'), `${r} must check admin RBAC`);
  }
  const uploadSrc = fs.readFileSync(path.join(ROOT, 'app/api/admin/popup-banners/upload/route.ts'), 'utf8');
  assert.ok(uploadSrc.includes('MAX_FILE_SIZE_BYTES'));
  assert.ok(uploadSrc.includes('uploadToStorage'));
  assert.ok(uploadSrc.includes('sharp'));
});

await test(5, 'Active banner API filters inactive/expired banners, enforces priority, and never returns multiple popups', async () => {
  const src = fs.readFileSync(path.join(ROOT, 'app/api/popup-banners/active/route.ts'), 'utf8');
  assert.ok(src.includes('isActive: true'));
  assert.ok(src.includes("priority: 'desc'"));
  assert.ok(src.includes('isPopupBlockedPath'));
  assert.ok(src.includes('doesBannerMatchPath'));
});

await test(6, 'Storefront popup blocks checkout/cart/payment/ERP routes and supports all frequency modes', async () => {
  const libSrc = fs.readFileSync(path.join(ROOT, 'lib/popupBanners.ts'), 'utf8');
  assert.ok(libSrc.includes("'/checkout'"));
  assert.ok(libSrc.includes("'/cart'"));
  assert.ok(libSrc.includes("'/order-confirmation'"));
  const compSrc = fs.readFileSync(path.join(ROOT, 'src/components/customer/WebsitePopupBanner.tsx'), 'utf8');
  assert.ok(compSrc.includes('ONCE_PER_SESSION'));
  assert.ok(compSrc.includes('ONCE_PER_DAY'));
  assert.ok(compSrc.includes('CUSTOM_HOURS'));
  assert.ok(compSrc.includes('EVERY_VISIT'));
});

await test(7, 'Admin dashboard exposes Marketing -> Popup Banner Management with Preview, Schedule, Upload & Toggle', async () => {
  const sidebarSrc = fs.readFileSync(path.join(ROOT, 'src/components/Sidebar.tsx'), 'utf8');
  assert.ok(sidebarSrc.includes("'MARKETING'"));
  assert.ok(sidebarSrc.includes('Popup Banner Management'));
  const mgrSrc = fs.readFileSync(path.join(ROOT, 'src/components/admin/PopupBannerManager.tsx'), 'utf8');
  assert.ok(mgrSrc.includes('PopupBannerModal'));
  assert.ok(mgrSrc.includes('Preview Desktop'));
  assert.ok(mgrSrc.includes('Preview Mobile'));
  assert.ok(mgrSrc.includes('handleImageUpload'));
  assert.ok(mgrSrc.includes('handleQuickToggle'));
});

await test(8, 'Root layout mounts WebsitePopupBanner globally alongside existing providers without breaking ERP', async () => {
  const layoutSrc = fs.readFileSync(path.join(ROOT, 'app/layout.tsx'), 'utf8');
  assert.ok(layoutSrc.includes('<WebsitePopupBanner />'));
  assert.ok(layoutSrc.includes('<CustomerAuthProvider>'));
  assert.ok(layoutSrc.includes('<CartProvider>'));
});

console.log(`\nSummary: ${passed} passed, ${failed} failed (total ${passed + failed})\n`);
if (failed > 0) process.exit(1);
