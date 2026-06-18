"use client";
import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';

const icons = {
  back: <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>,
  refresh: <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>,
  check: <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5"/></svg>,
  close: <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></svg>,
  image: <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>,
  warn: <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>,
  eye: <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>,
  ban: <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg>,
  chevron: <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>,
  tag: <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>,
};

const statusStyle = {
  approved:       'bg-green-900/40 text-green-400 border border-green-800/50',
  pending_review: 'bg-yellow-900/40 text-yellow-400 border border-yellow-800/50',
  rejected:       'bg-red-900/40 text-red-400 border border-red-800/50',
};

const statusLabel = {
  approved: 'Approved',
  pending_review: 'Pending',
  rejected: 'Rejected',
};

const TABS = [
  { key: 'pending_review', label: 'Pending Review' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
];

// Approve modal component
function ApproveModal({ product, onClose, onDone }) {
  const vendorPrice = product.price || 0;
  const [mode, setMode] = useState('markup'); // 'markup' | 'direct'
  const [markup, setMarkup] = useState('30');
  const [directPrice, setDirectPrice] = useState('');
  const [saving, setSaving] = useState(false);

  const computedCustomerPrice = mode === 'markup'
    ? (vendorPrice * (1 + parseFloat(markup || 0) / 100)).toFixed(2)
    : directPrice;

  const computedMarkup = mode === 'direct' && directPrice && vendorPrice
    ? (((parseFloat(directPrice) - vendorPrice) / vendorPrice) * 100).toFixed(1)
    : markup;

  const handleApprove = async () => {
    const cp = parseFloat(computedCustomerPrice);
    if (!cp || cp <= 0) return;
    setSaving(true);
    const res = await fetch('/api/admin/products', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: product.id,
        action: 'approve',
        customer_price: cp,
        markup_percentage: parseFloat(computedMarkup),
      }),
    });
    setSaving(false);
    if (res.ok) onDone();
  };

  return (
    <div className="fixed inset-0 bg-black/80 z-50 flex items-end sm:items-center justify-center p-4">
      <div className="bg-gray-900 border border-gray-800 rounded-3xl w-full max-w-md">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-800">
          <h2 className="font-black text-sm">Approve Product</h2>
          <button onClick={onClose} className="text-gray-500 hover:text-white">{icons.close}</button>
        </div>
        <div className="p-6 space-y-5">
          {/* Product summary */}
          <div className="bg-gray-800/60 rounded-xl p-3 flex gap-3 items-center">
            <div className="w-12 h-12 bg-gray-700 rounded-xl overflow-hidden shrink-0 flex items-center justify-center text-gray-600">
              {product.image_urls && product.image_urls.length > 0
                ? <img src={product.image_urls[0]} alt={product.name} className="w-full h-full object-cover" />
                : icons.image}
            </div>
            <div>
              <p className="font-black text-sm text-white">{product.name}</p>
              <p className="text-xs text-gray-500">{product.vendors && product.vendors.name} · Vendor price: <span className="text-orange-400 font-black">₦{vendorPrice.toLocaleString()}</span></p>
            </div>
          </div>

          {/* Mode toggle */}
          <div className="flex bg-gray-800 rounded-xl p-1">
            <button
              onClick={() => setMode('markup')}
              className={'flex-1 text-xs font-black py-2 rounded-lg transition-colors ' + (mode === 'markup' ? 'bg-orange-600 text-white' : 'text-gray-500 hover:text-white')}
            >
              Set by Markup %
            </button>
            <button
              onClick={() => setMode('direct')}
              className={'flex-1 text-xs font-black py-2 rounded-lg transition-colors ' + (mode === 'direct' ? 'bg-orange-600 text-white' : 'text-gray-500 hover:text-white')}
            >
              Set Price Directly
            </button>
          </div>

          {mode === 'markup' ? (
            <div>
              <label className="block text-xs font-black text-gray-500 mb-2 uppercase tracking-widest">Markup Percentage</label>
              <div className="flex items-center gap-3">
                <input
                  type="number"
                  value={markup}
                  onChange={e => setMarkup(e.target.value)}
                  className="flex-1 bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-orange-500"
                  placeholder="30"
                  min="0"
                />
                <span className="text-gray-500 font-black text-sm">%</span>
              </div>
              <p className="text-xs text-gray-500 mt-2">
                Customer pays: <span className="text-orange-400 font-black text-sm">₦{parseFloat(computedCustomerPrice).toLocaleString()}</span>
              </p>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-black text-gray-500 mb-2 uppercase tracking-widest">Customer Price (₦)</label>
              <input
                type="number"
                value={directPrice}
                onChange={e => setDirectPrice(e.target.value)}
                className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-orange-500"
                placeholder="e.g. 3500"
              />
              {directPrice && vendorPrice && (
                <p className="text-xs text-gray-500 mt-2">
                  Implied markup: <span className="text-orange-400 font-black">{computedMarkup}%</span>
                </p>
              )}
            </div>
          )}

          {/* Summary box */}
          <div className="bg-green-900/20 border border-green-800/40 rounded-xl px-4 py-3 space-y-1">
            <div className="flex justify-between text-xs">
              <span className="text-gray-500">Vendor receives</span>
              <span className="text-white font-black">₦{vendorPrice.toLocaleString()}</span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-gray-500">Customer pays</span>
              <span className="text-orange-400 font-black">₦{parseFloat(computedCustomerPrice || 0).toLocaleString()}</span>
            </div>
            <div className="flex justify-between text-xs border-t border-green-800/40 pt-1 mt-1">
              <span className="text-gray-500">Instadal margin</span>
              <span className="text-green-400 font-black">₦{(parseFloat(computedCustomerPrice || 0) - vendorPrice).toLocaleString()}</span>
            </div>
          </div>

          <button
            onClick={handleApprove}
            disabled={saving || !computedCustomerPrice || parseFloat(computedCustomerPrice) <= 0}
            className="w-full bg-green-600 hover:bg-green-500 text-white font-black text-sm py-3 rounded-xl flex items-center justify-center gap-2 disabled:opacity-50 transition-colors"
          >
            {saving ? 'Approving...' : <>{icons.check} Approve & Publish</>}
          </button>
        </div>
      </div>
    </div>
  );
}

// Reject modal component
function RejectModal({ product, onClose, onDone }) {
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const handleReject = async () => {
    if (!note.trim()) return;
    setSaving(true);
    const res = await fetch('/api/admin/products', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: product.id, action: 'reject', rejection_note: note.trim() }),
    });
    setSaving(false);
    if (res.ok) onDone();
  };

  return (
    <div className="fixed inset-0 bg-black/80 z-50 flex items-end sm:items-center justify-center p-4">
      <div className="bg-gray-900 border border-gray-800 rounded-3xl w-full max-w-md">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-800">
          <h2 className="font-black text-sm">Reject Product</h2>
          <button onClick={onClose} className="text-gray-500 hover:text-white">{icons.close}</button>
        </div>
        <div className="p-6 space-y-4">
          <p className="text-sm text-gray-400">Tell <span className="text-white font-black">{product.vendors && product.vendors.name}</span> why <span className="text-white font-black">{product.name}</span> was rejected. They'll see this note.</p>
          <textarea
            placeholder="e.g. Image quality too low. Please resubmit with a clearer photo."
            value={note}
            onChange={e => setNote(e.target.value)}
            rows={4}
            className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-red-500 resize-none"
          />
          <div className="flex gap-3">
            <button onClick={onClose} className="flex-1 bg-gray-800 text-gray-400 font-black text-sm py-3 rounded-xl">
              Cancel
            </button>
            <button
              onClick={handleReject}
              disabled={saving || !note.trim()}
              className="flex-1 bg-red-600 hover:bg-red-500 text-white font-black text-sm py-3 rounded-xl disabled:opacity-50 transition-colors"
            >
              {saving ? 'Rejecting...' : 'Reject Product'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AdminProducts() {
  const router = useRouter();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('pending_review');
  const [expanded, setExpanded] = useState(null);
  const [approveProduct, setApproveProduct] = useState(null);
  const [rejectProduct, setRejectProduct] = useState(null);
  const [unpublishing, setUnpublishing] = useState(null);
  const [imgIdx, setImgIdx] = useState({});
  const [selectedIds, setSelectedIds] = useState([]);
  const [batchApproving, setBatchApproving] = useState(false);
  const [batchMarkup, setBatchMarkup] = useState('30');

  const fetchProducts = useCallback(() => {
    setLoading(true);
    fetch('/api/admin/products?status=' + tab)
      .then(r => {
        if (r.status === 401) { router.push('/admin/login'); return null; }
        return r.json();
      })
      .then(d => {
        if (!d) return;
        setProducts(d.products || []);
        setLoading(false);
        setExpanded(null);
      });
  }, [tab]);

  useEffect(() => { fetchProducts(); }, [fetchProducts]);

  const handleUnpublish = async (id) => {
    setUnpublishing(id);
    await fetch('/api/admin/products', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, action: 'unpublish' }),
    });
    setUnpublishing(null);
    fetchProducts();
  };

  const handleBatchApprove = async () => {
    if (selectedIds.length === 0 || !batchMarkup) return;
    setBatchApproving(true);
    const markup = parseFloat(batchMarkup);
    await Promise.all(selectedIds.map(id => {
      const product = products.find(p => p.id === id);
      if (!product) return Promise.resolve();
      const customer_price = +(product.price * (1 + markup / 100)).toFixed(2);
      return fetch('/api/admin/products', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action: 'approve', customer_price, markup_percentage: markup }),
      });
    }));
    setSelectedIds([]);
    setBatchApproving(false);
    fetchProducts();
  };

  const toggleSelect = (id) => setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  const selectAll = () => setSelectedIds(products.map(p => p.id));
  const clearSelect = () => setSelectedIds([]);

  const pendingCount = tab === 'pending_review' ? products.length : null;

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <header className="border-b border-gray-800 px-6 py-4 flex items-center justify-between sticky top-0 bg-gray-950 z-10">
        <div className="flex items-center gap-3">
          <button onClick={() => router.push('/admin/dashboard')} className="text-gray-400 hover:text-white transition-colors">{icons.back}</button>
          <img src="/logo.jpeg" alt="Instadal" className="h-7 w-auto object-contain" />
          <span className="text-xs font-black tracking-widest text-gray-500 uppercase">Products</span>
        </div>
        <button onClick={fetchProducts} className="text-gray-400 hover:text-white transition-colors p-1.5">{icons.refresh}</button>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-6 space-y-5">
        <div>
          <h1 className="text-xl font-black">Product Review</h1>
          <p className="text-gray-500 text-xs mt-0.5">Approve, price, and publish vendor products</p>
        </div>

        {/* Tabs */}
        <div className="flex gap-2">
          {TABS.map(t => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={'text-xs font-black px-3 py-1.5 rounded-lg whitespace-nowrap transition-colors ' + (tab === t.key ? 'bg-orange-600 text-white' : 'bg-gray-900 text-gray-500 hover:text-white')}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Batch toolbar — visible on pending_review tab */}
        {tab === 'pending_review' && products.length > 0 && (
          <div className="bg-gray-900 border border-gray-800 rounded-2xl px-4 py-3 flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <button onClick={selectAll} className="text-[10px] font-black text-orange-400 hover:text-orange-300 transition-colors uppercase tracking-widest">Select All</button>
              {selectedIds.length > 0 && <button onClick={clearSelect} className="text-[10px] font-black text-gray-500 hover:text-white transition-colors uppercase tracking-widest">Clear ({selectedIds.length})</button>}
            </div>
            {selectedIds.length > 0 && (
              <div className="flex items-center gap-2 ml-auto flex-wrap">
                <span className="text-xs text-gray-400 font-bold">Markup:</span>
                <input
                  type="number"
                  value={batchMarkup}
                  onChange={e => setBatchMarkup(e.target.value)}
                  className="w-16 bg-gray-800 border border-gray-700 rounded-lg px-2 py-1 text-xs text-white focus:outline-none focus:border-orange-500"
                  min="0"
                  max="500"
                />
                <span className="text-xs text-gray-500">%</span>
                <button
                  onClick={handleBatchApprove}
                  disabled={batchApproving}
                  className="bg-green-700 hover:bg-green-600 disabled:opacity-50 text-white text-xs font-black px-3 py-1.5 rounded-lg transition-colors"
                >
                  {batchApproving ? 'Approving...' : 'Approve ' + selectedIds.length}
                </button>
              </div>
            )}
          </div>
        )}

        {loading ? (
          <div className="text-center py-16 text-gray-600 text-sm">Loading products...</div>
        ) : products.length === 0 ? (
          <div className="text-center py-16">
            <p className="text-gray-600 text-sm">
              {tab === 'pending_review' ? 'No products pending review. ' : tab === 'approved' ? 'No approved products yet.' : 'No rejected products.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {products.map(p => {
              const isOpen = expanded === p.id;
              const images = p.image_urls || [];
              const currentImg = imgIdx[p.id] || 0;
              const isSelected = selectedIds.includes(p.id);

              return (
                <div key={p.id} className={'bg-gray-900 border rounded-2xl overflow-hidden ' + (isSelected ? 'border-orange-600/60' : 'border-gray-800')}>
                  {/* Card header — always visible */}
                  <div className="flex items-center">
                    {tab === 'pending_review' && (
                      <button onClick={() => toggleSelect(p.id)} className={'w-10 h-full flex items-center justify-center shrink-0 ' + (isSelected ? 'text-orange-500' : 'text-gray-700 hover:text-gray-400')}>
                        <svg width="16" height="16" fill={isSelected ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="3"/>{isSelected && <path stroke="white" strokeWidth="2.5" d="M7 12l4 4 6-7"/>}</svg>
                      </button>
                    )}
                  <button
                    onClick={() => setExpanded(isOpen ? null : p.id)}
                    className="flex-1 px-4 py-4 flex items-center gap-3 text-left"
                  >
                    {/* Thumbnail */}
                    <div className="w-14 h-14 bg-gray-800 rounded-xl overflow-hidden shrink-0 flex items-center justify-center text-gray-700">
                      {images.length > 0
                        ? <img src={images[0]} alt={p.name} className="w-full h-full object-cover" />
                        : icons.image}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-black text-sm text-white leading-tight truncate">{p.name}</p>
                        <span className={'text-xs font-black px-2 py-0.5 rounded-lg shrink-0 ' + (statusStyle[p.status] || '')}>
                          {statusLabel[p.status]}
                        </span>
                      </div>
                      <p className="text-gray-500 text-xs mt-0.5 truncate">{p.vendors && p.vendors.name} · {p.category}</p>
                      <div className="flex items-center gap-3 mt-1">
                        <span className="text-xs text-gray-600">Cost: <span className="text-white font-bold">₦{(p.price || 0).toLocaleString()}</span></span>
                        {p.customer_price && (
                          <span className="text-xs text-gray-600">Sells: <span className="text-orange-400 font-bold">₦{(p.customer_price).toLocaleString()}</span></span>
                        )}
                      </div>
                    </div>

                    <span className={'text-gray-600 transition-transform shrink-0 ' + (isOpen ? 'rotate-180' : '')}>{icons.chevron}</span>
                  </button>
                  </div>

                  {/* Expanded detail */}
                  {isOpen && (
                    <div className="border-t border-gray-800 px-4 pb-5 space-y-4 pt-4">

                      {/* Image gallery */}
                      {images.length > 0 && (
                        <div>
                          <div className="relative w-full aspect-video bg-gray-800 rounded-xl overflow-hidden">
                            <img
                              src={images[currentImg]}
                              alt={p.name}
                              className="w-full h-full object-cover"
                            />
                            {images.length > 1 && (
                              <div className="absolute bottom-2 right-2 flex gap-1">
                                {images.map((_, i) => (
                                  <button
                                    key={i}
                                    onClick={() => setImgIdx({ ...imgIdx, [p.id]: i })}
                                    className={'w-2 h-2 rounded-full transition-colors ' + (i === currentImg ? 'bg-orange-500' : 'bg-gray-600')}
                                  />
                                ))}
                              </div>
                            )}
                          </div>
                          {images.length > 1 && (
                            <div className="flex gap-1.5 mt-2 overflow-x-auto">
                              {images.map((url, i) => (
                                <button
                                  key={i}
                                  onClick={() => setImgIdx({ ...imgIdx, [p.id]: i })}
                                  className={'w-12 h-12 rounded-lg overflow-hidden shrink-0 border-2 transition-colors ' + (i === currentImg ? 'border-orange-500' : 'border-transparent')}
                                >
                                  <img src={url} alt="" className="w-full h-full object-cover" />
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Product details */}
                      <div className="space-y-2">
                        <div className="grid grid-cols-2 gap-2">
                          <div className="bg-gray-800/60 rounded-xl p-3">
                            <p className="text-xs text-gray-500 mb-0.5">Vendor</p>
                            <p className="text-sm font-black text-white">{p.vendors && p.vendors.name}</p>
                          </div>
                          <div className="bg-gray-800/60 rounded-xl p-3">
                            <p className="text-xs text-gray-500 mb-0.5">Category</p>
                            <p className="text-sm font-black text-white">{p.category || '—'}</p>
                          </div>
                          <div className="bg-gray-800/60 rounded-xl p-3">
                            <p className="text-xs text-gray-500 mb-0.5">Cost Price</p>
                            <p className="text-sm font-black text-orange-400">₦{(p.price || 0).toLocaleString()}</p>
                          </div>
                          <div className="bg-gray-800/60 rounded-xl p-3">
                            <p className="text-xs text-gray-500 mb-0.5">Payout %</p>
                            <p className="text-sm font-black text-white">{(p.vendors && p.vendors.payout_percentage) || '—'}%</p>
                          </div>
                        </div>

                        {p.description && (
                          <div className="bg-gray-800/60 rounded-xl p-3">
                            <p className="text-xs text-gray-500 mb-1">Description</p>
                            <p className="text-sm text-gray-300 leading-relaxed">{p.description}</p>
                          </div>
                        )}

                        {/* Rejection note */}
                        {p.status === 'rejected' && p.rejection_note && (
                          <div className="bg-red-900/20 border border-red-800/40 rounded-xl p-3 flex gap-2">
                            <span className="text-red-400 shrink-0 mt-0.5">{icons.warn}</span>
                            <div>
                              <p className="text-xs font-black text-red-400 mb-0.5">Rejection Note</p>
                              <p className="text-xs text-gray-400">{p.rejection_note}</p>
                            </div>
                          </div>
                        )}

                        {/* Approved pricing info */}
                        {p.status === 'approved' && p.customer_price && (
                          <div className="bg-green-900/20 border border-green-800/40 rounded-xl p-3 space-y-1">
                            <p className="text-xs font-black text-green-400 mb-1.5 flex items-center gap-1">{icons.tag} Pricing</p>
                            <div className="flex justify-between text-xs">
                              <span className="text-gray-500">Vendor cost</span>
                              <span className="text-white font-bold">₦{(p.price || 0).toLocaleString()}</span>
                            </div>
                            <div className="flex justify-between text-xs">
                              <span className="text-gray-500">Markup</span>
                              <span className="text-white font-bold">{p.markup_percentage || '—'}%</span>
                            </div>
                            <div className="flex justify-between text-xs border-t border-green-800/40 pt-1 mt-1">
                              <span className="text-gray-500">Customer price</span>
                              <span className="text-orange-400 font-black">₦{(p.customer_price).toLocaleString()}</span>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Action buttons */}
                      {p.status === 'pending_review' && (
                        <div className="flex gap-2">
                          <button
                            onClick={() => setApproveProduct(p)}
                            className="flex-1 bg-green-600 hover:bg-green-500 text-white font-black text-sm py-3 rounded-xl flex items-center justify-center gap-1.5 transition-colors"
                          >
                            {icons.check} Approve
                          </button>
                          <button
                            onClick={() => setRejectProduct(p)}
                            className="flex-1 bg-red-900/50 hover:bg-red-600 text-red-400 hover:text-white font-black text-sm py-3 rounded-xl flex items-center justify-center gap-1.5 transition-colors"
                          >
                            {icons.close} Reject
                          </button>
                        </div>
                      )}

                      {p.status === 'approved' && (
                        <div className="flex gap-2">
                          <button
                            onClick={() => setRejectProduct(p)}
                            className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-400 hover:text-white font-black text-sm py-3 rounded-xl flex items-center justify-center gap-1.5 transition-colors"
                          >
                            {icons.warn} Reject
                          </button>
                          <button
                            onClick={() => handleUnpublish(p.id)}
                            disabled={unpublishing === p.id}
                            className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-400 hover:text-white font-black text-sm py-3 rounded-xl flex items-center justify-center gap-1.5 disabled:opacity-50 transition-colors"
                          >
                            {icons.ban} {unpublishing === p.id ? '...' : 'Unpublish'}
                          </button>
                        </div>
                      )}

                      {p.status === 'rejected' && (
                        <button
                          onClick={() => setApproveProduct(p)}
                          className="w-full bg-orange-600 hover:bg-orange-500 text-white font-black text-sm py-3 rounded-xl flex items-center justify-center gap-1.5 transition-colors"
                        >
                          {icons.check} Reconsider & Approve
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Modals */}
      {approveProduct && (
        <ApproveModal
          product={approveProduct}
          onClose={() => setApproveProduct(null)}
          onDone={() => { setApproveProduct(null); fetchProducts(); }}
        />
      )}
      {rejectProduct && (
        <RejectModal
          product={rejectProduct}
          onClose={() => setRejectProduct(null)}
          onDone={() => { setRejectProduct(null); fetchProducts(); }}
        />
      )}
    </div>
  );
}
