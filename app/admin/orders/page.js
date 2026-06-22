"use client";
import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabaseClient';

// ─────────────────────────────────────────────────────────────────────────────
// Real-time order queue
//
// Strategy:
//   1. On mount: fetch all orders via /api/admin/orders (auth-gated, zone-scoped)
//   2. Subscribe to Supabase Realtime on the `orders` table for INSERT + UPDATE
//   3. On INSERT: prepend new order to the top of the list + play sound + toast
//   4. On UPDATE: patch just that order in state — no full refetch
//   5. Order slices arrive via a second subscription on `order_slices`
//   6. setInterval polling is GONE — zero wasted HTTP requests
// ─────────────────────────────────────────────────────────────────────────────

const STATUS_COLORS = {
  pending:          'bg-yellow-900/40 text-yellow-400 border-yellow-800/40',
  processing:       'bg-blue-900/40 text-blue-400 border-blue-800/40',
  confirmed:        'bg-orange-900/40 text-orange-400 border-orange-800/40',
  ready:            'bg-purple-900/40 text-purple-400 border-purple-800/40',
  out_for_delivery: 'bg-cyan-900/40 text-cyan-400 border-cyan-800/40',
  delivered:        'bg-gray-800 text-gray-500 border-gray-700',
  cancelled:        'bg-red-900/40 text-red-400 border-red-800/40',
};
const SLICE_COLORS = {
  pending: 'text-gray-500', sent: 'text-blue-400', seen: 'text-purple-400',
  confirmed: 'text-orange-400', ready: 'text-green-400', issue: 'text-red-400',
};
const FLOW_STEPS  = ['pending','processing','confirmed','ready','out_for_delivery','delivered'];
const FLOW_LABELS = {
  pending:'Pending', processing:'Pushed', confirmed:'Confirmed',
  ready:'Ready', out_for_delivery:'On the way', delivered:'Delivered',
};
const FILTERS = ['all','pending','processing','confirmed','ready','out_for_delivery','delivered','cancelled'];

function timeAgo(d) {
  if (!d) return '';
  const m = Math.floor((Date.now() - new Date(d)) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

// ── Tiny alert sound via Web Audio API ───────────────────────────────────────
function playNewOrderSound() {
  try {
    const ctx  = new (window.AudioContext || window.webkitAudioContext)();
    const osc  = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.setValueAtTime(1100, ctx.currentTime + 0.1);
    gain.gain.setValueAtTime(0.3, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.4);
  } catch { /* browser may block autoplay — silent fail */ }
}

// ── Toast notification ────────────────────────────────────────────────────────
function Toast({ toasts }) {
  return (
    <div className="fixed top-4 right-4 z-50 flex flex-col gap-2 pointer-events-none">
      {toasts.map(t => (
        <div key={t.id}
          className="bg-orange-600 text-white text-sm font-black px-4 py-3 rounded-xl shadow-xl animate-slide-in max-w-xs">
          {t.message}
        </div>
      ))}
    </div>
  );
}

// ── Connection status pill ────────────────────────────────────────────────────
function StatusPill({ status }) {
  const cfg = {
    connecting: { color: 'bg-yellow-500', label: 'connecting' },
    live:       { color: 'bg-green-500',  label: 'live' },
    error:      { color: 'bg-red-500',    label: 'reconnecting' },
  }[status] || { color: 'bg-gray-500', label: status };
  return (
    <div className="flex items-center gap-1.5">
      <span className={`w-1.5 h-1.5 rounded-full ${cfg.color} ${status === 'live' ? 'animate-pulse' : ''}`} />
      <span className="text-[10px] text-gray-500 font-bold">{cfg.label}</span>
    </div>
  );
}

// ── Order card ────────────────────────────────────────────────────────────────
function OrderCard({ order, isNew, expanded, onToggle, onPush, onStatus, onWhatsApp, onChase, pushing, actioning, sendingWa }) {
  return (
    <div className={`border rounded-2xl overflow-hidden transition-all duration-300 ${
      isNew ? 'border-orange-500 bg-orange-950/20' : 'border-gray-800 bg-gray-900'
    }`}>
      {/* Summary row */}
      <div className="p-4 cursor-pointer flex items-start justify-between gap-3" onClick={onToggle}>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <span className={`text-[10px] font-black px-2 py-0.5 rounded-md uppercase border ${STATUS_COLORS[order.status] || 'bg-gray-800 text-gray-400 border-gray-700'}`}>
              {order.status === 'out_for_delivery' ? 'On the way' : order.status}
            </span>
            {order.order_code && (
              <span className="text-[10px] font-black text-orange-400">{order.order_code}</span>
            )}
            {isNew && (
              <span className="text-[10px] font-black text-orange-300 bg-orange-900/50 px-2 py-0.5 rounded-md animate-pulse">NEW</span>
            )}
            {order.pending_whatsapp_message && !order.whatsapp_sent && (
              <span className="text-[10px] font-black text-green-400 bg-green-900/30 px-2 py-0.5 rounded-md">WA pending</span>
            )}
          </div>
          <p className="font-black text-sm text-white truncate">{order.customer_name || order.customer_email}</p>
          <p className="text-xs text-gray-500">{order.city} · ₦{Number(order.total_amount || 0).toLocaleString()} · {timeAgo(order.created_at)}</p>
        </div>
        <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"
          className={`text-gray-500 transition-transform shrink-0 mt-1 ${expanded ? 'rotate-180' : ''}`}>
          <path d="M6 9l6 6 6-6"/>
        </svg>
      </div>

      {/* Expanded detail */}
      {expanded && (
        <div className="border-t border-gray-800 p-4 space-y-4">

          {/* Flow progress */}
          <div>
            <p className="text-[10px] font-black text-gray-500 uppercase tracking-wider mb-2">Flow</p>
            <div className="flex items-center gap-1 overflow-x-auto pb-1">
              {FLOW_STEPS.map((step, i) => {
                const stepIdx = FLOW_STEPS.indexOf(order.status);
                const done    = i <= stepIdx;
                return (
                  <div key={step} className="flex items-center gap-1 shrink-0">
                    <div className={`w-2 h-2 rounded-full ${done ? 'bg-orange-500' : 'bg-gray-700'}`} />
                    <span className={`text-[9px] font-black ${done ? 'text-orange-400' : 'text-gray-600'}`}>{FLOW_LABELS[step]}</span>
                    {i < FLOW_STEPS.length - 1 && <div className={`w-3 h-px ${i < stepIdx ? 'bg-orange-500' : 'bg-gray-700'}`} />}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Items */}
          <div>
            <p className="text-[10px] font-black text-gray-500 uppercase tracking-wider mb-2">Items</p>
            <div className="space-y-1">
              {(order.items || []).map((item, i) => (
                <div key={i} className="flex justify-between text-xs">
                  <span className="text-gray-300">{item.quantity || 1}× {item.name}</span>
                  <span className="text-gray-500">₦{Number(item.price || 0).toLocaleString()}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Vendor slices */}
          {(order.order_slices || []).length > 0 && (
            <div>
              <p className="text-[10px] font-black text-gray-500 uppercase tracking-wider mb-2">Vendors</p>
              <div className="space-y-2">
                {order.order_slices.map(slice => (
                  <div key={slice.id} className="bg-gray-800 rounded-xl p-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-black text-white truncate">{slice.vendors?.name || 'Unknown'}</p>
                      <p className="text-[10px] text-gray-500">₦{Number(slice.subtotal || 0).toLocaleString()}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className={`text-[10px] font-black uppercase ${SLICE_COLORS[slice.status] || 'text-gray-500'}`}>{slice.status}</span>
                      {(slice.status === 'sent' || slice.status === 'seen') && (
                        <button onClick={() => onChase(slice)}
                          className="text-[10px] font-black text-green-400 bg-green-900/30 px-2 py-1 rounded-lg">
                          Chase
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Customer */}
          <div className="bg-gray-800 rounded-xl p-3 space-y-0.5 text-xs">
            <p className="text-[10px] font-black text-gray-500 uppercase tracking-wider mb-1.5">Customer</p>
            <p className="text-gray-300">{order.customer_name}</p>
            {order.customer_email && <p className="text-gray-500">{order.customer_email}</p>}
            {order.customer_phone && <p className="text-gray-500">{order.customer_phone}</p>}
            {order.delivery_address && <p className="text-gray-400 mt-1">{order.delivery_address}</p>}
            {order.nickname && <p className="text-orange-400 font-black">Nickname: {order.nickname}</p>}
          </div>

          {/* WhatsApp */}
          {order.pending_whatsapp_message && !order.whatsapp_sent && (
            <button onClick={() => onWhatsApp(order)} disabled={sendingWa === order.id}
              className="w-full bg-green-700 hover:bg-green-600 text-white font-black text-sm py-3 rounded-xl transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
              <svg width="15" height="15" fill="currentColor" viewBox="0 0 24 24"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413z"/></svg>
              {sendingWa === order.id ? 'Opening…' : `Send WA to ${order.customer_name?.split(' ')[0] || 'Customer'}`}
            </button>
          )}
          {order.whatsapp_sent && (
            <p className="text-center text-xs font-black text-green-500">✓ WhatsApp sent</p>
          )}

          {/* Action buttons */}
          {order.status === 'pending' && (
            <button onClick={() => onPush(order)} disabled={pushing === order.id}
              className="w-full bg-orange-600 hover:bg-orange-500 text-white font-black text-sm py-3 rounded-xl transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
              <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
              {pushing === order.id ? 'Pushing…' : 'Push to Vendors'}
            </button>
          )}
          {order.status === 'processing' && (
            <div className="bg-blue-900/20 border border-blue-800/30 rounded-xl p-3 text-center">
              <p className="text-xs font-black text-blue-400">⏳ Waiting for vendor to confirm</p>
            </div>
          )}
          {order.status === 'confirmed' && (
            <div className="bg-orange-900/20 border border-orange-800/30 rounded-xl p-3 text-center">
              <p className="text-xs font-black text-orange-400 flex items-center gap-1.5">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>
                Waiting for vendor to mark ready
              </p>
            </div>
          )}
          {order.status === 'ready' && (
            <button onClick={() => onStatus(order.id, 'out_for_delivery')} disabled={actioning === order.id + 'out_for_delivery'}
              className="w-full bg-cyan-700 hover:bg-cyan-600 text-white font-black text-sm py-3 rounded-xl transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
              <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>
              {actioning === order.id + 'out_for_delivery' ? 'Updating…' : 'Picked Up — Out for Delivery'}
            </button>
          )}
          {order.status === 'out_for_delivery' && (
            <button onClick={() => onStatus(order.id, 'delivered')} disabled={actioning === order.id + 'delivered'}
              className="w-full bg-green-700 hover:bg-green-600 text-white font-black text-sm py-3 rounded-xl transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
              <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5"/></svg>
              {actioning === order.id + 'delivered' ? 'Marking…' : '✓ Mark as Delivered'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Main page
// ─────────────────────────────────────────────────────────────────────────────
export default function AdminOrders() {
  const router = useRouter();

  const [orders,      setOrders]      = useState([]);
  const [loading,     setLoading]     = useState(true);
  const [expanded,    setExpanded]    = useState(null);
  const [pushing,     setPushing]     = useState(null);
  const [actioning,   setActioning]   = useState(null);
  const [sendingWa,   setSendingWa]   = useState(null);
  const [filter,      setFilter]      = useState('all');
  const [confirmPush, setConfirmPush] = useState(null);
  const [realtimeStatus, setRealtimeStatus] = useState('connecting');
  const [toasts,      setToasts]      = useState([]);
  const [newOrderIds, setNewOrderIds] = useState(new Set());

  const channelRef = useRef(null);

  // ── Toast helper ────────────────────────────────────────────────────────────
  const showToast = useCallback((message) => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, message }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 4000);
  }, []);

  // ── Initial fetch ───────────────────────────────────────────────────────────
  const fetchOrders = useCallback(async () => {
    const r = await fetch('/api/admin/orders');
    if (r.status === 401) { router.push('/admin/login'); return; }
    const d = await r.json();
    setOrders(d.orders || []);
    setLoading(false);
  }, [router]);

  // ── Realtime subscription ───────────────────────────────────────────────────
  useEffect(() => {
    fetchOrders();

    const channel = supabaseBrowser
      .channel('admin-order-queue', {
        config: { broadcast: { self: false } },
      })

      // New order landed
      .on('postgres_changes', {
        event:  'INSERT',
        schema: 'public',
        table:  'orders',
      }, (payload) => {
        const newOrder = { ...payload.new, order_slices: [], items: payload.new.items || [] };
        setOrders(prev => [newOrder, ...prev]);
        setNewOrderIds(prev => new Set([...prev, newOrder.id]));
        playNewOrderSound();
        showToast(`🛎 New order from ${newOrder.customer_name || 'Customer'} — ₦${Number(newOrder.total_amount || 0).toLocaleString()}`);
        // Clear NEW badge after 8 seconds
        setTimeout(() => setNewOrderIds(prev => { const s = new Set(prev); s.delete(newOrder.id); return s; }), 8000);
      })

      // Order status changed (vendor confirmed, admin updated, etc.)
      .on('postgres_changes', {
        event:  'UPDATE',
        schema: 'public',
        table:  'orders',
      }, (payload) => {
        setOrders(prev => prev.map(o =>
          o.id === payload.new.id
            ? { ...o, ...payload.new }  // patch only changed fields, keep order_slices in state
            : o
        ));
      })

      // Vendor slice updated (sent → seen → confirmed → ready)
      .on('postgres_changes', {
        event:  '*',
        schema: 'public',
        table:  'order_slices',
      }, (payload) => {
        const slice = payload.new;
        setOrders(prev => prev.map(o => {
          if (o.id !== slice.order_id) return o;
          const existing = o.order_slices || [];
          const idx      = existing.findIndex(s => s.id === slice.id);
          const updated  = idx >= 0
            ? existing.map((s, i) => i === idx ? { ...s, ...slice } : s)
            : [...existing, slice];
          return { ...o, order_slices: updated };
        }));

        // Notify admin when vendor confirms or marks ready
        if (payload.new.status === 'confirmed') {
          showToast(`✓ Vendor confirmed order`);
        }
        if (payload.new.status === 'ready') {
          playNewOrderSound();
          showToast(`Order ready for pickup!`);
        }
      })

      .subscribe((status) => {
        if (status === 'SUBSCRIBED')   setRealtimeStatus('live');
        if (status === 'CLOSED')       setRealtimeStatus('error');
        if (status === 'CHANNEL_ERROR') setRealtimeStatus('error');
      });

    channelRef.current = channel;

    return () => {
      supabaseBrowser.removeChannel(channel);
    };
  }, [fetchOrders, showToast]);

  // ── Auto-reconnect on error ─────────────────────────────────────────────────
  useEffect(() => {
    if (realtimeStatus !== 'error') return;
    const t = setTimeout(() => {
      setRealtimeStatus('connecting');
      channelRef.current?.subscribe();
    }, 5000);
    return () => clearTimeout(t);
  }, [realtimeStatus]);

  // ── Actions ─────────────────────────────────────────────────────────────────
  const pushToVendors = async (order) => {
    setConfirmPush(null);
    setPushing(order.id);
    const r = await fetch('/api/admin/orders/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: order.id }),
    });
    const d = await r.json();
    setPushing(null);
    if (!d.success) alert(d.error || 'Push failed');
    // No fetchOrders() — Realtime UPDATE will patch state automatically
  };

  const updateOrderStatus = async (orderId, status) => {
    setActioning(orderId + status);
    await fetch('/api/admin/orders', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId, status }),
    });
    setActioning(null);
    // No fetchOrders() — Realtime UPDATE will patch state automatically
  };

  const sendWhatsApp = async (order) => {
    if (!order.pending_whatsapp_message || !order.customer_phone) return;
    setSendingWa(order.id);
    const phone     = order.customer_phone.replace(/\D/g, '');
    const intlPhone = phone.startsWith('0') ? '234' + phone.slice(1) : phone.startsWith('234') ? phone : '234' + phone;
    window.open(`https://wa.me/${intlPhone}?text=${encodeURIComponent(order.pending_whatsapp_message)}`, '_blank');
    await fetch('/api/admin/orders', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: order.id, action: 'whatsapp_sent' }),
    });
    setSendingWa(null);
  };

  const handleChase = (slice) => {
    const phone     = (slice.vendors?.phone || '').replace(/\D/g, '');
    const intlPhone = phone.startsWith('0') ? '234' + phone.slice(1) : phone;
    const msg       = `Hi ${slice.vendors?.name || 'Vendor'}, you have a new order on Instadal. Please check your portal.`;
    window.open(`https://wa.me/${intlPhone}?text=${encodeURIComponent(msg)}`, '_blank');
  };

  // ── Filter + counts ─────────────────────────────────────────────────────────
  const countByStatus = orders.reduce((acc, o) => {
    acc[o.status] = (acc[o.status] || 0) + 1;
    return acc;
  }, {});

  const filtered = filter === 'all' ? orders : orders.filter(o => o.status === filter);

  // Active orders (not delivered/cancelled) — highlight count in header
  const activeCount = orders.filter(o => !['delivered','cancelled'].includes(o.status)).length;

  return (
    <div className="min-h-screen bg-gray-950 text-white">

      {/* Toast layer */}
      <Toast toasts={toasts} />

      {/* Push confirm modal */}
      {confirmPush && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 px-4">
          <div className="bg-gray-900 border border-gray-700 rounded-2xl p-6 max-w-sm w-full space-y-4">
            <h3 className="font-black text-white">Push to Vendors?</h3>
            <p className="text-gray-400 text-sm">
              Send order <span className="text-orange-400 font-black">{confirmPush.order_code}</span> to vendors now.
            </p>
            <div className="flex gap-3">
              <button onClick={() => setConfirmPush(null)} className="flex-1 bg-gray-800 text-gray-300 font-black text-sm py-3 rounded-xl">Cancel</button>
              <button onClick={() => pushToVendors(confirmPush)} className="flex-1 bg-orange-600 hover:bg-orange-500 text-white font-black text-sm py-3 rounded-xl">Yes, Push</button>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <header className="border-b border-gray-800 px-4 py-3 flex items-center justify-between sticky top-0 bg-gray-950/95 backdrop-blur z-10">
        <div className="flex items-center gap-3">
          <button onClick={() => router.push('/admin/dashboard')} className="text-gray-400 hover:text-white p-1">
            <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
          </button>
          <img src="/logo.jpeg" alt="Instadal" className="h-7 w-auto object-contain" />
          <span className="text-xs font-black tracking-widest text-gray-500 uppercase">Orders</span>
          {activeCount > 0 && (
            <span className="bg-orange-600 text-white text-[10px] font-black px-2 py-0.5 rounded-full">{activeCount} active</span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <StatusPill status={realtimeStatus} />
          <button onClick={fetchOrders} className="text-gray-500 hover:text-white p-1.5">
            <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
          </button>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-5 space-y-5">
        <div>
          <h1 className="text-xl font-black">Order queue</h1>
          <p className="text-gray-500 text-xs mt-0.5">{orders.length} total · {filtered.length} shown</p>
        </div>

        {/* Filter tabs */}
        <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
          {FILTERS.map(f => {
            const count = f === 'all' ? orders.length : (countByStatus[f] || 0);
            return (
              <button key={f} onClick={() => setFilter(f)}
                className={`text-xs font-black px-3 py-1.5 rounded-lg whitespace-nowrap capitalize transition-colors flex items-center gap-1.5 ${
                  filter === f ? 'bg-orange-600 text-white' : 'bg-gray-900 text-gray-500 hover:text-white'
                }`}>
                {f === 'out_for_delivery' ? 'On the way' : f}
                {count > 0 && (
                  <span className={`text-[9px] font-black px-1.5 py-0.5 rounded-full ${filter === f ? 'bg-orange-800 text-orange-200' : 'bg-gray-800 text-gray-400'}`}>
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Order list */}
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <div className="w-6 h-6 border-2 border-orange-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16">
            <p className="text-gray-500 text-sm">No orders here.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map(order => (
              <OrderCard
                key={order.id}
                order={order}
                isNew={newOrderIds.has(order.id)}
                expanded={expanded === order.id}
                onToggle={() => setExpanded(expanded === order.id ? null : order.id)}
                onPush={(o) => setConfirmPush(o)}
                onStatus={updateOrderStatus}
                onWhatsApp={sendWhatsApp}
                onChase={handleChase}
                pushing={pushing}
                actioning={actioning}
                sendingWa={sendingWa}
              />
            ))}
          </div>
        )}
      </main>

      <style jsx global>{`
        .no-scrollbar::-webkit-scrollbar { display: none; }
        .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
        @keyframes slide-in {
          from { opacity: 0; transform: translateX(100%); }
          to   { opacity: 1; transform: translateX(0); }
        }
        .animate-slide-in { animation: slide-in 0.25s ease-out; }
      `}</style>
    </div>
  );
}
