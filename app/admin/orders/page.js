"use client";
import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';

const icons = {
  back:     <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>,
  refresh:  <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>,
  send:     <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>,
  eye:      <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>,
  warn:     <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>,
  check:    <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5"/></svg>,
  whatsapp: <svg width="14" height="14" fill="currentColor" viewBox="0 0 24 24"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413z"/></svg>,
  chevron:  <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>,
  truck:    <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>,
};

const statusColors = {
  pending:    'bg-yellow-900/40 text-yellow-400',
  processing: 'bg-blue-900/40 text-blue-400',
  ready:      'bg-green-900/40 text-green-400',
  delivered:  'bg-gray-800 text-gray-400',
  cancelled:  'bg-red-900/40 text-red-400',
};

const sliceColors = {
  pending:   'text-gray-500',
  sent:      'text-blue-400',
  seen:      'text-purple-400',
  confirmed: 'text-orange-400',
  ready:     'text-green-400',
  issue:     'text-red-400',
};

export default function AdminOrders() {
  const router = useRouter();
  const [orders, setOrders]   = useState([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(null);
  const [pushing, setPushing]   = useState(null);
  const [filter, setFilter]     = useState('all');

  // Fix 5: confirmation modal state
  const [confirmPush, setConfirmPush] = useState(null); // order object to confirm
  // Fix H: delivering state
  const [delivering, setDelivering] = useState(null);

  const fetchOrders = useCallback((isBackground = false) => {
    if (!isBackground) setLoading(true);
    fetch('/api/admin/orders')
      .then(r => {
        if (r.status === 401) { router.push('/admin/login'); return null; }
        return r.json();
      })
      .then(d => { if (!d) return; setOrders(d.orders || []); setLoading(false); });
  }, []);

  useEffect(() => { fetchOrders(); }, [fetchOrders]);

  // Fix 8: 1-second background polling for admin orders
  useEffect(() => {
    const interval = setInterval(() => fetchOrders(true), 1000);
    return () => clearInterval(interval);
  }, [fetchOrders]);

  // Fix 5: actual push after confirmation
  const pushToVendors = async (orderId) => {
    setConfirmPush(null);
    setPushing(orderId);
    const res = await fetch('/api/admin/orders/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId }),
    });
    const data = await res.json();
    setPushing(null);
    if (data.success) {
      fetchOrders();
    } else {
      alert(data.error || 'Failed to push order');
    }
  };

  // Fix H: mark as delivered
  const markDelivered = async (orderId) => {
    setDelivering(orderId);
    await fetch('/api/admin/orders', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId, status: 'delivered' }),
    });
    setDelivering(null);
    fetchOrders(true);
  };

  const handleChase = (slice) => {
    const phone = slice.vendors?.phone?.replace(/\D/g, '') || '';
    const name  = slice.vendors?.name || 'Vendor';
    const msg   = 'Hi ' + name + ', you have a new order on Instadal. Please check your portal.';
    window.open('https://wa.me/' + phone + '?text=' + encodeURIComponent(msg), '_blank');
  };

  const filteredOrders = filter === 'all' ? orders : orders.filter(o => o.status === filter);

  return (
    <div className="min-h-screen bg-gray-950 text-white">

      {/* Fix 5: Push confirmation modal */}
      {confirmPush && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 px-4">
          <div className="bg-gray-900 border border-gray-700 rounded-2xl p-6 max-w-sm w-full space-y-4">
            <h3 className="font-black text-white text-base">Push to Vendors?</h3>
            <p className="text-gray-400 text-sm">
              This will send order <span className="text-orange-400 font-black">{confirmPush.order_code}</span> to vendors immediately. Only do this after you've verified the order.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setConfirmPush(null)}
                className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-300 font-black text-sm py-3 rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => pushToVendors(confirmPush.id)}
                className="flex-1 bg-orange-600 hover:bg-orange-500 text-white font-black text-sm py-3 rounded-xl transition-colors flex items-center justify-center gap-2"
              >
                {icons.send} Yes, Push
              </button>
            </div>
          </div>
        </div>
      )}

      <header className="border-b border-gray-800 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button onClick={() => router.push('/admin/dashboard')} className="text-gray-400 hover:text-white transition-colors">{icons.back}</button>
          <img src="/logo.jpeg" alt="Instadal" className="h-7 w-auto object-contain" />
          <span className="text-xs font-black tracking-widest text-gray-500 uppercase">Orders</span>
        </div>
        <button onClick={() => fetchOrders()} className="text-gray-400 hover:text-white transition-colors p-1.5">{icons.refresh}</button>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-6 space-y-5">
        <div>
          <h1 className="text-xl font-black">Orders</h1>
          <p className="text-gray-500 text-xs mt-0.5">{orders.length} total · live updates every second</p>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
          {['all', 'pending', 'processing', 'ready', 'delivered', 'cancelled'].map(f => (
            <button key={f} onClick={() => setFilter(f)}
              className={'text-xs font-black px-3 py-1.5 rounded-lg whitespace-nowrap transition-colors capitalize ' +
                (filter === f ? 'bg-orange-600 text-white' : 'bg-gray-900 text-gray-500 hover:text-white')}>
              {f}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="text-center py-16 text-gray-600 text-sm">Loading orders...</div>
        ) : filteredOrders.length === 0 ? (
          <div className="text-center py-16">
            <p className="text-gray-500 text-sm">No orders here yet.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredOrders.map(order => (
              <div key={order.id} className="bg-gray-900 border border-gray-800 rounded-2xl overflow-hidden">

                <div className="p-4 cursor-pointer flex items-center justify-between gap-3"
                  onClick={() => setExpanded(expanded === order.id ? null : order.id)}>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className={'text-[10px] font-black px-2 py-0.5 rounded-md uppercase ' + (statusColors[order.status] || 'bg-gray-800 text-gray-400')}>
                        {order.status}
                      </span>
                      {order.order_code && <span className="text-[10px] font-black text-orange-400">{order.order_code}</span>}
                    </div>
                    <p className="font-black text-sm text-white truncate">{order.customer_name || order.customer_email}</p>
                    <p className="text-xs text-gray-500">
                      {order.city} · ₦{Number(order.total_amount).toLocaleString()} · {new Date(order.created_at).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' })}
                    </p>
                  </div>
                  <div className={'text-gray-500 transition-transform ' + (expanded === order.id ? 'rotate-180' : '')}>
                    {icons.chevron}
                  </div>
                </div>

                {expanded === order.id && (
                  <div className="border-t border-gray-800 p-4 space-y-4">

                    {/* Items */}
                    <div>
                      <p className="text-xs font-black text-gray-400 uppercase tracking-wider mb-2">Items Ordered</p>
                      <div className="space-y-1.5">
                        {(order.items || []).map((item, i) => (
                          <div key={i} className="flex items-center justify-between text-xs">
                            <span className="text-gray-300">{item.quantity || 1}x {item.name}</span>
                            <span className="text-gray-500">₦{Number(item.price).toLocaleString()}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Vendor slices */}
                    {order.order_slices && order.order_slices.length > 0 && (
                      <div>
                        <p className="text-xs font-black text-gray-400 uppercase tracking-wider mb-2">Vendor Slices</p>
                        <div className="space-y-2">
                          {order.order_slices.map(slice => (
                            <div key={slice.id} className="bg-gray-800 rounded-xl p-3 flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-xs font-black text-white truncate">{slice.vendors?.name || 'Unknown Vendor'}</p>
                                <p className="text-[10px] text-gray-500">
                                  {slice.items?.length || 0} item{slice.items?.length !== 1 ? 's' : ''} · ₦{Number(slice.subtotal).toLocaleString()}
                                </p>
                                <p className={'text-[10px] font-black mt-0.5 ' + (slice.delivery_mode === 'vendor_delivers' ? 'text-blue-400' : 'text-gray-600')}>
                                  {slice.delivery_mode === 'vendor_delivers' ? 'Vendor Delivers' : 'Instadal Delivers'}
                                </p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className={'text-[10px] font-black uppercase ' + (sliceColors[slice.status] || 'text-gray-500')}>
                                  {slice.status === 'seen' ? (
                                    <span className="flex items-center gap-1">{icons.eye} seen</span>
                                  ) : slice.status === 'issue' ? (
                                    <span className="flex items-center gap-1">{icons.warn} issue</span>
                                  ) : slice.status}
                                </span>
                                {slice.status === 'sent' && !slice.seen_at && (
                                  <button onClick={() => handleChase(slice)}
                                    className="flex items-center gap-1 text-[10px] font-black text-green-400 bg-green-900/30 px-2 py-1 rounded-lg">
                                    {icons.whatsapp} Chase
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Customer info */}
                    <div className="bg-gray-800 rounded-xl p-3 space-y-1">
                      <p className="text-xs font-black text-gray-400 uppercase tracking-wider mb-1.5">Customer</p>
                      <p className="text-xs text-gray-300">{order.customer_name}</p>
                      <p className="text-xs text-gray-500">{order.customer_email}</p>
                      {order.customer_phone && <p className="text-xs text-gray-500">{order.customer_phone}</p>}
                      {order.delivery_address && <p className="text-xs text-gray-500">{order.delivery_address}</p>}
                      {order.nickname && <p className="text-xs text-orange-400 font-black">Nickname: {order.nickname}</p>}
                    </div>

                    {/* Fix 5: Push button now opens confirm modal first */}
                    {order.status === 'pending' && (
                      <button
                        onClick={() => setConfirmPush(order)}
                        disabled={pushing === order.id}
                        className="w-full bg-orange-600 hover:bg-orange-500 text-white font-black text-sm py-3 rounded-xl transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                      >
                        {pushing === order.id ? 'Pushing...' : <span className="flex items-center gap-2">{icons.send} Push to Vendors</span>}
                      </button>
                    )}

                    {/* Fix H: Mark Delivered button for ready orders */}
                    {order.status === 'ready' && (
                      <button
                        onClick={() => markDelivered(order.id)}
                        disabled={delivering === order.id}
                        className="w-full bg-green-700 hover:bg-green-600 text-white font-black text-sm py-3 rounded-xl transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                      >
                        {delivering === order.id ? 'Marking...' : <span className="flex items-center gap-2">{icons.truck} Mark as Delivered</span>}
                      </button>
                    )}

                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
