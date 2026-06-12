"use client";
import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useCart } from '../CartContext';

const DEFAULT_BANNERS = [
  { id: 'b1', title: 'FAST. FRESH. DELIVERED.', subtitle: 'Order from your favourite restaurants and supermarkets near you.', bg_class: 'bg-gradient-to-r from-orange-500 to-amber-600' },
  { id: 'b2', title: 'INSTANT DELIVERY', subtitle: 'Stock your kitchen directly from local vendors with zero delay.', bg_class: 'bg-gradient-to-r from-blue-600 to-indigo-700' },
];

// Fix 27: cities are now loaded from the API (admin settings), not hardcoded.
// This fallback is only used if the API is unreachable.
const FALLBACK_CITIES = ['Port Harcourt', 'Choba', 'GRA Phase 2'];

export default function Home() {
  const router = useRouter();
  const { cart, addToCart } = useCart();

  const [vendors, setVendors]               = useState([]);
  const [banners, setBanners]               = useState(DEFAULT_BANNERS);
  const [loading, setLoading]               = useState(true);
  const [searchTerm, setSearchTerm]         = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedCity, setSelectedCity]     = useState('Port Harcourt');
  const [locationModal, setLocationModal]   = useState(false);
  const [currentSlide, setCurrentSlide]     = useState(0);
  const [glowing, setGlowing]               = useState({});
  const [showSplash, setShowSplash]         = useState(true);
  const [fadeSplash, setFadeSplash]         = useState(false);
  const [cityReady, setCityReady]           = useState(false);

  // Fix 27/28: dynamic from API
  const [cities, setAPIcities]         = useState(FALLBACK_CITIES);
  const [categories, setAPIcategories] = useState(['All']);

  // Load saved city on mount
  useEffect(() => {
    const saved = localStorage.getItem('instadal_city');
    if (saved) setSelectedCity(saved);
    setCityReady(true);
  }, []);

  // Splash — show on very first visit per session; hide immediately if already shown
  useEffect(() => {
    const shown = sessionStorage.getItem('instadal_splash_shown');
    if (!shown) {
      sessionStorage.setItem('instadal_splash_shown', '1');
      setTimeout(() => setFadeSplash(true), 2600);
      setTimeout(() => setShowSplash(false), 3200);
    } else {
      setShowSplash(false);
    }
  }, []);

  // Banner auto-scroll
  useEffect(() => {
    const t = setInterval(() => setCurrentSlide(p => (p + 1) % banners.length), 5000);
    return () => clearInterval(t);
  }, [banners.length]);

  // Dev shortcuts
  useEffect(() => {
    const h = (e) => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'a') { e.preventDefault(); router.push('/admin/login'); }
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'm') { e.preventDefault(); router.push('/merchant/login'); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [router]);

  // Fetch storefront — waits for city to load from localStorage first
  useEffect(() => {
    if (!cityReady) return;
    setLoading(true);
    fetch('/api/storefront?city=' + encodeURIComponent(selectedCity))
      .then(r => r.json())
      .then(d => {
        setVendors(d.vendors || []);
        if (d.banners && d.banners.length > 0) setBanners(d.banners);
        // Fix 27/28: use categories and cities from admin settings
        if (d.categories && d.categories.length > 0) setAPIcategories(['All', ...d.categories]);
        if (d.cities && d.cities.length > 0) setAPIcities(d.cities);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [selectedCity, cityReady]);

  // Fix 29: pass vendorLat and vendorLng into cart items so checkout can compute real distance fee
  const addItem = (item, vendor) => {
    addToCart({
      ...item,
      vendorId:  vendor.id,
      vendorLat: vendor.latitude  || null,
      vendorLng: vendor.longitude || null,
    });
    setGlowing(p => ({ ...p, [item.id]: true }));
    setTimeout(() => setGlowing(p => ({ ...p, [item.id]: false })), 800);
  };

  // Filter vendors by category and search
  const filteredVendors = vendors.filter(v =>
    (selectedCategory === 'All' || v.category === selectedCategory) &&
    (!searchTerm || v.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      v.products.some(p => p.name.toLowerCase().includes(searchTerm.toLowerCase())))
  );

  // Deep search across all products
  const searchProducts = searchTerm
    ? vendors.flatMap(v =>
        v.products
          .filter(p => p.name.toLowerCase().includes(searchTerm.toLowerCase()) || (p.description || '').toLowerCase().includes(searchTerm.toLowerCase()))
          .map(p => ({ ...p, vendorId: v.id, vendorName: v.name, vendorLat: v.latitude, vendorLng: v.longitude }))
      )
    : [];

  const totalCartItems = cart.length;

  return (
    <div className="min-h-screen bg-white text-gray-900 font-sans relative">

      {/* Splash */}
      {showSplash && (
        <div className={'fixed inset-0 z-[100] flex flex-col items-center justify-center transition-opacity duration-600 ' + (fadeSplash ? 'opacity-0' : 'opacity-100')}
          style={{ background: 'linear-gradient(160deg,#c2410c 0%,#ea580c 40%,#f97316 100%)' }}>
          <div className="absolute top-0 right-0 w-64 h-64 rounded-full opacity-10" style={{ background: 'radial-gradient(circle,#fff 0%,transparent 70%)', transform: 'translate(30%,-30%)' }} />
          <div className="absolute bottom-0 left-0 w-80 h-80 rounded-full opacity-10" style={{ background: 'radial-gradient(circle,#fff 0%,transparent 70%)', transform: 'translate(-30%,30%)' }} />
          <div className="flex flex-col items-center gap-10 relative z-10">
            <div className="bg-white rounded-3xl px-10 py-6 shadow-2xl">
              <img src="/logo.jpeg" alt="Instadal" className="w-56 h-auto object-contain" />
            </div>
            <div className="flex flex-col items-center gap-4">
              <p className="text-white font-black text-sm tracking-widest uppercase opacity-90">Fast. Fresh. Delivered.</p>
              <div className="flex gap-2">
                {[0,180,360].map(d => <div key={d} className="w-2 h-2 rounded-full bg-white animate-bounce" style={{ animationDelay: d + 'ms' }} />)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <header className="bg-white sticky top-0 z-40 px-4 py-3 flex items-center justify-between max-w-[600px] mx-auto border-b border-gray-100">
        <div className="cursor-pointer shrink-0" onClick={() => { setSearchTerm(''); setSelectedCategory('All'); }}>
          <img src="/logo.jpeg" alt="Instadal" className="h-12 w-auto object-contain" />
        </div>

        <button onClick={() => setLocationModal(true)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl hover:bg-gray-50 transition-colors">
          <svg fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" className="w-3.5 h-3.5 text-orange-600">
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
            <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1 1 15 0Z" />
          </svg>
          <div className="text-left">
            <span className="text-[9px] text-gray-400 font-black block uppercase tracking-wider leading-none">Deliver to</span>
            <span className="text-xs font-black text-gray-900 flex items-center gap-0.5 leading-tight">
              {selectedCity}
              <svg fill="none" viewBox="0 0 24 24" strokeWidth={3} stroke="currentColor" className="w-2.5 h-2.5 text-gray-400">
                <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
              </svg>
            </span>
          </div>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <button onClick={() => router.push('/orders')} className="w-8 h-8 rounded-full bg-gray-50 flex items-center justify-center text-gray-400 hover:text-orange-600 transition-colors">
            <svg fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-4 h-4">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/>
              <rect x="9" y="3" width="6" height="4" rx="2" strokeLinecap="round" strokeLinejoin="round"/>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6M9 16h4"/>
            </svg>
          </button>
          <button onClick={() => router.push('/checkout')}
            className={totalCartItems > 0 ? 'bg-orange-600 text-white px-3 py-2 rounded-full text-xs font-black flex items-center gap-1.5' : 'w-8 h-8 rounded-full bg-gray-50 flex items-center justify-center text-gray-400'}>
            <svg fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" className="w-3.5 h-3.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 3h1.386c.51 0 .955.343 1.087.835l.383 1.437M7.5 14.25a3 3 0 0 0-3 3h15.75m-12.75-3h11.218c1.121-2.3 2.1-4.684 2.924-7.138a60.114 60.114 0 0 0-16.536-1.84M7.5 14.25 5.106 5.272M6 20.25a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Zm12.75 0a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Z" />
            </svg>
            {totalCartItems > 0 && totalCartItems}
          </button>
        </div>
      </header>

      <main className="max-w-[600px] mx-auto px-4 py-4 space-y-6">

        {/* Banner carousel */}
        <div className="relative w-full h-36 rounded-3xl overflow-hidden">
          {banners.map((b, i) => (
            <div key={b.id} className={'absolute inset-0 flex flex-col justify-center text-white transition-opacity duration-700 overflow-hidden ' + (i === currentSlide ? 'opacity-100 z-10' : 'opacity-0 z-0')}>
              {b.image_url
                ? <img src={b.image_url} alt={b.title} className="absolute inset-0 w-full h-full object-cover" />
                : <div className={'absolute inset-0 ' + (b.bg_class || 'bg-gradient-to-r from-orange-500 to-amber-600')} />
              }
              <div className="relative z-10 px-6">
                <p className="font-black text-lg leading-tight drop-shadow-sm">{b.title}</p>
                <p className="text-xs mt-1 opacity-90 leading-snug">{b.subtitle}</p>
              </div>
            </div>
          ))}
          <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 flex gap-1.5 z-20">
            {banners.map((_, i) => (
              <button key={i} onClick={() => setCurrentSlide(i)} className={'w-1.5 h-1.5 rounded-full transition-all ' + (i === currentSlide ? 'bg-white w-3' : 'bg-white/40')} />
            ))}
          </div>
        </div>

        {/* Search */}
        <div className="relative">
          <svg className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
          </svg>
          <input type="text" placeholder="Search stores or dishes..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)}
            className="w-full bg-gray-50 border border-gray-100 rounded-2xl py-3 pl-10 pr-4 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:border-orange-300 focus:bg-white transition-colors" />
          {searchTerm && (
            <button onClick={() => setSearchTerm('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 font-black text-lg leading-none">×</button>
          )}
        </div>

        {/* Fix 28: categories from API — no more hardcoded list */}
        {!searchTerm && (
          <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
            {categories.map(cat => (
              <button key={cat} onClick={() => setSelectedCategory(cat)}
                className={'text-xs font-black px-4 py-2 rounded-full whitespace-nowrap transition-colors ' +
                  (selectedCategory === cat ? 'bg-orange-600 text-white' : 'bg-gray-50 text-gray-600 hover:bg-gray-100')}>
                {cat}
              </button>
            ))}
          </div>
        )}

        {/* Deep search results */}
        {searchTerm && searchProducts.length > 0 ? (
          <div>
            <h3 className="text-sm font-black text-gray-950 mb-3">Products matching "{searchTerm}"</h3>
            <div className="grid grid-cols-2 gap-3">
              {searchProducts.map(item => {
                const isGlowing = glowing[item.id];
                return (
                  <div key={item.id + item.vendorId} className="bg-white border border-gray-100 rounded-2xl p-3 flex flex-col gap-2">
                    {(item.image_urls && item.image_urls[0]) && (
                      <div className="w-full h-24 rounded-xl overflow-hidden bg-gray-50">
                        <img src={item.image_urls[0]} alt={item.name} className="w-full h-full object-cover" loading="lazy" />
                      </div>
                    )}
                    <div className="flex-1">
                      <p className="text-xs font-black text-gray-900 leading-tight">{item.name}</p>
                      <p className="text-[9px] text-orange-500 font-bold mt-0.5">{item.vendorName}</p>
                      {item.description && <p className="text-[9px] text-gray-400 line-clamp-1 mt-0.5">{item.description}</p>}
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-xs font-black text-orange-600">₦{(item.customer_price || 0).toLocaleString()}</span>
                      <button
                        onClick={() => addItem({ id: item.id, name: item.name, price: item.customer_price }, { id: item.vendorId, latitude: item.vendorLat, longitude: item.vendorLng })}
                        className={'w-6 h-6 rounded-full text-xs font-black flex items-center justify-center transition-all ' + (isGlowing ? 'bg-green-600 text-white' : 'bg-orange-50 text-orange-600')}>
                        {isGlowing ? '✓' : '+'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : searchTerm && searchProducts.length === 0 ? (
          <p className="text-xs font-bold text-gray-400 bg-gray-50 p-4 rounded-xl text-center">No products match "{searchTerm}"</p>
        ) : (
          // Main vendor feed
          <div className="space-y-4">
            <h3 className="text-sm font-black text-gray-950 tracking-tight">
              {loading ? 'Finding stores near you...' : 'Active Stores in ' + selectedCity}
            </h3>

            {loading ? (
              <div className="grid grid-cols-1 gap-5">
                {[1, 2, 3].map(i => <div key={i} className="bg-gray-50 rounded-3xl h-48 animate-pulse" />)}
              </div>
            ) : filteredVendors.length === 0 ? (
              <div className="text-center py-12">
                <p className="text-gray-400 text-xs font-bold">No active vendors in {selectedCity} yet.</p>
                <p className="text-gray-300 text-xs mt-1">Try switching your delivery zone.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-5">
                {filteredVendors.map(v => (
                  <div key={v.id} onClick={() => router.push('/store/' + v.id)}
                    className="bg-white border border-gray-100 rounded-3xl overflow-hidden cursor-pointer hover:border-orange-200 transition-colors group">
                    <div className="h-40 w-full overflow-hidden bg-gray-50 relative">
                      {v.logo_url
                        ? <img src={v.logo_url} alt={v.name} className="w-full h-full object-cover" loading="lazy" />
                        : <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-orange-50 to-amber-50">
                            <svg width="48" height="48" fill="none" stroke="#fdba74" strokeWidth="1" viewBox="0 0 24 24"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
                          </div>}
                      <div className="absolute top-3 right-3">
                        <span className="text-[9px] font-black bg-white/90 text-gray-900 px-2.5 py-1 rounded-full">
                          {v.products.length} items
                        </span>
                      </div>
                    </div>
                    <div className="p-4 flex justify-between items-center">
                      <div>
                        <h4 className="font-black text-gray-950 text-sm tracking-tight">{v.name}</h4>
                        <p className="text-xs text-gray-400 font-bold">{v.category} · {v.prep_time_minutes || 30}-{(v.prep_time_minutes || 30) + 15} min</p>
                        {/* Fix 23: show vendor description */}
                        {v.description && <p className="text-[10px] text-gray-400 mt-0.5 line-clamp-1">{v.description}</p>}
                      </div>
                      <div className="w-7 h-7 rounded-full bg-orange-50 text-orange-600 flex items-center justify-center text-xs font-black">&rarr;</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Fix 27: Location modal now uses cities from API */}
      {locationModal && (
        <div className="fixed inset-0 bg-gray-950/60 z-50 flex items-end sm:items-center justify-center backdrop-blur-sm">
          <div className="bg-white rounded-t-3xl sm:rounded-2xl max-w-md w-full p-6 shadow-xl max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-5">
              <h3 className="font-black text-base text-gray-900">Select Delivery City</h3>
              <button onClick={() => setLocationModal(false)} className="text-2xl text-gray-400 leading-none">&times;</button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {cities.map(city => (
                <button key={city}
                  onClick={() => {
                    setSelectedCity(city);
                    localStorage.setItem('instadal_city', city);
                    setLocationModal(false);
                  }}
                  className={'w-full text-left text-xs font-black p-3 rounded-xl transition-colors ' +
                    (selectedCity === city ? 'bg-orange-600 text-white' : 'bg-gray-50 text-gray-700 hover:bg-gray-100')}>
                  {city}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
