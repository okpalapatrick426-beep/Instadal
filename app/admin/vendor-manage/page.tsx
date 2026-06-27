"use client";
import { useState, useEffect, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

const fmt = (n: number) => `₦${Number(n).toLocaleString('en-NG')}`;
const icons = {
  back: <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>,
  plus: <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>,
  edit: <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>,
  trash: <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg>,
  close: <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></svg>,
  check: <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5"/></svg>,
  box: <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>,
  order: <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="2"/></svg>,
  chart: <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>,
};

const STATUS_COLORS: Record<string,string> = {
  sent: 'bg-yellow-900/40 text-yellow-400',
  confirmed: 'bg-blue-900/40 text-blue-400',
  ready: 'bg-orange-900/40 text-orange-400',
  delivered: 'bg-green-900/40 text-green-400',
  cancelled: 'bg-red-900/40 text-red-400',
};

const BLANK_PRODUCT = { name: '', description: '', price: '', customer_price: '', category: 'General', is_available: true };

export default function AdminVendorManage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const vendorId = searchParams.get('vendor_id');
  const vendorName = searchParams.get('vendor_name') || 'Vendor';

  const [tab, setTab] = useState<'products'|'orders'|'stats'>('products');
  const [products, setProducts] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editProduct, setEditProduct] = useState<any>(null);
  const [form, setForm] = useState<any>(BLANK_PRODUCT);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!vendorId) return;
    setLoading(true);
    const res = await fetch(`/api/admin/vendor-manage?vendor_id=${vendorId}&type=${tab}`, { credentials: 'include' });
    const data = await res.json();
    if (tab === 'products') setProducts(data.products || []);
    if (tab === 'orders') setOrders(data.orders || []);
    if (tab === 'stats') setStats(data);
    setLoading(false);
  }, [vendorId, tab]);

  useEffect(() => { load(); }, [load]);

  const openAdd = () => { setEditProduct(null); setForm(BLANK_PRODUCT); setShowModal(true); };
  const openEdit = (p: any) => {
    setEditProduct(p);
    setForm({ name: p.name, description: p.description || '', price: p.price, customer_price: p.customer_price || '', category: p.category || 'General', is_available: p.is_available });
    setShowModal(true);
  };

  const handleSave = async () => {
    if (!form.name || !form.price) { alert('Name and price are required'); return; }
    setSaving(true);
    const res = await fetch('/api/admin/vendor-manage', {
      method: editProduct ? 'PUT' : 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(editProduct ? { id: editProduct.id, ...form } : { vendor_id: vendorId, ...form }),
    });
    const data = await res.json();
    setSaving(false);
    if (res.ok) { setShowModal(false); load(); }
    else alert(data.error || 'Something went wrong');
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this product? This cannot be undone.')) return;
    await fetch(`/api/admin/vendor-manage?id=${id}`, { method: 'DELETE', credentials: 'include' });
    load();
  };

  const updateOrderStatus = async (sliceId: string, status: string) => {
    await fetch('/api/admin/vendor-manage', {
      method: 'PATCH', credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slice_id: sliceId, status }),
    });
    load();
  };

  if (!vendorId) return <div className="min-h-screen bg-gray-950 text-white flex items-center justify-center"><p>No vendor selected.</p></div>;

  return (
    <div className="min-h-screen bg-gray-950 text-white pb-20">
      {/* Header */}
      <header className="sticky top-0 z-10 bg-gray-950/95 backdrop-blur border-b border-gray-800/60 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button onClick={() => router.back()} className="text-gray-400 hover:text-white">{icons.back}</button>
          <div>
            <p className="text-xs text-gray-500 uppercase tracking-widest">Managing</p>
            <h1 className="font-black text-sm">{vendorName}</h1>
          </div>
        </div>
        {tab === 'products' && (
          <button onClick={openAdd} className="flex items-center gap-1.5 bg-orange-600 hover:bg-orange-500 text-white text-xs font-black px-3 py-2 rounded-xl transition-colors">
            {icons.plus} Add Product
          </button>
        )}
      </header>

      {/* Tabs */}
      <div className="flex border-b border-gray-800/60">
        {[
          { key: 'products', label: 'Products', icon: icons.box },
          { key: 'orders', label: 'Orders', icon: icons.order },
          { key: 'stats', label: 'Stats', icon: icons.chart },
        ].map(t => (
          <button key={t.key} onClick={() => setTab(t.key as any)}
            className={`flex-1 flex items-center justify-center gap-1.5 py-3 text-xs font-black transition-colors border-b-2 ${tab === t.key ? 'border-orange-500 text-orange-400' : 'border-transparent text-gray-500 hover:text-gray-300'}`}>
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      <main className="max-w-2xl mx-auto px-4 py-4 space-y-3">
        {loading ? (
          <div className="flex items-center justify-center py-16"><div className="w-6 h-6 border-2 border-orange-500 border-t-transparent rounded-full animate-spin"/></div>
        ) : tab === 'products' ? (
          <>
            {products.length === 0 ? (
              <div className="text-center py-16 text-gray-500">
                <p className="mb-3">No products yet.</p>
                <button onClick={openAdd} className="bg-orange-600 text-white text-xs font-black px-4 py-2 rounded-xl">Add First Product</button>
              </div>
            ) : products.map(p => (
              <div key={p.id} className="bg-gray-900 border border-gray-800/60 rounded-2xl p-4 flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <p className="font-black text-sm truncate">{p.name}</p>
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${p.status === 'approved' ? 'bg-green-900/40 text-green-400' : 'bg-yellow-900/40 text-yellow-400'}`}>{p.status === 'approved' ? 'Live' : 'Pending'}</span>
                    {!p.is_available && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-red-900/40 text-red-400">Unavailable</span>}
                  </div>
                  <p className="text-xs text-gray-400">{p.category}</p>
                  <div className="flex items-center gap-3 mt-1">
                    <span className="text-xs text-gray-500">Cost: {fmt(p.price)}</span>
                    <span className="text-xs font-bold text-orange-400">Customer: {fmt(p.customer_price || p.price)}</span>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => openEdit(p)} className="p-2 bg-gray-800 hover:bg-gray-700 rounded-xl text-gray-400 hover:text-white transition-colors">{icons.edit}</button>
                  <button onClick={() => handleDelete(p.id)} className="p-2 bg-gray-800 hover:bg-red-900/40 rounded-xl text-gray-400 hover:text-red-400 transition-colors">{icons.trash}</button>
                </div>
              </div>
            ))}
          </>
        ) : tab === 'orders' ? (
          <>
            {orders.length === 0 ? (
              <div className="text-center py-16 text-gray-500">No orders yet for this vendor.</div>
            ) : orders.map((s: any) => {
              const order = s.orders;
              const items = (s.items || []).map((i: any) => `${i.quantity||1}× ${i.name}`).join(', ');
              return (
                <div key={s.id} className="bg-gray-900 border border-gray-800/60 rounded-2xl p-4 space-y-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="font-black text-sm">{order?.order_code}</p>
                      <p className="text-xs text-gray-400">{order?.customer_name} · {fmt(s.subtotal)}</p>
                      <p className="text-xs text-gray-500 mt-0.5">{items}</p>
                    </div>
                    <span className={`text-[10px] font-bold px-2 py-1 rounded-full ${STATUS_COLORS[s.status] || 'bg-gray-800 text-gray-400'}`}>{s.status}</span>
                  </div>
                  {['sent','confirmed'].includes(s.status) && (
                    <div className="flex gap-2">
                      <button onClick={() => updateOrderStatus(s.id, 'confirmed')}
                        className="flex-1 bg-blue-900/40 hover:bg-blue-800/40 text-blue-400 text-xs font-black py-2 rounded-xl transition-colors">
                        Confirm
                      </button>
                      <button onClick={() => updateOrderStatus(s.id, 'ready')}
                        className="flex-1 bg-orange-900/40 hover:bg-orange-800/40 text-orange-400 text-xs font-black py-2 rounded-xl transition-colors">
                        Mark Ready
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </>
        ) : stats && (
          <div className="space-y-3">
            {[
              { label: 'Today', ...stats.today },
              { label: 'This Week', ...stats.week },
              { label: 'All Time', ...stats.allTime },
            ].map(s => (
              <div key={s.label} className="bg-gray-900 border border-gray-800/60 rounded-2xl p-5">
                <p className="text-xs text-gray-500 uppercase tracking-widest mb-2">{s.label}</p>
                <p className="text-2xl font-black">{fmt(s.revenue)}</p>
                <p className="text-sm text-gray-400 mt-1">{s.orders} orders</p>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Add/Edit Product Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-end sm:items-center justify-center p-4">
          <div className="bg-gray-900 border border-gray-800 rounded-3xl w-full max-w-md max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-800 sticky top-0 bg-gray-900">
              <h2 className="font-black text-sm">{editProduct ? 'Edit Product' : 'Add Product'}</h2>
              <button onClick={() => setShowModal(false)} className="text-gray-500 hover:text-white">{icons.close}</button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="text-xs text-gray-400 font-bold mb-1 block">Product Name *</label>
                <input value={form.name} onChange={e => setForm({...form, name: e.target.value})}
                  placeholder="e.g. Jollof Rice Special"
                  className="w-full bg-gray-800 border border-gray-700 rounded-xl px-3 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-orange-500"/>
              </div>
              <div>
                <label className="text-xs text-gray-400 font-bold mb-1 block">Description</label>
                <textarea value={form.description} onChange={e => setForm({...form, description: e.target.value})}
                  rows={2} placeholder="Short description..."
                  className="w-full bg-gray-800 border border-gray-700 rounded-xl px-3 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-orange-500 resize-none"/>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-gray-400 font-bold mb-1 block">Vendor Price (₦) *</label>
                  <input type="number" value={form.price} onChange={e => setForm({...form, price: e.target.value})}
                    placeholder="2000"
                    className="w-full bg-gray-800 border border-gray-700 rounded-xl px-3 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-orange-500"/>
                </div>
                <div>
                  <label className="text-xs text-gray-400 font-bold mb-1 block">Customer Price (₦)</label>
                  <input type="number" value={form.customer_price} onChange={e => setForm({...form, customer_price: e.target.value})}
                    placeholder="2600 (auto +30%)"
                    className="w-full bg-gray-800 border border-gray-700 rounded-xl px-3 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-orange-500"/>
                </div>
              </div>
              <div>
                <label className="text-xs text-gray-400 font-bold mb-1 block">Category</label>
                <input value={form.category} onChange={e => setForm({...form, category: e.target.value})}
                  placeholder="e.g. Rice, Drinks, Protein"
                  className="w-full bg-gray-800 border border-gray-700 rounded-xl px-3 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-orange-500"/>
              </div>
              <div className="flex items-center gap-3">
                <button onClick={() => setForm({...form, is_available: !form.is_available})}
                  className={`w-10 h-6 rounded-full transition-colors ${form.is_available ? 'bg-orange-500' : 'bg-gray-700'} relative`}>
                  <span className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${form.is_available ? 'translate-x-4' : 'translate-x-0.5'}`}/>
                </button>
                <span className="text-sm text-gray-300">Available for ordering</span>
              </div>
              {form.price && form.customer_price && (
                <div className="bg-orange-900/20 border border-orange-800/30 rounded-xl p-3 text-xs text-orange-300">
                  Markup: {(((parseFloat(form.customer_price) - parseFloat(form.price)) / parseFloat(form.price)) * 100).toFixed(1)}% · 
                  Instadal earns: {fmt(parseFloat(form.customer_price) - parseFloat(form.price))} per item
                </div>
              )}
            </div>
            <div className="px-5 pb-5">
              <button onClick={handleSave} disabled={saving}
                className="w-full bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white font-black py-3 rounded-xl transition-colors text-sm">
                {saving ? 'Saving...' : editProduct ? 'Save Changes' : 'Add Product'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
