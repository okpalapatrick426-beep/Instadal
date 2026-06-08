"use client";
import React, { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

const statusConfig = {
  pending:    { label: 'Order Received',    color: 'text-yellow-600', bg: 'bg-yellow-50',  border: 'border-yellow-200', step: 1 },
  processing: { label: 'Being Prepared',    color: 'text-blue-600',   bg: 'bg-blue-50',    border: 'border-blue-200',   step: 2 },
  ready:      { label: 'Ready for Pickup',  color: 'text-purple-600', bg: 'bg-purple-50',  border: 'border-purple-200', step: 3 },
  delivered:  { label: 'Delivered',         color: 'text-green-600',  bg: 'bg-green-50',   border: 'border-green-200',  step: 4 },
  cancelled:  { label: 'Cancelled',         color: 'text-red-600',    bg: 'bg-red-50',     border: 'border-red-200',    step: 0 },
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
  const router = useRouter();
  const searchParams = useSearchParams();
  const [state, setState] = useState('idle'); // idle | verifying | success | error | history
  const [newOrder, setNewOrder] = useState(null);
  const [orders, setOrders] = useState([]);
  const [lookupVal, setLookupVal] = useState('');
  const [looking, setLooking] = useState(false);
  const [expandedId, setExpandedId] = useState(null);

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
      body: JSON.stringify({
        reference,
        customerName: pending.customerName,
        customerEmail: pending.customerEmail,
        customerPhone: pending.customerPhone,
        deliveryAddress: pending.deliveryAddress,
        city: pending.city,
        items: pending.items,
        subtotal: pending.subtotal,
        deliveryFee: pending.deliveryFee,
        total: pending.total,
      }),
    })
      .then(r => r.json())
      .then(d => {
        if (d.success) {
          setNewOrder({ ...pending, id: d.order?.id, status: 'pending' });
          setState('success');
          localStorage.removeItem('instadal_pending_order');
          // Save email/phone for history lookup
          if (pending.customerEmail) localStorage.setItem('instadal_customer_email', pending.customerEmail);
          if (pending.customerPhone) localStorage.setItem('instadal_customer_phone', pending.customerPhone);
        } else {
          setState('error');
        }
      })
      .catch(() => setState('error'));
  }, [searchParams]);

  const [pollingOrderId, setPollingOrderId] = useState(null);

  // Poll for order status updates every 30s when viewing a specific order
  useEffect(() => {
    if (!pollingOrderId || state !== 'history') return;
    const interval = setInterval(async () => {
      const res = await fetch('/api/orders?id=' + pollingOrderId);
      const data = await res.json();
      if (data.order) {
        setOrders(prev => prev.map(o => o.id === pollingOrderId ? { ...o, status: data.order.status } : o));
      }
    }, 30000);
    return () => clearInterval(interval);
  }, [pollingOrderId, state]);

  // Pre-fill lookup field from saved email/phone
  useEffect(() => {
    const saved = localStorage.getItem('instadal_customer_email') || localStorage.getItem('instadal_customer_phone');
    if (saved) setLookupVal(saved);
  }, []);

  const lookupOrders = async () => {
    if (!lookupVal.trim()) return;
    setLooking(true);
    const isEmail = lookupVal.includes('@');
    const param = isEmail ? 'email=' + encodeURIComponent(lookupVal) : 'phone=' + encodeURIComponent(lookupVal);
    const res = await fetch('/api/orders?' + param);
    const data = await res.json();
    setOrders(data.orders || []);
    setState('history');
    setLooking(false);
  };

  // ── SUCCESS / CONFIRMATION SCREEN ──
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

  if (state === 'success' && newOrder) {
    return (
      <div className="min-h-screen bg-white">
        <div className="max-w-[600px] mx-auto px-4 py-8 space-y-6">
          {/* Big celebration header */}
          <div className="text-center space-y-3 pt-4">
            <div className="w-20 h-20 bg-orange-100 rounded-full flex items-center justify-center mx-auto">
            <svg width="40" height="40" fill="none" stroke="#ea580c" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>
          </div>
            <h1 className="font-black text-2xl text-gray-950 tracking-tight">Order Confirmed!</h1>
            <p className="text-gray-500 text-sm">
              Your order is in! We&apos;re on it — expect it in <span className="font-black text-orange-600">30–45 mins</span>.
            </p>
          </div>

          {/* Order summary card */}
          <div className="bg-orange-50 border border-orange-100 rounded-3xl p-5 space-y-3">
            <div className="flex justify-between items-center">
              <span className="text-xs font-black text-gray-500 uppercase tracking-widest">Order Summary</span>
              <span className="text-xs font-black text-orange-600 bg-orange-100 px-3 py-1 rounded-full">Pending</span>
            </div>
            {newOrder.orderCode && (
              <div className="bg-orange-100 rounded-xl px-3 py-2 flex items-center justify-between">
                <span className="text-xs font-black text-orange-700 uppercase tracking-widest">Your Order Code</span>
                <span className="text-lg font-black text-orange-800 tracking-widest">{newOrder.orderCode}</span>
              </div>
            )}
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

          {/* Progress tracker */}
          <div className="bg-white border border-gray-100 rounded-3xl p-5">
            <p className="text-xs font-black text-gray-500 uppercase tracking-widest mb-5">Order Progress</p>
            <div className="flex items-center justify-between">
              {steps.map((s, i) => {
                const currentStep = statusConfig[newOrder.status]?.step || 1;
                const done = s.step <= currentStep;
                return (
                  <React.Fragment key={s.step}>
                    <div className="flex flex-col items-center gap-1.5">
                      <div className={'w-10 h-10 rounded-full flex items-center justify-center text-lg transition-all ' + (done ? 'bg-orange-100' : 'bg-gray-50')}>
                        <span className='text-orange-600'>{stepIcons[s.step]}</span>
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

          {/* Delivery info */}
          <div className="bg-gray-50 rounded-2xl p-4 space-y-1.5">
            <p className="text-xs font-black text-gray-500 uppercase tracking-widest mb-2">Delivery Info</p>
            <p className="text-sm text-gray-700"><span className="font-black">Name:</span> {newOrder.customerName}</p>
            <p className="text-sm text-gray-700"><span className="font-black">Phone:</span> {newOrder.customerPhone}</p>
            <p className="text-sm text-gray-700"><span className="font-black">Address:</span> {newOrder.deliveryAddress}</p>
          </div>

          <div className="space-y-3">
            <button onClick={() => { setState('history'); lookupOrders(); }}
              className="w-full bg-orange-600 hover:bg-orange-500 text-white font-black py-4 rounded-2xl transition-colors">
              Track My Orders
            </button>
            <button onClick={() => router.push('/')}
              className="w-full bg-gray-50 hover:bg-gray-100 text-gray-700 font-black py-3 rounded-2xl transition-colors text-sm">
              Back to Home
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (state === 'error') {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center gap-4 px-6 text-center">
        <div className="text-5xl">⚠️</div>
        <h2 className="font-black text-lg text-gray-900">Payment Verification Failed</h2>
        <p className="text-sm text-gray-500">Your payment may have gone through. Check your email or contact us on WhatsApp.</p>
        <button onClick={() => router.push('/')} className="bg-orange-600 text-white font-black px-6 py-3 rounded-xl">Go Home</button>
      </div>
    );
  }

  // ── ORDER HISTORY / LOOKUP SCREEN ──
  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-100 sticky top-0 z-40 px-4 py-4 flex items-center gap-3 max-w-[600px] mx-auto">
        <button onClick={() => router.push('/')} className="text-gray-400 font-black text-xs bg-gray-50 px-3 py-1.5 rounded-xl">← Home</button>
        <h1 className="font-black text-sm text-gray-950">My Orders</h1>
      </header>

      <main className="max-w-[600px] mx-auto px-4 py-6 space-y-5">
        {/* Lookup form */}
        <div className="bg-white rounded-2xl border border-gray-100 p-5 space-y-3">
          <h2 className="font-black text-xs uppercase tracking-wider text-gray-400">Find Your Orders</h2>
          <div className="flex gap-2">
            <input type="text" placeholder="Your email or phone number"
              value={lookupVal} onChange={e => setLookupVal(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') lookupOrders(); }}
              className="flex-1 bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20" />
            <button onClick={lookupOrders} disabled={looking}
              className="bg-orange-600 hover:bg-orange-500 text-white font-black text-sm px-5 py-3 rounded-xl disabled:opacity-50 transition-colors">
              {looking ? '...' : 'Find'}
            </button>
          </div>
        </div>

        {/* Orders list */}
        {state === 'history' && (
          orders.length === 0 ? (
            <div className="text-center py-12">
              <p className="text-gray-400 text-sm font-bold">No orders found for that email/phone.</p>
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
                    <button onClick={() => { const next = isExpanded ? null : order.id; setExpandedId(next); setPollingOrderId(next); }}
                      className="w-full p-4 flex items-center justify-between text-left">
                      <div>
                        <p className="font-black text-sm text-gray-950">
                          {items.length} item{items.length !== 1 ? 's' : ''} · ₦{(order.total_amount || 0).toLocaleString()}
                        </p>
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
                        {/* Progress bar */}
                        <div className="flex items-center gap-1">
                          {steps.map((s, i) => (
                            <React.Fragment key={s.step}>
                              <div className={'w-6 h-6 rounded-full flex items-center justify-center text-xs ' + (s.step <= cfg.step ? 'bg-orange-100' : 'bg-gray-50')}>
                                <span className='text-orange-600'>{stepIcons[s.step]}</span>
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

                        <div className="text-xs text-gray-500 space-y-0.5 pt-1 border-t border-gray-50">
                          <p>{order.delivery_address}</p>
                          <p className="text-gray-400">Ref: {order.paystack_reference}</p>
                        </div>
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