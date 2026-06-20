"use client";
import { useState, useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { useCart } from '../../../CartContext';

export default function StorePage() {
  const router   = useRouter();
  const params   = useParams();
  const vendorId = params && params.id;
  const { cart, addToCart } = useCart();

  const [vendor, setVendor]   = useState(null);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [glowing, setGlowing] = useState({});
  const [selectedCat, setSelectedCat] = useState('All');

  useEffect(() => {
    if (!vendorId) return;
    fetch('/api/storefront/vendor?id=' + vendorId)
      .then(r => r.json())
      .then(d => {
        setVendor(d.vendor || null);
        setProducts(d.products || []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [vendorId]);

  // Fix 29: include vendor lat/lng in every cart item so checkout fee calc is accurate
  const addItem = (item) => {
    addToCart({
      id:        item.id,
      name:      item.name,
      price:     item.customer_price || item.price || 0,
      vendorId:  vendorId,
      vendorLat: (vendor && vendor.latitude)  || null,
      vendorLng: (vendor && vendor.longitude) || null,
    });
    setGlowing(p => ({ ...p, [item.id]: true }));
    setTimeout(() => setGlowing(p => ({ ...p, [item.id]: false })), 800);
  };

  const productCategories = ['All', ...new Set(products.map(p => p.category).filter(Boolean))];
  const filtered = selectedCat === 'All' ? products : products.filter(p => p.category === selectedCat);
  const cartCount = cart.filter(i => i.vendorId === vendorId).length;
  const totalCartItems = cart.length;

  if (loading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-orange-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!vendor) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-gray-500 font-bold">Store not found or currently inactive.</p>
        <button onClick={() => router.push('/')} className="bg-orange-600 text-white font-black text-sm px-5 py-2.5 rounded-xl">Go Home</button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 pb-24">
      {/* Header */}
      <header className="bg-white sticky top-0 z-40 border-b border-gray-100">
        <div className="max-w-[600px] mx-auto px-4 py-3 flex items-center justify-between">
          <button onClick={() => router.back()} className="text-gray-400 font-black text-xs bg-gray-50 px-3 py-1.5 rounded-xl hover:text-gray-900 transition-colors">← Back</button>
          <span className="font-black text-sm text-gray-900 truncate mx-3">{vendor.name}</span>
          <button onClick={() => router.push('/checkout')}
            className={totalCartItems > 0 ? 'bg-orange-600 text-white px-3 py-1.5 rounded-full text-xs font-black flex items-center gap-1' : 'w-8 h-8 rounded-full bg-gray-50 flex items-center justify-center text-gray-400'}>
            <svg fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" className="w-3.5 h-3.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 3h1.386c.51 0 .955.343 1.087.835l.383 1.437M7.5 14.25a3 3 0 0 0-3 3h15.75m-12.75-3h11.218c1.121-2.3 2.1-4.684 2.924-7.138a60.114 60.114 0 0 0-16.536-1.84M7.5 14.25 5.106 5.272M6 20.25a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Zm12.75 0a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Z" />
            </svg>
            {totalCartItems > 0 && totalCartItems}
          </button>
        </div>
      </header>

      {/* Vendor hero */}
      <div className="max-w-[600px] mx-auto">
        <div className="h-44 w-full bg-gray-100 overflow-hidden">
          {vendor.logo_url
            ? <img src={vendor.logo_url} alt={vendor.name} className="w-full h-full object-cover" />
            : <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-orange-50 to-amber-50">
                <svg width="56" height="56" fill="none" stroke="#fdba74" strokeWidth="1" viewBox="0 0 24 24"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
              </div>}
        </div>

        <div className="px-4 py-4 bg-white border-b border-gray-100">
          <h1 className="font-black text-xl text-gray-950">{vendor.name}</h1>
          <p className="text-xs text-gray-500 font-bold mt-0.5">{vendor.category} · {vendor.city}</p>
          <p className="text-xs text-gray-400 mt-0.5">⏱ {vendor.prep_time_minutes || 30}–{(vendor.prep_time_minutes || 30) + 15} min prep</p>
          {/* Fix 23: show description */}
          {vendor.description && <p className="text-xs text-gray-500 mt-2 leading-relaxed">{vendor.description}</p>}
        </div>

        {/* Category tabs */}
        {productCategories.length > 2 && (
          <div className="flex gap-2 overflow-x-auto px-4 py-3 bg-white border-b border-gray-100 scrollbar-none">
            {productCategories.map(cat => (
              <button key={cat} onClick={() => setSelectedCat(cat)}
                className={'text-xs font-black px-4 py-1.5 rounded-full whitespace-nowrap transition-colors ' +
                  (selectedCat === cat ? 'bg-orange-600 text-white' : 'bg-gray-50 text-gray-600 hover:bg-gray-100')}>
                {cat}
              </button>
            ))}
          </div>
        )}

        {/* Products */}
        <div className="px-4 py-4">
          {filtered.length === 0 ? (
            <p className="text-center text-gray-400 text-sm py-12">No items in this category.</p>
          ) : (
            <div className="space-y-3">
              {filtered.map(item => {
                const isGlowing = glowing[item.id];
                const price = item.customer_price || item.price || 0;
                // How many of this item are already sitting in the cart —
                // needed so the "+" button can stop exactly at what's left,
                // not just at what was true when the page first loaded.
                const inCart = cart.filter(i => i.id === item.id).length;
                const remaining = item.track_stock ? Math.max(0, (item.stock_quantity || 0) - inCart) : null;
                const isCapped = item.track_stock && remaining <= 0;
                return (
                  <div key={item.id} className="bg-white border border-gray-100 rounded-2xl p-4 flex items-center gap-3">
                    {item.image_urls && item.image_urls[0] && (
                      <div className="w-20 h-20 rounded-xl overflow-hidden bg-gray-50 shrink-0">
                        <img src={item.image_urls[0]} alt={item.name} className="w-full h-full object-cover" loading="lazy" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="font-black text-sm text-gray-900 leading-tight">{item.name}</p>
                      {item.description && <p className="text-[10px] text-gray-400 mt-0.5 line-clamp-2">{item.description}</p>}
                      <p className="text-sm font-black text-orange-600 mt-1.5">₦{price.toLocaleString()}</p>
                      {item.track_stock && item.stock_quantity <= 5 && (
                        <p className="text-[10px] font-black text-amber-600 mt-1">
                          {isCapped ? 'Sold out' : 'Only ' + remaining + ' left'}
                        </p>
                      )}
                    </div>
                    <button
                      onClick={() => !isCapped && addItem(item)}
                      disabled={isCapped}
                      className={'w-9 h-9 rounded-full font-black text-lg flex items-center justify-center transition-all shrink-0 ' +
                        (isCapped ? 'bg-gray-100 text-gray-300 cursor-not-allowed' :
                         isGlowing ? 'bg-green-600 text-white scale-95' : 'bg-orange-50 text-orange-600 hover:bg-orange-100')}>
                      {isCapped ? '✕' : isGlowing ? '✓' : '+'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Floating cart bar */}
      {cartCount > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 max-w-[560px] w-[calc(100%-32px)]">
          <button onClick={() => router.push('/checkout')}
            className="w-full bg-orange-600 hover:bg-orange-500 text-white font-black py-4 rounded-2xl shadow-2xl flex items-center justify-between px-6 transition-colors">
            <span className="bg-orange-500 text-white text-xs font-black w-6 h-6 rounded-full flex items-center justify-center">{cartCount}</span>
            <span className="text-sm">View Cart & Checkout</span>
            <span className="text-sm">₦{cart.filter(i => i.vendorId === vendorId).reduce((s, i) => s + (i.price || 0), 0).toLocaleString()}</span>
          </button>
        </div>
      )}
    </div>
  );
}
