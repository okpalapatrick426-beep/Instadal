"use client";
import React, { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useCart } from '../../../CartContext';

export default function StoreMenu() {
  const params = useParams();
  const router = useRouter();
  const { cart, addToCart } = useCart();

  const [vendor, setVendor] = useState(null);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [glowing, setGlowing] = useState({});
  const [selectedCategory, setSelectedCategory] = useState('All');

  const id = params?.id;

  useEffect(() => {
    if (!id) return;
    fetch('/api/storefront/vendor?id=' + id)
      .then(r => r.json())
      .then(d => {
        setVendor(d.vendor || null);
        setProducts(d.products || []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [id]);

  const addItem = (product) => {
    addToCart({
      id: product.id,
      name: product.name,
      price: product.customer_price,
      vendorId: vendor?.id,
      quantity: 1,
    });
    setGlowing(p => ({ ...p, [product.id]: true }));
    setTimeout(() => setGlowing(p => ({ ...p, [product.id]: false })), 800);
  };

  const cartCount = cart.filter(i => i.vendorId === id).length;
  const categories = ['All', ...Array.from(new Set(products.map(p => p.category).filter(Boolean)))];
  const filtered = selectedCategory === 'All' ? products : products.filter(p => p.category === selectedCategory);

  if (loading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <p className="text-gray-400 text-sm font-bold">Loading store...</p>
      </div>
    );
  }

  if (!vendor) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center gap-4">
        <p className="text-gray-400 text-sm font-bold">Store not found.</p>
        <button onClick={() => router.push('/')} className="bg-orange-600 text-white text-xs font-black px-5 py-2.5 rounded-xl">Go Home</button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white font-sans">
      {/* Header */}
      <header className="bg-white sticky top-0 z-40 border-b border-gray-100 px-4 py-3 flex items-center justify-between max-w-[600px] mx-auto">
        <button onClick={() => router.back()} className="w-8 h-8 rounded-full bg-gray-50 flex items-center justify-center text-gray-600">
          <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
        </button>
        <span className="font-black text-sm text-gray-950 truncate max-w-[200px]">{vendor.name}</span>
        <button onClick={() => router.push('/checkout')} className={cart.length > 0 ? 'bg-orange-600 text-white px-3 py-2 rounded-full text-xs font-black flex items-center gap-1.5' : 'w-8 h-8 rounded-full bg-gray-50 flex items-center justify-center text-gray-400'}>
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" className="w-3.5 h-3.5">
            <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 3h1.386c.51 0 .955.343 1.087.835l.383 1.437M7.5 14.25a3 3 0 0 0-3 3h15.75m-12.75-3h11.218c1.121-2.3 2.1-4.684 2.924-7.138a60.114 60.114 0 0 0-16.536-1.84M7.5 14.25 5.106 5.272M6 20.25a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Zm12.75 0a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Z" />
          </svg>
          {cart.length > 0 && cart.length}
        </button>
      </header>

      <main className="max-w-[600px] mx-auto">
        {/* Store banner */}
        <div className="relative h-44 w-full bg-gradient-to-br from-orange-50 to-amber-50 overflow-hidden">
          {vendor.logo_url
            ? <img src={vendor.logo_url} alt={vendor.name} className="w-full h-full object-cover" />
            : <div className="w-full h-full flex items-center justify-center"><svg width="56" height="56" fill="none" stroke="#fdba74" strokeWidth="1" viewBox="0 0 24 24"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg></div>}
          <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent" />
          <div className="absolute bottom-4 left-4 text-white">
            <h1 className="font-black text-xl tracking-tight">{vendor.name}</h1>
            <p className="text-xs font-bold opacity-90">{vendor.category} · {vendor.prep_time_minutes || 30}–{(vendor.prep_time_minutes || 30) + 15} min · {vendor.city}</p>
          </div>
        </div>

        <div className="px-4 py-5 space-y-5">
          {/* About section */}
          {vendor.description && (
            <div className="bg-orange-50 border border-orange-100 rounded-2xl px-4 py-3">
              <p className="text-xs font-black text-orange-700 uppercase tracking-widest mb-1">About this Store</p>
              <p className="text-sm text-gray-700 leading-relaxed">{vendor.description}</p>
            </div>
          )}
          {/* Category tabs */}
          {categories.length > 1 && (
            <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
              {categories.map(cat => (
                <button key={cat} onClick={() => setSelectedCategory(cat)}
                  className={'text-xs font-black px-4 py-2 rounded-xl whitespace-nowrap transition-all ' + (selectedCategory === cat ? 'bg-orange-600 text-white' : 'bg-gray-50 text-gray-600')}>
                  {cat}
                </button>
              ))}
            </div>
          )}

          {/* Products — menu style when All, flat grid when filtered */}
          {filtered.length === 0 ? (
            <div className="text-center py-12">
              <p className="text-gray-400 text-sm font-bold">No products available.</p>
            </div>
          ) : selectedCategory === 'All' ? (
            // Menu-style: group by category with section headers
            <div className="space-y-6">
              {Array.from(new Set(products.map(p => p.category).filter(Boolean))).map(cat => {
                const catProducts = products.filter(p => p.category === cat && p.is_available);
                if (!catProducts.length) return null;
                return (
                  <div key={cat}>
                    <div className="flex items-center gap-3 mb-3">
                      <h3 className="font-black text-sm text-gray-900 uppercase tracking-wider">{cat}</h3>
                      <div className="flex-1 h-px bg-gray-100" />
                      <span className="text-[10px] font-bold text-gray-400">{catProducts.length} items</span>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      {catProducts.map(product => {
                        const isGlowing = glowing[product.id];
                        const inCart = cart.filter(i => i.id === product.id).length;
                        return (
                          <div key={product.id} className={'border rounded-2xl overflow-hidden flex flex-col transition-all ' + (isGlowing ? 'border-green-400 bg-green-50/20' : 'border-gray-100 bg-white')}>
                            <div className="h-28 w-full bg-gray-50 relative overflow-hidden">
                              {product.image_urls && product.image_urls[0]
                                ? <img src={product.image_urls[0]} alt={product.name} className="w-full h-full object-cover" loading="lazy" />
                                : <div className="w-full h-full flex items-center justify-center text-gray-200"><svg width="32" height="32" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg></div>}
                              {inCart > 0 && (
                                <div className="absolute top-2 right-2 bg-orange-600 text-white text-[10px] font-black w-5 h-5 rounded-full flex items-center justify-center">{inCart}</div>
                              )}
                            </div>
                            <div className="p-3 flex flex-col flex-1 space-y-2">
                              <div>
                                <h4 className="font-black text-xs text-gray-950 line-clamp-2 leading-tight">{product.name}</h4>
                                {product.description && <p className="text-[9px] text-gray-400 line-clamp-1 mt-0.5">{product.description}</p>}
                              </div>
                              <div className="flex justify-between items-center mt-auto">
                                <span className="text-xs font-black text-orange-600">₦{(product.customer_price || 0).toLocaleString()}</span>
                                <button
                                  onClick={() => addItem(product)}
                                  className={'w-7 h-7 rounded-full text-xs font-black flex items-center justify-center transition-all ' + (isGlowing ? 'bg-green-600 text-white scale-110' : 'bg-orange-50 text-orange-600 hover:bg-orange-600 hover:text-white')}>
                                  {isGlowing ? '✓' : '+'}
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            // Filtered view: regular grid
            <div className="grid grid-cols-2 gap-3">
              {filtered.map(product => {
                const isGlowing = glowing[product.id];
                const inCart = cart.filter(i => i.id === product.id).length;
                return (
                  <div key={product.id} className={'border rounded-2xl overflow-hidden flex flex-col transition-all ' + (isGlowing ? 'border-green-400 bg-green-50/20' : 'border-gray-100 bg-white')}>
                    <div className="h-28 w-full bg-gray-50 relative overflow-hidden">
                      {product.image_urls && product.image_urls[0]
                        ? <img src={product.image_urls[0]} alt={product.name} className="w-full h-full object-cover" loading="lazy" />
                        : <div className="w-full h-full flex items-center justify-center text-gray-200"><svg width="32" height="32" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg></div>}
                      {inCart > 0 && (
                        <div className="absolute top-2 right-2 bg-orange-600 text-white text-[10px] font-black w-5 h-5 rounded-full flex items-center justify-center">{inCart}</div>
                      )}
                    </div>
                    <div className="p-3 flex flex-col flex-1 space-y-2">
                      <div>
                        <h4 className="font-black text-xs text-gray-950 line-clamp-2 leading-tight">{product.name}</h4>
                        {product.description && <p className="text-[9px] text-gray-400 line-clamp-1 mt-0.5">{product.description}</p>}
                      </div>
                      <div className="flex justify-between items-center mt-auto">
                        <span className="text-xs font-black text-orange-600">₦{(product.customer_price || 0).toLocaleString()}</span>
                        <button
                          onClick={() => addItem(product)}
                          className={'w-7 h-7 rounded-full text-xs font-black flex items-center justify-center transition-all ' + (isGlowing ? 'bg-green-600 text-white scale-110' : 'bg-orange-50 text-orange-600 hover:bg-orange-600 hover:text-white')}>
                          {isGlowing ? '✓' : '+'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>

      {/* Sticky checkout bar */}
      {cart.length > 0 && (
        <div className="fixed bottom-0 left-0 right-0 px-4 pb-6 pt-3 bg-white/95 backdrop-blur-sm border-t border-gray-100 max-w-[600px] mx-auto">
          <button
            onClick={() => router.push('/checkout')}
            className="w-full bg-orange-600 hover:bg-orange-500 text-white font-black text-sm py-4 rounded-2xl flex items-center justify-between px-5 transition-colors">
            <span className="bg-orange-500 text-white text-xs font-black w-6 h-6 rounded-lg flex items-center justify-center">{cart.length}</span>
            <span>View Basket</span>
            <span>₦{cart.reduce((s, i) => s + (i.price || 0) * (i.quantity || 1), 0).toLocaleString()}</span>
          </button>
        </div>
      )}
    </div>
  );
}