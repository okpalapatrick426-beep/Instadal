"use client";
import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';

const statusColors = {
  pending:          'bg-yellow-900/40 text-yellow-400',
  processing:       'bg-blue-900/40 text-blue-400',
  confirmed:        'bg-orange-900/40 text-orange-400',
  ready:            'bg-purple-900/40 text-purple-400',
  out_for_delivery: 'bg-cyan-900/40 text-cyan-400',
  delivered:        'bg-gray-800 text-gray-400',
  cancelled:        'bg-red-900/40 text-red-400',
};
const sliceColors = {
  pending: 'text-gray-500', sent: 'text-blue-400', seen: 'text-purple-400',
  confirmed: 'text-orange-400', ready: 'text-green-400', issue: 'text-red-400',
};

function timeAgo(d) {
  if (!d) return '';
  const m = Math.floor((Date.now() - new Date(d)) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return m + 'm ago';
  const h = Math.floor(m / 60);
  if (h < 24) return h + 'h ago';
  return Math.floor(h / 24) + 'd ago';
}

export default function AdminOrders() {
  const router = useRouter();
  const [orders, setOrders]         = useState([]);
  const [loading, setLoading]       = useState(true);
  const [expanded, setExpanded]     = useState(null);
  const [pushing, setPushing]       = useState(null);
  const [actioning, setActioning]   = useState(null);
  const [sendingWa, setSendingWa]   = useState(null);
  const [filter, setFilter]         = useState('all');
  const [confirmPush, setConfirmPush] = useState(null);

  const fetchOrders = useCallback((bg = false) => {
    if (!bg) setLoading(true);
    fetch('/api/admin/orders')
      .then(r => { if (r.status === 401) { router.push('/admin/login'); return null; } return r.json(); })
      .then(d => { if (!d) return; setOrders(d.orders || []); setLoading(false); });
  }, [router]);

  useEffect(() => { fetchOrders(); }, [fetchOrders]);
  useEffect(() => {
    const t = setInterval(() => fetchOrders(true), 1000);
    return () => clearInterval(t);
  }, [fetchOrders]);

  const pushToVendors = async (orderId) => {
    setConfirmPush(null);
    setPushing(orderId);
    const res  = await fetch('/api/admin/orders/push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orderId }) });
    const data = await res.json();
    setPushing(null);
    if (data.success) fetchOrders();
    else alert(data.error || 'Failed to push order');
  };

  const updateOrderStatus = async (orderId, status) => {
    setActioning(orderId + status);
    await fetch('/api/admin/orders', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId, status }),
    });
    setActioning(null);
    fetchOrders(true);
  };

  const sendWhatsApp = async (order) => {
    if (!order.pending_whatsapp_message || !order.customer_phone) return;
    setSendingWa(order.id);
    const phone = order.customer_phone.replace(/\D/g, '');
    const intlPhone = phone.startsWith('0') ? '234' + phone.slice(1) : phone.startsWith('234') ? phone : '234' + phone;
    const url = 'https://wa.me/' + intlPhone + '?text=' + encodeURIComponent(order.pending_whatsapp_message);
    window.open(url, '_blank');
    await fetch('/api/admin/orders', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orderId: order.id, action: 'whatsapp_sent' }) });
    setSendingWa(null);
    fetchOrders(true);
  };

  const handleChase = (slice) => {
    const phone = ((slice.vendors && slice.vendors.phone) || '').replace(/\D/g, '');
    const intlPhone = phone.startsWith('0') ? '234' + phone.slice(1) : phone;
    const msg = `Hi ${(slice.vendors && slice.vendors.name) || 'Vendor'}, you have a new order on Instadal. Please check your portal.`;
    window.open('https://wa.me/' + intlPhone + '?text=' + encodeURIComponent(msg), '_blank');
  };

  const filtered = filter === 'all' ? orders : orders.filter(o => o.status === filter);

  // Order flow steps for display
  const flowSteps = ['pending','processing','confirmed','ready','out_for_delivery','delivered'];
  const flowLabels = {
    pending: 'Pending', processing: 'Pushed to Vendors', confirmed: 'Vendor Confirmed',
    ready: 'Ready for Pickup', out_for_delivery: 'Out for Delivery', delivered: 'Delivered',
  };

  return (
    <div className="min-h-screen bg-gray-950 text-white">

      {/* Push confirm modal */}
      {confirmPush && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 px-4">
          <div className="bg-gray-900 border border-gray-700 rounded-2xl p-6 max-w-sm w-full space-y-4">
            <h3 className="font-black text-white">Push to Vendors?</h3>
            <p className="text-gray-400 text-sm">Send order <span className="text-orange-400 font-black">{confirmPush.order_code}</span> to vendors now.</p>
            <div className="flex gap-3">
              <button onClick={() => setConfirmPush(null)} className="flex-1 bg-gray-800 text-gray-300 font-black text-sm py-3 rounded-xl">Cancel</button>
              <button onClick={() => pushToVendors(confirmPush.id)} className="flex-1 bg-orange-600 hover:bg-orange-500 text-white font-black text-sm py-3 rounded-xl">Yes, Push</button>
            </div>
          </div>
        </div>
      )}

      <header className="border-b border-gray-800 px-6 py-4 flex items-center justify-between sticky top-0 bg-gray-950 z-10">
        <div className="flex items-center gap-3">
          <button onClick={() => router.push('/admin/dashboard')} className="text-gray-400 hover:text-white">
            <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
          </button>
          <img src="/logo.jpeg" alt="Instadal" className="h-7 w-auto object-contain" />
          <span className="text-xs font-black tracking-widest text-gray-500 uppercase">Orders</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-gray-600 font-bold">live · 1s</span>
          <button onClick={() => fetchOrders()} className="text-gray-400 hover:text-white p-1.5">
            <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
          </button>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-6 space-y-5">
        <div>
          <h1 className="text-xl font-black">Orders</h1>
          <p className="text-gray-500 text-xs mt-0.5">{orders.length} total</p>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1">
          {['all','pending','processing','confirmed','ready','out_for_delivery','delivered','cancelled'].map(f => (
            <button key={f} onClick={() => setFilter(f)}
              className={'text-xs font-black px-3 py-1.5 rounded-lg whitespace-nowrap capitalize transition-colors ' + (filter === f ? 'bg-orange-600 text-white' : 'bg-gray-900 text-gray-500 hover:text-white')}>
              {f === 'out_for_delivery' ? 'On the way' : f}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="text-center py-16 text-gray-600 text-sm">Loading orders...</div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16"><p className="text-gray-500 text-sm">No orders here.</p></div>
        ) : (
          <div className="space-y-3">
            {filtered.map(order => (
              <div key={order.id} className="bg-gray-900 border border-gray-800 rounded-2xl overflow-hidden">

                <div className="p-4 cursor-pointer flex items-start justify-between gap-3"
                  onClick={() => setExpanded(expanded === order.id ? null : order.id)}>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <span className={'text-[10px] font-black px-2 py-0.5 rounded-md uppercase ' + (statusColors[order.status] || 'bg-gray-800 text-gray-400')}>
                        {order.status === 'out_for_delivery' ? 'On the way' : order.status}
                      </span>
                      {order.order_code && <span className="text-[10px] font-black text-orange-400">{order.order_code}</span>}
                      {order.pending_whatsapp_message && !order.whatsapp_sent && (
                        <span className="text-[10px] font-black text-green-400 bg-green-900/30 px-2 py-0.5 rounded-md">WA pending</span>
                      )}
                    </div>
                    <p className="font-black text-sm text-white truncate">{order.customer_name || order.customer_email}</p>
                    <p className="text-xs text-gray-500">{order.city} · ₦{Number(order.total_amount).toLocaleString()} · {timeAgo(order.created_at)}</p>
                  </div>
                  <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"
                    className={'text-gray-500 transition-transform shrink-0 mt-1 ' + (expanded === order.id ? 'rotate-180' : '')}>
                    <path d="M6 9l6 6 6-6"/>
                  </svg>
                </div>

                {expanded === order.id && (
                  <div className="border-t border-gray-800 p-4 space-y-4">

                    {/* Order flow progress */}
                    <div>
                      <p className="text-xs font-black text-gray-400 uppercase tracking-wider mb-2">Order Flow</p>
                      <div className="flex items-center gap-1 overflow-x-auto pb-1">
                        {flowSteps.map((step, i) => {
                          const stepIdx = flowSteps.indexOf(order.status);
                          const done = i <= stepIdx;
                          return (
                            <div key={step} className="flex items-center gap-1 shrink-0">
                              <div className={'w-2 h-2 rounded-full ' + (done ? 'bg-orange-500' : 'bg-gray-700')} />
                              <span className={'text-[9px] font-black ' + (done ? 'text-orange-400' : 'text-gray-600')}>{flowLabels[step]}</span>
                              {i < flowSteps.length - 1 && <div className={'w-3 h-px ' + (i < stepIdx ? 'bg-orange-500' : 'bg-gray-700')} />}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Items */}
                    <div>
                      <p className="text-xs font-black text-gray-400 uppercase tracking-wider mb-2">Items</p>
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
                        <p className="text-xs font-black text-gray-400 uppercase tracking-wider mb-2">Vendor Slices</p>
                        <div className="space-y-2">
                          {order.order_slices.map(slice => (
                            <div key={slice.id} className="bg-gray-800 rounded-xl p-3 flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-xs font-black text-white truncate">{(slice.vendors && slice.vendors.name) || 'Unknown'}</p>
                                <p className="text-[10px] text-gray-500">₦{Number(slice.subtotal || 0).toLocaleString()}</p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className={'text-[10px] font-black uppercase ' + (sliceColors[slice.status] || 'text-gray-500')}>{slice.status}</span>
                                {(slice.status === 'sent' || slice.status === 'seen') && (
                                  <button onClick={() => handleChase(slice)}
                                    className="text-[10px] font-black text-green-400 bg-green-900/30 px-2 py-1 rounded-lg flex items-center gap-1">
                                    <svg width="11" height="11" fill="currentColor" viewBox="0 0 24 24"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413z"/></svg>
                                    Chase
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Customer info */}
                    <div className="bg-gray-800 rounded-xl p-3 space-y-1 text-xs">
                      <p className="font-black text-gray-400 uppercase tracking-wider text-[10px] mb-1.5">Customer</p>
                      <p className="text-gray-300">{order.customer_name}</p>
                      <p className="text-gray-500">{order.customer_email}</p>
                      {order.customer_phone && <p className="text-gray-500">{order.customer_phone}</p>}
                      {order.delivery_address && <p className="text-gray-400">{order.delivery_address}</p>}
                      {order.nickname && <p className="text-orange-400 font-black">Nickname: {order.nickname}</p>}
                    </div>

                    {/* WhatsApp Confirmation */}
                    {order.pending_whatsapp_message && !order.whatsapp_sent && (
                      <button onClick={() => sendWhatsApp(order)} disabled={sendingWa === order.id}
                        className="w-full bg-green-700 hover:bg-green-600 text-white font-black text-sm py-3 rounded-xl transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
                        <svg width="16" height="16" fill="currentColor" viewBox="0 0 24 24"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413z"/></svg>
                        {sendingWa === order.id ? 'Opening WhatsApp...' : `Send WA to ${(order.customer_name && order.customer_name.split(' ')[0]) || 'Customer'}`}
                      </button>
                    )}
                    {order.whatsapp_sent && (
                      <p className="text-center text-xs font-black text-green-500">✓ WhatsApp confirmation sent</p>
                    )}

                    {/* ACTION BUTTONS — one per status */}

                    {/* STEP 1: Push to Vendors (pending) */}
                    {order.status === 'pending' && (
                      <button onClick={() => setConfirmPush(order)} disabled={pushing === order.id}
                        className="w-full bg-orange-600 hover:bg-orange-500 text-white font-black text-sm py-3 rounded-xl transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
                        <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
                        {pushing === order.id ? 'Pushing...' : 'Push to Vendors'}
                      </button>
                    )}

                    {/* STEP 2: Waiting for vendor to confirm — no admin action, just info */}
                    {order.status === 'processing' && (
                      <div className="bg-blue-900/20 border border-blue-800/30 rounded-xl p-3 text-center">
                        <p className="text-xs font-black text-blue-400">⏳ Waiting for vendor to confirm items are available</p>
                      </div>
                    )}

                    {/* STEP 3: All vendors confirmed — admin goes to pick up */}
                    {order.status === 'confirmed' && (
                      <div className="bg-orange-900/20 border border-orange-800/30 rounded-xl p-3 text-center">
                        <p className="text-xs font-black text-orange-400">📦 Vendor confirmed — waiting for vendor to mark ready for pickup</p>
                      </div>
                    )}

                    {/* STEP 4: Vendor marked ready — admin picks up, marks out for delivery */}
                    {order.status === 'ready' && (
                      <button onClick={() => updateOrderStatus(order.id, 'out_for_delivery')} disabled={actioning === order.id + 'out_for_delivery'}
                        className="w-full bg-cyan-700 hover:bg-cyan-600 text-white font-black text-sm py-3 rounded-xl transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
                        <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>
                        {actioning === order.id + 'out_for_delivery' ? 'Updating...' : 'Picked Up — Out for Delivery'}
                      </button>
                    )}

                    {/* STEP 5: Out for delivery — mark delivered */}
                    {order.status === 'out_for_delivery' && (
                      <button onClick={() => updateOrderStatus(order.id, 'delivered')} disabled={actioning === order.id + 'delivered'}
                        className="w-full bg-green-700 hover:bg-green-600 text-white font-black text-sm py-3 rounded-xl transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
                        <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5"/></svg>
                        {actioning === order.id + 'delivered' ? 'Marking...' : '✓ Mark as Delivered'}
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
