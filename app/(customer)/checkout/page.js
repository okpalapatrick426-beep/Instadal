"use client";
import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useCart } from '../../CartContext';

// ── Fix 2: Nickname generator ─────────────────────────────────────────────────
const ADJECTIVES = ['swift','brave','bright','calm','bold','sharp','quick','clean','cool','strong','fresh','smart','wild','pure','keen'];
const NOUNS      = ['mango','lion','river','hawk','cedar','storm','ridge','ember','pearl','coral','birch','flash','grove','tide','crane'];

function generateNickname() {
  const adj  = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
  const noun = NOUNS[Math.floor(Math.random() * NOUNS.length)];
  const num  = Math.floor(10 + Math.random() * 90); // 2-digit number
  return `${adj}-${noun}-${num}`;
}

// ── Fix 6: Haversine distance (no API cost, pure math) ────────────────────────
function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371; // Earth radius in km
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function calcDeliveryFee(distanceKm, baseFeeMono, baseKm, perKm) {
  const base    = Number(baseFeeMono) || 700;
  const bKm     = Number(baseKm) || 3;
  const pKm     = Number(perKm) || 100;
  if (distanceKm <= bKm) return base;
  return base + Math.ceil(distanceKm - bKm) * pKm;
}

// Default vendor coords (Port Harcourt centre) — used if vendor has no lat/lng yet
const AWKA_LAT = 6.2104;
const AWKA_LNG = 7.0699;

export default function CheckoutPage() {
  const router   = useRouter();
  const { cart, updateCart } = useCart();

  const [isLoading, setIsLoading]       = useState(false);
  const [city, setCity]                 = useState('Port Harcourt');
  const [form, setForm]                 = useState({ name: '', email: '', phone: '', address: '' });
  const [formErrors, setFormErrors]     = useState({});

  // Fix 2: nickname
  const [nickname, setNickname] = useState('');

  // Fix 6: GPS + delivery fee state
  const [customerCoords, setCustomerCoords] = useState(null);    // { lat, lng }
  const [gpsStatus, setGpsStatus]           = useState('idle');  // idle | requesting | got | failed
  const [gpsAddress, setGpsAddress]         = useState(null);   // reverse-geocoded address string
  const [addressMode, setAddressMode]       = useState('manual'); // 'gps' | 'manual'
  const [deliveryFee, setDeliveryFee]       = useState(700);
  const [distanceKm, setDistanceKm]         = useState(null);
  const [feeSettings, setFeeSettings]       = useState({ base: '700', baseKm: '3', perKm: '100' });

  // Load saved data on mount
  useEffect(() => {
    const savedCity    = localStorage.getItem('instadal_city');
    if (savedCity) setCity(savedCity);

    const savedDetails = localStorage.getItem('instadal_customer_details');
    if (savedDetails) {
      try { setForm(JSON.parse(savedDetails)); } catch {}
    }

    // Fix 2: load or generate nickname
    let saved = localStorage.getItem('instadal_nickname');
    if (!saved) {
      saved = generateNickname();
      localStorage.setItem('instadal_nickname', saved);
    }
    setNickname(saved);

    // Load fee settings from admin
    fetch('/api/admin/settings')
      .then(r => r.json())
      .then(d => {
        const s = d.settings || {};
        setFeeSettings({
          base:   s.delivery_fee_base   || s.delivery_fee || '700',
          baseKm: s.delivery_fee_base_km || '3',
          perKm:  s.delivery_fee_per_km  || '100',
        });
        setDeliveryFee(Number(s.delivery_fee_base || s.delivery_fee || 700));
      })
      .catch(() => {});
  }, []);

  // Fix 6: request GPS as soon as component mounts
  useEffect(() => {
    if (!navigator.geolocation) { setGpsStatus('failed'); return; }
    setGpsStatus('requesting');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        setCustomerCoords({ lat: latitude, lng: longitude });
        setGpsStatus('got');
        // Reverse geocode using OpenStreetMap Nominatim (free, no API key)
        fetch(`https://nominatim.openstreetmap.org/reverse?lat=${latitude}&lon=${longitude}&format=json`)
          .then(r => r.json())
          .then(d => {
            const a = d.address || {};
            // Build a human-readable Nigerian address
            const parts = [
              a.road || a.pedestrian || a.footway || '',
              a.suburb || a.neighbourhood || a.village || '',
              a.city || a.town || a.county || '',
              a.state || '',
            ].filter(Boolean);
            const readable = parts.join(', ');
            if (readable) {
              setGpsAddress(readable);
              setAddressMode('gps');
              setForm(f => ({ ...f, address: readable }));
            }
          })
          .catch(() => {}); // silently fail — user can still type manually
      },
      () => setGpsStatus('failed'),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  }, []);

  // Fix 6: recalculate fee whenever coords or settings change
  useEffect(() => {
    if (customerCoords) {
      // Use vendor's actual lat/lng from cart if available, else PH centre
      const vendorLat = cart[0]?.vendorLat || AWKA_LAT;
      const vendorLng = cart[0]?.vendorLng || AWKA_LNG;
      const d = haversineKm(customerCoords.lat, customerCoords.lng, vendorLat, vendorLng);
      setDistanceKm(d);
      setDeliveryFee(calcDeliveryFee(d, feeSettings.base, feeSettings.baseKm, feeSettings.perKm));
    }
  }, [customerCoords, feeSettings, cart]);

  const parsePrice = (price) => {
    if (typeof price === 'number') return price;
    if (!price) return 0;
    return parseFloat(price.toString().replace(/[^0-9.]/g, '')) || 0;
  };

  const groupedCart = cart.reduce((acc, item) => {
    const found = acc.find(i => i.id === item.id);
    if (found) { found.quantity += 1; }
    else { acc.push({ ...item, quantity: 1 }); }
    return acc;
  }, []);

  const subtotal = groupedCart.reduce((t, i) => t + parsePrice(i.price) * i.quantity, 0);
  const total    = subtotal + deliveryFee;

  // Fix 11: detect multi-vendor cart
  const uniqueVendorIds = [...new Set(cart.map(i => i.vendorId).filter(Boolean))];
  const isMultiVendor   = uniqueVendorIds.length > 1;

  const handleDecreaseItem = (itemId) => {
    const index = [...cart].reverse().findIndex(i => i.id === itemId);
    if (index === -1) return;
    updateCart(cart.filter((_, i) => i !== cart.length - 1 - index));
  };
  const handleIncreaseItem = (item)  => updateCart([...cart, { ...item }]);
  const handleRemoveItem   = (itemId) => updateCart(cart.filter(i => i.id !== itemId));

  const validateForm = () => {
    const errors = {};
    if (!form.name.trim())                               errors.name    = 'Enter your name';
    if (!form.email.trim() || !/\S+@\S+\.\S+/.test(form.email)) errors.email = 'Enter a valid email';
    if (!form.phone.trim() || form.phone.length < 10)   errors.phone   = 'Enter a valid phone number';
    if (!form.address.trim())                            errors.address = 'Enter your delivery address';
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleProceedToPayment = async () => {
    if (!validateForm() || isLoading) return;
    setIsLoading(true);

    // Fix 9: save address too (was address: '' before)
    localStorage.setItem('instadal_customer_details', JSON.stringify({
      name: form.name, email: form.email, phone: form.phone, address: form.address,
    }));

    try {
      const response = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: form.email,
          amount: total * 100,  // kobo
          customerName: form.name,
          customerPhone: form.phone,
          deliveryAddress: form.address,
          city,
          cartItems: groupedCart,
        }),
      });

      const data = await response.json();

      if (data.status) {
        // Fix 4: do NOT clear cart here — only clear after order is confirmed
        localStorage.setItem('instadal_pending_order', JSON.stringify({
          reference: data.data.reference,
          customerName: form.name,
          customerEmail: form.email,
          customerPhone: form.phone,
          deliveryAddress: form.address,
          city,
          items: groupedCart,
          subtotal,
          deliveryFee,
          total,
          nickname,                    // Fix 2
          vendorIds: uniqueVendorIds,  // Fix 11
        }));
        window.location.href = data.data.authorization_url;
      } else {
        alert('Payment initiation failed: ' + (data.message || 'Check your API keys'));
        setIsLoading(false);
      }
    } catch {
      alert('Something went wrong. Please try again.');
      setIsLoading(false);
    }
  };

  const inputClass = (field) =>
    'w-full bg-gray-50 border rounded-xl px-4 py-3 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-orange-500/30 text-gray-900 placeholder-gray-400 ' +
    (formErrors[field] ? 'border-red-300 bg-red-50/30' : 'border-gray-200');

  return (
    <div className="min-h-screen bg-gray-50 pb-10">
      <header className="bg-white border-b border-gray-100 sticky top-0 z-40 px-4 py-4 flex items-center gap-3 max-w-[600px] mx-auto w-full">
        <button onClick={() => router.back()} className="text-gray-400 font-black text-xs bg-gray-50 px-3 py-1.5 rounded-xl hover:text-gray-900 transition-colors">← Back</button>
        <h1 className="font-black text-sm text-gray-950">Secure Checkout</h1>
      </header>

      <main className="max-w-[600px] mx-auto px-4 py-5 space-y-4">

        {/* Fix 11: Multi-vendor notice */}
        {isMultiVendor && (
          <div className="bg-blue-50 border border-blue-100 rounded-2xl px-4 py-3 flex items-start gap-3">
            <span className="text-blue-500 text-lg mt-0.5">ℹ️</span>
            <div>
              <p className="text-xs font-black text-blue-800">Items from {uniqueVendorIds.length} vendors</p>
              <p className="text-xs text-blue-600 mt-0.5">Your items will be prepared separately by different vendors and delivered together. Prep times may vary.</p>
            </div>
          </div>
        )}

        {/* Order Items */}
        <div className="bg-white rounded-2xl border border-gray-100 p-5">
          <h2 className="font-black text-xs uppercase tracking-wider text-gray-400 mb-4">Your Order</h2>
          {groupedCart.length === 0 ? (
            <div className="text-center py-8">
              <p className="text-sm font-bold text-gray-400">Your basket is empty.</p>
              <button onClick={() => router.push('/')} className="mt-3 text-xs font-black text-orange-600">Browse Outlets →</button>
            </div>
          ) : (
            <div className="space-y-3">
              {groupedCart.map(item => (
                <div key={item.id} className="flex items-center justify-between gap-3 py-2 border-b border-gray-50 last:border-0">
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-black text-gray-900 truncate">{item.name}</p>
                    <p className="text-[10px] text-gray-400 font-medium">₦{parsePrice(item.price).toLocaleString()} each</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button onClick={() => handleDecreaseItem(item.id)} className="w-6 h-6 rounded-full bg-gray-100 text-gray-600 font-black text-sm flex items-center justify-center">−</button>
                    <span className="text-xs font-black text-gray-900 w-4 text-center">{item.quantity}</span>
                    <button onClick={() => handleIncreaseItem(item)} className="w-6 h-6 rounded-full bg-orange-50 text-orange-600 font-black text-sm flex items-center justify-center">+</button>
                  </div>
                  <span className="text-xs font-black text-gray-900 w-16 text-right">₦{(parsePrice(item.price) * item.quantity).toLocaleString()}</span>
                  <button onClick={() => handleRemoveItem(item.id)} className="text-gray-300 hover:text-red-400 transition-colors font-black">✕</button>
                </div>
              ))}

              <div className="pt-3 space-y-2">
                <div className="flex justify-between text-xs text-gray-500 font-medium">
                  <span>Subtotal</span><span>₦{subtotal.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-xs text-gray-500 font-medium">
                  <span>
                    Delivery Fee
                    {/* Fix 6: show GPS status */}
                    {gpsStatus === 'requesting' && <span className="ml-1 text-[10px] text-orange-400">(locating...)</span>}
                    {gpsStatus === 'got' && distanceKm && <span className="ml-1 text-[10px] text-green-500">({distanceKm.toFixed(1)}km)</span>}
                    {gpsStatus === 'failed' && <span className="ml-1 text-[10px] text-gray-400">(est.)</span>}
                  </span>
                  <span>₦{deliveryFee.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-sm font-black text-gray-950 pt-2 border-t border-dashed border-gray-200">
                  <span>Total</span>
                  <span className="text-orange-600">₦{total.toLocaleString()}</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Fix 2: Show nickname */}
        {groupedCart.length > 0 && (
          <div className="bg-orange-50 border border-orange-100 rounded-2xl px-4 py-3">
            <p className="text-xs font-black text-orange-700 uppercase tracking-widest mb-1">Your Order Nickname</p>
            <p className="text-sm font-black text-orange-900">{nickname}</p>
            <p className="text-[10px] text-orange-600 mt-1">Use this to look up your orders anytime — easy to remember, impossible to guess.</p>
          </div>
        )}

        {/* Delivery Details */}
        {groupedCart.length > 0 && (
          <div className="bg-white rounded-2xl border border-gray-100 p-5 space-y-4">
            <h2 className="font-black text-xs uppercase tracking-wider text-gray-400">Delivery Details</h2>
            <div className="space-y-3">
              <div>
                <input type="text" placeholder="Full name" value={form.name}
                  onChange={e => setForm({ ...form, name: e.target.value })} className={inputClass('name')} />
                {formErrors.name && <p className="text-[10px] text-red-500 font-bold mt-1 pl-1">{formErrors.name}</p>}
              </div>
              <div>
                <input type="email" placeholder="Email address (for receipt)" value={form.email}
                  onChange={e => setForm({ ...form, email: e.target.value })} className={inputClass('email')} />
                {formErrors.email && <p className="text-[10px] text-red-500 font-bold mt-1 pl-1">{formErrors.email}</p>}
              </div>
              <div>
                <input type="tel" placeholder="Phone number (e.g. 08012345678)" value={form.phone}
                  onChange={e => setForm({ ...form, phone: e.target.value })} className={inputClass('phone')} />
                {formErrors.phone && <p className="text-[10px] text-red-500 font-bold mt-1 pl-1">{formErrors.phone}</p>}
              </div>
              <div className="space-y-2">
                {/* GPS suggestion bar */}
                {gpsStatus === 'got' && gpsAddress && (
                  <div className={`rounded-xl border p-3 flex items-start gap-3 cursor-pointer transition-colors ${addressMode === 'gps' ? 'border-orange-400 bg-orange-50' : 'border-gray-100 bg-gray-50'}`}
                    onClick={() => { setAddressMode('gps'); setForm(f => ({ ...f, address: gpsAddress })); }}>
                    <div className={`mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${addressMode === 'gps' ? 'border-orange-500' : 'border-gray-300'}`}>
                      {addressMode === 'gps' && <div className="w-2 h-2 rounded-full bg-orange-500" />}
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] font-black text-orange-600 uppercase tracking-wider mb-0.5">Use my current location</p>
                      <p className="text-xs text-gray-700 leading-snug">{gpsAddress}</p>
                    </div>
                  </div>
                )}
                {gpsStatus === 'requesting' && (
                  <div className="rounded-xl border border-gray-100 bg-gray-50 p-3 flex items-center gap-2">
                    <div className="w-3 h-3 rounded-full border-2 border-orange-400 border-t-transparent animate-spin" />
                    <p className="text-xs text-gray-500">Detecting your location...</p>
                  </div>
                )}
                {/* Different address option */}
                <div className={`rounded-xl border p-3 flex items-start gap-3 cursor-pointer transition-colors ${addressMode === 'manual' ? 'border-orange-400 bg-orange-50' : 'border-gray-100 bg-gray-50'}`}
                  onClick={() => { setAddressMode('manual'); setForm(f => ({ ...f, address: '' })); }}>
                  <div className={`mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${addressMode === 'manual' ? 'border-orange-500' : 'border-gray-300'}`}>
                    {addressMode === 'manual' && <div className="w-2 h-2 rounded-full bg-orange-500" />}
                  </div>
                  <div>
                    <p className="text-[10px] font-black text-gray-600 uppercase tracking-wider mb-0.5">Deliver somewhere else</p>
                    <p className="text-[10px] text-gray-400">Home, hostel, office — anywhere</p>
                  </div>
                </div>
                {/* Address text input — always visible when manual, or when editing GPS address */}
                {(addressMode === 'manual' || addressMode === 'gps') && (
                  <textarea
                    placeholder={addressMode === 'gps' ? `Add landmark or edit: ${gpsAddress}` : 'e.g. No. 5 Zik Ave, beside GTBank, Awka'}
                    value={addressMode === 'manual' ? form.address : (form.address === gpsAddress ? '' : form.address)}
                    onChange={e => {
                      const val = e.target.value;
                      setForm(f => ({ ...f, address: val || (addressMode === 'gps' ? gpsAddress : '') }));
                    }}
                    rows={2}
                    className={inputClass('address') + ' resize-none'}
                  />
                )}
                {formErrors.address && <p className="text-[10px] text-red-500 font-bold mt-1 pl-1">{formErrors.address}</p>}
              </div>
            </div>
          </div>
        )}

        {groupedCart.length > 0 && (
          <button
            onClick={handleProceedToPayment}
            disabled={isLoading}
            className="w-full bg-orange-600 hover:bg-orange-500 disabled:opacity-60 text-white font-black text-sm py-4 rounded-2xl transition-colors flex items-center justify-center gap-2"
          >
            {isLoading ? (
              <>
                <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
                </svg>
                Processing...
              </>
            ) : (
              <>Pay ₦{total.toLocaleString()} →</>
            )}
          </button>
        )}
      </main>
    </div>
  );
}
