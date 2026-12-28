import assert from 'node:assert/strict';

const OFFICIAL_CATEGORIES = [
  ['Laptop', 'laptop'],
  ['Desktop Computer', 'desktop-computer'],
  ['CCTV Camera', 'cctv-camera'],
  ['Computer Accessories', 'computer-accessories'],
  ['Router', 'router'],
  ['Networking Products', 'networking-products'],
  ['Printer', 'printer'],
  ['Scanner', 'scanner'],
  ['Smartphone', 'smartphone'],
  ['Tablet', 'tablet'],
  ['Monitor', 'monitor'],
  ['Computer Components', 'computer-components'],
  ['Keyboard & Mouse', 'keyboard-mouse'],
  ['Headphones & Speakers', 'headphones-speakers'],
  ['Storage Devices', 'storage-devices'],
  ['UPS & Power Backup', 'ups-power-backup'],
  ['Cables & Connectors', 'cables-connectors'],
  ['Electrical Products', 'electrical-products'],
  ['Smart Gadgets', 'smart-gadgets'],
  ['Office Equipment', 'office-equipment'],
  ['Software & Licenses', 'software-licenses'],
  ['Gaming Accessories', 'gaming-accessories'],
  ['Mobile Accessories', 'mobile-accessories'],
  ['Other Products', 'other-products'],
];

const BASE = process.env.TEST_BASE_URL || 'https://www.needelectro.store';

async function main() {
  console.log(`Testing all 24 official categories against ${BASE} ...`);

  // 1. Test /shop?category=Router, router, ROUTER (case-insensitive strictness)
  for (const variant of ['Router', 'router', 'ROUTER']) {
    const res = await fetch(`${BASE}/shop?category=${encodeURIComponent(variant)}`);
    assert.equal(res.status, 200, `/shop?category=${variant} must return HTTP 200`);
    const html = await res.text();
    assert.ok(html.includes('Router Price in Bangladesh'), `/shop?category=${variant} must show Router heading`);
    assert.ok(!html.includes('Online Computer &amp; Laptop Shop'), `/shop?category=${variant} must NOT fall back to unfiltered Shop`);
  }

  // 2. Test all 24 official categories by slug
  for (const [name, slug] of OFFICIAL_CATEGORIES) {
    const res = await fetch(`${BASE}/shop?category=${encodeURIComponent(slug)}`);
    assert.equal(res.status, 200, `/shop?category=${slug} must return HTTP 200`);
    const html = await res.text();
    const escapedName = name.replace(/&/g, '&amp;');
    assert.ok(
      html.includes(`${name} Price in Bangladesh`) || html.includes(`${escapedName} Price in Bangladesh`),
      `Category ${name} (${slug}) must render its own heading`
    );
  }

  // 3. Test invalid category — MUST NOT fall back to all products
  const invRes = await fetch(`${BASE}/shop?category=NonExistentCategoryXYZ`);
  assert.equal(invRes.status, 200, 'Invalid category must return 200 with empty/not-found state');
  const invHtml = await invRes.text();
  assert.ok(
    invHtml.includes('Category Not Found') || invHtml.includes('was not found'),
    'Invalid category must show Category Not Found state and NEVER fall back to all products'
  );

  console.log('ALL 24 OFFICIAL CATEGORIES + CASE VARIANTS + INVALID CATEGORY CHECKS PASSED!');
}

main().catch((err) => {
  console.error('CATEGORY FILTER TEST FAILED:', err);
  process.exit(1);
});
