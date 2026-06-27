"use client";
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';

const CITIES = ['Port Harcourt', 'Choba', 'GRA Phase 2', 'Awka', 'Onitsha', 'Nnewi', 'Lagos', 'Ikeja', 'Lekki', 'Yaba', 'Abuja'];

const icons = {
  back: <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>,
  plus: <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>,
  store: <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>,
  edit: <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>,
  close: <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></svg>,
  check: <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5"/></svg>,
};

const BLANK_FORM = {
  name: '', email: '', phone: '', password: '',
  category: 'Restaurants', city: 'Port Harcourt',
  zone: 'Port Harcourt', prep_time_minutes: 30,
  payout_percentage: 70, bank_name: '',
  account_number: '', account_name: '',
  delivery_mode: 'instadal_delivers',
};

export default function AdminVendors() {
  const router = useRouter();
  const [vendors, setVendors] = useState([]);
  const [cities, setCities] = useState(CITIES);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editVendor, setEditVendor] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(BLANK_FORM);

  // Load cities from settings so vendor city dropdown always matches admin settings
  useEffect(() => {
    fetch('/api/settings')
      .then(r => r.json())
      .then(d => {
        try {
          const parsed = JSON.parse(d.settings.cities || '[]');
          if (Array.isArray(parsed) && parsed.length > 0) setCities(parsed);
        } catch {}
      })
      .catch(() => {});
  }, []);

  const fetchVendors = () => {
    setLoading(true);
    fetch('/api/admin/vendors', { credentials: 'include' })
      .then(r => r.json())
      .then(d => { setVendors(d.vendors || []); setLoading(false); });
  };

  useEffect(() => { fetchVendors(); }, []);

  const openAdd = () => {
    setEditVendor(null);
    setForm(BLANK_FORM);
    setShowModal(true);
  };

  const openEdit = (v) => {
    setEditVendor(v);
    setForm({
      name: v.name, email: v.email, phone: v.phone || '',
      password: '', category: v.category || 'Restaurants',
      city: v.city || 'Port Harcourt', zone: v.zone || v.city || 'Port Harcourt',
      prep_time_minutes: v.prep_time_minutes || 30,
      payout_percentage: v.payout_percentage || 70,
      bank_name: v.bank_name || '', account_number: v.account_number || '',
      account_name: v.account_name || '',
      delivery_mode: v.delivery_mode || 'instadal_delivers',
    });
    setShowModal(true);
  };

  const handleSave = async () => {
    if (!form.name || !form.email) {
      alert('Store name and email are required.');
      return;
    }
    if (!editVendor && !form.password) {
      alert('Password is required for new vendors.');
      return;
    }
    setSaving(true);

    // Sync zone to city if zone not independently set
    const payload = {
      ...form,
      zone: form.zone || form.city,
      ...(editVendor ? { id: editVendor.id } : {}),
    };

    const res = await fetch('/api/admin/vendors', {
      method: editVendor ? 'PUT' : 'POST',
      credentials: 'include',                   // FIX: was missing — caused auth failure → "Invalid path" error
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    setSaving(false);
    if (data.success) {
      setShowModal(false);
      fetchVendors();
    } else {
      alert(data.error || 'Something went wrong');
    }
  };

  const toggleActive = async (vendor) => {
    await fetch('/api/admin/vendors', {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: vendor.id, is_active: !vendor.is_active }),
    });
    fetchVendors();
  };

  const inputClass = "w-full bg-gray-800 border border-gray-700 rounded-xl px-3 py-2.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-orange-500 transition-colors";
  const labelClass = "text-xs font-bold text-gray-400 mb-1 block";

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <header className="border-b border-gray-800 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button onClick={() => router.push('/admin/dashboard')} className="text-gray-400 hover:text-white transition-colors">{icons.back}</button>
          <img src="/logo.jpeg" alt="Instadal" className="h-7 w-auto object-contain" />
          <span className="text-xs font-black tracking-widest text-gray-500 uppercase">Vendors</span>
        </div>
        <button
          onClick={openAdd}
          className="flex items-center gap-1.5 bg-orange-600 hover:bg-orange-500 text-white text-xs font-black px-4 py-2 rounded-xl transition-colors"
        >
          {icons.plus} Add Vendor
        </button>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-6 space-y-4">
        <div>
          <h1 className="text-xl font-black">Vendors</h1>
          <p className="text-gray-500 text-xs mt-0.5">{vendors.length} vendor{vendors.length !== 1 ? 's' : ''} registered</p>
        </div>

        {loading ? (
          <div className="text-center py-16 text-gray-600 text-sm">Loading...</div>
        ) : vendors.length === 0 ? (
          <div className="text-center py-16">
            <div className="text-gray-700 mb-3 flex justify-center">{icons.store}</div>
            <p className="text-gray-500 text-sm">No vendors yet. Add your first one.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {vendors.map(v => (
              <div key={v.id} className="bg-gray-900 border border-gray-800 rounded-2xl p-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-gray-800 flex items-center justify-center text-gray-400 shrink-0">
                    {icons.store}
                  </div>
                  <div className="min-w-0">
                    <p className="font-black text-sm text-white truncate">{v.name}</p>
                    <p className="text-xs text-gray-500 truncate">{v.email} · {v.category}</p>
                    <p className="text-xs text-gray-600">{v.city} · {v.payout_percentage}% payout · {v.prep_time_minutes}min prep</p>
                    <p className={'text-[10px] font-black mt-0.5 ' + (v.delivery_mode === 'vendor_delivers' ? 'text-blue-400' : 'text-gray-600')}>
                      {v.delivery_mode === 'vendor_delivers' ? 'Vendor Delivers' : 'Instadal Delivers'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => toggleActive(v)}
                    className={`text-xs font-black px-3 py-1.5 rounded-lg transition-colors ${v.is_active ? 'bg-green-900/50 text-green-400 hover:bg-red-900/50 hover:text-red-400' : 'bg-red-900/50 text-red-400 hover:bg-green-900/50 hover:text-green-400'}`}
                  >
                    {v.is_active ? 'Active' : 'Inactive'}
                  </button>
                  <a href={`/admin/vendor-manage?vendor_id=${v.id}&vendor_name=${encodeURIComponent(v.name)}`}
                    className="px-2.5 py-1.5 bg-blue-900/40 hover:bg-blue-800/60 text-blue-400 text-[10px] font-black rounded-lg transition-colors">
                    Manage
                  </a>
                  <button onClick={() => openEdit(v)} className="text-gray-500 hover:text-white transition-colors p-1.5">
                    {icons.edit}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-gray-900 border border-gray-800 rounded-t-3xl sm:rounded-2xl w-full max-w-md max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-gray-900 border-b border-gray-800 px-6 py-4 flex items-center justify-between">
              <h2 className="font-black text-sm">{editVendor ? 'Edit Vendor' : 'Add New Vendor'}</h2>
              <button onClick={() => setShowModal(false)} className="text-gray-500 hover:text-white">{icons.close}</button>
            </div>
            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className={labelClass}>Store Name *</label>
                  <input className={inputClass} placeholder="e.g. Burger King" value={form.name} onChange={e => setForm({...form, name: e.target.value})} />
                </div>
                <div>
                  <label className={labelClass}>Email *</label>
                  <input className={inputClass} type="email" placeholder="vendor@email.com" value={form.email} onChange={e => setForm({...form, email: e.target.value})} />
                </div>
                <div>
                  <label className={labelClass}>Phone</label>
                  <input className={inputClass} placeholder="08012345678" value={form.phone} onChange={e => setForm({...form, phone: e.target.value})} />
                </div>
                <div className="col-span-2">
                  <label className={labelClass}>{editVendor ? 'New Password (leave blank to keep)' : 'Password *'}</label>
                  <div className="relative">
                    <input className={inputClass} type={showPass ? "text" : "password"} placeholder="••••••••" value={form.password} onChange={e => setForm({...form, password: e.target.value})} />
                    <button type="button" onClick={() => setShowPass(p => !p)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-white">
                      {showPass
                        ? <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                        : <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                      }
                    </button>
                  </div>
                </div>
                <div>
                  <label className={labelClass}>Category</label>
                  <select className={inputClass} value={form.category} onChange={e => setForm({...form, category: e.target.value})}>
                    <option>Restaurants</option>
                    <option>Fast Food</option>
                    <option>Supermarkets</option>
                    <option>Malls & Retail</option>
                    <option>Pharmacy</option>
                    <option>Bakery</option>
                    <option>Beverages</option>
                    <option>General</option>
                  </select>
                </div>
                <div>
                  <label className={labelClass}>City</label>
                  <select
                    className={inputClass}
                    value={form.city}
                    onChange={e => setForm({...form, city: e.target.value, zone: e.target.value})}
                  >
                    {cities.map(c => <option key={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Payout %</label>
                  <input className={inputClass} type="number" min="0" max="100" value={form.payout_percentage} onChange={e => setForm({...form, payout_percentage: e.target.value})} />
                </div>
                <div>
                  <label className={labelClass}>Prep Time (mins)</label>
                  <input className={inputClass} type="number" min="5" value={form.prep_time_minutes} onChange={e => setForm({...form, prep_time_minutes: e.target.value})} />
                </div>
                <div className="col-span-2 pt-2 border-t border-gray-800">
                  <p className="text-xs font-black text-gray-400 mb-3 uppercase tracking-wider">Bank Details</p>
                  <div className="space-y-3">
                    <div>
                      <label className={labelClass}>Bank Name</label>
                      <input className={inputClass} placeholder="e.g. GTBank" value={form.bank_name} onChange={e => setForm({...form, bank_name: e.target.value})} />
                    </div>
                    <div>
                      <label className={labelClass}>Account Number</label>
                      <input className={inputClass} placeholder="0123456789" value={form.account_number} onChange={e => setForm({...form, account_number: e.target.value})} />
                    </div>
                    <div>
                      <label className={labelClass}>Account Name</label>
                      <input className={inputClass} placeholder="Full name on account" value={form.account_name} onChange={e => setForm({...form, account_name: e.target.value})} />
                    </div>
                  </div>
                </div>
                <div className="col-span-2 pt-2 border-t border-gray-800">
                  <p className="text-xs font-black text-gray-400 mb-3 uppercase tracking-wider">Delivery Privacy Mode</p>
                  <div className="space-y-2">
                    {[
                      { value: 'instadal_delivers', label: 'Instadal Delivers', desc: 'Vendor sees items + code only. Customer details never exposed.' },
                      { value: 'vendor_delivers', label: 'Vendor Delivers', desc: 'Customer details revealed after vendor marks order Ready.' },
                    ].map(opt => (
                      <button
                        key={opt.value}
                        onClick={() => setForm({...form, delivery_mode: opt.value})}
                        className={'w-full text-left rounded-xl px-3 py-2.5 border transition-colors ' + (form.delivery_mode === opt.value ? 'border-orange-600 bg-orange-900/20' : 'border-gray-700 bg-gray-800')}
                      >
                        <p className={'text-xs font-black ' + (form.delivery_mode === opt.value ? 'text-orange-400' : 'text-white')}>{opt.label}</p>
                        <p className="text-[10px] text-gray-500 mt-0.5">{opt.desc}</p>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <button
                onClick={handleSave}
                disabled={saving}
                className="w-full bg-orange-600 hover:bg-orange-500 text-white font-black text-sm py-3 rounded-xl transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {saving ? 'Saving...' : <>{icons.check} {editVendor ? 'Save Changes' : 'Create Vendor'}</>}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


