"use client";
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';

const icons = {
  back:  <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>,
  plus:  <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>,
  trash: <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/></svg>,
  check: <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5"/></svg>,
  globe: <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>,
  tag:   <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>,
  cog:   <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>,
  truck: <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>,
};

export default function AdminSettings() {
  const router = useRouter();
  const [loading, setLoading]   = useState(true);
  const [saving, setSaving]     = useState(false);
  const [saveMsg, setSaveMsg]   = useState(null);

  const [cities, setCities]         = useState([]);
  const [newCity, setNewCity]       = useState('');
  const [categories, setCategories] = useState([]);
  const [newCategory, setNewCategory] = useState('');

  // Platform config
  const [deliveryFeeBase, setDeliveryFeeBase]     = useState('700');  // base fee (covers first N km)
  const [deliveryFeeBaseKm, setDeliveryFeeBaseKm] = useState('3');    // how many km the base fee covers
  const [deliveryFeePerKm, setDeliveryFeePerKm]   = useState('100'); // ₦ per km after base km
  const [whatsappSupport, setWhatsappSupport]       = useState('');
  const [maintenanceMode, setMaintenanceMode]       = useState(false);
  // Fix 13: nationwide delivery toggle
  const [nationwideDelivery, setNationwideDelivery] = useState(false);

  useEffect(() => {
    fetch('/api/admin/settings')
      .then(r => {
        if (r.status === 401) { router.push('/admin/login'); return null; }
        return r.json();
      })
      .then(d => {
        if (!d) return;
        const s = d.settings;
        try { setCities(JSON.parse(s.cities || '[]')); } catch { setCities([]); }
        try { setCategories(JSON.parse(s.categories || '[]')); } catch { setCategories([]); }
        setDeliveryFeeBase(s.delivery_fee_base || s.delivery_fee || '700');
        setDeliveryFeeBaseKm(s.delivery_fee_base_km || '3');
        setDeliveryFeePerKm(s.delivery_fee_per_km || '100');
        setWhatsappSupport(s.whatsapp_support || '');
        setMaintenanceMode(s.maintenance_mode === 'true');
        setNationwideDelivery(s.nationwide_delivery === 'true');
        setLoading(false);
      });
  }, []);

  const saveSetting = async (key, value) => {
    await fetch('/api/admin/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key, value }),
    });
  };

  const saveAll = async () => {
    setSaving(true);
    setSaveMsg(null);
    try {
      await Promise.all([
        saveSetting('cities', JSON.stringify(cities)),
        saveSetting('categories', JSON.stringify(categories)),
        saveSetting('delivery_fee_base', deliveryFeeBase),
        saveSetting('delivery_fee_base_km', deliveryFeeBaseKm),
        saveSetting('delivery_fee_per_km', deliveryFeePerKm),
        // Keep legacy key in sync so checkout can read either
        saveSetting('delivery_fee', deliveryFeeBase),
        saveSetting('whatsapp_support', whatsappSupport),
        saveSetting('maintenance_mode', String(maintenanceMode)),
        saveSetting('nationwide_delivery', String(nationwideDelivery)),
      ]);
      setSaveMsg({ type: 'success', text: 'All settings saved.' });
    } catch {
      setSaveMsg({ type: 'error', text: 'Save failed. Try again.' });
    }
    setSaving(false);
    setTimeout(() => setSaveMsg(null), 3000);
  };

  const addCity = () => {
    const v = newCity.trim();
    if (!v || cities.includes(v)) return;
    setCities(prev => [...prev, v]);
    setNewCity('');
  };
  const removeCity = (c) => setCities(prev => prev.filter(x => x !== c));

  const addCategory = () => {
    const v = newCategory.trim();
    if (!v || categories.includes(v)) return;
    setCategories(prev => [...prev, v]);
    setNewCategory('');
  };
  const removeCategory = (c) => setCategories(prev => prev.filter(x => x !== c));

  const inputClass = "w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-orange-500 transition-colors";

  if (loading) return (
    <div className="min-h-screen bg-gray-950 flex items-center justify-center">
      <p className="text-gray-600 text-sm">Loading settings...</p>
    </div>
  );

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <header className="border-b border-gray-800 px-6 py-4 flex items-center justify-between sticky top-0 bg-gray-950 z-10">
        <div className="flex items-center gap-3">
          <button onClick={() => router.push('/admin/dashboard')} className="text-gray-400 hover:text-white transition-colors">{icons.back}</button>
          <img src="/logo.jpeg" alt="Instadal" className="h-7 w-auto object-contain" />
          <span className="text-xs font-black tracking-widest text-gray-500 uppercase">Settings</span>
        </div>
        <button
          onClick={saveAll}
          disabled={saving}
          className="bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white font-black text-xs px-4 py-2 rounded-xl flex items-center gap-1.5 transition-colors"
        >
          {saving ? 'Saving...' : <>{icons.check} Save All</>}
        </button>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-6 space-y-6">
        <div>
          <h1 className="text-xl font-black">Platform Settings</h1>
          <p className="text-gray-500 text-xs mt-0.5">Manage cities, categories, and global config</p>
        </div>

        {saveMsg && (
          <div className={'rounded-xl px-4 py-3 text-sm font-bold ' + (saveMsg.type === 'success' ? 'bg-green-900/30 text-green-400 border border-green-800/40' : 'bg-red-900/30 text-red-400 border border-red-800/40')}>
            {saveMsg.text}
          </div>
        )}

        {/* Delivery Cities */}
        <section className="bg-gray-900 border border-gray-800 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-800 flex items-center gap-2">
            <span className="text-orange-500">{icons.globe}</span>
            <h2 className="font-black text-sm uppercase tracking-widest text-gray-400">Delivery Cities</h2>
            <span className="ml-auto text-[10px] text-gray-600 font-bold">{cities.length} cities</span>
          </div>
          <div className="p-5 space-y-4">
            <div className="flex flex-wrap gap-2">
              {cities.map(city => (
                <div key={city} className="flex items-center gap-1.5 bg-gray-800 text-white text-xs font-bold px-3 py-1.5 rounded-lg">
                  {city}
                  <button onClick={() => removeCity(city)} className="text-gray-500 hover:text-red-400 transition-colors">{icons.trash}</button>
                </div>
              ))}
              {cities.length === 0 && <p className="text-gray-600 text-xs">No cities added yet.</p>}
            </div>
            <div className="flex gap-2">
              <input type="text" placeholder="Add new city (e.g. Enugu)" value={newCity}
                onChange={e => setNewCity(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCity(); } }}
                className={inputClass} />
              <button onClick={addCity} className="bg-orange-600 hover:bg-orange-500 text-white font-black text-sm px-4 rounded-xl flex items-center gap-1 transition-colors whitespace-nowrap">
                {icons.plus} Add
              </button>
            </div>
          </div>
        </section>

        {/* Vendor Categories */}
        <section className="bg-gray-900 border border-gray-800 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-800 flex items-center gap-2">
            <span className="text-orange-500">{icons.tag}</span>
            <h2 className="font-black text-sm uppercase tracking-widest text-gray-400">Vendor Categories</h2>
            <span className="ml-auto text-[10px] text-gray-600 font-bold">{categories.length} categories</span>
          </div>
          <div className="p-5 space-y-4">
            <div className="flex flex-wrap gap-2">
              {categories.map(cat => (
                <div key={cat} className="flex items-center gap-1.5 bg-gray-800 text-white text-xs font-bold px-3 py-1.5 rounded-lg">
                  {cat}
                  <button onClick={() => removeCategory(cat)} className="text-gray-500 hover:text-red-400 transition-colors">{icons.trash}</button>
                </div>
              ))}
              {categories.length === 0 && <p className="text-gray-600 text-xs">No categories added yet.</p>}
            </div>
            <div className="flex gap-2">
              <input type="text" placeholder="Add category (e.g. Pharmacy)" value={newCategory}
                onChange={e => setNewCategory(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCategory(); } }}
                className={inputClass} />
              <button onClick={addCategory} className="bg-orange-600 hover:bg-orange-500 text-white font-black text-sm px-4 rounded-xl flex items-center gap-1 transition-colors whitespace-nowrap">
                {icons.plus} Add
              </button>
            </div>
          </div>
        </section>

        {/* Fix 6 + 13: Delivery Fee Config */}
        <section className="bg-gray-900 border border-gray-800 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-800 flex items-center gap-2">
            <span className="text-orange-500">{icons.truck}</span>
            <h2 className="font-black text-sm uppercase tracking-widest text-gray-400">Delivery Fee — Distance Pricing</h2>
          </div>
          <div className="p-5 space-y-4">
            <p className="text-xs text-gray-500">
              Fee formula: <span className="text-orange-400 font-black">Base Fee</span> covers first <span className="text-orange-400 font-black">Base KM</span>. After that, <span className="text-orange-400 font-black">Per KM Rate</span> × extra kilometres.
            </p>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-black text-gray-500 mb-1.5 uppercase tracking-widest">Base Fee (₦)</label>
                <input type="number" value={deliveryFeeBase}
                  onChange={e => setDeliveryFeeBase(e.target.value)}
                  className={inputClass} min="0" placeholder="700" />
                <p className="text-[10px] text-gray-600 mt-1">Minimum charge</p>
              </div>
              <div>
                <label className="block text-xs font-black text-gray-500 mb-1.5 uppercase tracking-widest">Base KM</label>
                <input type="number" value={deliveryFeeBaseKm}
                  onChange={e => setDeliveryFeeBaseKm(e.target.value)}
                  className={inputClass} min="1" placeholder="3" />
                <p className="text-[10px] text-gray-600 mt-1">KM base fee covers</p>
              </div>
              <div>
                <label className="block text-xs font-black text-gray-500 mb-1.5 uppercase tracking-widest">Per KM (₦)</label>
                <input type="number" value={deliveryFeePerKm}
                  onChange={e => setDeliveryFeePerKm(e.target.value)}
                  className={inputClass} min="0" placeholder="100" />
                <p className="text-[10px] text-gray-600 mt-1">After base KM</p>
              </div>
            </div>
            <div className="bg-gray-800 rounded-xl px-4 py-3 text-xs text-gray-400">
              <span className="font-black text-white">Example: </span>
              5km order → ₦{Number(deliveryFeeBase) + Math.max(0, (5 - Number(deliveryFeeBaseKm))) * Number(deliveryFeePerKm)} &nbsp;·&nbsp;
              10km order → ₦{Number(deliveryFeeBase) + Math.max(0, (10 - Number(deliveryFeeBaseKm))) * Number(deliveryFeePerKm)}
            </div>
          </div>
        </section>

        {/* Platform Config */}
        <section className="bg-gray-900 border border-gray-800 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-800 flex items-center gap-2">
            <span className="text-orange-500">{icons.cog}</span>
            <h2 className="font-black text-sm uppercase tracking-widest text-gray-400">Platform Config</h2>
          </div>
          <div className="p-5 space-y-4">

            <div>
              <label className="block text-xs font-black text-gray-500 mb-1.5 uppercase tracking-widest">WhatsApp Support Number</label>
              <input type="text" value={whatsappSupport}
                onChange={e => setWhatsappSupport(e.target.value)}
                className={inputClass}
                placeholder="e.g. 2348012345678 (no + or spaces)" />
              <p className="text-[10px] text-gray-600 mt-1">Used for customer support links. Include country code, no + sign.</p>
            </div>

            {/* Fix 13: Nationwide delivery toggle */}
            <div className="flex items-center justify-between bg-gray-800 rounded-xl px-4 py-3">
              <div>
                <p className="text-sm font-black text-white flex items-center gap-2">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
                  Nationwide Delivery
                </p>
                <p className="text-[10px] text-gray-500 mt-0.5">
                  OFF = customers only see vendors in their selected city (recommended for now).<br/>
                  ON = all vendors across all cities are visible to everyone.
                </p>
              </div>
              <button
                onClick={() => setNationwideDelivery(p => !p)}
                className={'w-12 h-6 rounded-full transition-colors flex items-center px-1 shrink-0 ml-4 ' + (nationwideDelivery ? 'bg-orange-600' : 'bg-gray-700')}
              >
                <div className={'w-4 h-4 bg-white rounded-full transition-transform ' + (nationwideDelivery ? 'translate-x-6' : 'translate-x-0')} />
              </button>
            </div>

            <div className="flex items-center justify-between bg-gray-800 rounded-xl px-4 py-3">
              <div>
                <p className="text-sm font-black text-white">Maintenance Mode</p>
                <p className="text-[10px] text-gray-500 mt-0.5">Disables ordering for customers. Admin & merchant portals still work.</p>
              </div>
              <button
                onClick={() => setMaintenanceMode(p => !p)}
                className={'w-12 h-6 rounded-full transition-colors flex items-center px-1 shrink-0 ml-4 ' + (maintenanceMode ? 'bg-orange-600' : 'bg-gray-700')}
              >
                <div className={'w-4 h-4 bg-white rounded-full transition-transform ' + (maintenanceMode ? 'translate-x-6' : 'translate-x-0')} />
              </button>
            </div>

          </div>
        </section>

        <div className="pb-8" />
      </main>
    </div>
  );
}
