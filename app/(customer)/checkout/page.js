"use client";
import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useCart } from '../../CartContext';
import LocationPicker from '../../components/LocationPicker';
import { track } from '../../../lib/trackEvent';

// ── Nickname generator ────────────────────────────────────────────────────────
const ADJECTIVES = ['swift','brave','bright','calm','bold','sharp','quick','clean','cool','strong','fresh','smart','wild','pure','keen'];
const NOUNS      = ['mango','lion','river','hawk','cedar','storm','ridge','ember','pearl','coral','birch','flash','grove','tide','crane'];

function generateNickname() {
  const adj  = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
  const noun = NOUNS[Math.floor(Math.random() * NOUNS.length)];
  const num  = Math.floor(10 + Math.random() * 90);
  return `${adj}-${noun}-${num}`;
}

// ── Haversine distance ────────────────────────────────────────────────────────
function haversineKm(lat1, lon1, lat2, lon2) {
  const R    = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function calcDeliveryFee(distanceKm, base, baseKm, perKm) {
  const b   = Number(base)   || 700;
  const bKm = Number(baseKm) || 3;
  const pKm = Number(perKm)  || 100;
  if (distanceKm <= bKm) return b;
  return b + Math.ceil(distanceKm - bKm) * pKm;
}

// ── Multi-vendor distance logic ───────────────────────────────────────────────
// When the cart has items from multiple vendors we can't use just one vendor's
// coords. We take the FURTHEST vendor from the customer — this gives a fair
// worst-case fee that covers the longest leg of the delivery run.
// Falls back to Awka centre if no vendor coordinates exist.
const AWKA_LAT = 6.2104;
const AWKA_LNG = 7.0699;

function getFurthestVendorDistance(customerLat, customerLng, cart) {
  // Collect unique vendor coordinate pairs from cart items
  const seen = new Set();
  const vendorCoords = [];

  for (const item of cart) {
    const key = `${item.vendorId}`;
    if (!seen.has(key) && item.vendorLat && item.vendorLng) {
      seen.add(key);
      vendorCoords.push({ lat: item.vendorLat, lng: item.vendorLng });
    }
  }

  if (vendorCoords.length === 0) {
    // No vendor coordinates in cart — use default location
    return haversineKm(customerLat, customerLng, AWKA_LAT, AWKA_LNG);
  }

  // Return the maximum distance across all vendors
  return Math.max(
    ...vendorCoords.map(v => haversineKm(customerLat, customerLng, v.lat, v.lng))
  );
}

// ─────────────────────────────────────────────────────────────────────────────

export default function CheckoutPage() {
  const router = useRouter();
  const { cart, updateCart } = useCart();

  const [isLoading,  setIsLoading]  = useState(false);
  const [city,       setCity]       = useState('Awka');
  const [form,       setForm]       = useState({ name: '', email: '', phone: '', address: '' });
  const [formErrors, setFormErrors] = useState({});
  const [nickname,   setNickname]   = useState('');

  // GPS + delivery fee
  const [customerCoords, setCustomerCoords] = useState(null);
  const [gpsStatus,      setGpsStatus]      = useState('idle'); // idle | requesting | got | failed
  const [gpsAddress,     setGpsAddress]     = useState(null);
  const [addressMode,    setAddressMode]    = useState('manual');
  const [deliveryFee,    setDeliveryFee]    = useState(700);
  const [distanceKm,     setDistanceKm]     = useState(null);
  const [feeSettings,    setFeeSettings]    = useState({ base: '700', baseKm: '3', perKm: '100' });
  const [feeEstimated,   setFeeEstimated]   = useState(false); // true when no GPS, fee is estimate
  const [scheduledFor,   setScheduledFor]   = useState(null);  // ISO string if this is a scheduled order
  const [scheduledVendorName, setScheduledVendorName] = useState(null);

  // ── Precise location picker ──────────────────────────────────────────────────
  // addressConfirmed = true only once a pin-accurate location has actually been
  // set (via GPS-then-confirm, or via the map picker) — never just from typing.
  const [showPicker,        setShowPicker]        = useState(false);
  const [addressConfirmed,  setAddressConfirmed]  = useState(false);

  // ── Load saved data on mount ─────────────────────────────────────────────────
  useEffect(() => {
    const savedCity = localStorage.getItem('instadal_city');
    if (savedCity) setCity(savedCity);

    const savedDetails = localStorage.getItem('instadal_customer_details');
    if (savedDetails) {
      try { setForm(JSON.parse(savedDetails)); } catch {}
    }

    let saved = localStorage.getItem('instadal_nickname');
    if (!saved) {
      saved = generateNickname();
      localStorage.setItem('instadal_nickname', saved);
    }
    setNickname(saved);

    // Load scheduled order details if set via the homepage schedule modal
    const savedSchedule = localStorage.getItem('instadal_scheduled_for');
    const savedVendor   = localStorage.getItem('instadal_scheduled_vendor');
    if (savedSchedule) {
      setScheduledFor(savedSchedule);
      setScheduledVendorName(savedVendor || null);
    }

    // ── Fee settings from PUBLIC endpoint ────────────────────────────────────
    // Previously called /api/admin/settings which is auth-gated (401 for customers).
    // Now calls /api/settings which is intentionally public and safe.
    fetch('/api/settings')
      .then(r => r.json())
      .then(d => {
        const s = d.settings || {};
        setFeeSettings({
          base:   s.delivery_fee_base || s.delivery_fee || '700',
          baseKm: s.delivery_fee_base_km || '3',
          perKm:  s.delivery_fee_per_km  || '100',
        });
        setDeliveryFee(Number(s.delivery_fee_base || s.delivery_fee || 700));
      })
      .catch(() => {});
  }, []);

  // ── GPS detection ────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!navigator.geolocation) { setGpsStatus('failed'); setFeeEstimated(true); return; }
    setGpsStatus('requesting');

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        setCustomerCoords({ lat: latitude, lng: longitude });
        setGpsStatus('got');
        setFeeEstimated(false);

        fetch(
          `https://nominatim.openstreetmap.org/reverse?lat=${latitude}&lon=${longitude}&format=json`,
          { headers: { 'Accept-Language': 'en' } }
        )
          .then(r => r.json())
          .then(d => {
            const a = d.address || {};
            const parts = [
              a.road || a.pedestrian || a.footway || '',
              a.suburb || a.neighbourhood || a.village || '',
              a.city || a.town || a.county || '',
              a.state || '',
            ].filter(Boolean);
            const readable = parts.join(', ');
            // Update city from actual GPS location
            const detectedCity = a.city || a.town || a.county;
            if (detectedCity) {
              setCity(detectedCity);
              localStorage.setItem('instadal_city', detectedCity);
            }
            if (readable) {
              setGpsAddress(readable);
              setAddressMode('gps');
              setForm(f => ({ ...f, address: readable }));
              // GPS coords are real measured coordinates, not a typed guess —
              // count this as a precise, confirmed location. The user can
              // still fine-tune via "Adjust pin location" below.
              setAddressConfirmed(true);
            }
          })
          .catch(() => {});
      },
      () => { setGpsStatus('failed'); setFeeEstimated(true); },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  }, []);

  // ── Delivery fee recalculation ────────────────────────────────────────────────
  // Uses the furthest vendor from the customer — correct for multi-vendor carts.
  useEffect(() => {
    if (!customerCoords) return;
    const d = getFurthestVendorDistance(customerCoords.lat, customerCoords.lng, cart);
    setDistanceKm(d);
    setDeliveryFee(calcDeliveryFee(d, feeSettings.base, feeSettings.baseKm, feeSettings.perKm));
  }, [customerCoords, feeSettings, cart]);

  // ── Cart helpers ─────────────────────────────────────────────────────────────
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

  const uniqueVendorIds = [...new Set(cart.map(i => i.vendorId).filter(Boolean))];
  const isMultiVendor   = uniqueVendorIds.length > 1;

  const handleDecreaseItem = (itemId) => {
    const reversed = [...cart].reverse();
    const idx = reversed.findIndex(i => i.id === itemId);
    if (idx === -1) return;
    const actualIdx = cart.length - 1 - idx;
    updateCart(cart.filter((_, i) => i !== actualIdx));
  };
  const handleIncreaseItem = (item)   => updateCart([...cart, { ...item }]);
  const handleRemoveItem   = (itemId) => updateCart(cart.filter(i => i.id !== itemId));

  const [landmarkNote, setLandmarkNote] = useState('');

  // Final delivery address sent to the server: always the precise,
  // pin-derived address, with the optional landmark note appended — never
  // a freehand-typed address on its own.
  const finalDeliveryAddress = landmarkNote.trim()
    ? `${form.address} (${landmarkNote.trim()})`
    : form.address;

  // ── Form validation ──────────────────────────────────────────────────────────
  const validateForm = () => {
    const errors = {};
    if (!form.name.trim())                                      errors.name    = 'Enter your name';
    if (!form.email.trim() || !/\S+@\S+\.\S+/.test(form.email)) errors.email  = 'Enter a valid email';
    if (!form.phone.trim() || form.phone.replace(/\D/g, '').length < 10) errors.phone = 'Enter a valid phone number';
    if (!form.address.trim() || !addressConfirmed)
      errors.address = 'Set your exact delivery location on the map';
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  // ── Payment ──────────────────────────────────────────────────────────────────
  const handleProceedToPayment = async () => {
    if (!validateForm() || isLoading) return;
    setIsLoading(true);

    track('begin_checkout', { valueNgn: total, city, meta: { itemCount: groupedCart.length, scheduled: !!scheduledFor } });

    localStorage.setItem('instadal_customer_details', JSON.stringify({
      name: form.name, email: form.email, phone: form.phone, address: finalDeliveryAddress,
    }));

    try {
      const response = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email:           form.email,
          customerName:    form.name,
          customerPhone:   form.phone,
          deliveryAddress: finalDeliveryAddress,
          city,
          cartItems:       groupedCart.map(i => ({ id: i.id, quantity: i.quantity })),
          customerLat:     customerCoords ? customerCoords.lat : null,
          customerLng:     customerCoords ? customerCoords.lng : null,
          scheduledFor:    scheduledFor || null,
          nickname,
        }),
      });

      const data = await response.json();

      if (data.status) {
        // Use the server's recomputed totals — they're the authoritative
        // numbers actually being charged, not whatever this page calculated
        // locally (which the server no longer trusts).
        const finalSubtotal    = typeof data.server_subtotal     === 'number' ? data.server_subtotal     : subtotal;
        const finalDeliveryFee = typeof data.server_delivery_fee === 'number' ? data.server_delivery_fee : deliveryFee;
        const finalTotal       = typeof data.server_total        === 'number' ? data.server_total        : total;

        localStorage.setItem('instadal_pending_order', JSON.stringify({
          reference:       data.data.reference,
          customerName:    form.name,
          customerEmail:   form.email,
          customerPhone:   form.phone,
          deliveryAddress: finalDeliveryAddress,
          city,
          items:           groupedCart,
          subtotal:        finalSubtotal,
          deliveryFee:     finalDeliveryFee,
          total:           finalTotal,
          nickname,
          vendorIds:       uniqueVendorIds,
          scheduledFor:    scheduledFor || null,
        }));
        // Clear the scheduled order flag now that it's been captured
        localStorage.removeItem('instadal_scheduled_for');
        localStorage.removeItem('instadal_scheduled_vendor');
        window.location.href = data.data.authorization_url;
      } else {
        alert('Payment initiation failed: ' + (data.error || data.message || 'Please try again.'));
        setIsLoading(false);
      }
    } catch {
      alert('Something went wrong. Please try again.');
      setIsLoading(false);
    }
  };

  const inputClass = (field) =>
    'w-full bg-gray-50 border rounded-xl px-4 py-3 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-orange-500/30 text-gray-900 placeholder-gray-400 transition-colors ' +
    (formErrors[field] ? 'border-red-300 bg-red-50/30' : 'border-gray-200');

  // ── Render ───────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-gray-50 pb-10">
      <header className="bg-black border-b border-white/10 sticky top-0 z-40 px-4 py-4 flex items-center gap-3 max-w-[600px] mx-auto w-full">
        <button
          onClick={() => router.back()}
          className="text-gray-300 font-black text-xs bg-white/10 px-3 py-1.5 rounded-xl hover:text-white hover:bg-white/20 transition-colors"
        >
          ← Back
        </button>
        <h1 className="font-black text-sm text-white">Secure Checkout</h1>
      </header>

      <main className="max-w-[600px] mx-auto px-4 py-5 space-y-4">

        {/* Multi-vendor notice */}
        {isMultiVendor && (
          <div className="bg-blue-50 border border-blue-100 rounded-2xl px-4 py-3 flex items-start gap-3">
            <span className="text-blue-500 text-base mt-0.5">ℹ️</span>
            <div>
              <p className="text-xs font-black text-blue-800">
                Items from {uniqueVendorIds.length} vendors
              </p>
              <p className="text-xs text-blue-600 mt-0.5">
                Your items will be prepared separately and delivered together.
                Delivery fee covers the furthest vendor.
              </p>
            </div>
          </div>
        )}

        {/* Order summary */}
        <div className="bg-white rounded-2xl border border-gray-100 p-5">
          <h2 className="font-black text-xs uppercase tracking-wider text-gray-400 mb-4">Your Order</h2>
          {groupedCart.length === 0 ? (
            <div className="text-center py-8">
              <p className="text-sm font-bold text-gray-400">Your basket is empty.</p>
              <button
                onClick={() => router.push('/')}
                className="mt-3 text-xs font-black text-orange-600 hover:underline"
              >
                Browse Outlets →
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {groupedCart.map(item => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 py-2 border-b border-gray-50 last:border-0"
                >
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-black text-gray-900 truncate">{item.name}</p>
                    <p className="text-[10px] text-gray-400 font-medium">
                      ₦{parsePrice(item.price).toLocaleString()} each
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleDecreaseItem(item.id)}
                      className="w-6 h-6 rounded-full bg-gray-100 text-gray-600 font-black text-sm flex items-center justify-center hover:bg-gray-200 transition-colors"
                    >
                      −
                    </button>
                    <span className="text-xs font-black text-gray-900 w-4 text-center">
                      {item.quantity}
                    </span>
                    <button
                      onClick={() => handleIncreaseItem(item)}
                      className="w-6 h-6 rounded-full bg-orange-50 text-orange-600 font-black text-sm flex items-center justify-center hover:bg-orange-100 transition-colors"
                    >
                      +
                    </button>
                  </div>
                  <span className="text-xs font-black text-gray-900 w-16 text-right">
                    ₦{(parsePrice(item.price) * item.quantity).toLocaleString()}
                  </span>
                  <button
                    onClick={() => handleRemoveItem(item.id)}
                    className="text-gray-300 hover:text-red-400 transition-colors font-black"
                  >
                    ✕
                  </button>
                </div>
              ))}

              {/* Totals */}
              <div className="pt-3 space-y-2">
                <div className="flex justify-between text-xs text-gray-500 font-medium">
                  <span>Subtotal</span>
                  <span>₦{subtotal.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-xs text-gray-500 font-medium">
                  <span className="flex items-center gap-1">
                    Delivery Fee
                    {/* GPS status indicators */}
                    {gpsStatus === 'requesting' && (
                      <span className="text-[10px] text-orange-400 flex items-center gap-1">
                        <span className="inline-block w-2 h-2 rounded-full border border-orange-400 border-t-transparent animate-spin" />
                        locating…
                      </span>
                    )}
                    {gpsStatus === 'got' && distanceKm && (
                      <span className="text-[10px] text-green-600 font-bold">
                        ({distanceKm.toFixed(1)}km
                        {isMultiVendor ? ' · furthest vendor' : ''})
                      </span>
                    )}
                    {feeEstimated && (
                      <span className="text-[10px] text-gray-400">(estimated)</span>
                    )}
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

        {/* Order nickname */}
        {groupedCart.length > 0 && (
          <div className="bg-orange-50 border border-orange-100 rounded-2xl px-4 py-3">
            <p className="text-xs font-black text-orange-700 uppercase tracking-widest mb-1">
              Your Order Nickname
            </p>
            <p className="text-sm font-black text-orange-900">{nickname}</p>
            <p className="text-[10px] text-orange-600 mt-1">
              Use this to look up your order anytime — easy to remember, hard to guess.
            </p>
          </div>
        )}

        {/* Delivery details */}
        {groupedCart.length > 0 && (
          <div className="bg-white rounded-2xl border border-gray-100 p-5 space-y-4">
            <h2 className="font-black text-xs uppercase tracking-wider text-gray-400">
              Delivery Details
            </h2>
            <div className="space-y-3">

              <div>
                <input
                  type="text"
                  placeholder="Full name"
                  value={form.name}
                  onChange={e => setForm({ ...form, name: e.target.value })}
                  className={inputClass('name')}
                />
                {formErrors.name && (
                  <p className="text-[10px] text-red-500 font-bold mt-1 pl-1">{formErrors.name}</p>
                )}
              </div>

              <div>
                <input
                  type="email"
                  placeholder="Email address (for receipt)"
                  value={form.email}
                  onChange={e => setForm({ ...form, email: e.target.value })}
                  className={inputClass('email')}
                />
                {formErrors.email && (
                  <p className="text-[10px] text-red-500 font-bold mt-1 pl-1">{formErrors.email}</p>
                )}
              </div>

              <div>
                <input
                  type="tel"
                  placeholder="Phone number (e.g. 08012345678)"
                  value={form.phone}
                  onChange={e => setForm({ ...form, phone: e.target.value })}
                  className={inputClass('phone')}
                />
                {formErrors.phone && (
                  <p className="text-[10px] text-red-500 font-bold mt-1 pl-1">{formErrors.phone}</p>
                )}
              </div>

              {/* Address section with GPS / manual toggle */}
              <div className="space-y-2">

                {/* GPS option */}
                {gpsStatus === 'requesting' && (
                  <div className="rounded-xl border border-gray-100 bg-gray-50 p-3 flex items-center gap-2">
                    <div className="w-3 h-3 rounded-full border-2 border-orange-400 border-t-transparent animate-spin" />
                    <p className="text-xs text-gray-500">Detecting your location…</p>
                  </div>
                )}

                {gpsStatus === 'got' && gpsAddress && (
                  <div
                    className={
                      'rounded-xl border p-3 flex items-start gap-3 transition-colors ' +
                      (addressMode === 'gps' ? 'border-orange-400 bg-orange-50' : 'border-gray-100 bg-gray-50')
                    }
                  >
                    <div
                      className="flex items-start gap-3 flex-1 min-w-0 cursor-pointer"
                      onClick={() => { setAddressMode('gps'); setForm(f => ({ ...f, address: gpsAddress })); setAddressConfirmed(true); }}
                    >
                      <div className={
                        'mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ' +
                        (addressMode === 'gps' ? 'border-orange-500' : 'border-gray-300')
                      }>
                        {addressMode === 'gps' && <div className="w-2 h-2 rounded-full bg-orange-500" />}
                      </div>
                      <div className="min-w-0">
                        <p className="text-[10px] font-black text-orange-600 uppercase tracking-wider mb-0.5">
                          Use my current location
                        </p>
                        <p className="text-xs text-gray-700 leading-snug">{gpsAddress}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => { setAddressMode('gps'); setShowPicker(true); }}
                      className="shrink-0 text-[10px] font-bold text-orange-600 underline whitespace-nowrap mt-0.5"
                    >
                      Adjust pin
                    </button>
                  </div>
                )}

                {/* Manual option — opens the precise pin-drop picker, never free-text */}
                <div
                  className={
                    'rounded-xl border p-3 flex items-start gap-3 cursor-pointer transition-colors ' +
                    (addressMode === 'manual' ? 'border-orange-400 bg-orange-50' : 'border-gray-100 bg-gray-50')
                  }
                  onClick={() => { setAddressMode('manual'); setShowPicker(true); }}
                >
                  <div className={
                    'mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ' +
                    (addressMode === 'manual' ? 'border-orange-500' : 'border-gray-300')
                  }>
                    {addressMode === 'manual' && <div className="w-2 h-2 rounded-full bg-orange-500" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-black text-gray-600 uppercase tracking-wider mb-0.5">
                      Deliver somewhere else
                    </p>
                    {addressMode === 'manual' && addressConfirmed && form.address ? (
                      <p className="text-xs text-gray-700 leading-snug">{form.address}</p>
                    ) : (
                      <p className="text-[10px] text-gray-400">Tap to drop a pin on the exact spot</p>
                    )}
                  </div>
                  {addressMode === 'manual' && (
                    <span className="shrink-0 text-[10px] font-bold text-orange-600 underline whitespace-nowrap mt-0.5">
                      {addressConfirmed ? 'Change' : 'Set location'}
                    </span>
                  )}
                </div>

                {!addressConfirmed && (
                  <p className="text-[10px] text-amber-600 font-bold pl-1">
                    Set your exact location on the map so the rider doesn&rsquo;t get lost.
                  </p>
                )}

                {/* Landmark/extra detail — supplements the precise address, never replaces it */}
                {addressConfirmed && (
                  <textarea
                    placeholder="Add landmark or extra detail (optional) — e.g. blue gate, 2nd floor"
                    value={landmarkNote}
                    onChange={e => {
                      const val = e.target.value;
                      setLandmarkNote(val);
                    }}
                    rows={2}
                    className={inputClass('address') + ' resize-none'}
                  />
                )}
                {formErrors.address && (
                  <p className="text-[10px] text-red-500 font-bold mt-1 pl-1">{formErrors.address}</p>
                )}
              </div>
            </div>
          </div>
        )}

        {showPicker && (
          <LocationPicker
            initialCoords={customerCoords}
            onClose={() => setShowPicker(false)}
            onConfirm={({ lat, lng, address, city: pickedCity }) => {
              setCustomerCoords({ lat, lng });
              setForm(f => ({ ...f, address }));
              if (pickedCity) {
                setCity(pickedCity);
                localStorage.setItem('instadal_city', pickedCity);
              }
              if (addressMode === 'gps') {
                setGpsAddress(address);
              }
              setAddressConfirmed(true);
              setFeeEstimated(false);
              setShowPicker(false);
            }}
          />
        )}

        {/* Scheduled order notice */}
        {groupedCart.length > 0 && scheduledFor && (
          <div className="bg-blue-50 border border-blue-200 rounded-2xl px-4 py-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2">
                <span className="text-blue-500 text-base mt-0.5">⏰</span>
                <div>
                  <p className="text-xs font-black text-blue-800">Scheduled Delivery</p>
                  <p className="text-[10px] text-blue-600 mt-0.5">
                    {scheduledVendorName ? scheduledVendorName + ' · ' : ''}
                    {new Date(scheduledFor).toLocaleString('en-NG', {
                      weekday: 'short',
                      month:   'short',
                      day:     'numeric',
                      hour:    '2-digit',
                      minute:  '2-digit',
                    })}
                  </p>
                  <p className="text-[10px] text-blue-500 mt-1">
                    Your order will be placed now and sent to the vendor closer to your scheduled time.
                  </p>
                </div>
              </div>
              <button
                onClick={() => {
                  setScheduledFor(null);
                  setScheduledVendorName(null);
                  localStorage.removeItem('instadal_scheduled_for');
                  localStorage.removeItem('instadal_scheduled_vendor');
                }}
                className="text-blue-300 hover:text-blue-500 font-black text-sm shrink-0"
              >
                ✕
              </button>
            </div>
          </div>
        )}

        {/* Pay button */}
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
                Processing…
              </>
            ) : scheduledFor ? (
              <>Schedule & Pay ₦{total.toLocaleString()} →</>
            ) : (
              <>Pay ₦{total.toLocaleString()} →</>
            )}
          </button>
        )}
      </main>
    </div>
  );
}
