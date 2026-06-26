"use client";
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function AdminRiders() {
  const router = useRouter();
  const [riders,  setRiders]  = useState([]);
  const [loading, setLoading] = useState(true);
  const [form,    setForm]    = useState({ name: '', phone: '', pin: '', zone: '' });
  const [saving,  setSaving]  = useState(false);
  const [error,   setError]   = useState('');

  const fetchRiders = async () => {
    const r = await fetch('/api/admin/riders', { credentials: 'include' });
    if (r.status === 401) { router.push('/admin/login'); return; }
    const d = await r.json();
    setRiders(d.riders || []);
    setLoading(false);
  };

  useEffect(() => { fetchRiders(); }, []);

  const createRider = async () => {
    if (!form.name || !form.phone || form.pin.length !== 4) {
      setError('Name, phone, and a 4-digit PIN are required.'); return;
    }
    setSaving(true); setError('');
    const r = await fetch('/api/admin/riders', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify(form),
    });
    const d = await r.json();
    setSaving(false);
    if (!d.success) { setError(d.error || 'Error creating rider'); return; }
    setForm({ name: '', phone: '', pin: '', zone: '' });
    fetchRiders();
  };

  const toggleRider = async (id, is_active) => {
    await fetch('/api/admin/riders', {
      method:  'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ id, is_active }),
    });
    setRiders(prev => prev.map(r => r.id === id ? { ...r, is_active } : r));
  };

  const resetPin = async (id) => {
    const pin = prompt('Enter new 4-digit PIN for this rider:');
    if (!pin || pin.length !== 4 || isNaN(Number(pin))) { alert('PIN must be 4 digits'); return; }
    const r = await fetch('/api/admin/riders', {
      method:  'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ id, pin }),
    });
    const d = await r.json();
    if (d.success) alert('PIN updated.');
    else alert(d.error || 'Error updating PIN');
  };

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <header className="border-b border-gray-800 px-4 py-3 flex items-center gap-3 sticky top-0 bg-gray-950/95 backdrop-blur z-10">
        <button onClick={() => router.push('/admin/dashboard')} className="text-gray-400 hover:text-white p-1">
          <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
        </button>
        <span className="text-xs font-black tracking-widest text-gray-500 uppercase">Riders</span>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-6 space-y-8">
        <div>
          <h1 className="text-xl font-black">Rider management</h1>
          <p className="text-gray-500 text-xs mt-1">{riders.filter(r => r.is_active).length} active · {riders.length} total</p>
        </div>

        {/* Add rider form */}
        <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5 space-y-4">
          <p className="text-xs font-black text-gray-500 uppercase tracking-wider">Add new rider</p>
          <div className="grid grid-cols-2 gap-3">
            <input
              placeholder="Full name"
              value={form.name}
              onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
              className="bg-gray-800 border border-gray-700 rounded-xl px-3 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-orange-600"
            />
            <input
              placeholder="Phone (e.g. 08012345678)"
              value={form.phone}
              onChange={e => setForm(f => ({ ...f, phone: e.target.value }))}
              className="bg-gray-800 border border-gray-700 rounded-xl px-3 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-orange-600"
            />
            <input
              placeholder="Zone (e.g. Awka)"
              value={form.zone}
              onChange={e => setForm(f => ({ ...f, zone: e.target.value }))}
              className="bg-gray-800 border border-gray-700 rounded-xl px-3 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-orange-600"
            />
            <input
              placeholder="4-digit PIN"
              inputMode="numeric"
              maxLength={4}
              value={form.pin}
              onChange={e => setForm(f => ({ ...f, pin: e.target.value.replace(/\D/g,'').slice(0,4) }))}
              className="bg-gray-800 border border-gray-700 rounded-xl px-3 py-2.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-orange-600 tracking-widest"
            />
          </div>
          {error && <p className="text-red-400 text-xs">{error}</p>}
          <button onClick={createRider} disabled={saving}
            className="bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white font-black text-sm px-5 py-2.5 rounded-xl transition-colors">
            {saving ? 'Creating…' : 'Add rider'}
          </button>
        </div>

        {/* Rider list */}
        {loading ? (
          <div className="flex justify-center py-10">
            <div className="w-6 h-6 border-2 border-orange-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : riders.length === 0 ? (
          <p className="text-gray-600 text-sm text-center py-8">No riders yet. Add your first rider above.</p>
        ) : (
          <div className="space-y-3">
            {riders.map(rider => (
              <div key={rider.id} className="bg-gray-900 border border-gray-800 rounded-2xl px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 mb-0.5">
                    <p className="font-black text-sm text-white">{rider.name}</p>
                    {!rider.is_active && <span className="text-[10px] font-black text-red-400 bg-red-900/30 px-2 py-0.5 rounded-md">Inactive</span>}
                  </div>
                  <p className="text-gray-500 text-xs">{rider.phone}{rider.zone ? ` · ${rider.zone}` : ''}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button onClick={() => resetPin(rider.id)}
                    className="text-xs font-black text-gray-500 hover:text-white border border-gray-700 px-2.5 py-1.5 rounded-lg transition-colors">
                    Reset PIN
                  </button>
                  <button onClick={() => toggleRider(rider.id, !rider.is_active)}
                    className={`text-xs font-black px-3 py-1.5 rounded-lg transition-colors ${
                      rider.is_active
                        ? 'bg-green-900/40 text-green-400 hover:bg-red-900/40 hover:text-red-400'
                        : 'bg-gray-800 text-gray-500 hover:bg-green-900/40 hover:text-green-400'
                    }`}>
                    {rider.is_active ? 'Active' : 'Inactive'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

