// NEED ELECTRO ERP & Customer Website — Edge Middleware
// Handles 301 redirects, canonical trailing slashes, and private route header security
import { NextResponse, type NextRequest } from 'next/server';

// Known 301 Permanent Redirects Map
const PERMANENT_REDIRECTS: Record<string, string> = {
  '/products': '/shop',
  '/products/': '/shop',
  '/product': '/shop',
  '/product/': '/shop',
  '/catalog': '/shop',
  '/catalogue': '/shop',
  '/store': '/shop',
  '/items': '/shop',
  '/all-products': '/shop',
  '/laptop': '/laptops',
  '/laptop/': '/laptops',
  '/computer': '/computers',
  '/security': '/cctv',
  '/cctv-camera': '/cctv',
  '/cctv-cameras': '/cctv',
  '/cctv/installation': '/services/cctv-installation',
  '/electrical': '/electrical-products',
  '/services/electrical': '/services/electrician',
  '/electrician': '/services/electrician',
  '/electricians': '/services/electrician',
  '/installments': '/laptop-emi',
  '/moulvibazar-laptop': '/moulvibazar',
  '/moulvibazar-computer': '/moulvibazar',
  '/computer-shop-moulvibazar': '/moulvibazar',
  '/laptop-shop-moulvibazar': '/moulvibazar',
  '/computer-shop-in-moulvibazar': '/moulvibazar',
  '/laptop-shop-in-moulvibazar': '/moulvibazar',
  '/login': '/admin/login',
  '/login/': '/admin/login',
};

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const host = (request.headers.get('host') || '').toLowerCase();

  // 0. Canonical Hostname: enforce www.needelectro.store for apex needelectro.store and default vercel.app domain
  // Use 308 for non-GET/HEAD requests so POST/PUT/PATCH/DELETE API calls preserve their HTTP method
  if (host === 'needelectro.store' || host === 'needelectroerp.vercel.app') {
    const url = new URL(request.url);
    url.host = 'www.needelectro.store';
    url.protocol = 'https:';
    const status = request.method === 'GET' || request.method === 'HEAD' ? 301 : 308;
    return NextResponse.redirect(url, { status });
  }

  // 0.1 Enforce HTTPS in production environments
  const proto = request.headers.get('x-forwarded-proto');
  if (proto === 'http' && !host.includes('localhost') && !host.includes('127.0.0.1')) {
    const url = new URL(request.url);
    url.protocol = 'https:';
    const status = request.method === 'GET' || request.method === 'HEAD' ? 301 : 308;
    return NextResponse.redirect(url, { status });
  }

  // 1. Check Permanent 301 Redirects
  const redirectTarget = PERMANENT_REDIRECTS[pathname.toLowerCase()];
  if (redirectTarget) {
    const url = request.nextUrl.clone();
    url.pathname = redirectTarget;
    return NextResponse.redirect(url, { status: 301 });
  }

  // 2. Trailing Slash normalization (strip trailing slash if not root and not file/api)
  if (pathname.length > 1 && pathname.endsWith('/') && !pathname.startsWith('/api/')) {
    const url = request.nextUrl.clone();
    url.pathname = pathname.slice(0, -1);
    return NextResponse.redirect(url, { status: 301 });
  }

  // 3. Security & Anti-Indexing Headers on Private Administrative Routes & Previews
  const response = NextResponse.next();

  // Prevent search engines from indexing internal preview/staging branches
  if (
    (host.endsWith('.vercel.app') && host !== 'needelectroerp.vercel.app') ||
    host.endsWith('.workers.dev')
  ) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  }

  if (
    pathname.startsWith('/admin') ||
    (pathname.startsWith('/api') && !pathname.startsWith('/api/feed')) ||
    pathname.startsWith('/dashboard') ||
    pathname.startsWith('/erp') ||
    pathname.startsWith('/pos') ||
    pathname.startsWith('/cash-management') ||
    pathname.startsWith('/cash_management') ||
    pathname.startsWith('/checkout') ||
    pathname.startsWith('/order-confirmation') ||
    pathname.startsWith('/track-order') ||
    pathname.startsWith('/offline') ||
    pathname.startsWith('/cart') ||
    pathname.startsWith('/account') ||
    pathname.startsWith('/customer') ||
    pathname.startsWith('/sales') ||
    pathname.startsWith('/returns') ||
    pathname.startsWith('/emi') ||
    pathname.startsWith('/inventory') ||
    pathname.startsWith('/purchases') ||
    pathname.startsWith('/customers') ||
    pathname.startsWith('/suppliers') ||
    pathname.startsWith('/service') ||
    pathname.startsWith('/warranty') ||
    pathname.startsWith('/accounting') ||
    pathname.startsWith('/ledgers') ||
    pathname.startsWith('/expenses') ||
    pathname.startsWith('/reports') ||
    pathname.startsWith('/employees') ||
    pathname.startsWith('/branches') ||
    pathname.startsWith('/roles') ||
    pathname.startsWith('/audit') ||
    pathname.startsWith('/settings') ||
    pathname.startsWith('/control-center') ||
    pathname.startsWith('/control_center') ||
    pathname.startsWith('/seo-management') ||
    pathname.startsWith('/seo_management') ||
    pathname.startsWith('/login')
  ) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - static assets (.svg, .png, .jpg, .jpeg, .gif, .webp, .ico)
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
