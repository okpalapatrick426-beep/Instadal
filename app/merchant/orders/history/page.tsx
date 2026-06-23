"use client";
import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';

const back = <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>;

function fmt(n: number) { return '₦' + Math.round(n).toLocaleString(); }
function timeAgo(d: string) {
  if (!d) return '';
  const m = Math.floor((Date.now() - new Date(d).getTime()) / 60000);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h ago` : `${Math.floor(h/24)}d ago`;
}

const statusStyle: Record<string, string> = {
  confirmed: 'bg-orange-900/40 text-orange-400 border-orange-800/50',
  ready:     'bg-green-900/40  text-green-400  border-green-800/50',
  delivered: 'bg-blue-900/40   text-blue-400   border-blue-800/50',
};

export default function OrderHistory() {
  const router = useRouter();
  const [slices, setSlices]   = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage]       = useState(1);
  const [total, setTotal]     = useState(0);
  const [expanded, setExpanded] = useState<string | null>(null);

  const fetchHistory = useCallback(async (p = 1) => {
    setLoading(true);
    const r = await fetch(`/api/merchant/orders/history?page=${p}`);
    if (r.status === 401) { router.push('/merchant/login'); return; }
    const d = await r.json();
    setSlices(d.slices || []);
    setTotal(d.total || 0);
    setLoading(false);
  }, [router]);

  useEffect(() => { fetchHistory(page); }, [fetchHistory, page]);

  const totalPages = Math.ceil(total / 20);
  const totalRev   = slices.reduce((s, sl) => s + (sl.subtotal || 0), 0);

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <header className="border-b border-gray-800 px-5 py-4 flex items-center gap-3 sticky top-0 bg-gray-950 z-10">
        <button onClick={() => router.push('/merchant/orders')} className="text-gray-400 hover:text-white p-1">{back}</button>
        <img src="/logo.jpeg" alt="Instadal" className="h-7 w-auto object-contain" />
        <span className="text-xs font-black tracking-widest text-gray-500 uppercase">Order History</span>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-6 space-y-5">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-xl font-black">Completed Orders</h1>
            <p className="text-gray-500 text-xs mt-0.5">{total} total · showing page {page} of {totalPages || 1}</p>
          </div>
          {slices.length > 0 && (
            <div className="text-right">
              <p className="text-[10px] text-gray-500 font-bold uppercase">This page</p>
              <p className="text-sm font-black text-orange-400">{fmt(totalRev)}</p>
            </div>
          )}
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16">
            <div className="w-6 h-6 border-2 border-orange-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : slices.length === 0 ? (
          <div className="text-center py-16">
            <p className="text-4xl mb-3">📦</p>
            <p className="text-gray-500 text-sm">No completed orders yet</p>
          </div>
        ) : (
          <div className="space-y-3">
            {slices.map(slice => {
              const order = slice.orders || {};
              const isExp = expanded === slice.id;
              return (
                <div key={slice.id} className="bg-gray-900 border border-gray-800 rounded-2xl overflow-hidden">
                  <div className="p-4 cursor-pointer flex items-start justify-between gap-3"
                    onClick={() => setExpanded(isExp ? null : slice.id)}>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <span className={`text-[10px] font-black px-2 py-0.5 rounded-md border ${statusStyle[slice.status] || 'bg-gray-800 text-gray-400 border-gray-700'}`}>
                          {slice.status}
                        </span>
                        {order.order_code && <span className="text-[10px] text-gray-600 font-bold">{order.order_code}</span>}
                        <span className="text-[10px] text-gray-600">{timeAgo(slice.created_at)}</span>
                      </div>
                      <p className="font-black text-sm text-white">{order.customer_name || 'Customer'}</p>
                      <p className="text-xs text-gray-500">
                        {(slice.items || []).length} item{(slice.items||[]).length !== 1 ? 's' : ''} · <span className="text-orange-400 font-black">{fmt(slice.subtotal || 0)}</span>
                      </p>
                    </div>
                    <svg className={`text-gray-500 transition-transform w-4 h-4 shrink-0 ${isExp ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>
                  </div>

                  {isExp && (
                    <div className="border-t border-gray-800 p-4 space-y-3">
                      <div>
                        <p className="text-[10px] font-black text-gray-500 uppercase tracking-wider mb-2">Items prepared</p>
                        <div className="space-y-1">
                          {(slice.items || []).map((item: any, i: number) => (
                            <div key={i} className="flex justify-between text-xs py-1 border-b border-gray-800 last:border-0">
                              <span className="text-gray-300 font-bold">{item.quantity || 1}× {item.name}</span>
                              <span className="text-gray-500">{fmt((item.price||0)*(item.quantity||1))}</span>
                            </div>
                          ))}
                          <div className="flex justify-between text-xs pt-2 font-black">
                            <span className="text-gray-400">Subtotal</span>
                            <span className="text-orange-400">{fmt(slice.subtotal || 0)}</span>
                          </div>
                        </div>
                      </div>
                      <div className="bg-gray-800 rounded-xl p-3 text-xs space-y-1">
                        <p className="text-gray-300 font-bold">{order.customer_name}</p>
                        {order.customer_phone && <p className="text-gray-500">{order.customer_phone}</p>}
                        {order.delivery_address && <p className="text-gray-400">{order.delivery_address}</p>}
                      </div>
                      <p className="text-[10px] text-gray-600">{new Date(slice.created_at).toLocaleString()}</p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-3 pt-2">
            <button onClick={() => setPage(p => Math.max(1, p-1))} disabled={page === 1}
              className="text-xs font-black px-4 py-2 bg-gray-900 border border-gray-800 rounded-xl disabled:opacity-40 hover:border-gray-600 transition-colors">
              ← Prev
            </button>
            <span className="text-xs text-gray-500 font-bold">{page} / {totalPages}</span>
            <button onClick={() => setPage(p => Math.min(totalPages, p+1))} disabled={page === totalPages}
              className="text-xs font-black px-4 py-2 bg-gray-900 border border-gray-800 rounded-xl disabled:opacity-40 hover:border-gray-600 transition-colors">
              Next →
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
