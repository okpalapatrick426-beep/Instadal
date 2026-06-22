"use client";
import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabaseClient';

// ─────────────────────────────────────────────────────────────────────────────
// Rider real-time order board
//
// Designed for a phone browser — large tap targets, minimal UI.
// Two actions per order: Picked Up → Delivered. That's it.
//
// Realtime: subscribes to orders WHERE rider_id = me
// New assignment → instant alert + sound
// ─────────────────────────────────────────────────────────────────────────────

function playSound() {
  try {
    const ctx  = new (window.AudioContext || window.webkitAudioContext)();
    const osc  = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain); gain.connect(ctx.destination);
    osc.frequency.setValueAtTime(520, ctx.currentTime);
    osc.frequency.setValueAtTime(780, ctx.currentTime + 0.1);
    osc.frequency.setValueAtTime(1040, ctx.currentTime + 0.2);
    gain.gain.setValueAtTime(0.35, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    osc.start(ctx.currentTime); osc.stop(ctx.currentTime + 0.6);
  } catch { /* silent */ }
}

function timeAgo(d) {
  if (!d) return '';
  const m = Math.floor((Date.now() - new Date(d)) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  return `${Math.floor(m / 60)}h ago`;
}

function StatusPill({ status }) {
  const cfg = {
    connecting: { dot: 'bg-yellow-500', label: 'connecting' },
    live:       { dot: 'bg-green-500',  label: 'live' },
    error:      { dot: 'bg-red-500',    label: 'reconnecting' },
  }[status] || { dot: 'bg-gray-500', label: status };
  return (
    <div className="flex items-center gap-1.5">
      <span className={`w-2 h-2 rounded-full ${cfg.dot} ${status === 'live' ? 'animate-pulse' : ''}`} />
      <span className="text-xs text-gray-500 font-bold">{cfg.label}</span>
    </div>
  );
}

function Toast({ toasts }) {
  return (
    <div className="fixed top-4 left-4 right-4 z-50 flex flex-col gap-2 pointer-events-none">
      {toasts.map(t => (
        <div key={t.id} className="bg-orange-600 text-white text-sm font-black px-4 py-3 rounded-xl shadow-xl text-center animate-slide-in">
          {t.message}
        </div>
      ))}
    </div>
  );
}

// ── Order card — big tap targets for phone use ────────────────────────────────
function OrderCard({ order, isNew, actioning, onAction }) {
  const [expanded, setExpanded] = useState(isNew); // auto-expand new orders

  const vendors = [...new Set(
    (order.order_slices || []).map(s => s.vendors?.name).filter(Boolean)
  )];

  const isActive    = order.status === 'ready' || order.status === 'out_for_delivery';
  const isDelivered = order.status === 'delivered';

  return (
    <div className={`border rounded-2xl overflow-hidden transition-all ${
      isNew        ? 'border-orange-500 bg-orange-950/20' :
      isDelivered  ? 'border-gray-800 bg-gray-900/50 opacity-60' :
      'border-gray-800 bg-gray-900'
    }`}>

      {/* Header row */}
      <div className="p-4 cursor-pointer" onClick={() => setExpanded(e => !e)}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap mb-2">
              {order.status === 'ready' && (
                <span className="text-xs font-black px-3 py-1 rounded-lg bg-purple-900/50 text-purple-300 border border-purple-800/50">
                  📦 Ready for pickup
                </span>
              )}
              {order.status === 'out_for_delivery' && (
                <span className="text-xs font-black px-3 py-1 rounded-lg bg-cyan-900/50 text-cyan-300 border border-cyan-800/50">
                  🛵 Out for delivery
                </span>
              )}
              {isDelivered && (
                <span className="text-xs font-black px-3 py-1 rounded-lg bg-gray-800 text-gray-500">
                  ✓ Delivered
                </span>
              )}
              {isNew && (
                <span className="text-xs font-black text-orange-300 bg-orange-900/50 px-2 py-0.5 rounded-md animate-pulse">NEW</span>
              )}
            </div>
            <p className="font-black text-white text-base">{order.customer_name}</p>
            <p className="text-gray-500 text-sm mt-0.5">
              {order.order_code && <span className="text-orange-400 mr-2">{order.order_code}</span>}
              ₦{Number(order.total_amount || 0).toLocaleString()} · {timeAgo(order.created_at)}
            </p>
          </div>
          <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"
            className={`text-gray-600 shrink-0 mt-1 transition-transform ${expanded ? 'rotate-180' : ''}`}>
            <path d="M6 9l6 6 6-6"/>
          </svg>
        </div>
      </div>

      {expanded && (
        <div className="border-t border-gray-800 p-4 space-y-4">

          {/* Pickup location */}
          {vendors.length > 0 && (
            <div className="bg-gray-800 rounded-xl p-3 space-y-1">
              <p className="text-[10px] font-black text-gray-500 uppercase tracking-wider mb-2">Pick up from</p>
              {(order.order_slices || []).map(slice => slice.vendors && (
                <div key={slice.id} className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-black text-white">{slice.vendors.name}</p>
                    {slice.vendors.zone && <p className="text-xs text-gray-500">{slice.vendors.zone}</p>}
                  </div>
                  {slice.vendors.phone && (
                    <a
                      href={`tel:${slice.vendors.phone}`}
                      className="text-xs font-black text-green-400 bg-green-900/30 px-3 py-1.5 rounded-lg"
                      onClick={e => e.stopPropagation()}
                    >
                      Call
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Deliver to */}
          <div className="bg-gray-800 rounded-xl p-3 space-y-1">
            <p className="text-[10px] font-black text-gray-500 uppercase tracking-wider mb-2">Deliver to</p>
            <p className="text-sm font-black text-white">{order.customer_name}</p>
            {order.nickname && <p className="text-orange-400 text-sm font-bold">"{order.nickname}"</p>}
            {order.delivery_address && <p className="text-gray-300 text-sm">{order.delivery_address}</p>}
            {order.city && <p className="text-gray-500 text-xs">{order.city}</p>}
            {order.customer_phone && (
              <a
                href={`tel:${order.customer_phone}`}
                className="inline-block mt-1 text-xs font-black text-green-400 bg-green-900/30 px-3 py-1.5 rounded-lg"
                onClick={e => e.stopPropagation()}
              >
                Call customer
              </a>
            )}
          </div>

          {/* Items summary */}
          <div>
            <p className="text-[10px] font-black text-gray-500 uppercase tracking-wider mb-2">Items</p>
            <div className="space-y-1">
              {(order.items || []).map((item, i) => (
                <div key={i} className="flex justify-between text-sm">
                  <span className="text-gray-300">{item.quantity || 1}× {item.name}</span>
                  <span className="text-gray-600">₦{Number(item.price || 0).toLocaleString()}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Action buttons — BIG for phone use */}
          {order.status === 'ready' && (
            <button
              onClick={() => onAction(order.id, 'picked_up')}
              disabled={actioning === order.id}
              className="w-full bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white font-black text-base py-5 rounded-2xl transition-colors flex items-center justify-center gap-2"
            >
              <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                <rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/>
                <circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>
              </svg>
              {actioning === order.id ? 'Updating…' : 'I picked this up'}
            </button>
          )}

          {order.status === 'out_for_delivery' && (
            <button
              onClick={() => onAction(order.id, 'delivered')}
              disabled={actioning === order.id}
              className="w-full bg-green-600 hover:bg-green-500 disabled:opacity-50 text-white font-black text-base py-5 rounded-2xl transition-colors flex items-center justify-center gap-2"
            >
              <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                <path d="M20 6L9 17l-5-5"/>
              </svg>
              {actioning === order.id ? 'Marking…' : 'Order delivered ✓'}
            </button>
          )}

          {isDelivered && (
            <p className="text-center text-sm font-black text-green-500">
              ✓ Delivered {timeAgo(order.delivered_at)}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Main page
// ─────────────────────────────────────────────────────────────────────────────
export default function RiderOrders() {
  const router = useRouter();

  const [orders,    setOrders]    = useState([]);
  const [rider,     setRider]     = useState(null);
  const [riderId,   setRiderId]   = useState(null);
  const [loading,   setLoading]   = useState(true);
  const [actioning, setActioning] = useState(null);
  const [rtStatus,  setRtStatus]  = useState('connecting');
  const [toasts,    setToasts]    = useState([]);
  const [newIds,    setNewIds]    = useState(new Set());

  const channelRef = useRef(null);

  const showToast = useCallback((msg) => {
    const id = Date.now();
    setToasts(p => [...p, { id, message: msg }]);
    setTimeout(() => setToasts(p => p.filter(t => t.id !== id)), 5000);
  }, []);

  const fetchOrders = useCallback(async () => {
    const r = await fetch('/api/rider/orders');
    if (r.status === 401) { router.push('/rider/login'); return null; }
    const d = await r.json();
    setOrders(d.orders || []);
    setRider(d.rider || null);
    setLoading(false);
    return d;
  }, [router]);

  // ── Boot ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    (async () => {
      const d = await fetchOrders();
      if (!d) return;

      // Get rider ID from cookie via a lightweight endpoint
      // We use the orders response's rider context; fetch /api/rider/me if needed
      // For now extract from first order or use a separate call
      const meRes = await fetch('/api/rider/orders');
      if (meRes.status === 401) return;

      // We need rider_id for the Realtime filter
      // Store it from a dedicated endpoint
      const meData = await meRes.json();
      const rid = meData.rider_id; // we'll add this field below

      if (!rid) return;
      setRiderId(rid);

      // ── Realtime: watch orders assigned to me ──────────────────────────
      const channel = supabaseBrowser
        .channel(`rider-orders-${rid}`)

        // New order assigned
        .on('postgres_changes', {
          event:  'UPDATE',
          schema: 'public',
          table:  'orders',
          filter: `rider_id=eq.${rid}`,
        }, async (payload) => {
          const updated = payload.new;

          // If this order wasn't in our list yet (newly assigned), add it
          setOrders(prev => {
            const exists = prev.find(o => o.id === updated.id);
            if (!exists) {
              // Trigger full fetch to get joins (vendor name, items etc)
              fetchOrders();
              return prev;
            }
            return prev.map(o => o.id === updated.id ? { ...o, ...updated } : o);
          });

          // Alert on new assignment (status becoming 'ready' with rider set)
          if (updated.status === 'ready') {
            setNewIds(prev => new Set([...prev, updated.id]));
            playSound();
            showToast(`🛵 New pickup assigned!`);
            setTimeout(() => setNewIds(prev => { const s = new Set(prev); s.delete(updated.id); return s; }), 10000);
          }
        })

        .subscribe((status) => {
          if (status === 'SUBSCRIBED')    setRtStatus('live');
          if (status === 'CLOSED')        setRtStatus('error');
          if (status === 'CHANNEL_ERROR') setRtStatus('error');
        });

      channelRef.current = channel;
    })();

    return () => {
      if (channelRef.current) supabaseBrowser.removeChannel(channelRef.current);
    };
  }, [fetchOrders, showToast]);

  // Auto-reconnect
  useEffect(() => {
    if (rtStatus !== 'error') return;
    const t = setTimeout(() => { setRtStatus('connecting'); channelRef.current?.subscribe(); }, 5000);
    return () => clearTimeout(t);
  }, [rtStatus]);

  // ── Actions ──────────────────────────────────────────────────────────────
  const handleAction = async (orderId, action) => {
    setActioning(orderId);
    const r = await fetch('/api/rider/orders', {
      method:  'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ orderId, action }),
    });
    const d = await r.json();
    setActioning(null);
    if (!d.success) { alert(d.error || 'Something went wrong'); return; }
    // Realtime UPDATE will patch state — but also do a local optimistic update
    setOrders(prev => prev.map(o => {
      if (o.id !== orderId) return o;
      if (action === 'picked_up') return { ...o, status: 'out_for_delivery', picked_up_at: new Date().toISOString() };
      if (action === 'delivered') return { ...o, status: 'delivered', delivered_at: new Date().toISOString() };
      return o;
    }));
  };

  const logout = async () => {
    await fetch('/api/rider/logout', { method: 'POST' });
    router.push('/rider/login');
  };

  const active    = orders.filter(o => o.status !== 'delivered');
  const delivered = orders.filter(o => o.status === 'delivered');

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <Toast toasts={toasts} />

      {/* Header */}
      <header className="border-b border-gray-800 px-4 py-4 flex items-center justify-between sticky top-0 bg-gray-950/95 backdrop-blur z-10">
        <div className="flex items-center gap-3">
          <img src="/logo.jpeg" alt="Instadal" className="h-7 w-auto object-contain" />
          <div>
            <p className="text-sm font-black text-white">{rider?.name || 'Rider'}</p>
            {rider?.zone && <p className="text-[10px] text-gray-500">{rider.zone}</p>}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <StatusPill status={rtStatus} />
          <button onClick={logout} className="text-xs font-black text-gray-600 hover:text-red-400 transition-colors">
            Sign out
          </button>
        </div>
      </header>

      <main className="max-w-lg mx-auto px-4 py-5 space-y-6">

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="w-8 h-8 border-2 border-orange-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : (
          <>
            {/* Active orders */}
            <div className="space-y-3">
              {active.length === 0 ? (
                <div className="text-center py-16 space-y-2">
                  <p className="text-4xl">🛵</p>
                  <p className="text-gray-400 font-black">No active orders</p>
                  <p className="text-gray-600 text-sm">You'll get an alert when a pickup is assigned.</p>
                </div>
              ) : (
                <>
                  <p className="text-xs font-black text-gray-500 uppercase tracking-wider">{active.length} active</p>
                  {active.map(order => (
                    <OrderCard
                      key={order.id}
                      order={order}
                      isNew={newIds.has(order.id)}
                      actioning={actioning}
                      onAction={handleAction}
                    />
                  ))}
                </>
              )}
            </div>

            {/* Delivered today */}
            {delivered.length > 0 && (
              <div className="space-y-3">
                <p className="text-xs font-black text-gray-600 uppercase tracking-wider">Delivered today ({delivered.length})</p>
                {delivered.map(order => (
                  <OrderCard
                    key={order.id}
                    order={order}
                    isNew={false}
                    actioning={actioning}
                    onAction={handleAction}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </main>

      <style jsx global>{`
        @keyframes slide-in {
          from { opacity: 0; transform: translateY(-10px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        .animate-slide-in { animation: slide-in 0.2s ease-out; }
      `}</style>
    </div>
  );
}
