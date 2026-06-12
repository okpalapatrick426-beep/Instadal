"use client";
import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';

const icons = {
  back:    <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>,
  refresh: <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>,
  check:   <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5"/></svg>,
  flag:    <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg>,
  chevron: <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>,
  warn:    <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>,
};

const sliceStatusStyle = {
  sent:      'bg-blue-900/40 text-blue-400 border border-blue-800/50',
  seen:      'bg-purple-900/40 text-purple-400 border border-purple-800/50',
  confirmed: 'bg-orange-900/40 text-orange-400 border border-orange-800/50',
  ready:     'bg-green-900/40 text-green-400 border border-green-800/50',
  issue:     'bg-red-900/40 text-red-400 border border-red-800/50',
};

function timeAgo(d) {
  if (!d) return '';
  const m = Math.floor((Date.now() - new Date(d)) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return m + 'm ago';
  const h = Math.floor(m / 60);
  return h < 24 ? h + 'h ago' : Math.floor(h / 24) + 'd ago';
}

export default function MerchantOrders() {
  const router = useRouter();
  const [slices, setSlices]         = useState([]);
  const [loading, setLoading]       = useState(true);
  const [filter, setFilter]         = useState('all');
  const [expanded, setExpanded]     = useState(null);
  const [actioning, setActioning]   = useState(null);
  const [issueSliceId, setIssueSliceId] = useState(null);
  const [issueNote, setIssueNote]   = useState('');

  const fetchSlices = useCallback((bg = false) => {
    if (!bg) setLoading(true);
    fetch('/api/merchant/orders')
      .then(r => { if (r.status === 401) { router.push('/merchant/login'); return null; } return r.json(); })
      .then(d => { if (!d) return; setSlices(d.slices || []); setLoading(false); });
  }, [router]);

  useEffect(() => { fetchSlices(); }, [fetchSlices]);

  // Fix 11: was 30 seconds — now 1 second
  useEffect(() => {
    const t = setInterval(() => fetchSlices(true), 1000);
    return () => clearInterval(t);
  }, [fetchSlices]);

  const doAction = async (sliceId, action, note) => {
    setActioning(sliceId + action);
    const res = await fetch('/api/merchant/orders', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sliceId, action, note }),
    });
    setActioning(null);
    if (res.ok) { fetchSlices(); setIssueSliceId(null); setIssueNote(''); }
  };

  const filteredSlices = slices.filter(s => {
    if (filter === 'all') return true;
    if (filter === 'new') return s.status === 'sent' || s.status === 'seen';
    return s.status === filter;
  });

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <header className="border-b border-gray-800 px-6 py-4 flex items-center justify-between sticky top-0 bg-gray-950 z-10">
        <div className="flex items-center gap-3">
          <button onClick={() => router.push('/merchant/dashboard')} className="text-gray-400 hover:text-white">{icons.back}</button>
          <img src="/logo.jpeg" alt="Instadal" className="h-7 w-auto object-contain" />
          <span className="text-xs font-black tracking-widest text-gray-500 uppercase">Orders</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-gray-600 font-bold">live · 1s</span>
          <button onClick={() => fetchSlices()} className="text-gray-400 hover:text-white p-1.5">{icons.refresh}</button>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-6 space-y-5">
        <div>
          <h1 className="text-xl font-black">My Orders</h1>
          <p className="text-gray-500 text-xs mt-0.5">{slices.length} total slices</p>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1">
          {['all','new','confirmed','ready','issue'].map(f => (
            <button key={f} onClick={() => setFilter(f)}
              className={'text-xs font-black px-3 py-1.5 rounded-lg whitespace-nowrap capitalize transition-colors ' + (filter === f ? 'bg-orange-600 text-white' : 'bg-gray-900 text-gray-500 hover:text-white')}>
              {f === 'new' ? 'New' : f}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="text-center py-16 text-gray-600 text-sm">Loading orders...</div>
        ) : filteredSlices.length === 0 ? (
          <div className="text-center py-16"><p className="text-gray-500 text-sm">No orders here.</p></div>
        ) : (
          <div className="space-y-3">
            {filteredSlices.map(slice => {
              const order = slice.orders || {};
              const isExp = expanded === slice.id;
              return (
                <div key={slice.id} className="bg-gray-900 border border-gray-800 rounded-2xl overflow-hidden">
                  <div className="p-4 cursor-pointer flex items-start justify-between gap-3"
                    onClick={() => setExpanded(isExp ? null : slice.id)}>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <span className={'text-[10px] font-black px-2 py-0.5 rounded-md ' + (sliceStatusStyle[slice.status] || 'bg-gray-800 text-gray-400')}>{slice.status}</span>
                        <span className="text-[10px] text-gray-500">{timeAgo(slice.created_at)}</span>
                      </div>
                      <p className="font-black text-sm text-white">{order.customer_name || 'Customer'}</p>
                      <p className="text-xs text-gray-500">{(slice.items || []).length} item{(slice.items || []).length !== 1 ? 's' : ''} · ₦{Number(slice.subtotal || 0).toLocaleString()}</p>
                    </div>
                    <span className={'text-gray-500 transition-transform ' + (isExp ? 'rotate-180' : '')}>{icons.chevron}</span>
                  </div>

                  {isExp && (
                    <div className="border-t border-gray-800 p-4 space-y-4">
                      <div>
                        <p className="text-xs font-black text-gray-400 uppercase tracking-wider mb-2">Items</p>
                        {(slice.items || []).map((item, i) => (
                          <div key={i} className="flex justify-between text-xs py-1 border-b border-gray-800 last:border-0">
                            <span className="text-gray-300">{item.quantity || 1}× {item.name}</span>
                            <span className="text-gray-500">₦{Number(item.price || 0).toLocaleString()}</span>
                          </div>
                        ))}
                      </div>

                      <div className="bg-gray-800 rounded-xl p-3 text-xs space-y-1">
                        <p className="font-black text-gray-300">{order.customer_name}</p>
                        {order.customer_phone && <p className="text-gray-500">{order.customer_phone}</p>}
                        {order.delivery_address && <p className="text-gray-400">{order.delivery_address}</p>}
                      </div>

                      {/* Issue note if flagged */}
                      {slice.status === 'issue' && slice.issue_note && (
                        <div className="bg-red-900/20 border border-red-800/40 rounded-xl p-3">
                          <p className="text-xs font-black text-red-400 mb-1">Issue Note</p>
                          <p className="text-xs text-red-300">{slice.issue_note}</p>
                        </div>
                      )}

                      {/* Actions */}
                      {(slice.status === 'seen' || slice.status === 'sent') && (
                        <div className="flex gap-2">
                          <button onClick={() => doAction(slice.id, 'confirm')} disabled={!!actioning}
                            className="flex-1 bg-orange-600 hover:bg-orange-500 text-white font-black text-xs py-2.5 rounded-xl disabled:opacity-50 flex items-center justify-center gap-1">
                            {icons.check} Confirm
                          </button>
                          <button onClick={() => setIssueSliceId(slice.id)}
                            className="flex-1 bg-red-900/40 hover:bg-red-900/60 text-red-400 font-black text-xs py-2.5 rounded-xl flex items-center justify-center gap-1">
                            {icons.flag} Issue
                          </button>
                        </div>
                      )}
                      {slice.status === 'confirmed' && (
                        <button onClick={() => doAction(slice.id, 'ready')} disabled={!!actioning}
                          className="w-full bg-green-700 hover:bg-green-600 text-white font-black text-xs py-2.5 rounded-xl disabled:opacity-50 flex items-center justify-center gap-1">
                          {icons.check} Ready for Pickup
                        </button>
                      )}

                      {/* Issue modal inline */}
                      {issueSliceId === slice.id && (
                        <div className="space-y-2">
                          <textarea
                            placeholder="Describe the issue (e.g. out of stock, closed)..."
                            value={issueNote} onChange={e => setIssueNote(e.target.value)}
                            rows={2}
                            className="w-full bg-gray-800 border border-red-800/40 rounded-xl px-3 py-2.5 text-xs text-white placeholder-gray-500 focus:outline-none resize-none"
                          />
                          <div className="flex gap-2">
                            <button onClick={() => { setIssueSliceId(null); setIssueNote(''); }} className="flex-1 bg-gray-800 text-gray-300 text-xs font-black py-2 rounded-xl">Cancel</button>
                            <button onClick={() => doAction(slice.id, 'issue', issueNote)} disabled={!issueNote.trim() || !!actioning}
                              className="flex-1 bg-red-700 text-white text-xs font-black py-2 rounded-xl disabled:opacity-50">
                              Submit Issue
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
    </div>
  );
}
