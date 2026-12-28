'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import {
  ShoppingBag, Truck, MessageCircle, Phone, CreditCard,
  Check, ShieldCheck, Clock, MapPin, Plus, Minus, Share2
} from 'lucide-react';
import { BUSINESS_INFO } from '@/lib/seoConfig';
import { useCart } from '@/src/services/cartContext';
import { ProductReviewSummaryBadge } from './ProductReviewSummaryBadge';
import { ProductShareModal } from './ProductShareModal';

interface ProductDetailViewProps {
  product: {
    id: string;
    name: string;
    sku: string;
    category: string;
    brand: string;
    model?: string | null;
    description?: string | null;
    imageUrl?: string | null;
    images?: string[] | null;
    retailPrice: number;
    currentStock: number;
    warrantyPeriodMonths?: number;
  };
  isLaptop: boolean;
  emiMonthly: number | null;
}

export const ProductDetailView: React.FC<ProductDetailViewProps> = ({
  product,
  isLaptop,
  emiMonthly,
}) => {
  const router = useRouter();
  const { addItem, openCart } = useCart();

  // Multi-image gallery logic
  const allImages = React.useMemo(() => {
    const list: string[] = [];
    if (product.imageUrl) list.push(product.imageUrl);
    if (Array.isArray(product.images)) {
      product.images.forEach((img) => {
        if (img && typeof img === 'string' && !list.includes(img)) {
          list.push(img);
        }
      });
    }
    if (list.length === 0) {
      list.push(isLaptop ? '/og-store-banner.jpg' : '/logo-icon.png');
    }
    return list;
  }, [product.imageUrl, product.images, isLaptop]);

  const [activeImage, setActiveImage] = useState<string>(allImages[0]);
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  const [isShareOpen, setIsShareOpen] = useState(false);

  const isInStock = product.currentStock > 0;
  // Business Policy: allow_order_when_stock_is_zero = true

  const handleAddToCart = () => {
    addItem({
      id: product.id,
      name: product.name,
      sku: product.sku,
      price: product.retailPrice,
      imageUrl: product.imageUrl || null,
      maxStock: isInStock ? product.currentStock : 99,
      quantity,
    });
    setAdded(true);
    setTimeout(() => setAdded(false), 2000);
    openCart();
  };

  const handleBuyNow = () => {
    addItem({
      id: product.id,
      name: product.name,
      sku: product.sku,
      price: product.retailPrice,
      imageUrl: product.imageUrl || null,
      maxStock: isInStock ? product.currentStock : 99,
      quantity,
    });
    router.push('/checkout');
  };

  const whatsappMessage = encodeURIComponent(
    `Hello NEED ELECTRO! I am interested in purchasing:\nProduct: ${product.name}\nSKU: ${product.sku}\nPrice: ৳${product.retailPrice.toLocaleString()}\nIs it available for immediate dispatch?`
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 lg:gap-10 3xl:gap-12">
      {/* Left Column: Image Gallery */}
      <div className="lg:col-span-5 space-y-4">
        {/* Main Display Image */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-6 md:p-8 aspect-[4/3] flex items-center justify-center relative overflow-hidden shadow-xs group">
          <Image
            src={activeImage}
            alt={`${product.name} ${product.brand ? product.brand + ' ' : ''}- Authentic Tech Gear at NEED ELECTRO Moulvibazar, Bangladesh`}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 40vw"
            priority
            onError={() => {
              const fallback =
                product.category?.toLowerCase().includes('laptop') ||
                product.name?.toLowerCase().includes('laptop')
                  ? '/og-store-banner.jpg'
                  : '/logo-icon.png';
              if (activeImage !== fallback) {
                setActiveImage(fallback);
              }
            }}
            className="object-contain group-hover:scale-105 transition-transform duration-300"
          />
          <span className="absolute top-4 left-4 bg-slate-100 border border-slate-200 text-[#002B5B] font-bold px-2.5 py-1 rounded-lg text-xs z-10">
            {product.brand}
          </span>
          <span
            className={`absolute top-4 right-4 px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider z-10 ${
              isInStock
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-blue-50 text-[#008CFF] border border-blue-200'
            }`}
          >
            {isInStock ? 'In Stock' : 'Available to Order'}
          </span>

          {/* Floating Share Button on Product Image */}
          <button
            type="button"
            onClick={() => setIsShareOpen(true)}
            aria-label="Share product"
            className="absolute bottom-4 right-4 z-10 w-9 h-9 rounded-full bg-white/95 hover:bg-white text-slate-600 hover:text-[#008CFF] border border-slate-200/90 shadow-md flex items-center justify-center transition-all hover:scale-110 active:scale-95"
            title="Share this product"
          >
            <Share2 size={16} />
          </button>
        </div>

        {/* Thumbnail Selector (if multiple images) */}
        {allImages.length > 1 && (
          <div className="flex items-center gap-3 overflow-x-auto pb-1">
            {allImages.map((img, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setActiveImage(img)}
                className={`w-16 h-16 rounded-xl bg-white p-1.5 shrink-0 border-2 transition-all overflow-hidden relative ${
                  activeImage === img
                    ? 'border-[#008CFF] ring-2 ring-[#008CFF]/20'
                    : 'border-slate-200 hover:border-slate-400'
                }`}
              >
                <Image
                  src={img}
                  alt={`Thumbnail ${idx + 1}`}
                  fill
                  sizes="64px"
                  loading="lazy"
                  onError={() => {
                    // Fallback handled silently
                  }}
                  className="object-contain p-1"
                />
              </button>
            ))}
          </div>
        )}

        {/* Warranty & Guarantee Highlights */}
        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-white border border-slate-200/90 flex items-center gap-2.5 shadow-2xs">
            <ShieldCheck size={18} className="text-[#008CFF] shrink-0" />
            <span className="text-slate-700 font-medium">7-Day Replacement</span>
          </div>
          <div className="p-3.5 rounded-xl bg-white border border-slate-200/90 flex items-center gap-2.5 shadow-2xs">
            <Clock size={18} className="text-emerald-600 shrink-0" />
            <span className="text-slate-700 font-medium">
              {product.warrantyPeriodMonths ? `${product.warrantyPeriodMonths} Mo Warranty` : 'Official Warranty'}
            </span>
          </div>
          <div className="p-3.5 rounded-xl bg-white border border-slate-200/90 flex items-center gap-2.5 shadow-2xs">
            <Truck size={18} className="text-amber-500 shrink-0" />
            <span className="text-slate-700 font-medium">Open-Box Inspection</span>
          </div>
          <div className="p-3.5 rounded-xl bg-white border border-slate-200/90 flex items-center gap-2.5 shadow-2xs">
            <CreditCard size={18} className="text-[#008CFF] shrink-0" />
            <span className="text-slate-700 font-medium">Cash on Delivery</span>
          </div>
        </div>
      </div>

      {/* Right Column: Pricing & Purchase CTAs */}
      <div className="lg:col-span-7 space-y-6">
        <div>
          <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-500 mb-2">
            <span className="bg-slate-100 px-2 py-0.5 rounded font-mono text-[#008CFF] font-semibold border border-slate-200">
              SKU: {product.sku}
            </span>
            <span>Category: {product.category}</span>
            {product.model && <span>Model: {product.model}</span>}
          </div>

          <h1 className="text-2xl md:text-3xl font-extrabold text-[#002B5B] tracking-tight leading-snug">
            {product.name}
          </h1>

          <div className="mt-2.5 flex items-center gap-3">
            <ProductReviewSummaryBadge productId={product.id} />
          </div>

          {product.description && (
            <div className="mt-3 text-sm text-slate-600 leading-relaxed">
              {product.description.length > 160 || product.description.includes('\n') ? (
                <div>
                  <p className="line-clamp-2">
                    {product.description.split(/\r?\n/).filter(Boolean)[0] || product.description.substring(0, 160)}
                  </p>
                  <a
                    href="#specifications"
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#008CFF] hover:underline mt-1.5"
                  >
                    <span>View Full Specifications &amp; Description</span>
                    <span>&darr;</span>
                  </a>
                </div>
              ) : (
                <p>{product.description}</p>
              )}
            </div>
          )}
        </div>

        {/* Pricing Box */}
        <div className="p-6 rounded-2xl bg-white border border-slate-200/90 space-y-4 shadow-xs">
          <div className="flex items-baseline justify-between">
            <div>
              <span className="text-xs text-slate-500 block mb-1">
                Official Price (VAT Incl.)
              </span>
              <span className="text-3xl md:text-4xl font-extrabold text-[#008CFF] font-mono">
                ৳{product.retailPrice.toLocaleString()}
              </span>
            </div>

            {isLaptop && emiMonthly && (
              <div className="text-right">
                <span className="text-xs text-slate-500 block mb-1">Monthly Installment</span>
                <span className="text-sm font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-xl inline-block">
                  From ৳{emiMonthly.toLocaleString()}/mo
                </span>
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span className="flex items-center gap-1.5">
              <Truck size={14} className="text-[#008CFF]" />
              <span>Nationwide delivery: ৳60 (Sylhet Div) / ৳120 (All Bangladesh)</span>
            </span>
            <span className={`font-semibold ${isInStock ? 'text-emerald-600' : 'text-[#008CFF]'}`}>
              {isInStock ? 'In Stock for Immediate Dispatch' : 'Available to Order (Standard Procurement & Delivery)'}
            </span>
          </div>
        </div>

        {/* Quantity and Primary Direct Action Buttons */}
        <div className="space-y-3">
          <div className="flex items-center gap-4">
            <span className="text-xs font-bold text-[#002B5B]">Quantity:</span>
            <div className="flex items-center border border-slate-200 rounded-xl overflow-hidden bg-slate-50">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="px-3 py-2 text-slate-600 hover:bg-slate-200 transition-colors"
              >
                <Minus size={14} />
              </button>
              <span className="px-4 text-sm font-bold text-[#002B5B] font-mono">
                {quantity}
              </span>
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.min(isInStock ? product.currentStock : 99, q + 1))}
                className="px-3 py-2 text-slate-600 hover:bg-slate-200 transition-colors"
              >
                <Plus size={14} />
              </button>
            </div>
            <span className="text-xs text-slate-400">
              {isInStock ? `(${product.currentStock} units in warehouse)` : '(Available to order on request)'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            {/* Add to Cart Button */}
            <button
              type="button"
              onClick={handleAddToCart}
              className={`py-3 px-6 rounded-xl font-bold text-sm min-h-[46px] flex items-center justify-center gap-2 border transition-all shadow-xs ${
                added
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white hover:bg-slate-50 text-[#008CFF] border-[#008CFF]/40 hover:border-[#008CFF]'
              }`}
            >
              {added ? (
                <>
                  <Check size={16} className="stroke-3" />
                  <span>Added to Cart!</span>
                </>
              ) : (
                <>
                  <ShoppingBag size={16} />
                  <span>Add to Cart</span>
                </>
              )}
            </button>

            {/* Buy Now (Cash on Delivery) Button */}
            <button
              type="button"
              onClick={handleBuyNow}
              className="py-3 px-6 rounded-xl font-bold text-sm min-h-[46px] flex items-center justify-center gap-2 shadow-xs transition-all bg-[#008CFF] hover:bg-[#0070cc] text-white shadow-blue-500/20 active:scale-[0.99]"
            >
              <Truck size={16} />
              <span>{isInStock ? 'Buy Now (Cash on Delivery)' : 'Order Now (Cash on Delivery)'}</span>
            </button>
          </div>
        </div>

        {/* Secondary Contact Buttons */}
        <div className="flex flex-wrap gap-2.5 pt-2">
          <a
            href={`https://wa.me/${BUSINESS_INFO.whatsappClean}?text=${whatsappMessage}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 min-h-[44px] py-2.5 px-4 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 font-bold text-xs flex items-center justify-center gap-2 transition-colors"
          >
            <MessageCircle size={15} />
            <span>Inquire on WhatsApp</span>
          </a>

          <a
            href={`tel:${BUSINESS_INFO.phoneClean}`}
            className="min-h-[44px] py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
          >
            <Phone size={14} />
            <span>Call Showroom</span>
          </a>

          <button
            type="button"
            onClick={() => setIsShareOpen(true)}
            className="min-h-[44px] py-2.5 px-4 rounded-xl bg-blue-50 hover:bg-blue-100 text-[#008CFF] border border-blue-200 font-bold text-xs flex items-center justify-center gap-2 transition-colors active:scale-95"
            title="Share this product"
          >
            <Share2 size={15} />
            <span>Share Product</span>
          </button>
        </div>

        {/* Nationwide Delivery & Warranty Notice */}
        <div className="p-4 rounded-xl bg-[#EAF4FF] border border-[#008CFF]/20 text-xs text-slate-700 space-y-1">
          <div className="flex items-center gap-2 text-[#002B5B] font-bold">
            <Truck size={14} className="text-[#008CFF]" />
            <span>Fast Nationwide Delivery &amp; Open-Box Verification</span>
          </div>
          <p className="text-slate-600 text-[11px] leading-relaxed">
            Direct doorstep courier delivery across all 64 districts in Bangladesh with open-box verification and dedicated warranty support from our Moulvibazar operations base.
          </p>
        </div>
      </div>

      {/* Sticky Mobile Purchase Bar (One-Handed Add to Cart & Buy Now) */}
      <div className="fixed bottom-[calc(3.85rem+env(safe-area-inset-bottom))] left-0 right-0 z-30 md:hidden bg-white/95 backdrop-blur-xl border-t border-slate-200 px-3 py-2 shadow-[0_-4px_16px_rgba(0,43,91,0.08)]">
        <div className="flex items-center gap-2 max-w-lg mx-auto">
          <div className="min-w-0 pr-1">
            <div className="text-[10px] font-semibold text-slate-500 leading-none">Price</div>
            <div className="text-sm font-black text-[#002B5B] leading-tight truncate">
              ৳{product.retailPrice.toLocaleString()}
            </div>
          </div>
          <button
            type="button"
            onClick={handleAddToCart}
            className="flex-1 min-h-[44px] px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 bg-[#EAF4FF] text-[#008CFF] border border-[#008CFF]/30 active:scale-95 transition"
          >
            {added ? <Check size={15} /> : <ShoppingBag size={15} />}
            <span>{added ? 'Added' : 'Add to Cart'}</span>
          </button>
          <button
            type="button"
            onClick={handleBuyNow}
            className="flex-1 min-h-[44px] px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 bg-[#008CFF] text-white shadow-xs active:scale-95 transition"
          >
            <Truck size={15} />
            <span>{isInStock ? 'Buy Now' : 'Order Now'}</span>
          </button>
        </div>
      </div>

      {/* Product Share Modal */}
      <ProductShareModal
        isOpen={isShareOpen}
        onClose={() => setIsShareOpen(false)}
        product={{
          id: product.id,
          name: product.name,
          sku: product.sku,
          retailPrice: product.retailPrice,
          imageUrl: product.imageUrl,
          category: product.category,
          description: product.description,
        }}
      />
    </div>
  );
};
