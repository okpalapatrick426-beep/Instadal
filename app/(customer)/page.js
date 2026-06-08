"use client";
import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useCart } from '../CartContext';

const DEFAULT_BANNERS = [
  { id: 'b1', title: 'FAST. FRESH. DELIVERED.', subtitle: 'Order from your favourite restaurants and supermarkets in Port Harcourt.', bg_class: 'bg-gradient-to-r from-orange-500 to-amber-600' },
  { id: 'b2', title: 'INSTANT SUPERMARKET DELIVERY', subtitle: 'Stock your kitchen directly from local vendors with zero delay.', bg_class: 'bg-gradient-to-r from-blue-600 to-indigo-700' },
];

const LOCATIONS = {
  'Rivers':   ['Port Harcourt', 'Choba', 'GRA Phase 2'],
  'Anambra':  ['Awka', 'Onitsha', 'Nnewi'],
  'Lagos':    ['Ikeja', 'Lekki', 'Yaba'],
};

const CATEGORIES = ['All', 'Restaurants', 'Supermarkets', 'Malls & Retail', 'Pharmacy'];

export default function Home() {
  const router = useRouter();
  const { cart, addToCart } = useCart();

  const [vendors, setVendors] = useState([]);
  const [banners, setBanners] = useState(DEFAULT_BANNERS);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedState, setSelectedState] = useState('Rivers');
  const [selectedCity, setSelectedCity] = useState('Port Harcourt');
  const [locationModal, setLocationModal] = useState(false);
  const [currentSlide, setCurrentSlide] = useState(0);
  const [glowing, setGlowing] = useState({});
  const [showSplash, setShowSplash] = useState(false);
  const [fadeSplash, setFadeSplash] = useState(false);
  const [cityReady, setCityReady] = useState(false);

  // Load saved location on mount
  useEffect(() => {
    const savedCity = localStorage.getItem('instadal_city');
    const savedState = localStorage.getItem('instadal_state');
    if (savedCity) setSelectedCity(savedCity);
    if (savedState) setSelectedState(savedState);
    setCityReady(true);
  }, []);

  // Splash screen — only on very first visit, never on back navigation
  useEffect(() => {
    const shown = sessionStorage.getItem('instadal_splash_shown');
    if (!shown) {
      sessionStorage.setItem('instadal_splash_shown', '1');
      setShowSplash(true);
      setTimeout(() => setFadeSplash(true), 2600);
      setTimeout(() => setShowSplash(false), 3200);
    }
  }, []);

  // Banner auto-scroll
  useEffect(() => {
    const t = setInterval(() => setCurrentSlide(p => (p + 1) % banners.length), 5000);
    return () => clearInterval(t);
  }, [banners.length]);

  // Secret dev shortcuts
  useEffect(() => {
    const h = (e) => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'a') { e.preventDefault(); router.push('/admin/login'); }
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'm') { e.preventDefault(); router.push('/merchant/login'); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [router]);

  // Fetch live data — only after city is loaded from localStorage
  useEffect(() => {
    if (!cityReady) return;
    setLoading(true);
    fetch('/api/storefront?city=' + encodeURIComponent(selectedCity))
      .then(r => r.json())
      .then(d => {
        setVendors(d.vendors || []);
        if (d.banners && d.banners.length > 0) setBanners(d.banners);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [selectedCity, cityReady]);

  const addItem = (item, vendorId) => {
    addToCart({ ...item, vendorId });
    setGlowing(p => ({ ...p, [item.id]: true }));
    setTimeout(() => setGlowing(p => ({ ...p, [item.id]: false })), 800);
  };

  // Filter vendors
  const filteredVendors = vendors.filter(v =>
    (selectedCategory === 'All' || v.category === selectedCategory) &&
    (!searchTerm || v.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      v.products.some(p => p.name.toLowerCase().includes(searchTerm.toLowerCase())))
  );

  // Deep search: find products across all vendors
  const searchProducts = searchTerm
    ? vendors.flatMap(v => v.products
        .filter(p => p.name.toLowerCase().includes(searchTerm.toLowerCase()) || (p.description || '').toLowerCase().includes(searchTerm.toLowerCase()))
        .map(p => ({ ...p, vendorId: v.id, vendorName: v.name }))
      )
    : [];

  const totalCartItems = cart.reduce((s, i) => s + (i.quantity || 1), 0);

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
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" className="w-3.5 h-3.5 text-orange-600">
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
            <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1 1 15 0Z" />
          </svg>
          <div className="text-left">
            <span className="text-[9px] text-gray-400 font-black block uppercase tracking-wider leading-none">Deliver to</span>
            <span className="text-xs font-black text-gray-900 flex items-center gap-0.5 leading-tight">
              {selectedCity}
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={3} stroke="currentColor" className="w-2.5 h-2.5 text-gray-400">
                <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
              </svg>
            </span>
          </div>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <button onClick={() => router.push('/orders')}
            className="w-8 h-8 rounded-full bg-gray-50 flex items-center justify-center text-gray-400 hover:text-orange-600 transition-colors">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-4 h-4">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/>
              <rect x="9" y="3" width="6" height="4" rx="2" strokeLinecap="round" strokeLinejoin="round"/>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6M9 16h4"/>
            </svg>
          </button>
          <button onClick={() => router.push('/checkout')}
            className={cart.length > 0 ? 'bg-orange-600 text-white px-3 py-2 rounded-full text-xs font-black flex items-center gap-1.5' : 'w-8 h-8 rounded-full bg-gray-50 flex items-center justify-center text-gray-400'}>
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" className="w-3.5 h-3.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 3h1.386c.51 0 .955.343 1.087.835l.383 1.437M7.5 14.25a3 3 0 0 0-3 3h15.75m-12.75-3h11.218c1.121-2.3 2.1-4.684 2.924-7.138a60.114 60.114 0 0 0-16.536-1.84M7.5 14.25 5.106 5.272M6 20.25a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Zm12.75 0a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Z" />
            </svg>
            {cart.length > 0 && totalCartItems}
          </button>
        </div>
      </header>

      <main className="max-w-[600px] mx-auto px-4 py-4 space-y-6">

        {/* Banner carousel */}
        <div className="relative w-full h-36 rounded-3xl overflow-hidden">
          {banners.map((b, i) => (
            <div key={b.id} className={'absolute inset-0 flex flex-col justify-center text-white transition-opacity duration-700 overflow-hidden ' + (i === currentSlide ? 'opacity-100 z-10' : 'opacity-0 z-0')}>
              {b.image_url
                ? <>
                    <img src={b.image_url} alt={b.title} className="absolute inset-0 w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/20 to-transparent" />
                    <div className="relative z-10 p-5 flex flex-col justify-end h-full">
                      <span className="text-[9px] font-black tracking-widest bg-white/20 px-2 py-0.5 rounded w-fit mb-1.5">CAMPAIGN</span>
                      <h3 className="text-base font-black tracking-tight leading-tight mb-0.5">{b.title}</h3>
                      <p className="text-[11px] font-medium opacity-90 max-w-[85%] leading-tight">{b.subtitle}</p>
                    </div>
                  </>
                : <div className={'absolute inset-0 p-5 flex flex-col justify-center ' + b.bg_class}>
                    <span className="text-[9px] font-black tracking-widest bg-white/20 px-2 py-0.5 rounded w-fit mb-1.5">CAMPAIGN</span>
                    <h3 className="text-base font-black tracking-tight leading-tight mb-0.5">{b.title}</h3>
                    <p className="text-[11px] font-medium opacity-90 max-w-[85%] leading-tight">{b.subtitle}</p>
                  </div>}
            </div>
          ))}
          <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-20 flex gap-1">
            {banners.map((_, i) => (
              <button key={i} onClick={() => setCurrentSlide(i)} className={'h-1 rounded-full transition-all ' + (i === currentSlide ? 'w-3 bg-white' : 'w-1 bg-white/50')} />
            ))}
          </div>
        </div>

        {/* Search */}
        <div className="relative">
          <input
            type="text"
            className="w-full bg-gray-50 border-0 rounded-2xl px-5 py-4 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-orange-500/20 text-gray-900 placeholder-gray-400"
            placeholder="Search restaurants, items, groceries..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
          />
          {searchTerm && (
            <button onClick={() => setSearchTerm('')} className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400">&times; Clear</button>
          )}
        </div>

        {/* Category filter */}
        {!searchTerm && (
          <div className="space-y-2">
            <h3 className="font-black text-xs uppercase tracking-wider text-gray-400">Browse Outlets</h3>
            <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
              {CATEGORIES.map(cat => (
                <button key={cat} onClick={() => setSelectedCategory(cat)}
                  className={'text-xs font-black px-4 py-2.5 rounded-xl whitespace-nowrap transition-all ' + (selectedCategory === cat ? 'bg-orange-600 text-white' : 'bg-gray-50 text-gray-600')}>
                  {cat}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Search results */}
        {searchTerm ? (
          <div className="space-y-6">
            {/* Matching stores */}
            <div>
              <h3 className="text-xs font-black uppercase tracking-wider text-gray-400 mb-3">Matching Outlets ({filteredVendors.length})</h3>
              {filteredVendors.length > 0 ? (
                <div className="grid grid-cols-1 gap-3">
                  {filteredVendors.map(v => (
                    <div key={v.id} onClick={() => router.push('/store/' + v.id)} className="flex items-center gap-3 bg-white border border-gray-100 p-3 rounded-2xl cursor-pointer hover:border-orange-200 transition-colors">
                      <div className="w-12 h-12 rounded-xl bg-gray-100 overflow-hidden shrink-0 flex items-center justify-center text-gray-400">
                        {v.logo_url
                          ? <img src={v.logo_url} alt={v.name} className="w-full h-full object-cover" />
                          : <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>}
                      </div>
                      <div>
                        <h4 className="font-black text-sm text-gray-950">{v.name}</h4>
                        <p className="text-[10px] text-gray-400 font-bold">{v.category} · {v.prep_time_minutes || 30}-{(v.prep_time_minutes || 30) + 15} min</p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : <p className="text-xs font-bold text-gray-400 bg-gray-50 p-4 rounded-xl">No outlets match your search.</p>}
            </div>

            {/* Matching products */}
            <div>
              <h3 className="text-xs font-black uppercase tracking-wider text-gray-400 mb-3">Items Found ({searchProducts.length})</h3>
              {searchProducts.length > 0 ? (
                <div className="grid grid-cols-2 gap-3">
                  {searchProducts.map(item => {
                    const isGlowing = glowing[item.id];
                    return (
                      <div key={item.id} className={'border rounded-2xl overflow-hidden flex flex-col transition-all ' + (isGlowing ? 'border-green-500 bg-green-50/20' : 'border-gray-100 bg-white')}>
                        <div className="h-24 w-full bg-gray-50 relative overflow-hidden">
                          {item.image_urls && item.image_urls[0]
                            ? <img src={item.image_urls[0]} alt={item.name} className="w-full h-full object-cover" />
                            : <div className="w-full h-full flex items-center justify-center text-gray-300"><svg width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg></div>}
                          <span className="absolute bottom-1.5 left-1.5 text-[8px] font-black bg-white/90 text-gray-900 px-2 py-0.5 rounded-md max-w-[85%] truncate">{item.vendorName}</span>
                        </div>
                        <div className="p-3 flex flex-col flex-1 space-y-2">
                          <div>
                            <h4 className="font-black text-xs text-gray-950 line-clamp-1">{item.name}</h4>
                            <p className="text-[9px] text-gray-400 line-clamp-1">{item.description}</p>
                          </div>
                          <div className="flex justify-between items-center mt-auto">
                            <span className="text-xs font-black text-orange-600">₦{(item.customer_price || 0).toLocaleString()}</span>
                            <button
                              onClick={() => addItem({ id: item.id, name: item.name, price: item.customer_price }, item.vendorId)}
                              className={'w-6 h-6 rounded-full text-xs font-black flex items-center justify-center transition-all ' + (isGlowing ? 'bg-green-600 text-white' : 'bg-orange-50 text-orange-600')}>
                              {isGlowing ? '✓' : '+'}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : <p className="text-xs font-bold text-gray-400 bg-gray-50 p-4 rounded-xl">No items match your search.</p>}
            </div>
          </div>
        ) : (
          /* Main store feed */
          <div className="space-y-4">
            <h3 className="text-sm font-black text-gray-950 tracking-tight">
              {loading ? 'Finding stores near you...' : 'Active Stores in ' + selectedCity}
            </h3>

            {loading ? (
              <div className="grid grid-cols-1 gap-5">
                {[1, 2, 3].map(i => (
                  <div key={i} className="bg-gray-50 rounded-3xl h-48 animate-pulse" />
                ))}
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
                      <div className="absolute top-3 right-3 flex gap-1.5">
                        <span className="text-[9px] font-black bg-white/90 text-gray-900 px-2.5 py-1 rounded-full">
                          {v.products.length} items
                        </span>
                      </div>
                    </div>
                    <div className="p-4 flex justify-between items-center">
                      <div>
                        <h4 className="font-black text-gray-950 text-sm tracking-tight">{v.name}</h4>
                        <p className="text-xs text-gray-400 font-bold">{v.category} · {v.prep_time_minutes || 30}-{(v.prep_time_minutes || 30) + 15} min</p>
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

      {/* Location modal */}
      {locationModal && (
        <div className="fixed inset-0 bg-gray-950/60 z-50 flex items-end sm:items-center justify-center backdrop-blur-xs">
          <div className="bg-white rounded-t-3xl sm:rounded-2xl max-w-md w-full p-6 shadow-xl max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-6">
              <h3 className="font-black text-base text-gray-900">Select Delivery Zone</h3>
              <button onClick={() => setLocationModal(false)} className="text-2xl text-gray-400">&times;</button>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1 bg-gray-50 p-2 rounded-xl">
                {Object.keys(LOCATIONS).map(state => (
                  <button key={state} onClick={() => { setSelectedState(state); setSelectedCity(LOCATIONS[state][0]); }}
                    className={'w-full text-left text-xs font-black p-2.5 rounded-xl ' + (selectedState === state ? 'bg-white text-orange-600 shadow-sm' : 'text-gray-500')}>
                    {state}
                  </button>
                ))}
              </div>
              <div className="space-y-1 p-1">
                {LOCATIONS[selectedState].map(city => (
                  <button key={city} onClick={() => { setSelectedCity(city); localStorage.setItem('instadal_city', city); localStorage.setItem('instadal_state', selectedState); setLocationModal(false); }}
                    className={'w-full text-left text-xs font-bold p-2.5 rounded-xl ' + (selectedCity === city ? 'bg-orange-600 text-white' : 'text-gray-700 hover:bg-gray-50')}>
                    {city}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}