"use client";
import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';

const icons = {
  back: <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>,
  refresh: <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>,
  check: <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5"/></svg>,
  flag: <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg>,
  truck: <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>,
  chevron: <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>,
  warn: <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>,
};

const sliceStatusStyle = {
  sent:      'bg-blue-900/40 text-blue-400 border border-blue-800/50',
  seen:      'bg-purple-900/40 text-purple-400 border border-purple-800/50',
  confirmed: 'bg-orange-900/40 text-orange-400 border border-orange-800/50',
  ready:     'bg-green-900/40 text-green-400 border border-green-800/50',
  issue:     'bg-red-900/40 text-red-400 border border-red-800/50',
};

const filterTabs = ['all', 'new', 'confirmed', 'ready', 'issue'];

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

export default function MerchantOrders() {
  const router = useRouter();
  const [slices, setSlices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [expanded, setExpanded] = useState(null);
  const [actioning, setActioning] = useState(null);
  const [issueSliceId, setIssueSliceId] = useState(null);
  const [issueNote, setIssueNote] = useState('');

  const fetchSlices = useCallback((isBackground = false) => {
    if (!isBackground) setLoading(true);
    fetch('/api/merchant/orders')
      .then(r => {
        if (r.status === 401) { router.push('/merchant/login'); return null; }
        return r.json();
      })
      .then(d => {
        if (!d) return;
        setSlices(d.slices || []);
        setLoading(false);
      });
  }, [router]);

  useEffect(() => { fetchSlices(); }, [fetchSlices]);

  // Auto-refresh every 30 seconds
  useEffect(() => {
    const interval = setInterval(() => fetchSlices(true), 30000);
    return () => clearInterval(interval);
  }, [fetchSlices]);

  const doAction = async (sliceId, action, note) => {
    setActioning(sliceId + action);
    const res = await fetch('/api/merchant/orders', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sliceId, action, note }),
    });
    setActioning(null);
    if (res.ok) {
      fetchSlices();
      setIssueSliceId(null);
      setIssueNote('');
    }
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
          <button onClick={() => router.push('/merchant/dashboard')} className="text-gray-400 hover:text-white transition-colors">{icons.back}</button>
          <img src="/logo.jpeg" alt="Instadal" className="h-7 w-auto object-contain" />
          <span className="text-xs font-black tracking-widest text-gray-500 uppercase">Orders</span>
        </div>
        <button onClick={fetchSlices} className="text-gray-400 hover:text-white transition-colors p-1.5">{icons.refresh}</button>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-6 space-y-5">
        <div>
          <h1 className="text-xl font-black">My Orders</h1>
          <p className="text-gray-500 text-xs mt-0.5">{slices.length} total slices</p>
        </div>

        {/* Filter tabs */}
        <div className="flex gap-2 overflow-x-auto pb-1">
          {filterTabs.map(f => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={'text-xs font-black px-3 py-1.5 rounded-lg whitespace-nowrap transition-colors capitalize ' + (filter === f ? 'bg-orange-600 text-white' : 'bg-gray-900 text-gray-500 hover:text-white')}
            >
              {f === 'new' ? 'New' : f.charAt(0).toUpperCase() + f.slice(1)}
              {f === 'new' && slices.filter(s => s.status === 'sent' || s.status === 'seen').length > 0 && (
                <span className="ml-1.5 bg-orange-500 text-white text-xs rounded-full px-1.5 py-0">
                  {slices.filter(s => s.status === 'sent' || s.status === 'seen').length}
                </span>
              )}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="text-center py-16 text-gray-600 text-sm">Loading orders...</div>
        ) : filteredSlices.length === 0 ? (
          <div className="text-center py-16">
            <p className="text-gray-600 text-sm">No orders here yet.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredSlices.map(slice => {
              const isOpen = expanded === slice.id;
              const order = slice.orders || {};
              const items = slice.items || [];

              return (
                <div key={slice.id} className="bg-gray-900 border border-gray-800 rounded-2xl overflow-hidden">
                  {/* Header row */}
                  <button
                    onClick={() => setExpanded(isOpen ? null : slice.id)}
                    className="w-full px-5 py-4 flex items-center justify-between text-left"
                  >
                    <div className="flex items-center gap-3">
                      <div>
                        <p className="font-black text-sm text-white">{order.customer_name || 'Customer'}</p>
                        <p className="text-gray-500 text-xs mt-0.5">
                          {items.length} item{items.length !== 1 ? 's' : ''} · ₦{(slice.subtotal || 0).toLocaleString()} · {timeAgo(slice.created_at)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={'text-xs font-black px-2.5 py-1 rounded-lg capitalize ' + (sliceStatusStyle[slice.status] || 'bg-gray-800 text-gray-400')}>
                        {slice.status}
                      </span>
                      <span className={'text-gray-600 transition-transform ' + (isOpen ? 'rotate-180' : '')}>{icons.chevron}</span>
                    </div>
                  </button>

                  {/* Expanded detail */}
                  {isOpen && (
                    <div className="border-t border-gray-800 px-5 pb-5 space-y-4">
                      {/* Items */}
                      <div className="pt-4 space-y-2">
                        <p className="text-xs font-black text-gray-500 uppercase tracking-widest">Items Ordered</p>
                        {items.map((item, i) => (
                          <div key={i} className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="bg-orange-600 text-white text-xs font-black w-5 h-5 rounded-md flex items-center justify-center">{item.quantity || 1}</span>
                              <span className="text-sm text-white font-bold">{item.name}</span>
                            </div>
                            <span className="text-gray-400 text-sm">₦{((item.price || 0) * (item.quantity || 1)).toLocaleString()}</span>
                          </div>
                        ))}
                        <div className="border-t border-gray-800 pt-2 flex justify-between">
                          <span className="text-xs font-black text-gray-500">Subtotal</span>
                          <span className="text-sm font-black text-orange-400">₦{(slice.subtotal || 0).toLocaleString()}</span>
                        </div>
                      </div>

                      {/* Delivery info — conditional based on delivery_mode */}
                      {slice.delivery_mode === 'vendor_delivers' ? (
                        slice.status === 'ready' ? (
                          <div className="bg-gray-800/50 rounded-xl p-3 space-y-1">
                            <p className="text-xs font-black text-gray-500 uppercase tracking-widest mb-2">Delivery Info</p>
                            <p className="text-xs text-gray-300"><span className="text-gray-500">Name:</span> {order.customer_name}</p>
                            <p className="text-xs text-gray-300"><span className="text-gray-500">Phone:</span> {order.customer_phone}</p>
                            <p className="text-xs text-gray-300"><span className="text-gray-500">Address:</span> {order.delivery_address}, {order.city}</p>
                          </div>
                        ) : (
                          <div className="bg-orange-900/20 border border-orange-800/40 rounded-xl p-3">
                            <p className="text-xs font-black text-orange-400 mb-1">Order Code</p>
                            <p className="text-lg font-black text-white tracking-widest">{order.order_code || 'INS-????'}</p>
                            <p className="text-[10px] text-gray-500 mt-1">Customer details revealed after you mark Ready</p>
                          </div>
                        )
                      ) : (
                        <div className="bg-gray-800/50 rounded-xl p-3 space-y-1">
                          <p className="text-xs font-black text-gray-500 uppercase tracking-widest mb-2">Delivery Info</p>
                          {order.order_code && <p className="text-xs text-orange-400 font-black mb-1">Code: {order.order_code}</p>}
                          <p className="text-xs text-gray-300"><span className="text-gray-500">Name:</span> {order.customer_name}</p>
                          <p className="text-xs text-gray-300"><span className="text-gray-500">Phone:</span> {order.customer_phone}</p>
                          <p className="text-xs text-gray-300"><span className="text-gray-500">Address:</span> {order.delivery_address}, {order.city}</p>
                        </div>
                      )}

                      {/* Issue note display */}
                      {slice.status === 'issue' && slice.issue_note && (
                        <div className="bg-red-900/20 border border-red-800/40 rounded-xl p-3 flex gap-2">
                          <span className="text-red-400 shrink-0 mt-0.5">{icons.warn}</span>
                          <div>
                            <p className="text-xs font-black text-red-400 mb-0.5">Issue Flagged</p>
                            <p className="text-xs text-gray-400">{slice.issue_note}</p>
                          </div>
                        </div>
                      )}

                      {/* Issue input form */}
                      {issueSliceId === slice.id && (
                        <div className="space-y-2">
                          <input
                            type="text"
                            placeholder="Describe the issue (e.g. item out of stock)"
                            value={issueNote}
                            onChange={e => setIssueNote(e.target.value)}
                            className="w-full bg-gray-800 border border-gray-700 rounded-xl px-3 py-2.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-red-500"
                          />
                          <div className="flex gap-2">
                            <button
                              onClick={() => { setIssueSliceId(null); setIssueNote(''); }}
                              className="flex-1 bg-gray-800 text-gray-400 text-xs font-black py-2.5 rounded-xl"
                            >
                              Cancel
                            </button>
                            <button
                              onClick={() => doAction(slice.id, 'issue', issueNote)}
                              disabled={!issueNote.trim() || actioning === slice.id + 'issue'}
                              className="flex-1 bg-red-600 hover:bg-red-500 text-white text-xs font-black py-2.5 rounded-xl disabled:opacity-50 transition-colors"
                            >
                              {actioning === slice.id + 'issue' ? 'Flagging...' : 'Flag Issue'}
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Action buttons */}
                      {(slice.status === 'seen' || slice.status === 'sent') && issueSliceId !== slice.id && (
                        <div className="flex gap-2">
                          <button
                            onClick={() => doAction(slice.id, 'confirm')}
                            disabled={actioning === slice.id + 'confirm'}
                            className="flex-1 bg-orange-600 hover:bg-orange-500 text-white text-xs font-black py-3 rounded-xl flex items-center justify-center gap-1.5 disabled:opacity-50 transition-colors"
                          >
                            {icons.check} {actioning === slice.id + 'confirm' ? 'Confirming...' : 'Confirm Order'}
                          </button>
                          <button
                            onClick={() => { setIssueSliceId(slice.id); setIssueNote(''); }}
                            className="bg-gray-800 hover:bg-gray-700 text-gray-400 text-xs font-black px-4 py-3 rounded-xl flex items-center justify-center gap-1.5 transition-colors"
                          >
                            {icons.flag}
                          </button>
                        </div>
                      )}

                      {slice.status === 'confirmed' && issueSliceId !== slice.id && (
                        <div className="flex gap-2">
                          <button
                            onClick={() => doAction(slice.id, 'ready')}
                            disabled={actioning === slice.id + 'ready'}
                            className="flex-1 bg-green-600 hover:bg-green-500 text-white text-xs font-black py-3 rounded-xl flex items-center justify-center gap-1.5 disabled:opacity-50 transition-colors"
                          >
                            {icons.truck} {actioning === slice.id + 'ready' ? 'Marking...' : 'Mark as Ready'}
                          </button>
                          <button
                            onClick={() => { setIssueSliceId(slice.id); setIssueNote(''); }}
                            className="bg-gray-800 hover:bg-gray-700 text-gray-400 text-xs font-black px-4 py-3 rounded-xl flex items-center justify-center gap-1.5 transition-colors"
                          >
                            {icons.flag}
                          </button>
                        </div>
                      )}

                      {(slice.status === 'ready') && (
                        <div className="bg-green-900/20 border border-green-800/40 rounded-xl p-3 text-center">
                          <p className="text-green-400 text-xs font-black">✓ Ready for pickup</p>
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