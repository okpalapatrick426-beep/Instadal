"use client";
import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';

    
const BG_OPTIONS = [
  { label: 'Orange → Amber',    value: 'bg-gradient-to-r from-orange-500 to-amber-600' },
  { label: 'Blue → Indigo',     value: 'bg-gradient-to-r from-blue-600 to-indigo-700' },
  { label: 'Green → Teal',      value: 'bg-gradient-to-r from-green-500 to-teal-600' },
  { label: 'Purple → Pink',     value: 'bg-gradient-to-r from-purple-600 to-pink-600' },
  { label: 'Red → Orange',      value: 'bg-gradient-to-r from-red-600 to-orange-500' },
  { label: 'Gray → Slate',      value: 'bg-gradient-to-r from-gray-700 to-slate-800' },
];

const icons = {
  back:    <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>,
  plus:    <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>,
  edit:    <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>,
  trash:   <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/></svg>,
  close:   <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></svg>,
  refresh: <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>,
};

const emptyForm = { title: '', subtitle: '', bg_class: BG_OPTIONS[0].value, display_order: '0', image_url: '', image_position: '50% 50%', link_type: 'none', link_target: '', city_zone: '' };

// "63% 40%" -> { x: 63, y: 40 } — falls back to centered if malformed
function parsePosition(pos) {
  if (!pos) return { x: 50, y: 50 };
  const parts = String(pos).trim().split(/\s+/).map(p => parseFloat(p));
  if (parts.length < 2 || parts.some(Number.isNaN)) return { x: 50, y: 50 };
  return { x: parts[0], y: parts[1] };
}
function formatPosition(x, y) {
  const clamp = (n) => Math.max(0, Math.min(100, Math.round(n)));
  return clamp(x) + '% ' + clamp(y) + '%';
}

export default function AdminBanners() {
  const router = useRouter();
  const [banners, setBanners] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editBanner, setEditBanner] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [imageUploading, setImageUploading] = useState(false);
  const bannerImgRef = useRef(null);

  const fetch_ = () => {
    setLoading(true);
    fetch('/api/admin/banners')
      .then(r => { if (r.status === 401) { router.push('/admin/login'); return null; } return r.json(); })
      .then(d => { if (!d) return; setBanners(d.banners || []); setLoading(false); });
  };

  useEffect(() => {
    fetch_();
    fetch('/api/admin/vendors')
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (d && d.vendors) setVendors(d.vendors); });
  }, []);

  const handleBannerImageUpload = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    setImageUploading(true);
    const fd = new FormData();
    fd.append('file', file);
    fd.append('upload_preset', 'ml_default');
    fd.append('folder', 'instadal-banners');
    const res = await fetch('https://api.cloudinary.com/v1_1/dmv53apf6/image/upload', { method: 'POST', body: fd });
    const data = await res.json();
    if (data.secure_url) setForm(f => ({ ...f, image_url: data.secure_url, image_position: '50% 50%' }));
    setImageUploading(false);
    e.target.value = '';
  };

  // ── REPOSITION: click/drag anywhere on the preview to shift the image's
  // focal point. We convert the pointer's position within the preview box
  // into a percentage and store it as object-position (e.g. "63% 40%").
  const repositionRef = useRef(null);
  const draggingRef = useRef(false);

  const updatePositionFromEvent = (clientX, clientY) => {
    const box = repositionRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * 100;
    const y = ((clientY - rect.top) / rect.height) * 100;
    setForm(f => ({ ...f, image_position: formatPosition(x, y) }));
  };

  const handleRepositionStart = (e) => {
    draggingRef.current = true;
    const point = e.touches ? e.touches[0] : e;
    updatePositionFromEvent(point.clientX, point.clientY);
  };
  const handleRepositionMove = (e) => {
    if (!draggingRef.current) return;
    const point = e.touches ? e.touches[0] : e;
    updatePositionFromEvent(point.clientX, point.clientY);
  };
  const handleRepositionEnd = () => { draggingRef.current = false; };

  const openAdd = () => { setEditBanner(null); setForm(emptyForm); setShowModal(true); };
  const openEdit = (b) => {
    setEditBanner(b);
    setForm({
      title: b.title || '',
      subtitle: b.subtitle || '',
      bg_class: b.bg_class || BG_OPTIONS[0].value,
      display_order: String(b.display_order || 0),
      image_url: b.image_url || '',
      image_position: b.image_position || '50% 50%',
      link_type: b.link_type || 'none',
      link_target: b.link_target || '',
    });
    setShowModal(true);
  };

  const handleSave = async () => {
    if (!form.title.trim() && !form.image_url) return;
    if ((form.link_type === 'vendor' || form.link_type === 'url') && !form.link_target.trim()) return;
    setSaving(true);
    const method = editBanner ? 'PUT' : 'POST';
    const body = { ...form, display_order: parseInt(form.display_order) || 0 };
    if (editBanner) body.id = editBanner.id;
    const res = await fetch('/api/admin/banners', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    setSaving(false);
    if (res.ok) { setShowModal(false); fetch_(); }
  };

  const toggleActive = async (b) => {
    setToggling(b.id);
    await fetch('/api/admin/banners', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: b.id, is_active: !b.is_active }) });
    setToggling(null);
    fetch_();
  };

  const deleteBanner = async (id) => {
    if (!confirm('Delete this banner?')) return;
    setDeleting(id);
    await fetch('/api/admin/banners', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
    setDeleting(null);
    fetch_();
  };

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <header className="border-b border-gray-800 px-6 py-4 flex items-center justify-between sticky top-0 bg-gray-950 z-10">
        <div className="flex items-center gap-3">
          <button onClick={() => router.push('/admin/dashboard')} className="text-gray-400 hover:text-white transition-colors">{icons.back}</button>
          <img src="/logo.jpeg" alt="Instadal" className="h-7 w-auto object-contain" />
          <span className="text-xs font-black tracking-widest text-gray-500 uppercase">Banners</span>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={fetch_} className="text-gray-400 hover:text-white p-1.5">{icons.refresh}</button>
          <button onClick={openAdd} className="bg-orange-600 hover:bg-orange-500 text-white text-xs font-black px-4 py-2 rounded-xl flex items-center gap-1.5 transition-colors">
            {icons.plus} Add Banner
          </button>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-6 space-y-5">
        <div>
          <h1 className="text-xl font-black">Homepage Banners</h1>
          <p className="text-gray-500 text-xs mt-0.5">Control what shows in the customer app carousel</p>
        </div>

        {loading ? (
          <div className="text-center py-16 text-gray-600 text-sm">Loading...</div>
        ) : banners.length === 0 ? (
          <div className="text-center py-16">
            <p className="text-gray-600 text-sm mb-3">No banners yet.</p>
            <button onClick={openAdd} className="bg-orange-600 text-white text-xs font-black px-5 py-2.5 rounded-xl">Create first banner</button>
          </div>
        ) : (
          <div className="space-y-4">
            {banners.map(b => (
              <div key={b.id} className="bg-gray-900 border border-gray-800 rounded-2xl overflow-hidden">
                {/* Preview */}
                {b.image_url
                  ? <div className="h-24 w-full relative overflow-hidden">
                      <img
                        src={b.image_url}
                        alt={b.title || 'Banner'}
                        className="w-full h-full object-cover"
                        style={{ objectPosition: b.image_position || '50% 50%' }}
                      />
                      {(b.title || b.subtitle) && (
                        <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent p-3 flex flex-col justify-end">
                          {b.title && <h3 className="text-sm font-black text-white leading-tight">{b.title}</h3>}
                          {b.subtitle && <p className="text-[10px] text-white/80 mt-0.5 line-clamp-1">{b.subtitle}</p>}
                        </div>
                      )}
                    </div>
                  : <div className={'h-24 w-full p-4 flex flex-col justify-center text-white ' + (b.bg_class || 'bg-gradient-to-r from-orange-500 to-amber-600')}>
                      <span className="text-[9px] font-black tracking-widest bg-white/20 px-2 py-0.5 rounded w-fit mb-1">CAMPAIGN</span>
                      {b.title && <h3 className="text-sm font-black leading-tight">{b.title}</h3>}
                      {b.subtitle && <p className="text-[10px] opacity-80 mt-0.5 line-clamp-1">{b.subtitle}</p>}
                    </div>}

                {/* Controls */}
                <div className="px-4 py-3 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-gray-500">Order: <span className="text-white font-black">{b.display_order}</span></span>
                    <span className={'text-xs font-black px-2.5 py-1 rounded-lg ' + (b.is_active ? 'bg-green-900/40 text-green-400' : 'bg-gray-800 text-gray-500')}>
                      {b.is_active ? 'Live' : 'Hidden'}
                    </span>
                    {b.link_type === 'vendor' && (
                      <span className="text-xs font-black px-2.5 py-1 rounded-lg bg-orange-900/40 text-orange-400">
                        → {vendors.find(v => String(v.id) === String(b.link_target))?.name || 'Store'}
                      </span>
                    )}
                    {b.link_type === 'url' && (
                      <span className="text-xs font-black px-2.5 py-1 rounded-lg bg-blue-900/40 text-blue-400">→ Link</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => toggleActive(b)}
                      disabled={toggling === b.id}
                      className={'text-xs font-black px-3 py-1.5 rounded-lg transition-colors disabled:opacity-50 ' + (b.is_active ? 'bg-gray-800 text-gray-400 hover:text-white' : 'bg-green-900/40 text-green-400 hover:bg-green-900/60')}
                    >
                      {toggling === b.id ? '...' : (b.is_active ? 'Hide' : 'Show')}
                    </button>
                    <button onClick={() => openEdit(b)} className="text-gray-400 hover:text-white bg-gray-800 hover:bg-gray-700 p-1.5 rounded-lg transition-colors">{icons.edit}</button>
                    <button onClick={() => deleteBanner(b.id)} disabled={deleting === b.id} className="text-red-500 hover:text-red-400 bg-gray-800 hover:bg-gray-700 p-1.5 rounded-lg transition-colors disabled:opacity-50">{icons.trash}</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-end sm:items-center justify-center p-4">
          <div className="bg-gray-900 border border-gray-800 rounded-3xl w-full max-w-lg">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-800">
              <h2 className="font-black text-sm">{editBanner ? 'Edit Banner' : 'New Banner'}</h2>
              <button onClick={() => setShowModal(false)} className="text-gray-500 hover:text-white">{icons.close}</button>
            </div>
            <div className="p-6 space-y-4">
              {/* Live preview — drag/click anywhere on the image to shift its
                  focal point. A crosshair marks the current focus and a
                  "Center" button resets it. */}
              {form.image_url
                ? <div>
                    <div
                      ref={repositionRef}
                      onMouseDown={handleRepositionStart}
                      onMouseMove={handleRepositionMove}
                      onMouseUp={handleRepositionEnd}
                      onMouseLeave={handleRepositionEnd}
                      onTouchStart={handleRepositionStart}
                      onTouchMove={handleRepositionMove}
                      onTouchEnd={handleRepositionEnd}
                      className="h-32 w-full rounded-xl relative overflow-hidden cursor-crosshair select-none"
                    >
                      <img
                        src={form.image_url}
                        alt="preview"
                        draggable={false}
                        className="w-full h-full object-cover pointer-events-none"
                        style={{ objectPosition: form.image_position }}
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent p-3 flex flex-col justify-end pointer-events-none">
                        {form.title && <h3 className="text-sm font-black text-white leading-tight">{form.title}</h3>}
                        {form.subtitle && <p className="text-[10px] text-white/80 mt-0.5">{form.subtitle}</p>}
                      </div>
                      {/* Crosshair marker at the current focal point */}
                      {(() => {
                        const { x, y } = parsePosition(form.image_position);
                        return (
                          <div
                            className="absolute w-5 h-5 -ml-2.5 -mt-2.5 rounded-full border-2 border-white shadow-[0_0_0_2px_rgba(0,0,0,0.5)] pointer-events-none"
                            style={{ left: x + '%', top: y + '%' }}
                          />
                        );
                      })()}
                      <button
                        onClick={() => setForm(f => ({ ...f, image_url: '' }))}
                        className="absolute top-2 right-2 bg-black/60 text-white rounded-lg px-2 py-0.5 text-[10px] font-bold hover:bg-black/80"
                      >
                        Remove
                      </button>
                    </div>
                    <div className="flex items-center justify-between mt-1.5">
                      <p className="text-[10px] text-gray-600">Click or drag on the image to reposition it.</p>
                      <button
                        onClick={() => setForm(f => ({ ...f, image_position: '50% 50%' }))}
                        className="text-[10px] font-black text-orange-500 hover:text-orange-400"
                      >
                        Center
                      </button>
                    </div>
                  </div>
                : <div className={'h-20 w-full rounded-xl p-4 flex flex-col justify-center text-white ' + (form.bg_class)}>
                    <h3 className="text-sm font-black leading-tight">{form.title || 'Banner Title'}</h3>
                    {form.subtitle && <p className="text-[10px] opacity-80 mt-0.5">{form.subtitle}</p>}
                  </div>}

              {/* Image upload */}
              <div>
                <label className="block text-xs font-black text-gray-500 mb-1.5 uppercase tracking-widest">Banner Image (optional)</label>
                <input ref={bannerImgRef} type="file" accept="image/*" onChange={handleBannerImageUpload} className="hidden" />
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={form.image_url}
                    onChange={e => setForm(f => ({ ...f, image_url: e.target.value }))}
                    placeholder="Paste image URL or upload below"
                    className="flex-1 bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-orange-500"
                  />
                  <button
                    onClick={() => bannerImgRef.current && bannerImgRef.current.click()}
                    disabled={imageUploading}
                    className="bg-gray-700 hover:bg-gray-600 disabled:opacity-50 text-white text-xs font-black px-3 rounded-xl transition-colors whitespace-nowrap"
                  >
                    {imageUploading ? '...' : 'Upload'}
                  </button>
                </div>
                <p className="text-[10px] text-gray-600 mt-1">If set, image overrides the gradient background.</p>
              </div>

              <div>
                <label className="block text-xs font-black text-gray-500 mb-1.5 uppercase tracking-widest">Title (optional)</label>
                <input type="text" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. JUNE PROMO — 20% OFF — leave blank for image-only"
                  className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-orange-500" />
              </div>

              <div>
                <label className="block text-xs font-black text-gray-500 mb-1.5 uppercase tracking-widest">Subtitle</label>
                <input type="text" value={form.subtitle} onChange={e => setForm({ ...form, subtitle: e.target.value })}
                  placeholder="Short supporting text"
                  className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-orange-500" />
              </div>

              {/* Tap action — what happens when a customer taps this banner.
                  This is what turns the carousel from decoration into an
                  actual sales channel. */}
              <div>
                <label className="block text-xs font-black text-gray-500 mb-1.5 uppercase tracking-widest">When tapped</label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { v: 'none',   label: 'Nothing' },
                    { v: 'vendor', label: 'Open a store' },
                    { v: 'url',    label: 'Open a link' },
                  ].map(opt => (
                    <button
                      key={opt.v}
                      type="button"
                      onClick={() => setForm(f => ({ ...f, link_type: opt.v, link_target: opt.v === f.link_type ? f.link_target : '' }))}
                      className={
                        'text-xs font-black py-2.5 rounded-xl border transition-colors ' +
                        (form.link_type === opt.v
                          ? 'bg-orange-600 border-orange-600 text-white'
                          : 'bg-gray-800 border-gray-700 text-gray-400 hover:text-white')
                      }
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {form.link_type === 'vendor' && (
                  <select
                    value={form.link_target}
                    onChange={e => setForm({ ...form, link_target: e.target.value })}
                    className="w-full mt-2.5 bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-orange-500"
                  >
                    <option value="">Select a store…</option>
                    {vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                  </select>
                )}

                {form.link_type === 'url' && (
                  <input
                    type="text"
                    value={form.link_target}
                    onChange={e => setForm({ ...form, link_target: e.target.value })}
                    placeholder="https://… or /store/123, /category/food, etc."
                    className="w-full mt-2.5 bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-orange-500"
                  />
                )}

                {form.link_type !== 'none' && (
                  <p className="text-[10px] text-gray-600 mt-1.5">
                    Customers will see a &ldquo;{form.link_type === 'vendor' ? 'Shop now →' : 'View →'}&rdquo; button on this banner.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-black text-gray-500 mb-1.5 uppercase tracking-widest">Background</label>
                  <select value={form.bg_class} onChange={e => setForm({ ...form, bg_class: e.target.value })}
                    className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-orange-500">
                    {BG_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-black text-gray-500 mb-1.5 uppercase tracking-widest">Display Order</label>
                  <input type="number" value={form.display_order} onChange={e => setForm({ ...form, display_order: e.target.value })}
                    className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-orange-500"
                    min="0" />
                </div>
              </div>

              <div className="flex gap-3 pt-1">
                <button onClick={() => setShowModal(false)} className="flex-1 bg-gray-800 text-gray-400 font-black text-sm py-3 rounded-xl">Cancel</button>
                <button onClick={handleSave} disabled={saving || (!form.title.trim() && !form.image_url) || ((form.link_type === 'vendor' || form.link_type === 'url') && !form.link_target.trim())}
                  className="flex-1 bg-orange-600 hover:bg-orange-500 text-white font-black text-sm py-3 rounded-xl disabled:opacity-50 transition-colors">
                  {saving ? 'Saving...' : (editBanner ? 'Save Changes' : 'Create Banner')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

