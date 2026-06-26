"use client";
import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabaseClient';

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
  pending:'text-gray-500', sent:'text-blue-400', seen:'text-purple-400',
  confirmed:'text-orange-400', ready:'text-green-400', issue:'text-red-400',
};
const FLOW_STEPS  = ['pending','processing','confirmed','ready','out_for_delivery','delivered'];
const FLOW_LABELS = {
  pending:'Paid', processing:'Sent to Vendors', confirmed:'Vendor Confirmed',
  ready:'Ready', out_for_delivery:'Picked Up', delivered:'Delivered'
};
const FILTERS = ['all','pending','processing','confirmed','ready','out_for_delivery','delivered','cancelled'];

function timeAgo(d) {
  if (!d) return '';
  const m = Math.floor((Date.now() - new Date(d)) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h ago` : `${Math.floor(h/24)}d ago`;
}

function playNewOrderSound() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator(); const gain = ctx.createGain();
    osc.connect(gain); gain.connect(ctx.destination);
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.setValueAtTime(1100, ctx.currentTime + 0.1);
    gain.gain.setValueAtTime(0.3, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
    osc.start(ctx.currentTime); osc.stop(ctx.currentTime + 0.4);
  } catch { }
}

function Toast({ toasts }) {
  return (
    <div className="fixed top-4 right-4 z-50 flex flex-col gap-2 pointer-events-none">
      {toasts.map(t => (
        <div key={t.id} className="bg-orange-600 text-white text-sm font-black px-4 py-3 rounded-xl shadow-xl animate-slide-in max-w-xs">
          {t.message}
        </div>
      ))}
    </div>
  );
}

function StatusPill({ status }) {
  const cfg = {
    connecting:{dot:'bg-yellow-500',label:'connecting'},
    live:{dot:'bg-green-500',label:'live'},
    error:{dot:'bg-red-500',label:'reconnecting'}
  }[status] || {dot:'bg-gray-500',label:status};
  return (
    <div className="flex items-center gap-1.5">
      <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot} ${status==='live'?'animate-pulse':''}`} />
      <span className="text-[10px] text-gray-500 font-bold">{cfg.label}</span>
    </div>
  );
}

function AssignRiderModal({ order, riders, onAssign, onClose, assigning }) {
  return (
    <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center px-4">
      <div className="bg-gray-950 border border-gray-800 rounded-2xl w-full max-w-sm p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-black text-white">Assign Rider</h3>
          <button onClick={onClose} className="text-gray-500 hover:text-white text-xs">Cancel</button>
        </div>
        <p className="text-gray-500 text-xs">Order <span className="text-orange-400 font-black">{order.order_code}</span> — {order.customer_name}</p>
        {riders.filter(r => r.is_active).length === 0 ? (
          <p className="text-gray-600 text-sm text-center py-4">No active riders. Add riders in the Riders panel.</p>
        ) : (
          <div className="space-y-2">
            {riders.filter(r => r.is_active).map(rider => (
              <button key={rider.id} onClick={() => onAssign(order.id, rider.id)}
                disabled={!!assigning}
                className="w-full flex items-center justify-between bg-gray-900 hover:bg-gray-800 border border-gray-800 rounded-xl px-4 py-3 transition-colors disabled:opacity-50">
                <div className="text-left">
                  <p className="font-black text-white text-sm">{rider.name}</p>
                  <p className="text-gray-500 text-xs">{rider.zone || 'All zones'} · {rider.phone}</p>
                </div>
                {assigning === rider.id
                  ? <div className="w-4 h-4 border-2 border-orange-500 border-t-transparent rounded-full animate-spin" />
                  : <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M9 18l6-6-6-6"/></svg>
                }
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function OrderCard({ order, isNew, expanded, onToggle, onRepush, onStatus, onChase, onAssignRider, repushing, actioning }) {
  return (
    <div className={`border rounded-2xl overflow-hidden transition-all duration-300 ${isNew ? 'border-orange-500 bg-orange-950/20' : 'border-gray-800 bg-gray-900'}`}>
      <div className="p-4 cursor-pointer flex items-start justify-between gap-3" onClick={onToggle}>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <span className={`text-[10px] font-black px-2 py-0.5 rounded-md uppercase border ${STATUS_COLORS[order.status] || 'bg-gray-800 text-gray-400 border-gray-700'}`}>
              {order.status === 'out_for_delivery' ? 'On the way' : order.status === 'processing' ? 'Sent to vendors' : order.status}
            </span>
            {order.order_code && <span className="text-[10px] font-black text-orange-400">{order.order_code}</span>}
            {isNew && <span className="text-[10px] font-black text-orange-300 bg-orange-900/50 px-2 py-0.5 rounded-md animate-pulse">NEW</span>}
            {order.rider_id && <span className="text-[10px] font-black text-cyan-400 bg-cyan-900/30 px-2 py-0.5 rounded-md">🛵 Rider assigned</span>}
            {order.is_scheduled && <span className="text-[10px] font-black text-purple-400 bg-purple-900/30 px-2 py-0.5 rounded-md">⏰ Scheduled</span>}
          </div>
          <p className="font-black text-sm text-white truncate">{order.customer_name || order.customer_email}</p>
          <p className="text-xs text-gray-500">{order.city || '—'} · ₦{Number(order.total_amount||0).toLocaleString()} · {timeAgo(order.created_at)}</p>
        </div>
        <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"
          className={`text-gray-500 transition-transform shrink-0 mt-1 ${expanded?'rotate-180':''}`}>
          <path d="M6 9l6 6 6-6"/>
        </svg>
      </div>

      {expanded && (
        <div className="border-t border-gray-800 p-4 space-y-4">

          {/* Flow progress */}
          <div>
            <p className="text-[10px] font-black text-gray-500 uppercase tracking-wider mb-2">Flow</p>
            <div className="flex items-center gap-1 overflow-x-auto pb-1">
              {FLOW_STEPS.map((step, i) => {
                const stepIdx = FLOW_STEPS.indexOf(order.status);
                const done = i <= stepIdx;
                return (
                  <div key={step} className="flex items-center gap-1 shrink-0">
                    <div className={`w-2 h-2 rounded-full ${done?'bg-orange-500':'bg-gray-700'}`} />
                    <span className={`text-[9px] font-black ${done?'text-orange-400':'text-gray-600'}`}>{FLOW_LABELS[step]}</span>
                    {i < FLOW_STEPS.length - 1 && <div className={`w-3 h-px ${i < stepIdx?'bg-orange-500':'bg-gray-700'}`} />}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Items */}
          <div>
            <p className="text-[10px] font-black text-gray-500 uppercase tracking-wider mb-2">Items</p>
            <div className="space-y-1">
              {(order.items||[]).map((item,i) => (
                <div key={i} className="flex justify-between text-xs">
                  <span className="text-gray-300">{item.quantity||1}× {item.name}</span>
                  <span className="text-gray-500">₦{Number(item.price||0).toLocaleString()}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Vendor slices */}
          {(order.order_slices||[]).length > 0 && (
            <div>
              <p className="text-[10px] font-black text-gray-500 uppercase tracking-wider mb-2">Vendors</p>
              <div className="space-y-2">
                {order.order_slices.map(slice => (
                  <div key={slice.id} className="bg-gray-800 rounded-xl p-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-black text-white truncate">{slice.vendors && slice.vendors.name ? slice.vendors.name : 'Unknown'}</p>
                      <p className="text-[10px] text-gray-500">₦{Number(slice.subtotal||0).toLocaleString()}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className={`text-[10px] font-black uppercase ${SLICE_COLORS[slice.status]||'text-gray-500'}`}>{slice.status}</span>
                      {(slice.status==='sent'||slice.status==='seen') && (
                        <button onClick={()=>onChase(slice)} className="text-[10px] font-black text-green-400 bg-green-900/30 px-2 py-1 rounded-lg">Chase</button>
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
            {order.city && <p className="text-orange-400 text-[10px] font-black">{order.city}</p>}
            {order.nickname && <p className="text-orange-400 font-black">Nickname: {order.nickname}</p>}
            {order.is_scheduled && order.scheduled_for && (
              <p className="text-purple-400 font-black text-[10px]">
                ⏰ Scheduled: {new Date(order.scheduled_for).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' })}
              </p>
            )}
          </div>

          {/* Assign rider — show when order is ready */}
          {order.status === 'ready' && (
            <button onClick={() => onAssignRider(order)}
              className={`w-full font-black text-sm py-3 rounded-xl transition-colors flex items-center justify-center gap-2 ${
                order.rider_id
                  ? 'bg-cyan-900/40 text-cyan-400 border border-cyan-800/50'
                  : 'bg-purple-700 hover:bg-purple-600 text-white'
              }`}>
              🛵 {order.rider_id ? 'Reassign rider' : 'Assign rider'}
            </button>
          )}

          {/* Action buttons */}
          {order.status === 'pending' && (
            // Pending = paid but auto-push somehow failed (rare). Allow manual re-push.
            <button onClick={()=>onRepush(order)} disabled={repushing===order.id}
              className="w-full bg-orange-600 hover:bg-orange-500 text-white font-black text-sm py-3 rounded-xl transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
              <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
              {repushing===order.id ? 'Pushing…' : 'Push to Vendors'}
            </button>
          )}
          {order.status === 'processing' && (
            <div className="bg-blue-900/20 border border-blue-800/30 rounded-xl p-3 text-center">
              <p className="text-xs font-black text-blue-400">⏳ Waiting for vendor to confirm — you can chase them above</p>
            </div>
          )}
          {order.status === 'confirmed' && (
            <div className="bg-orange-900/20 border border-orange-800/30 rounded-xl p-3 text-center">
              <p className="text-xs font-black text-orange-400">✅ Vendor confirmed — waiting for them to mark Ready</p>
            </div>
          )}
          {order.status === 'ready' && (
            <button onClick={()=>onStatus(order.id,'out_for_delivery')} disabled={actioning===order.id+'out_for_delivery'}
              className="w-full bg-cyan-700 hover:bg-cyan-600 text-white font-black text-sm py-3 rounded-xl transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
              🛵 {actioning===order.id+'out_for_delivery' ? 'Updating…' : 'I Picked Up — Mark On The Way'}
            </button>
          )}
          {order.status === 'out_for_delivery' && (
            <button onClick={()=>onStatus(order.id,'delivered')} disabled={actioning===order.id+'delivered'}
              className="w-full bg-green-700 hover:bg-green-600 text-white font-black text-sm py-3 rounded-xl transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
              <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5"/></svg>
              {actioning===order.id+'delivered' ? 'Marking…' : '✓ Mark as Delivered'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
export default function AdminOrders() {
  const router = useRouter();

  const [orders,      setOrders]      = useState([]);
  const [riders,      setRiders]      = useState([]);
  const [loading,     setLoading]     = useState(true);
  const [expanded,    setExpanded]    = useState(null);
  const [repushing,   setRepushing]   = useState(null);
  const [actioning,   setActioning]   = useState(null);
  const [filter,      setFilter]      = useState('all');
  const [assignOrder, setAssignOrder] = useState(null);
  const [assigning,   setAssigning]   = useState(null);
  const [rtStatus,    setRtStatus]    = useState('connecting');
  const [toasts,      setToasts]      = useState([]);
  const [newOrderIds, setNewOrderIds] = useState(new Set());

  const channelRef = useRef(null);

  const showToast = useCallback((message) => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, message }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 4000);
  }, []);

  const fetchOrders = useCallback(async () => {
    const r = await fetch('/api/admin/orders', { credentials: 'include' });
    if (r.status === 401) { router.push('/admin/login'); return; }
    const d = await r.json();
    setOrders(d.orders || []);
    setLoading(false);
  }, [router]);

  const fetchRiders = useCallback(async () => {
    const r = await fetch('/api/admin/riders', { credentials: 'include' });
    if (r.ok) { const d = await r.json(); setRiders(d.riders || []); }
  }, []);

  useEffect(() => {
    fetchOrders();
    fetchRiders();

    const channel = supabaseBrowser
      .channel('admin-order-queue', { config: { broadcast: { self: false } } })

      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'orders' }, (payload) => {
        const newOrder = { ...payload.new, order_slices: [], items: payload.new.items || [] };
        setOrders(prev => [newOrder, ...prev]);
        setNewOrderIds(prev => new Set([...prev, newOrder.id]));
        playNewOrderSound();
        showToast(`🛎 New order from ${newOrder.customer_name || 'Customer'} — ₦${Number(newOrder.total_amount||0).toLocaleString()} — auto-pushed to vendors`);
        setTimeout(() => setNewOrderIds(prev => { const s = new Set(prev); s.delete(newOrder.id); return s; }), 8000);
      })

      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders' }, (payload) => {
        setOrders(prev => prev.map(o => o.id === payload.new.id ? { ...o, ...payload.new } : o));
      })

      .on('postgres_changes', { event: '*', schema: 'public', table: 'order_slices' }, (payload) => {
        const slice = payload.new;
        setOrders(prev => prev.map(o => {
          if (o.id !== slice.order_id) return o;
          const existing = o.order_slices || [];
          const idx = existing.findIndex(s => s.id === slice.id);
          const updated = idx >= 0 ? existing.map((s,i) => i===idx ? {...s,...slice} : s) : [...existing, slice];
          return { ...o, order_slices: updated };
        }));
        if (payload.new.status === 'confirmed') showToast(`✓ Vendor confirmed order`);
        if (payload.new.status === 'ready') { playNewOrderSound(); showToast(`📦 Order ready for pickup!`); }
      })

      .subscribe((status) => {
        if (status === 'SUBSCRIBED')    setRtStatus('live');
        if (status === 'CLOSED')        setRtStatus('error');
        if (status === 'CHANNEL_ERROR') setRtStatus('error');
      });

    channelRef.current = channel;
    return () => { supabaseBrowser.removeChannel(channel); };
  }, [fetchOrders, fetchRiders, showToast]);

  useEffect(() => {
    if (rtStatus !== 'error') return;
    const t = setTimeout(() => { setRtStatus('connecting'); channelRef.current && channelRef.current.subscribe(); }, 5000);
    return () => clearTimeout(t);
  }, [rtStatus]);

  // Re-push: only needed if auto-push somehow failed
  const repushToVendors = async (order) => {
    setRepushing(order.id);
    const r = await fetch('/api/admin/orders/push', {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: order.id }),
    });
    const d = await r.json();
    setRepushing(null);
    if (!d.success) alert(d.error || 'Push failed');
    else showToast('✅ Pushed to vendors');
  };

  const updateOrderStatus = async (orderId, status) => {
    setActioning(orderId + status);
    await fetch('/api/admin/orders', {
      method: 'PATCH', credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId, status }),
    });
    setActioning(null);
  };

  const handleChase = (slice) => {
    const phone = ((slice.vendors && slice.vendors.phone) ? slice.vendors.phone : '').replace(/\D/g,'');
    const intl  = phone.startsWith('0') ? '234'+phone.slice(1) : phone;
    const msg   = `Hi ${(slice.vendors && slice.vendors.name) ? slice.vendors.name : 'Vendor'}, you have a new order on Instadal. Please check your portal: https://instadal.vercel.app/merchant/orders`;
    window.open(`https://wa.me/${intl}?text=${encodeURIComponent(msg)}`, '_blank');
  };

  const assignRider = async (orderId, riderId) => {
    setAssigning(riderId);
    const r = await fetch('/api/admin/riders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'assign', orderId, riderId }),
    });
    const d = await r.json();
    setAssigning(null);
    if (d.success) {
      setAssignOrder(null);
      setOrders(prev => prev.map(o => o.id === orderId ? { ...o, rider_id: riderId } : o));
      const rider = riders.find(r => r.id === riderId);
      showToast(`🛵 ${rider && rider.name ? rider.name : 'Rider'} assigned`);
    } else {
      alert(d.error || 'Failed to assign rider');
    }
  };

  const countByStatus = orders.reduce((acc, o) => { acc[o.status] = (acc[o.status]||0)+1; return acc; }, {});
  const filtered = filter === 'all' ? orders : orders.filter(o => o.status === filter);
  const activeCount = orders.filter(o => !['delivered','cancelled'].includes(o.status)).length;

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <Toast toasts={toasts} />

      {assignOrder && (
        <AssignRiderModal
          order={assignOrder}
          riders={riders}
          onAssign={assignRider}
          onClose={() => setAssignOrder(null)}
          assigning={assigning}
        />
      )}

      <header className="border-b border-gray-800 px-4 py-3 flex items-center justify-between sticky top-0 bg-gray-950/95 backdrop-blur z-10">
        <div className="flex items-center gap-3">
          <button onClick={()=>router.push('/admin/dashboard')} className="text-gray-400 hover:text-white p-1">
            <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
          </button>
          <img src="/logo.jpeg" alt="Instadal" className="h-7 w-auto object-contain" />
          <span className="text-xs font-black tracking-widest text-gray-500 uppercase">Orders</span>
          {activeCount > 0 && <span className="bg-orange-600 text-white text-[10px] font-black px-2 py-0.5 rounded-full">{activeCount} active</span>}
        </div>
        <div className="flex items-center gap-3">
          <StatusPill status={rtStatus} />
          <button onClick={fetchOrders} className="text-gray-500 hover:text-white p-1.5">
            <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
          </button>
        </div>
      </header>

      {/* Auto-push info banner */}
      <div className="max-w-2xl mx-auto px-4 pt-4">
        <div className="bg-green-900/20 border border-green-800/30 rounded-xl px-4 py-2.5 flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-green-400 animate-pulse shrink-0" />
          <p className="text-green-400 text-xs font-black">
            Auto-push active — orders go straight to vendors the moment payment clears. Your job: pick up when ready, mark delivered.
          </p>
        </div>
      </div>

      <main className="max-w-2xl mx-auto px-4 py-5 space-y-5">
        <div>
          <h1 className="text-xl font-black">Order queue</h1>
          <p className="text-gray-500 text-xs mt-0.5">{orders.length} total · {filtered.length} shown</p>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
          {FILTERS.map(f => {
            const count = f==='all' ? orders.length : (countByStatus[f]||0);
            return (
              <button key={f} onClick={()=>setFilter(f)}
                className={`text-xs font-black px-3 py-1.5 rounded-lg whitespace-nowrap capitalize transition-colors flex items-center gap-1.5 ${filter===f ? 'bg-orange-600 text-white' : 'bg-gray-900 text-gray-500 hover:text-white'}`}>
                {f==='out_for_delivery' ? 'On the way' : f==='processing' ? 'With vendors' : f}
                {count > 0 && <span className={`text-[9px] font-black px-1.5 py-0.5 rounded-full ${filter===f ? 'bg-orange-800 text-orange-200' : 'bg-gray-800 text-gray-400'}`}>{count}</span>}
              </button>
            );
          })}
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16">
            <div className="w-6 h-6 border-2 border-orange-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16"><p className="text-gray-500 text-sm">No orders here.</p></div>
        ) : (
          <div className="space-y-3">
            {filtered.map(order => (
              <OrderCard
                key={order.id}
                order={order}
                isNew={newOrderIds.has(order.id)}
                expanded={expanded === order.id}
                onToggle={() => setExpanded(expanded===order.id ? null : order.id)}
                onRepush={repushToVendors}
                onStatus={updateOrderStatus}
                onChase={handleChase}
                onAssignRider={(o) => setAssignOrder(o)}
                repushing={repushing}
                actioning={actioning}
              />
            ))}
          </div>
        )}
      </main>

      <style jsx global>{`
        .no-scrollbar::-webkit-scrollbar { display: none; }
        .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
        @keyframes slide-in { from { opacity:0; transform:translateX(100%); } to { opacity:1; transform:translateX(0); } }
        .animate-slide-in { animation: slide-in 0.25s ease-out; }
      `}</style>
    </div>
  );
}
