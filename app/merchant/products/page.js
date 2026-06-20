"use client";
import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';

// Fix 9: was 'ml_default' — an unsigned Cloudinary preset anyone could use to
// upload to our account. Change this to a restricted preset you create in
// Cloudinary: Settings → Upload → Upload presets → Add preset → set folder
// to 'instadal-products', set signing mode to 'Unsigned', restrict file types.
const CLOUDINARY_CLOUD  = 'dmv53apf6';
const CLOUDINARY_PRESET = 'instadal_products'; // <-- create this in Cloudinary dashboard

const icons = {
  back:    <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>,
  plus:    <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>,
  edit:    <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>,
  close:   <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></svg>,
  image:   <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>,
  warn:    <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>,
  refresh: <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>,
  camera:  <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>,
};

const statusStyle = {
  approved:       'bg-green-900/40 text-green-400 border border-green-800/50',
  pending_review: 'bg-yellow-900/40 text-yellow-400 border border-yellow-800/50',
  rejected:       'bg-red-900/40 text-red-400 border border-red-800/50',
};
const statusLabel = { approved: 'Approved', pending_review: 'Pending Review', rejected: 'Rejected' };

const CATEGORIES = ['Restaurants', 'Fast Food', 'Groceries', 'Beverages', 'Bakery', 'Pharmacy', 'Supermarket', 'General'];
const DESC_MAX   = 200;
const emptyForm  = { name: '', description: '', price: '', category: 'Restaurants', track_stock: false, stock_quantity: '' };

export default function MerchantProducts() {
  const router = useRouter();
  const fileInputRef = useRef(null);
  const csvInputRef  = useRef(null);

  const [products, setProducts]   = useState([]);
  const [loading, setLoading]     = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editProduct, setEditProduct] = useState(null);
  const [form, setForm]           = useState(emptyForm);
  const [saving, setSaving]       = useState(false);
  const [toggling, setToggling]   = useState(null);
  const [error, setError]         = useState('');
  const [previewUrls, setPreviewUrls] = useState([]);
  const [urlInput, setUrlInput]   = useState('');
  const [uploading, setUploading] = useState(false);
  const [csvUploading, setCsvUploading] = useState(false);
  const [csvResult, setCsvResult] = useState(null);

  // Fix 30: useCallback so useEffect dependency is stable — no stale closures / extra renders
  const fetchProducts = useCallback(() => {
    setLoading(true);
    fetch('/api/merchant/products')
      .then(r => { if (r.status === 401) { router.push('/merchant/login'); return null; } return r.json(); })
      .then(d => { if (!d) return; setProducts(d.products || []); setLoading(false); });
  }, [router]);

  useEffect(() => { fetchProducts(); }, [fetchProducts]);

  const handleCsvUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvUploading(true);
    setCsvResult(null);
    try {
      const text    = await file.text();
      const lines   = text.split('\n').filter(l => l.trim());
      if (lines.length < 2) { setCsvResult({ error: 'CSV must have a header row and at least one product.' }); setCsvUploading(false); return; }
      const headers = lines[0].split(',').map(h => h.trim().toLowerCase().replace(/"/g, ''));
      if (!headers.includes('name') || !headers.includes('price')) { setCsvResult({ error: 'CSV missing required columns: name, price' }); setCsvUploading(false); return; }
      const prods = lines.slice(1).map(line => {
        const vals = line.split(',').map(v => v.trim().replace(/^"|"$/g, ''));
        const obj  = {};
        headers.forEach((h, i) => { obj[h] = vals[i] || ''; });
        return obj;
      }).filter(p => p.name);
      const res  = await fetch('/api/merchant/products/bulk', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ products: prods }) });
      const data = await res.json();
      if (data.success) { setCsvResult({ success: true, inserted: data.inserted }); fetchProducts(); }
      else setCsvResult({ error: data.error, details: data.details });
    } catch { setCsvResult({ error: 'Failed to parse CSV.' }); }
    setCsvUploading(false);
    e.target.value = '';
  };

  const openAdd = () => {
    setEditProduct(null); setForm(emptyForm); setPreviewUrls([]); setUrlInput(''); setError(''); setShowModal(true);
  };

  const openEdit = (p) => {
    setEditProduct(p);
    setForm({ name: p.name, description: p.description || '', price: String(p.price), category: p.category || 'Restaurants', track_stock: !!p.track_stock, stock_quantity: p.stock_quantity != null ? String(p.stock_quantity) : '' });
    setPreviewUrls(p.image_urls || []); setUrlInput(''); setError(''); setShowModal(true);
  };

  const handleFileUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const toUpload = files.slice(0, 5 - previewUrls.length);
    setUploading(true); setError('');
    try {
      const uploaded = await Promise.all(toUpload.map(async file => {
        const fd = new FormData();
        fd.append('file', file);
        fd.append('upload_preset', CLOUDINARY_PRESET); // Fix 9: restricted preset
        fd.append('folder', 'instadal-products');
        const res  = await fetch('https://api.cloudinary.com/v1_1/' + CLOUDINARY_CLOUD + '/image/upload', { method: 'POST', body: fd });
        const data = await res.json();
        if (data.secure_url) return data.secure_url;
        throw new Error('Upload failed: ' + (data.error?.message || 'unknown error'));
      }));
      setPreviewUrls(prev => [...prev, ...uploaded]);
    } catch (err) {
      setError('Upload failed: ' + err.message + '. If this persists, create the instadal_products preset in Cloudinary.');
    }
    setUploading(false);
    e.target.value = '';
  };

  const addUrlManually = () => {
    const trimmed = urlInput.trim();
    if (!trimmed || previewUrls.length >= 5) return;
    setPreviewUrls(prev => [...prev, trimmed]);
    setUrlInput('');
  };

  const removeImage = (idx) => setPreviewUrls(prev => prev.filter((_, i) => i !== idx));

  const handleSave = async () => {
    setError('');
    if (!form.name.trim()) { setError('Product name is required.'); return; }
    if (!form.price || isNaN(parseFloat(form.price))) { setError('Valid price is required.'); return; }
    if (form.track_stock && (form.stock_quantity === '' || isNaN(parseInt(form.stock_quantity)))) {
      setError('Enter how many you have, or turn off quantity tracking.');
      return;
    }
    setSaving(true);
    const payload = {
      name: form.name.trim(),
      description: form.description.trim(),
      price: parseFloat(form.price),
      category: form.category,
      image_urls: previewUrls,
      track_stock: form.track_stock,
      stock_quantity: form.track_stock ? parseInt(form.stock_quantity) : null,
    };
    if (editProduct) payload.id = editProduct.id;
    const res  = await fetch('/api/merchant/products', { method: editProduct ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const data = await res.json();
    setSaving(false);
    if (!res.ok) { setError(data.error || 'Something went wrong.'); return; }
    setShowModal(false);
    fetchProducts();
  };

  const toggleAvailability = async (product) => {
    setToggling(product.id);
    await fetch('/api/merchant/products', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: product.id, is_available: !product.is_available }) });
    setToggling(null);
    fetchProducts();
  };

  // Fast +/- stepper for tracked products. Updates optimistically so taps
  // feel instant, then reconciles with the server response (which is the
  // source of truth for the zero-stock auto-hide rule).
  const adjustStock = async (product, delta) => {
    const optimisticQty = Math.max(0, (product.stock_quantity || 0) + delta);
    setProducts(prev => prev.map(p => p.id === product.id
      ? { ...p, stock_quantity: optimisticQty, is_available: optimisticQty > 0 }
      : p));
    try {
      const res = await fetch('/api/merchant/products', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: product.id, stock_delta: delta }),
      });
      const data = await res.json();
      if (res.ok && data.product) {
        setProducts(prev => prev.map(p => p.id === product.id
          ? { ...p, stock_quantity: data.product.stock_quantity, is_available: data.product.is_available }
          : p));
      } else {
        fetchProducts(); // reconcile on failure
      }
    } catch {
      fetchProducts();
    }
  };

  const descLeft = DESC_MAX - (form.description?.length || 0);

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <header className="border-b border-gray-800 px-6 py-4 flex items-center justify-between sticky top-0 bg-gray-950 z-10">
        <div className="flex items-center gap-3">
          <button onClick={() => router.push('/merchant/dashboard')} className="text-gray-400 hover:text-white">{icons.back}</button>
          <img src="/logo.jpeg" alt="Instadal" className="h-7 w-auto object-contain" />
          <span className="text-xs font-black tracking-widest text-gray-500 uppercase">Products</span>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={fetchProducts} className="text-gray-400 hover:text-white p-1.5">{icons.refresh}</button>
          <input ref={csvInputRef} type="file" accept=".csv" onChange={handleCsvUpload} className="hidden" />
          <button onClick={() => { setCsvResult(null); csvInputRef.current?.click(); }} disabled={csvUploading}
            className="bg-gray-800 hover:bg-gray-700 disabled:opacity-50 text-gray-300 text-xs font-black px-3 py-2 rounded-xl flex items-center gap-1.5 transition-colors">
            {csvUploading ? 'Uploading...' : 'CSV'}
          </button>
          <button onClick={openAdd}
            className="bg-orange-600 hover:bg-orange-500 text-white text-xs font-black px-4 py-2 rounded-xl flex items-center gap-1.5 transition-colors">
            {icons.plus} Add Product
          </button>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-6 space-y-5">
        <div>
          <h1 className="text-xl font-black">My Products</h1>
          <p className="text-gray-500 text-xs mt-0.5">
            {products.length} total · {products.filter(p => p.status === 'approved').length} live · {products.filter(p => p.status === 'pending_review').length} pending
          </p>
        </div>

        {csvResult && (
          <div className={'rounded-xl px-4 py-3 text-sm ' + (csvResult.success ? 'bg-green-900/30 border border-green-800/40' : 'bg-red-900/30 border border-red-800/40')}>
            {csvResult.success
              ? <p className="text-green-400 font-black">{csvResult.inserted} product{csvResult.inserted !== 1 ? 's' : ''} uploaded for review!</p>
              : <p className="text-red-400 font-black">{csvResult.error}</p>}
          </div>
        )}

        {loading ? (
          <div className="space-y-3">{[1,2,3].map(i => <div key={i} className="bg-gray-900 rounded-2xl h-24 animate-pulse" />)}</div>
        ) : products.length === 0 ? (
          <div className="text-center py-16">
            <p className="text-gray-500 text-sm mb-3">No products yet.</p>
            <button onClick={openAdd} className="bg-orange-600 text-white text-xs font-black px-5 py-2.5 rounded-xl">Add your first product</button>
          </div>
        ) : (
          <div className="space-y-3">
            {products.map(p => (
              <div key={p.id} className="bg-gray-900 border border-gray-800 rounded-2xl p-4 flex gap-4">
                <div className="w-16 h-16 bg-gray-800 rounded-xl overflow-hidden shrink-0 flex items-center justify-center text-gray-700">
                  {p.image_urls && p.image_urls.length > 0
                    ? <img src={p.image_urls[0]} alt={p.name} className="w-full h-full object-cover" />
                    : icons.image}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-black text-sm text-white truncate">{p.name}</p>
                    <span className={'text-xs font-black px-2 py-0.5 rounded-lg shrink-0 ' + (statusStyle[p.status] || '')}>
                      {statusLabel[p.status] || p.status}
                    </span>
                  </div>
                  <p className="text-gray-500 text-xs mt-0.5 truncate">{p.category}</p>
                  <p className="text-orange-400 font-black text-sm mt-1">₦{(p.price || 0).toLocaleString()}</p>
                  {/* Tracked products get a fast +/- stepper right here — no
                      modal, no re-review. Untracked products show nothing,
                      same as before: they're "made to order" / unlimited. */}
                  {p.track_stock && (
                    <div className="flex items-center gap-2 mt-1.5">
                      <button
                        onClick={() => adjustStock(p, -1)}
                        disabled={(p.stock_quantity || 0) <= 0}
                        className="w-6 h-6 rounded-lg bg-gray-800 hover:bg-gray-700 disabled:opacity-30 text-white font-black text-sm flex items-center justify-center transition-colors"
                      >
                        −
                      </button>
                      <span className={'text-xs font-black min-w-[64px] text-center ' + (p.stock_quantity === 0 ? 'text-red-400' : p.stock_quantity <= 5 ? 'text-yellow-400' : 'text-gray-300')}>
                        {p.stock_quantity === 0 ? 'Sold out' : p.stock_quantity + ' in stock'}
                      </span>
                      <button
                        onClick={() => adjustStock(p, 1)}
                        className="w-6 h-6 rounded-lg bg-gray-800 hover:bg-gray-700 text-white font-black text-sm flex items-center justify-center transition-colors"
                      >
                        +
                      </button>
                    </div>
                  )}
                  {/* Fix 21: rejection note shown to vendor */}
                  {p.status === 'rejected' && p.rejection_note && (
                    <div className="mt-2 flex gap-1.5 bg-red-900/20 border border-red-800/40 rounded-lg px-2.5 py-2">
                      <span className="text-red-400 shrink-0 mt-0.5">{icons.warn}</span>
                      <div>
                        <p className="text-[10px] font-black text-red-400 mb-0.5">Rejection reason:</p>
                        <p className="text-xs text-red-300">{p.rejection_note}</p>
                      </div>
                    </div>
                  )}
                  <div className="flex items-center gap-2 mt-3">
                    <button onClick={() => openEdit(p)}
                      className="text-xs font-black text-gray-400 hover:text-white bg-gray-800 hover:bg-gray-700 px-3 py-1.5 rounded-lg flex items-center gap-1 transition-colors">
                      {icons.edit} Edit
                    </button>
                    <button onClick={() => toggleAvailability(p)} disabled={toggling === p.id}
                      className={'text-xs font-black px-3 py-1.5 rounded-lg transition-colors disabled:opacity-50 ' + (p.is_available ? 'bg-green-900/40 text-green-400 hover:bg-green-900/60' : 'bg-gray-800 text-gray-500 hover:bg-gray-700')}>
                      {toggling === p.id ? '...' : (p.is_available ? '● In Stock' : '○ Out of Stock')}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {showModal && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-end sm:items-center justify-center p-4">
          <div className="bg-gray-900 border border-gray-800 rounded-3xl w-full max-w-lg max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between p-6 border-b border-gray-800 sticky top-0 bg-gray-900 z-10">
              <h2 className="font-black text-lg">{editProduct ? 'Edit Product' : 'New Product'}</h2>
              <button onClick={() => setShowModal(false)} className="text-gray-500 hover:text-white">{icons.close}</button>
            </div>
            <div className="p-6 space-y-5">
              {editProduct && editProduct.status === 'approved' && (
                <div className="bg-yellow-900/20 border border-yellow-800/40 rounded-xl px-3 py-2.5 flex gap-2">
                  <span className="text-yellow-400 shrink-0">{icons.warn}</span>
                  <p className="text-xs text-yellow-300">Editing will send this product back to admin for review.</p>
                </div>
              )}
              <div>
                <div className="flex justify-between mb-1.5">
                  <label className="text-xs font-black text-gray-400 uppercase tracking-widest">Product Name *</label>
                  <span className={'text-xs font-bold ' + (form.name.length > 55 ? 'text-red-400' : 'text-gray-600')}>{form.name.length}/60</span>
                </div>
                <input type="text" maxLength={60} placeholder="e.g. Jollof Rice + Chicken"
                  value={form.name} onChange={e => setForm({ ...form, name: e.target.value })}
                  className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-orange-500 transition-colors" />
              </div>
              <div>
                <div className="flex justify-between mb-1.5">
                  <label className="text-xs font-black text-gray-400 uppercase tracking-widest">Description</label>
                  <span className={'text-xs font-bold ' + (descLeft < 20 ? 'text-yellow-400' : 'text-gray-600')}>{descLeft} left</span>
                </div>
                <textarea placeholder="Short appetising description" value={form.description} maxLength={DESC_MAX}
                  onChange={e => setForm({ ...form, description: e.target.value })} rows={3}
                  className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-orange-500 transition-colors resize-none" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-black text-gray-400 mb-1.5 uppercase tracking-widest">Cost Price (₦) *</label>
                  <input type="number" placeholder="0" value={form.price} onChange={e => setForm({ ...form, price: e.target.value })}
                    className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-orange-500 transition-colors" />
                </div>
                <div>
                  <label className="block text-xs font-black text-gray-400 mb-1.5 uppercase tracking-widest">Category</label>
                  <select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}
                    className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-orange-500 transition-colors">
                    {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
              </div>
              <div className="bg-gray-800/60 border border-gray-700 rounded-xl p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="text-xs font-black text-gray-300 uppercase tracking-widest">Track exact quantity</label>
                    <p className="text-[10px] text-gray-500 mt-0.5">
                      {form.track_stock
                        ? 'Customers will see "Sold out" and can\'t order once it hits zero.'
                        : 'Off = made to order / always available, like today.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setForm(f => ({ ...f, track_stock: !f.track_stock }))}
                    className={'shrink-0 w-11 h-6 rounded-full transition-colors relative ' + (form.track_stock ? 'bg-orange-600' : 'bg-gray-700')}
                  >
                    <span className={'absolute top-0.5 w-5 h-5 rounded-full bg-white transition-transform ' + (form.track_stock ? 'translate-x-[22px]' : 'translate-x-0.5')} />
                  </button>
                </div>
                {form.track_stock && (
                  <div className="mt-3">
                    <label className="block text-[10px] font-black text-gray-400 mb-1.5 uppercase tracking-widest">How many do you have right now?</label>
                    <input type="number" placeholder="e.g. 12" value={form.stock_quantity} min="0"
                      onChange={e => setForm({ ...form, stock_quantity: e.target.value })}
                      className="w-full bg-gray-900 border border-gray-700 rounded-xl px-4 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-orange-500 transition-colors" />
                  </div>
                )}
              </div>
              <div>
                <div className="flex justify-between mb-2">
                  <label className="text-xs font-black text-gray-400 uppercase tracking-widest">Photos ({previewUrls.length}/5)</label>
                </div>
                {previewUrls.length > 0 && (
                  <div className="flex gap-2 flex-wrap mb-3">
                    {previewUrls.map((url, i) => (
                      <div key={i} className="relative w-20 h-20 rounded-xl overflow-hidden bg-gray-800 group shrink-0">
                        <img src={url} alt="" className="w-full h-full object-cover" />
                        <button onClick={() => removeImage(i)} className="absolute top-1 right-1 bg-black/70 text-white rounded-full w-5 h-5 flex items-center justify-center opacity-0 group-hover:opacity-100 text-xs font-black">×</button>
                        {i === 0 && <span className="absolute bottom-1 left-1 text-[8px] font-black bg-orange-600 text-white px-1.5 py-0.5 rounded">MAIN</span>}
                      </div>
                    ))}
                  </div>
                )}
                {previewUrls.length < 5 && (
                  <div className="space-y-2">
                    <input ref={fileInputRef} type="file" accept="image/*" multiple capture="environment" onChange={handleFileUpload} className="hidden" />
                    <button onClick={() => fileInputRef.current?.click()} disabled={uploading}
                      className="w-full bg-orange-600 hover:bg-orange-500 disabled:opacity-60 text-white font-black text-sm py-3.5 rounded-xl flex items-center justify-center gap-2 transition-colors">
                      {uploading ? <><svg className="animate-spin" width="16" height="16" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/></svg> Uploading...</> : <>{icons.camera} Take Photo or Upload</>}
                    </button>
                    <div className="flex gap-2">
                      <input type="url" placeholder="Or paste image URL..." value={urlInput} onChange={e => setUrlInput(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addUrlManually(); } }}
                        className="flex-1 bg-gray-800 border border-gray-700 rounded-xl px-3 py-2 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-orange-500 font-mono" />
                      <button onClick={addUrlManually} className="bg-gray-700 hover:bg-gray-600 text-white text-xs font-black px-3 py-2 rounded-xl">Add</button>
                    </div>
                  </div>
                )}
              </div>
              {error && (
                <div className="flex gap-2 bg-red-900/20 border border-red-800/40 rounded-xl px-3 py-2.5">
                  <span className="text-red-400 shrink-0">{icons.warn}</span>
                  <p className="text-red-400 text-xs font-bold">{error}</p>
                </div>
              )}
              <div className="flex gap-3 pt-1">
                <button onClick={() => setShowModal(false)} className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-400 font-black text-sm py-3 rounded-xl transition-colors">Cancel</button>
                <button onClick={handleSave} disabled={saving || uploading}
                  className="flex-1 bg-orange-600 hover:bg-orange-500 text-white font-black text-sm py-3 rounded-xl disabled:opacity-50 transition-colors">
                  {saving ? 'Submitting...' : (editProduct ? 'Save Changes' : 'Submit for Review')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
