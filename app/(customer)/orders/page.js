"use client";
import { track } from '../../../lib/trackEvent';
import React, { useState, useEffect, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCart } from '../../CartContext';

const statusConfig = {
  pending:    { label: 'Order Received',   color: 'text-yellow-600', bg: 'bg-yellow-50',  border: 'border-yellow-200', step: 1 },
  processing: { label: 'Being Prepared',   color: 'text-blue-600',   bg: 'bg-blue-50',    border: 'border-blue-200',   step: 2 },
  ready:      { label: 'Ready for Pickup', color: 'text-purple-600', bg: 'bg-purple-50',  border: 'border-purple-200', step: 3 },
  delivered:  { label: 'Delivered',        color: 'text-green-600',  bg: 'bg-green-50',   border: 'border-green-200',  step: 4 },
  cancelled:  { label: 'Cancelled',        color: 'text-red-600',    bg: 'bg-red-50',     border: 'border-red-200',    step: 0 },
};

const stepIcons = {
  1: <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="2"/><path d="M9 12h6M9 16h4"/></svg>,
  2: <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 0 10 10"/><path d="M12 6v6l4 2"/></svg>,
  3: <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5"/></svg>,
  4: <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>,
};

const steps = [
  { step: 1, label: 'Order Placed' },
  { step: 2, label: 'Preparing' },
  { step: 3, label: 'Ready' },
  { step: 4, label: 'Delivered' },
];

function timeAgo(dateStr) {
  if (!dateStr) return '';
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return mins + 'm ago';
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return hrs + 'h ago';
  return Math.floor(hrs / 24) + 'd ago';
}

function OrdersContent() {
  const router       = useRouter();
  const searchParams = useSearchParams();
  const { updateCart } = useCart();

  const [state, setState]       = useState('idle');
  const [newOrder, setNewOrder] = useState(null);
  const [orders, setOrders]     = useState([]);
  const [lookupVal, setLookupVal] = useState('');
  const [looking, setLooking]   = useState(false);
  const [expandedId, setExpandedId] = useState(null);

  // Fix 8: 1-second polling refs
  const pollingRef    = useRef(null);
  const pollingIdRef  = useRef(null);

  // WhatsApp support number
  const [waNumber, setWaNumber] = useState('');
  useEffect(() => {
    fetch('/api/admin/settings')
      .then(r => r.json())
      .then(d => setWaNumber((d.settings && d.settings.whatsapp_support) || ''))
      .catch(() => {});
  }, []);

  // On load — check if Paystack redirected back with reference
  useEffect(() => {
    const reference = searchParams.get('reference') || searchParams.get('trxref');
    if (!reference) return;

    const pendingRaw = localStorage.getItem('instadal_pending_order');
    if (!pendingRaw) return;

    let pending;
    try { pending = JSON.parse(pendingRaw); } catch { return; }
    if (pending.reference !== reference) return;

    setTimeout(() => setState('verifying'), 0);

    fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reference }),
    })
      .then(r => r.json())
      .then(d => {
        if (d.success && d.order) {
          // Build the confirmation from the server's record of what was
          // actually verified/charged — not from `pending`, which is just
          // what this browser locally thinks happened and is no longer
          // trusted for anything financial.
          setNewOrder({
            id:              d.order.id,
            status:          d.order.status,
            orderCode:       d.order.order_code,
            items:           d.order.items || [],
            subtotal:        typeof d.subtotal === 'number' ? d.subtotal : pending.subtotal,
            deliveryFee:     typeof d.deliveryFee === 'number' ? d.deliveryFee : pending.deliveryFee,
            total:           d.order.total_amount,
            nickname:        d.order.nickname || pending.nickname,
            customerName:    d.order.customer_name,
            deliveryAddress: d.order.delivery_address,
            isScheduled:     d.order.is_scheduled,
            scheduledFor:    d.order.scheduled_for,
          });
          setState('success');
          if (!d.alreadySaved) {
            track('purchase', {
              targetType: 'order',
              targetId:   d.order.order_code,
              valueNgn:   d.order.total_amount,
              meta:       { itemCount: (d.order.items || []).length, scheduled: !!d.order.is_scheduled },
            });
          }
          localStorage.removeItem('instadal_pending_order');
          // Fix 4: clear cart HERE, only after order is confirmed
          updateCart([]);
          // Save lookup values
          if (d.order.customer_email) localStorage.setItem('instadal_customer_email', d.order.customer_email);
          if (d.order.customer_phone) localStorage.setItem('instadal_customer_phone', d.order.customer_phone);
        } else {
          setState('error');
        }
      })
      .catch(() => setState('error'));
  }, [searchParams]);

  // Fix 8: 1-second polling for active order on success screen
  useEffect(() => {
    if (state !== 'success' || !newOrder || !newOrder.id) return;
    pollingIdRef.current = newOrder.id;

    const tick = async () => {
      try {
        const res  = await fetch('/api/orders?id=' + pollingIdRef.current);
        const data = await res.json();
        if (data.order && data.order.status !== newOrder.status) {
          setNewOrder(prev => ({ ...prev, status: data.order.status }));
        }
      } catch {}
    };

    pollingRef.current = setInterval(tick, 1000);
    return () => clearInterval(pollingRef.current);
  }, [state, newOrder && newOrder.id]);

  // Fix 8: 1-second polling for expanded order in history
  useEffect(() => {
    if (!expandedId || state !== 'history') return;
    pollingIdRef.current = expandedId;

    const tick = async () => {
      try {
        const res  = await fetch('/api/orders?id=' + pollingIdRef.current);
        const data = await res.json();
        if (data.order) {
          setOrders(prev => prev.map(o =>
            o.id === pollingIdRef.current ? { ...o, status: data.order.status } : o
          ));
        }
      } catch {}
    };

    pollingRef.current = setInterval(tick, 1000);
    return () => clearInterval(pollingRef.current);
  }, [expandedId, state]);

  // Pre-fill lookup from localStorage
  useEffect(() => {
    // Fix 2: prefer nickname
    const nick  = localStorage.getItem('instadal_nickname');
    const email = localStorage.getItem('instadal_customer_email');
    const phone = localStorage.getItem('instadal_customer_phone');
    setLookupVal(nick || email || phone || '');
  }, []);

  // Fix 2: lookup supports nickname, email, or phone
  const lookupOrders = async () => {
    if (!lookupVal.trim()) return;
    setLooking(true);
    const val = lookupVal.trim();
    let param;
    if (val.includes('@')) {
      param = 'email=' + encodeURIComponent(val);
    } else if (/^\d/.test(val)) {
      param = 'phone=' + encodeURIComponent(val);
    } else {
      // nickname (contains letters/hyphens, not starting with digit)
      param = 'nickname=' + encodeURIComponent(val.toLowerCase());
    }
    const res  = await fetch('/api/orders?' + param);
    const data = await res.json();
    setOrders(data.orders || []);
    setState('history');
    setLooking(false);
  };

  // Fix 10: WhatsApp support button helper
  const openSupport = (orderCode) => {
    const msg = `Hi, I need help with my Instadal order${orderCode ? ' ' + orderCode : ''}.`;
    const num = waNumber || '234';
    window.open('https://wa.me/' + num + '?text=' + encodeURIComponent(msg), '_blank');
  };

  // ── VERIFYING ──
  if (state === 'verifying') {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center gap-6 px-6">
        <div className="w-16 h-16 rounded-full bg-orange-50 flex items-center justify-center">
          <svg className="animate-spin w-8 h-8 text-orange-500" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
          </svg>
        </div>
        <div className="text-center">
          <h2 className="font-black text-lg text-gray-900">Confirming your payment...</h2>
          <p className="text-sm text-gray-400 mt-1">This takes just a second</p>
        </div>
      </div>
    );
  }

  // ── SUCCESS ──
  if (state === 'success' && newOrder) {
    const cfg = statusConfig[newOrder.status] || statusConfig.pending;
    const currentStep = cfg.step;
    return (
      <div className="min-h-screen bg-white">
        <div className="max-w-[600px] mx-auto px-4 py-8 space-y-6">
          <div className="text-center space-y-3 pt-4">
            <div className="flex justify-center">
              <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#f97316" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
            </div>
            <h1 className="font-black text-2xl text-gray-950">Order Confirmed!</h1>
            <p className="text-gray-500 text-sm">Estimated delivery: ~30 minutes</p>
          </div>

          {/* Live status badge */}
          <div className={'flex items-center justify-center gap-2 rounded-2xl py-3 border ' + cfg.bg + ' ' + cfg.border}>
            <span className={'text-sm font-black ' + cfg.color}>{cfg.label}</span>
            {newOrder.status !== 'delivered' && (
              <span className="w-2 h-2 rounded-full bg-current animate-pulse" style={{ color: 'inherit' }} />
            )}
          </div>

          {/* Progress tracker */}
          <div className="bg-white border border-gray-100 rounded-3xl p-5">
            <p className="text-xs font-black text-gray-500 uppercase tracking-widest mb-5">Live Progress</p>
            <div className="flex items-center justify-between">
              {steps.map((s, i) => {
                const done = s.step <= currentStep;
                return (
                  <React.Fragment key={s.step}>
                    <div className="flex flex-col items-center gap-1.5">
                      <div className={'w-10 h-10 rounded-full flex items-center justify-center transition-all ' + (done ? 'bg-orange-100' : 'bg-gray-50')}>
                        <span className="text-orange-600">{stepIcons[s.step]}</span>
                      </div>
                      <span className={'text-[9px] font-black text-center leading-tight ' + (done ? 'text-orange-600' : 'text-gray-400')}>
                        {s.label}
                      </span>
                    </div>
                    {i < steps.length - 1 && (
                      <div className={'flex-1 h-0.5 mx-1 rounded ' + (steps[i + 1].step <= currentStep ? 'bg-orange-400' : 'bg-gray-100')} />
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          </div>

          {/* Order summary */}
          <div className="bg-orange-50 border border-orange-100 rounded-3xl p-5 space-y-3">
            <div className="flex justify-between items-center">
              <span className="text-xs font-black text-gray-500 uppercase tracking-widest">Order Summary</span>
              {newOrder.orderCode && (
                <span className="text-xs font-black text-orange-600 bg-orange-100 px-3 py-1 rounded-full">{newOrder.orderCode}</span>
              )}
            </div>
            <div className="space-y-2">
              {(newOrder.items || []).map((item, i) => (
                <div key={i} className="flex justify-between text-sm">
                  <span className="text-gray-700 font-bold">{item.quantity}× {item.name}</span>
                  <span className="text-gray-900 font-black">₦{((item.price || 0) * (item.quantity || 1)).toLocaleString()}</span>
                </div>
              ))}
              <div className="border-t border-orange-200 pt-2 flex justify-between">
                <span className="text-xs text-gray-500">Delivery fee</span>
                <span className="text-xs font-bold text-gray-700">₦{(newOrder.deliveryFee || 700).toLocaleString()}</span>
              </div>
              <div className="flex justify-between">
                <span className="font-black text-gray-950">Total Paid</span>
                <span className="font-black text-orange-600 text-lg">₦{(newOrder.total || 0).toLocaleString()}</span>
              </div>
            </div>
          </div>

          {/* Fix 2: show nickname */}
          {newOrder.nickname && (
            <div className="bg-gray-50 border border-gray-100 rounded-2xl px-4 py-3">
              <p className="text-xs font-black text-gray-500 uppercase tracking-widest mb-1">Your Order Nickname</p>
              <p className="text-sm font-black text-gray-900">{newOrder.nickname}</p>
              <p className="text-[10px] text-gray-400 mt-1">Use this on the orders page to find your history anytime.</p>
            </div>
          )}

          <div className="space-y-3">
            <button onClick={() => { setState('history'); lookupOrders(); }}
              className="w-full bg-orange-600 hover:bg-orange-500 text-white font-black py-4 rounded-2xl transition-colors">
              View All My Orders
            </button>
            {/* Fix 10: WhatsApp support */}
            {waNumber && (
              <button onClick={() => openSupport(newOrder.orderCode)}
                className="w-full bg-green-50 hover:bg-green-100 text-green-700 font-black py-3 rounded-2xl transition-colors text-sm flex items-center justify-center gap-2">
                <svg width="16" height="16" fill="currentColor" viewBox="0 0 24 24"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413z"/></svg>
                Contact Support
              </button>
            )}
            <button onClick={() => router.push('/')}
              className="w-full bg-gray-50 hover:bg-gray-100 text-gray-700 font-black py-3 rounded-2xl transition-colors text-sm">
              Back to Home
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── ERROR ──
  if (state === 'error') {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center gap-4 px-6 text-center">
        <div className="text-5xl">⚠️</div>
        <h2 className="font-black text-lg text-gray-900">Payment Verification Failed</h2>
        <p className="text-sm text-gray-500">Your payment may have gone through. Check your email or contact us on WhatsApp.</p>
        {waNumber && (
          <button onClick={() => openSupport('')}
            className="bg-green-600 text-white font-black px-6 py-3 rounded-xl flex items-center gap-2">
            Contact Support on WhatsApp
          </button>
        )}
        <button onClick={() => router.push('/')} className="text-gray-400 text-sm font-bold">Go Home</button>
      </div>
    );
  }

  // ── HISTORY / LOOKUP SCREEN ──
  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-100 sticky top-0 z-40 px-4 py-4 flex items-center gap-3 max-w-[600px] mx-auto">
        <button onClick={() => router.push('/')} className="text-gray-400 font-black text-xs bg-gray-50 px-3 py-1.5 rounded-xl">← Home</button>
        <h1 className="font-black text-sm text-gray-950">My Orders</h1>
      </header>

      <main className="max-w-[600px] mx-auto px-4 py-6 space-y-5">
        {/* Fix 2: lookup by nickname, email, or phone */}
        <div className="bg-white rounded-2xl border border-gray-100 p-5 space-y-3">
          <h2 className="font-black text-xs uppercase tracking-wider text-gray-400">Find Your Orders</h2>
          <div className="flex gap-2">
            <input type="text" placeholder="Nickname, email, or phone"
              value={lookupVal} onChange={e => setLookupVal(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') lookupOrders(); }}
              className="flex-1 bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20" />
            <button onClick={lookupOrders} disabled={looking}
              className="bg-orange-600 hover:bg-orange-500 text-white font-black text-sm px-5 py-3 rounded-xl disabled:opacity-50 transition-colors">
              {looking ? '...' : 'Find'}
            </button>
          </div>
          <p className="text-[10px] text-gray-400">Enter your order nickname (e.g. swift-mango-42), email, or phone number.</p>
        </div>

        {state === 'history' && (
          orders.length === 0 ? (
            <div className="text-center py-12 space-y-3">
              <p className="text-gray-400 text-sm font-bold">No orders found.</p>
              {waNumber && (
                <button onClick={() => openSupport('')}
                  className="text-green-600 text-xs font-black flex items-center gap-1.5 mx-auto">
                  <svg width="14" height="14" fill="currentColor" viewBox="0 0 24 24"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413z"/></svg>
                  Contact Support
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-xs font-black text-gray-500 uppercase tracking-widest">{orders.length} Order{orders.length !== 1 ? 's' : ''} Found</p>
              {orders.map(order => {
                const cfg = statusConfig[order.status] || statusConfig.pending;
                const isExpanded = expandedId === order.id;
                const items = order.items || [];

                return (
                  <div key={order.id} className="bg-white border border-gray-100 rounded-2xl overflow-hidden">
                    <button
                      onClick={() => setExpandedId(isExpanded ? null : order.id)}
                      className="w-full p-4 flex items-center justify-between text-left"
                    >
                      <div>
                        <p className="font-black text-sm text-gray-950">
                          {items.length} item{items.length !== 1 ? 's' : ''} · ₦{(order.total_amount || 0).toLocaleString()}
                        </p>
                        {order.order_code && <p className="text-[10px] font-black text-orange-500">{order.order_code}</p>}
                        <p className="text-xs text-gray-400 mt-0.5">{timeAgo(order.created_at)}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={'text-xs font-black px-3 py-1 rounded-full border ' + cfg.color + ' ' + cfg.bg + ' ' + cfg.border}>
                          {cfg.label}
                        </span>
                        <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"
                          className={'text-gray-400 transition-transform ' + (isExpanded ? 'rotate-180' : '')}>
                          <path d="M6 9l6 6 6-6"/>
                        </svg>
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="border-t border-gray-50 px-4 pb-4 space-y-3 pt-3">
                        {/* Progress */}
                        <div className="flex items-center gap-1">
                          {steps.map((s, i) => (
                            <React.Fragment key={s.step}>
                              <div className={'w-6 h-6 rounded-full flex items-center justify-center text-xs ' + (s.step <= cfg.step ? 'bg-orange-100' : 'bg-gray-50')}>
                                <span className="text-orange-600">{stepIcons[s.step]}</span>
                              </div>
                              {i < steps.length - 1 && (
                                <div className={'flex-1 h-0.5 rounded ' + (steps[i+1].step <= cfg.step ? 'bg-orange-400' : 'bg-gray-100')} />
                              )}
                            </React.Fragment>
                          ))}
                        </div>
                        {/* Items */}
                        <div className="space-y-1">
                          {items.map((item, i) => (
                            <div key={i} className="flex justify-between text-xs text-gray-700">
                              <span>{item.quantity}× {item.name}</span>
                              <span className="font-bold">₦{((item.price || 0) * (item.quantity || 1)).toLocaleString()}</span>
                            </div>
                          ))}
                        </div>
                        <div className="text-xs text-gray-500 pt-1 border-t border-gray-50">
                          <p>{order.delivery_address}</p>
                        </div>
                        {/* Fix 10: WhatsApp support on each order */}
                        {waNumber && (
                          <button onClick={() => openSupport(order.order_code)}
                            className="w-full bg-green-50 text-green-700 font-black text-xs py-2.5 rounded-xl flex items-center justify-center gap-1.5">
                            <svg width="13" height="13" fill="currentColor" viewBox="0 0 24 24"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413z"/></svg>
                            Contact Support about this order
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )
        )}
      </main>
    </div>
  );
}

export default function OrdersPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-white flex items-center justify-center"><p className="text-gray-400">Loading...</p></div>}>
      <OrdersContent />
    </Suspense>
  );
}
