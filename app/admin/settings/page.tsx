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
  drag:  <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" viewBox="0 0 24 24"><line x1="8" y1="6" x2="16" y2="6"/><line x1="8" y1="12" x2="16" y2="12"/><line x1="8" y1="18" x2="16" y2="18"/></svg>,
  pin:   <svg width="12" height="12" fill="currentColor" viewBox="0 0 24 24"><path d="M12 0C7.6 0 4 3.6 4 8c0 5.4 8 16 8 16s8-10.6 8-16c0-4.4-3.6-8-8-8z"/></svg>,
};

// All known Nigerian delivery cities with coordinates for map centering
// Status: 'active' = live & orderable | 'coming_soon' = visible but locked
const ALL_CITIES = [
  { name: 'Port Harcourt', state: 'Rivers',   lat: 4.8156,  lng: 7.0498 },
  { name: 'Choba',         state: 'Rivers',   lat: 4.8800,  lng: 7.0100 },
  { name: 'Awka',          state: 'Anambra',  lat: 6.2104,  lng: 7.0699 },
  { name: 'Onitsha',       state: 'Anambra',  lat: 6.1436,  lng: 6.7880 },
  { name: 'Nnewi',         state: 'Anambra',  lat: 6.0132,  lng: 6.9167 },
  { name: 'Enugu',         state: 'Enugu',    lat: 6.4584,  lng: 7.5464 },
  { name: 'Owerri',        state: 'Imo',      lat: 5.4836,  lng: 7.0333 },
  { name: 'Umuahia',       state: 'Abia',     lat: 5.5248,  lng: 7.4836 },
  { name: 'Asaba',         state: 'Delta',    lat: 6.1969,  lng: 6.7352 },
  { name: 'Warri',         state: 'Delta',    lat: 5.5167,  lng: 5.7500 },
  { name: 'Benin City',    state: 'Edo',      lat: 6.3350,  lng: 5.6037 },
  { name: 'Lagos',         state: 'Lagos',    lat: 6.5244,  lng: 3.3792 },
  { name: 'Ikeja',         state: 'Lagos',    lat: 6.6018,  lng: 3.3515 },
  { name: 'Lekki',         state: 'Lagos',    lat: 6.4698,  lng: 3.5852 },
  { name: 'Yaba',          state: 'Lagos',    lat: 6.5144,  lng: 3.3741 },
  { name: 'Abuja',         state: 'FCT',      lat: 9.0765,  lng: 7.3986 },
  { name: 'Kano',          state: 'Kano',     lat: 12.0022, lng: 8.5920 },
  { name: 'Ibadan',        state: 'Oyo',      lat: 7.3775,  lng: 3.9470 },
];

const BY_STATE = ALL_CITIES.reduce((acc, c) => {
  if (!acc[c.state]) acc[c.state] = [];
  acc[c.state].push(c);
  return acc;
}, {} as Record<string, typeof ALL_CITIES>);

export default function AdminSettings() {
  const router = useRouter();
  const [loading, setLoading]   = useState(true);
  const [saving, setSaving]     = useState(false);
  const [saveMsg, setSaveMsg]   = useState<{ type: string; text: string } | null>(null);

  // City config: { name, status: 'active'|'coming_soon' }[]
  const [cityConfigs, setCityConfigs] = useState<{ name: string; status: 'active' | 'coming_soon' }[]>([]);
  const [categories, setCategories]   = useState<string[]>([]);
  const [newCategory, setNewCategory] = useState('');

  const [deliveryFeeBase,   setDeliveryFeeBase]   = useState('700');
  const [deliveryFeeBaseKm, setDeliveryFeeBaseKm] = useState('3');
  const [deliveryFeePerKm,  setDeliveryFeePerKm]  = useState('100');
  const [whatsappSupport,   setWhatsappSupport]   = useState('');
  const [maintenanceMode,   setMaintenanceMode]   = useState(false);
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

        // Load city configs — stored as JSON array of { name, status }
        // Falls back to old plain string array for backwards compat
        try {
          const raw = JSON.parse(s.city_configs || s.cities || '[]');
          if (raw.length > 0 && typeof raw[0] === 'string') {
            // Old format: plain string array — convert to new format, all active
            setCityConfigs(raw.map((n: string) => ({ name: n, status: 'active' as const })));
          } else {
            setCityConfigs(raw);
          }
        } catch { setCityConfigs([]); }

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

  const saveSetting = async (key: string, value: string) => {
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
      // Save city_configs (new format) AND cities (old format for backwards compat)
      const activeCityNames = cityConfigs.filter(c => c.status === 'active').map(c => c.name);
      const allCityNames    = cityConfigs.map(c => c.name);
      await Promise.all([
        saveSetting('city_configs',        JSON.stringify(cityConfigs)),
        saveSetting('cities',              JSON.stringify(allCityNames)),
        saveSetting('active_cities',       JSON.stringify(activeCityNames)),
        saveSetting('categories',          JSON.stringify(categories)),
        saveSetting('delivery_fee_base',   deliveryFeeBase),
        saveSetting('delivery_fee_base_km', deliveryFeeBaseKm),
        saveSetting('delivery_fee_per_km', deliveryFeePerKm),
        saveSetting('delivery_fee',        deliveryFeeBase),
        saveSetting('whatsapp_support',    whatsappSupport),
        saveSetting('maintenance_mode',    String(maintenanceMode)),
        saveSetting('nationwide_delivery', String(nationwideDelivery)),
      ]);
      setSaveMsg({ type: 'success', text: 'All settings saved.' });
    } catch {
      setSaveMsg({ type: 'error', text: 'Save failed. Try again.' });
    }
    setSaving(false);
    setTimeout(() => setSaveMsg(null), 3000);
  };

  const toggleCity = (cityName: string) => {
    setCityConfigs(prev => {
      const exists = prev.find(c => c.name === cityName);
      if (!exists) {
        // Add it as active
        return [...prev, { name: cityName, status: 'active' }];
      }
      // Cycle: active → coming_soon → remove
      if (exists.status === 'active') {
        return prev.map(c => c.name === cityName ? { ...c, status: 'coming_soon' as const } : c);
      }
      // coming_soon → remove
      return prev.filter(c => c.name !== cityName);
    });
  };

  const getCityStatus = (cityName: string) => {
    return cityConfigs.find(c => c.name === cityName)?.status || null;
  };

  const addCategory = () => {
    const v = newCategory.trim();
    if (!v || categories.includes(v)) return;
    setCategories(prev => [...prev, v]);
    setNewCategory('');
  };
  const removeCategory = (c: string) => setCategories(prev => prev.filter(x => x !== c));

  const inputClass = "w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-orange-500 transition-colors";

  const activeCount     = cityConfigs.filter(c => c.status === 'active').length;
  const comingSoonCount = cityConfigs.filter(c => c.status === 'coming_soon').length;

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

        {/* ── DELIVERY CITIES ─────────────────────────────────────────────────── */}
        <section className="bg-gray-900 border border-gray-800 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-800 flex items-center gap-2">
            <span className="text-orange-500">{icons.globe}</span>
            <h2 className="font-black text-sm uppercase tracking-widest text-gray-400">Delivery Cities</h2>
            <div className="ml-auto flex items-center gap-2">
              <span className="text-[10px] bg-green-900/40 text-green-400 border border-green-800/40 font-black px-2 py-0.5 rounded-full">
                {activeCount} active
              </span>
              {comingSoonCount > 0 && (
                <span className="text-[10px] bg-orange-900/40 text-orange-400 border border-orange-800/40 font-black px-2 py-0.5 rounded-full">
                  {comingSoonCount} coming soon
                </span>
              )}
            </div>
          </div>

          <div className="p-5 space-y-5">
            {/* Legend */}
            <div className="flex items-center gap-4 text-[10px] text-gray-500">
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-green-500 inline-block" /> Active — customers can order</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-orange-500 inline-block" /> Coming Soon — visible but locked</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-gray-700 inline-block" /> Off — hidden from app</span>
            </div>
            <p className="text-[10px] text-gray-600">Tap once = Active · Tap again = Coming Soon · Tap again = Off</p>

            {/* Cities grouped by state */}
            {Object.entries(BY_STATE).map(([state, stateCities]) => (
              <div key={state}>
                <p className="text-[10px] font-black text-gray-600 uppercase tracking-widest mb-2">{state} State</p>
                <div className="flex flex-wrap gap-2">
                  {stateCities.map(city => {
                    const status = getCityStatus(city.name);
                    return (
                      <button
                        key={city.name}
                        onClick={() => toggleCity(city.name)}
                        className={
                          'flex items-center gap-1.5 text-xs font-black px-3 py-1.5 rounded-lg border transition-all ' +
                          (status === 'active'
                            ? 'bg-green-900/30 border-green-700/50 text-green-300'
                            : status === 'coming_soon'
                            ? 'bg-orange-900/30 border-orange-700/50 text-orange-300'
                            : 'bg-gray-800 border-gray-700 text-gray-500 hover:border-gray-600 hover:text-gray-400')
                        }
                      >
                        <span className={
                          'w-1.5 h-1.5 rounded-full flex-shrink-0 ' +
                          (status === 'active' ? 'bg-green-400' : status === 'coming_soon' ? 'bg-orange-400' : 'bg-gray-600')
                        } />
                        {city.name}
                        {status === 'coming_soon' && <span className="text-[8px] opacity-70">SOON</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}

            {/* Currently configured cities summary */}
            {cityConfigs.length > 0 && (
              <div className="bg-gray-800/50 rounded-xl p-4 mt-2">
                <p className="text-[10px] font-black text-gray-500 uppercase tracking-wider mb-3">Currently in app</p>
                <div className="flex flex-wrap gap-2">
                  {cityConfigs.map(c => (
                    <div
                      key={c.name}
                      className={
                        'flex items-center gap-1.5 text-[10px] font-black px-2.5 py-1 rounded-lg ' +
                        (c.status === 'active'
                          ? 'bg-green-900/40 text-green-300'
                          : 'bg-orange-900/40 text-orange-300')
                      }
                    >
                      {c.name}
                      <span className="opacity-50">{c.status === 'coming_soon' ? '· soon' : ''}</span>
                      <button
                        onClick={() => setCityConfigs(prev => prev.filter(x => x.name !== c.name))}
                        className="opacity-40 hover:opacity-100 ml-0.5"
                      >✕</button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* ── VENDOR CATEGORIES ───────────────────────────────────────────────── */}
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

        {/* ── DELIVERY FEE ────────────────────────────────────────────────────── */}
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
                <input type="number" value={deliveryFeeBase} onChange={e => setDeliveryFeeBase(e.target.value)} className={inputClass} min="0" placeholder="700" />
                <p className="text-[10px] text-gray-600 mt-1">Minimum charge</p>
              </div>
              <div>
                <label className="block text-xs font-black text-gray-500 mb-1.5 uppercase tracking-widest">Base KM</label>
                <input type="number" value={deliveryFeeBaseKm} onChange={e => setDeliveryFeeBaseKm(e.target.value)} className={inputClass} min="1" placeholder="3" />
                <p className="text-[10px] text-gray-600 mt-1">KM base fee covers</p>
              </div>
              <div>
                <label className="block text-xs font-black text-gray-500 mb-1.5 uppercase tracking-widest">Per KM (₦)</label>
                <input type="number" value={deliveryFeePerKm} onChange={e => setDeliveryFeePerKm(e.target.value)} className={inputClass} min="0" placeholder="100" />
                <p className="text-[10px] text-gray-600 mt-1">After base KM</p>
              </div>
            </div>
            <div className="bg-gray-800 rounded-xl px-4 py-3 text-xs text-gray-400">
              <span className="font-black text-white">Example: </span>
              5km → ₦{Number(deliveryFeeBase) + Math.max(0, (5 - Number(deliveryFeeBaseKm))) * Number(deliveryFeePerKm)} &nbsp;·&nbsp;
              10km → ₦{Number(deliveryFeeBase) + Math.max(0, (10 - Number(deliveryFeeBaseKm))) * Number(deliveryFeePerKm)}
            </div>
          </div>
        </section>

        {/* ── PLATFORM CONFIG ─────────────────────────────────────────────────── */}
        <section className="bg-gray-900 border border-gray-800 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-800 flex items-center gap-2">
            <span className="text-orange-500">{icons.cog}</span>
            <h2 className="font-black text-sm uppercase tracking-widest text-gray-400">Platform Config</h2>
          </div>
          <div className="p-5 space-y-4">
            <div>
              <label className="block text-xs font-black text-gray-500 mb-1.5 uppercase tracking-widest">WhatsApp Support Number</label>
              <input type="text" value={whatsappSupport} onChange={e => setWhatsappSupport(e.target.value)} className={inputClass} placeholder="e.g. 2348012345678 (no + or spaces)" />
              <p className="text-[10px] text-gray-600 mt-1">Used for customer support links. Include country code, no + sign.</p>
            </div>

            <div className="flex items-center justify-between bg-gray-800 rounded-xl px-4 py-3">
              <div>
                <p className="text-sm font-black text-white flex items-center gap-2">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
                  Nationwide Delivery
                </p>
                <p className="text-[10px] text-gray-500 mt-0.5">
                  OFF = customers only see vendors in their selected city.<br/>
                  ON = all vendors across all cities are visible to everyone.
                </p>
              </div>
              <button onClick={() => setNationwideDelivery(p => !p)} className={'w-12 h-6 rounded-full transition-colors flex items-center px-1 shrink-0 ml-4 ' + (nationwideDelivery ? 'bg-orange-600' : 'bg-gray-700')}>
                <div className={'w-4 h-4 bg-white rounded-full transition-transform ' + (nationwideDelivery ? 'translate-x-6' : 'translate-x-0')} />
              </button>
            </div>

            <div className="flex items-center justify-between bg-gray-800 rounded-xl px-4 py-3">
              <div>
                <p className="text-sm font-black text-white">Maintenance Mode</p>
                <p className="text-[10px] text-gray-500 mt-0.5">Disables ordering for customers. Admin & merchant portals still work.</p>
              </div>
              <button onClick={() => setMaintenanceMode(p => !p)} className={'w-12 h-6 rounded-full transition-colors flex items-center px-1 shrink-0 ml-4 ' + (maintenanceMode ? 'bg-orange-600' : 'bg-gray-700')}>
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
