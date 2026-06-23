"use client";
import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabaseClient';

// ─────────────────────────────────────────────────────────────────────────────
// Merchant real-time order portal
//
// Strategy:
//   1. On mount: fetch all slices via /api/merchant/orders?markSeen=1
//      (marks sent→seen once, not on every request)
//   2. Subscribe to Supabase Realtime on order_slices WHERE vendor_id = me
//   3. INSERT → new slice appears at top instantly + sound + toast
//   4. UPDATE → patch slice in state in-place
//   5. No polling whatsoever
//
// The vendor_id filter on the Realtime subscription means merchants only
// receive their own slice events — not other vendors' data.
// ─────────────────────────────────────────────────────────────────────────────

const SLICE_STYLE = {
  sent:      'bg-blue-900/40 text-blue-400 border-blue-800/50',
  seen:      'bg-purple-900/40 text-purple-400 border-purple-800/50',
  confirmed: 'bg-orange-900/40 text-orange-400 border-orange-800/50',
  ready:     'bg-green-900/40 text-green-400 border-green-800/50',
  issue:     'bg-red-900/40 text-red-400 border-red-800/50',
};

const icons = {
  back:    <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>,
  refresh: <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>,
  check:   <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5"/></svg>,
  flag:    <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg>,
  chevron: <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>,
  bell:    <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>,
};

function timeAgo(d) {
  if (!d) return '';
  const m = Math.floor((Date.now() - new Date(d)) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`;
}

function playSound() {
  try {
    const ctx  = new (window.AudioContext || window.webkitAudioContext)();
    const osc  = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.15);
    gain.gain.setValueAtTime(0.3, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.5);
  } catch { /* silent fail */ }
}

function StatusPill({ status }) {
  const cfg = {
    connecting: { dot: 'bg-yellow-500', label: 'connecting' },
    live:       { dot: 'bg-green-500',  label: 'live' },
    error:      { dot: 'bg-red-500',    label: 'reconnecting' },
  }[status] || { dot: 'bg-gray-500', label: status };
  return (
    <div className="flex items-center gap-1.5">
      <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot} ${status === 'live' ? 'animate-pulse' : ''}`} />
      <span className="text-[10px] text-gray-500 font-bold">{cfg.label}</span>
    </div>
  );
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

// ─────────────────────────────────────────────────────────────────────────────
export default function MerchantOrders() {
  const router = useRouter();

  const [slices,       setSlices]       = useState([]);
  const [vendorId,     setVendorId]     = useState(null);
  const [loading,      setLoading]      = useState(true);
  const [filter,       setFilter]       = useState('all');
  const [expanded,     setExpanded]     = useState(null);
  const [actioning,    setActioning]    = useState(null);
  const [issueSliceId, setIssueSliceId] = useState(null);
  const [issueNote,    setIssueNote]    = useState('');
  const [rtStatus,     setRtStatus]     = useState('connecting');
  const [toasts,       setToasts]       = useState([]);
  const [newSliceIds,  setNewSliceIds]  = useState(new Set());

  const channelRef = useRef(null);

  const showToast = useCallback((msg) => {
    const id = Date.now();
    setToasts(p => [...p, { id, message: msg }]);
    setTimeout(() => setToasts(p => p.filter(t => t.id !== id)), 4000);
  }, []);

  // ── Initial fetch + get vendorId from cookie via /api/merchant/me ──────────
  const fetchSlices = useCallback(async (markSeen = false) => {
    const r = await fetch(`/api/merchant/orders${markSeen ? '?markSeen=1' : ''}`);
    if (r.status === 401) { router.push('/merchant/login'); return; }
    const d = await r.json();
    setSlices(d.slices || []);
    setLoading(false);
  }, [router]);

  // ── Boot: get vendorId, then fetch + subscribe ─────────────────────────────
  useEffect(() => {
    (async () => {
      // Get vendor identity for scoped Realtime filter
      const meRes = await fetch('/api/merchant/me');
      if (meRes.status === 401) { router.push('/merchant/login'); return; }
      const me = await meRes.json();
      const vid = me.vendor?.id;
      setVendorId(vid);

      // Fetch slices and mark seen on first load
      await fetchSlices(true);

      if (!vid) return;

      // ── Realtime subscription scoped to this vendor's slices ───────────────
      const channel = supabaseBrowser
        .channel(`merchant-slices-${vid}`)

        // New slice assigned to this vendor
        .on('postgres_changes', {
          event:  'INSERT',
          schema: 'public',
          table:  'order_slices',
          filter: `vendor_id=eq.${vid}`,
        }, async (payload) => {
          // Fetch the full slice with order details (Realtime payload lacks joins)
          const r = await fetch('/api/merchant/orders?markSeen=1');
          const d = await r.json();
          const newSlice = (d.slices || []).find(s => s.id === payload.new.id);
          if (newSlice) {
            setSlices(prev => [newSlice, ...prev.filter(s => s.id !== newSlice.id)]);
            setNewSliceIds(prev => new Set([...prev, newSlice.id]));
            playSound();
            showToast(`🛎 New order — ${(newSlice.items || []).length} item${(newSlice.items || []).length !== 1 ? 's' : ''} · ₦${Number(newSlice.subtotal || 0).toLocaleString()}`);
            setTimeout(() => setNewSliceIds(prev => { const s = new Set(prev); s.delete(newSlice.id); return s; }), 8000);
          }
        })

        // Slice status updated (by vendor action or admin)
        .on('postgres_changes', {
          event:  'UPDATE',
          schema: 'public',
          table:  'order_slices',
          filter: `vendor_id=eq.${vid}`,
        }, (payload) => {
          setSlices(prev => prev.map(s =>
            s.id === payload.new.id ? { ...s, ...payload.new } : s
          ));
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
  }, [fetchSlices, router, showToast]);

  // Auto-reconnect
  useEffect(() => {
    if (rtStatus !== 'error') return;
    const t = setTimeout(() => {
      setRtStatus('connecting');
      channelRef.current?.subscribe();
    }, 5000);
    return () => clearTimeout(t);
  }, [rtStatus]);

  // ── Actions ─────────────────────────────────────────────────────────────────
  const doAction = async (sliceId, action, note) => {
    setActioning(sliceId + action);
    await fetch('/api/merchant/orders', {
      method:  'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ sliceId, action, note }),
    });
    setActioning(null);
    setIssueSliceId(null);
    setIssueNote('');
    // No fetchSlices() — Realtime UPDATE patches state automatically
  };

  // ── Filter + counts ─────────────────────────────────────────────────────────
  const countMap = slices.reduce((acc, s) => {
    const key = (s.status === 'sent' || s.status === 'seen') ? 'new' : s.status;
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});

  const filtered = slices.filter(s => {
    if (filter === 'all')  return true;
    if (filter === 'new')  return s.status === 'sent' || s.status === 'seen';
    return s.status === filter;
  });

  const newCount = (countMap['new'] || 0);

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <Toast toasts={toasts} />

      {/* Header */}
      <header className="border-b border-gray-800 px-4 py-3 flex items-center justify-between sticky top-0 bg-gray-950/95 backdrop-blur z-10">
        <div className="flex items-center gap-3">
          <button onClick={() => router.push('/merchant/dashboard')} className="text-gray-400 hover:text-white p-1">
            {icons.back}
          </button>
          <img src="/logo.jpeg" alt="Instadal" className="h-7 w-auto object-contain" />
          <span className="text-xs font-black tracking-widest text-gray-500 uppercase">Orders</span>
          {newCount > 0 && (
            <span className="bg-orange-600 text-white text-[10px] font-black px-2 py-0.5 rounded-full flex items-center gap-1">
              {icons.bell} {newCount} new
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <StatusPill status={rtStatus} />
          <button onClick={() => fetchSlices(true)} className="text-gray-500 hover:text-white p-1.5">
            {icons.refresh}
          </button>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-5 space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-black">My Orders</h1>
            <p className="text-gray-500 text-xs mt-0.5">{slices.length} total · {filtered.length} shown</p>
          </div>
          <button onClick={() => router.push('/merchant/orders/history')}
            className="text-xs font-black text-gray-400 bg-gray-900 border border-gray-800 hover:border-gray-600 px-3 py-2 rounded-xl transition-colors">
            History →
          </button>
        </div>

        {/* Filter tabs */}
        <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
          {['all','new','confirmed','ready','issue'].map(f => {
            const count = f === 'all' ? slices.length : (countMap[f] || 0);
            return (
              <button key={f} onClick={() => setFilter(f)}
                className={`text-xs font-black px-3 py-1.5 rounded-lg whitespace-nowrap capitalize transition-colors flex items-center gap-1.5 ${
                  filter === f ? 'bg-orange-600 text-white' : 'bg-gray-900 text-gray-500 hover:text-white'
                }`}>
                {f}
                {count > 0 && (
                  <span className={`text-[9px] font-black px-1.5 py-0.5 rounded-full ${filter === f ? 'bg-orange-800 text-orange-200' : 'bg-gray-800 text-gray-400'}`}>
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Slice list */}
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <div className="w-6 h-6 border-2 border-orange-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16">
            <p className="text-gray-500 text-sm">No orders here.</p>
            {filter !== 'all' && (
              <button onClick={() => setFilter('all')} className="text-orange-400 text-xs font-black mt-2">Show all</button>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map(slice => {
              const order = slice.orders || {};
              const isExp = expanded === slice.id;
              const isNew = newSliceIds.has(slice.id);
              return (
                <div key={slice.id}
                  className={`border rounded-2xl overflow-hidden transition-all duration-300 ${
                    isNew ? 'border-orange-500 bg-orange-950/20' : 'border-gray-800 bg-gray-900'
                  }`}>

                  {/* Summary */}
                  <div className="p-4 cursor-pointer flex items-start justify-between gap-3"
                    onClick={() => setExpanded(isExp ? null : slice.id)}>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <span className={`text-[10px] font-black px-2 py-0.5 rounded-md border ${SLICE_STYLE[slice.status] || 'bg-gray-800 text-gray-400 border-gray-700'}`}>
                          {slice.status}
                        </span>
                        {isNew && (
                          <span className="text-[10px] font-black text-orange-300 bg-orange-900/50 px-2 py-0.5 rounded-md animate-pulse">NEW</span>
                        )}
                        {order.order_code && (
                          <span className="text-[10px] text-gray-600 font-bold">{order.order_code}</span>
                        )}
                        <span className="text-[10px] text-gray-600">{timeAgo(slice.created_at)}</span>
                      </div>
                      <p className="font-black text-sm text-white">{order.customer_name || 'Customer'}</p>
                      <p className="text-xs text-gray-500">
                        {(slice.items || []).length} item{(slice.items || []).length !== 1 ? 's' : ''} · ₦{Number(slice.subtotal || 0).toLocaleString()}
                      </p>
                    </div>
                    <span className={`text-gray-500 transition-transform ${isExp ? 'rotate-180' : ''}`}>
                      {icons.chevron}
                    </span>
                  </div>

                  {/* Expanded */}
                  {isExp && (
                    <div className="border-t border-gray-800 p-4 space-y-4">

                      {/* Items */}
                      <div>
                        <p className="text-[10px] font-black text-gray-500 uppercase tracking-wider mb-2">Items to prepare</p>
                        <div className="space-y-1">
                          {(slice.items || []).map((item, i) => (
                            <div key={i} className="flex justify-between items-center text-xs py-1.5 border-b border-gray-800 last:border-0">
                              <span className="text-gray-200 font-bold">{item.quantity || 1}× {item.name}</span>
                              <span className="text-gray-500">₦{Number(item.price || 0).toLocaleString()}</span>
                            </div>
                          ))}
                          <div className="flex justify-between text-xs pt-2 font-black">
                            <span className="text-gray-400">Subtotal</span>
                            <span className="text-orange-400">₦{Number(slice.subtotal || 0).toLocaleString()}</span>
                          </div>
                        </div>
                      </div>

                      {/* Delivery info */}
                      <div className="bg-gray-800 rounded-xl p-3 text-xs space-y-1">
                        <p className="text-[10px] font-black text-gray-500 uppercase tracking-wider mb-1.5">Delivery info</p>
                        <p className="text-gray-300 font-bold">{order.customer_name}</p>
                        {order.customer_phone && <p className="text-gray-500">{order.customer_phone}</p>}
                        {order.delivery_address && <p className="text-gray-400">{order.delivery_address}</p>}
                        {order.city && <p className="text-gray-500">{order.city}</p>}
                      </div>

                      {/* Issue note if flagged */}
                      {slice.status === 'issue' && slice.issue_note && (
                        <div className="bg-red-900/20 border border-red-800/40 rounded-xl p-3">
                          <p className="text-[10px] font-black text-red-400 uppercase tracking-wider mb-1">Issue reported</p>
                          <p className="text-xs text-red-300">{slice.issue_note}</p>
                        </div>
                      )}

                      {/* Actions */}
                      {(slice.status === 'sent' || slice.status === 'seen') && (
                        <div className="flex gap-2">
                          <button onClick={() => doAction(slice.id, 'confirm')}
                            disabled={!!actioning}
                            className="flex-1 bg-orange-600 hover:bg-orange-500 text-white font-black text-xs py-3 rounded-xl disabled:opacity-50 flex items-center justify-center gap-1.5 transition-colors">
                            {icons.check}
                            {actioning === slice.id + 'confirm' ? 'Confirming…' : 'Confirm items'}
                          </button>
                          <button onClick={() => setIssueSliceId(slice.id)}
                            className="flex-1 bg-red-900/40 hover:bg-red-900/60 text-red-400 font-black text-xs py-3 rounded-xl flex items-center justify-center gap-1.5 transition-colors">
                            {icons.flag} Report issue
                          </button>
                        </div>
                      )}

                      {slice.status === 'confirmed' && (
                        <button onClick={() => doAction(slice.id, 'ready')}
                          disabled={!!actioning}
                          className="w-full bg-green-700 hover:bg-green-600 text-white font-black text-xs py-3 rounded-xl disabled:opacity-50 flex items-center justify-center gap-1.5 transition-colors">
                          {icons.check}
                          {actioning === slice.id + 'ready' ? 'Marking…' : '✓ Ready for pickup'}
                        </button>
                      )}

                      {slice.status === 'ready' && (
                        <div className="bg-green-900/20 border border-green-800/30 rounded-xl p-3 text-center">
                          <p className="text-xs font-black text-green-400">✓ Marked ready — waiting for rider pickup</p>
                        </div>
                      )}

                      {/* Inline issue form */}
                      {issueSliceId === slice.id && (
                        <div className="space-y-2 border border-red-900/40 rounded-xl p-3">
                          <p className="text-[10px] font-black text-red-400 uppercase tracking-wider">Describe the issue</p>
                          <textarea
                            placeholder="e.g. item out of stock, kitchen closed, wrong order..."
                            value={issueNote}
                            onChange={e => setIssueNote(e.target.value)}
                            rows={2}
                            className="w-full bg-gray-800 border border-gray-700 rounded-xl px-3 py-2.5 text-xs text-white placeholder-gray-600 focus:outline-none focus:border-red-700 resize-none"
                          />
                          <div className="flex gap-2">
                            <button onClick={() => { setIssueSliceId(null); setIssueNote(''); }}
                              className="flex-1 bg-gray-800 text-gray-300 text-xs font-black py-2.5 rounded-xl">
                              Cancel
                            </button>
                            <button onClick={() => doAction(slice.id, 'issue', issueNote)}
                              disabled={!issueNote.trim() || !!actioning}
                              className="flex-1 bg-red-700 hover:bg-red-600 text-white text-xs font-black py-2.5 rounded-xl disabled:opacity-50 transition-colors">
                              Submit
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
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
