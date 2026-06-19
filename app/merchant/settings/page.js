"use client";
import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';

const CLOUDINARY_CLOUD  = 'dmv53apf6';
const CLOUDINARY_PRESET = 'instadal_products'; // Fix 9: use a restricted preset, not ml_default

const CATEGORIES = ['Restaurants', 'Fast Food', 'Groceries', 'Beverages', 'Bakery', 'Pharmacy', 'Supermarket', 'General'];

const icons = {
  back:  <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>,
  check: <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5"/></svg>,
  lock:  <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>,
  store: <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>,
  bank:  <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><rect x="3" y="10" width="18" height="11" rx="1"/><path d="M3 10l9-7 9 7"/><path d="M12 10v11M8 10v11M16 10v11"/></svg>,
};

export default function MerchantSettings() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const fileInputRef = useRef(null);

  const [logoUrl, setLogoUrl]           = useState('');
  const [logoUploading, setLogoUploading] = useState(false);
  const [logoMsg, setLogoMsg]           = useState(null);
  const [payoutPct, setPayoutPct]       = useState(null); // Fix M: show read-only

  const [profile, setProfile] = useState({
    name: '', phone: '', category: 'Restaurants',
    // Fix 8: city is intentionally NOT here — it's shown read-only only
    prep_time_minutes: 30, description: '',
    bank_name: '', account_number: '', account_name: '',
    opens_at: '08:00', closes_at: '21:00', manual_override: null,
    last_order_minutes_before_close: 15,
  });
  const [cityReadOnly, setCityReadOnly] = useState(''); // Fix 8: display only
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg]     = useState(null);

  const [pwForm, setPwForm]   = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [savingPw, setSavingPw] = useState(false);
  const [pwMsg, setPwMsg]     = useState(null);

  useEffect(() => {
    fetch('/api/merchant/settings')
      .then(r => { if (r.status === 401) { router.push('/merchant/login'); return null; } return r.json(); })
      .then(d => {
        if (!d) return;
        const v = d.vendor;
        setProfile({
          name:              v.name              || '',
          phone:             v.phone             || '',
          category:          v.category          || 'Restaurants',
          // Fix 8: city NOT in profile state — never sent in PUT
          prep_time_minutes: v.prep_time_minutes || 30,
          description:       v.description       || '',
          bank_name:         v.bank_name         || '',
          account_number:    v.account_number    || '',
          account_name:      v.account_name      || '',
          opens_at:          v.opens_at          || '08:00',
          closes_at:         v.closes_at         || '21:00',
          manual_override:   v.manual_override   || null,
          last_order_minutes_before_close: (v.last_order_minutes_before_close !== null && v.last_order_minutes_before_close !== undefined) ? v.last_order_minutes_before_close : 15,
        });
        setCityReadOnly(v.city || '');
        setLogoUrl(v.logo_url || '');
        setPayoutPct(v.payout_percentage || null); // Fix M
        setLoading(false);
      });
  }, []);

  const handleLogoUpload = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    setLogoUploading(true);
    setLogoMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('upload_preset', CLOUDINARY_PRESET);
      fd.append('folder', 'instadal-logos');
      const res  = await fetch('https://api.cloudinary.com/v1_1/' + CLOUDINARY_CLOUD + '/image/upload', { method: 'POST', body: fd });
      const data = await res.json();
      if (data.secure_url) {
        setLogoUrl(data.secure_url);
        await fetch('/api/merchant/settings', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...profile, logo_url: data.secure_url }),
        });
        setLogoMsg({ type: 'success', text: 'Logo updated!' });
      } else {
        setLogoMsg({ type: 'error', text: 'Upload failed. Try again.' });
      }
    } catch { setLogoMsg({ type: 'error', text: 'Upload failed.' }); }
    setLogoUploading(false);
    e.target.value = '';
  };

  const saveProfile = async () => {
    setProfileMsg(null);
    setSavingProfile(true);
    // Fix 8: profile object does NOT contain city — no 403
    const res  = await fetch('/api/merchant/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(profile),
    });
    const data = await res.json();
    setSavingProfile(false);
    if (res.ok) setProfileMsg({ type: 'success', text: 'Profile saved.' });
    else setProfileMsg({ type: 'error', text: data.error || 'Failed to save.' });
    setTimeout(() => setProfileMsg(null), 3000);
  };

  const changePassword = async () => {
    setPwMsg(null);
    if (pwForm.newPassword !== pwForm.confirmPassword) { setPwMsg({ type: 'error', text: 'Passwords do not match' }); return; }
    if (pwForm.newPassword.length < 8) { setPwMsg({ type: 'error', text: 'Password must be at least 8 characters' }); return; }
    if (!/\d/.test(pwForm.newPassword)) { setPwMsg({ type: 'error', text: 'Password must contain at least one number' }); return; }
    setSavingPw(true);
    const res  = await fetch('/api/merchant/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword: pwForm.currentPassword, newPassword: pwForm.newPassword }),
    });
    const data = await res.json();
    setSavingPw(false);
    if (res.ok) { setPwMsg({ type: 'success', text: 'Password changed.' }); setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' }); }
    else setPwMsg({ type: 'error', text: data.error || 'Failed.' });
    setTimeout(() => setPwMsg(null), 3000);
  };

  const inputClass = "w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-orange-500 transition-colors";
  const labelClass = "block text-xs font-black text-gray-400 mb-1.5 uppercase tracking-widest";
  const msgClass   = (t) => 'rounded-xl px-4 py-2.5 text-xs font-bold ' + (t === 'success' ? 'bg-green-900/30 text-green-400' : 'bg-red-900/30 text-red-400');

  if (loading) return <div className="min-h-screen bg-gray-950 flex items-center justify-center"><div className="w-8 h-8 border-2 border-orange-600 border-t-transparent rounded-full animate-spin"/></div>;

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <header className="border-b border-gray-800 px-6 py-4 flex items-center gap-3 sticky top-0 bg-gray-950 z-10">
        <button onClick={() => router.push('/merchant/dashboard')} className="text-gray-400 hover:text-white">{icons.back}</button>
        <img src="/logo.jpeg" alt="Instadal" className="h-7 w-auto object-contain" />
        <span className="text-xs font-black tracking-widest text-gray-500 uppercase">Settings</span>
      </header>

      <main className="max-w-lg mx-auto px-4 py-6 space-y-6">

        {/* Logo */}
        <section className="bg-gray-900 border border-gray-800 rounded-2xl p-5 space-y-4">
          <h2 className="font-black text-xs uppercase tracking-widest text-gray-400">Store Logo</h2>
          <div className="flex items-center gap-4">
            <div className="w-20 h-20 rounded-2xl bg-gray-800 overflow-hidden shrink-0 flex items-center justify-center text-gray-600">
              {logoUrl ? <img src={logoUrl} alt="Logo" className="w-full h-full object-cover" /> : <svg width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>}
            </div>
            <div className="flex-1 space-y-2">
              <input type="file" ref={fileInputRef} accept="image/*" className="hidden" onChange={handleLogoUpload} />
              <button onClick={() => fileInputRef.current && fileInputRef.current.click()} disabled={logoUploading}
                className="w-full bg-gray-800 hover:bg-gray-700 text-white text-xs font-black py-2.5 rounded-xl transition-colors disabled:opacity-50">
                {logoUploading ? 'Uploading...' : 'Upload Logo'}
              </button>
              {logoMsg && <p className={msgClass(logoMsg.type)}>{logoMsg.text}</p>}
            </div>
          </div>
        </section>

        {/* Store Profile */}
        <section className="bg-gray-900 border border-gray-800 rounded-2xl p-5 space-y-4">
          <h2 className="font-black text-xs uppercase tracking-widest text-gray-400 flex items-center gap-2">{icons.store} Store Profile</h2>
          {profileMsg && <p className={msgClass(profileMsg.type)}>{profileMsg.text}</p>}

          <div><label className={labelClass}>Store Name</label><input type="text" value={profile.name} onChange={e => setProfile({...profile, name: e.target.value})} className={inputClass} /></div>
          <div><label className={labelClass}>Phone</label><input type="tel" value={profile.phone} onChange={e => setProfile({...profile, phone: e.target.value})} className={inputClass} /></div>
          <div><label className={labelClass}>Category</label>
            <select value={profile.category} onChange={e => setProfile({...profile, category: e.target.value})} className={inputClass + ' cursor-pointer'}>
              {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>

          {/* Fix 8: City shown read-only — cannot be changed by vendor */}
          <div>
            <label className={labelClass}>City <span className="normal-case text-gray-600 font-normal">(set by admin)</span></label>
            <div className="w-full bg-gray-800/50 border border-gray-700 rounded-xl px-4 py-3 text-sm text-gray-400 flex items-center gap-2">
              {icons.lock} <span>{cityReadOnly || 'Not set'}</span>
            </div>
            <p className="text-[10px] text-gray-600 mt-1">To change your city, contact Instadal support.</p>
          </div>

          <div><label className={labelClass}>Prep Time (minutes)</label>
            <input type="number" min="5" max="120" value={profile.prep_time_minutes} onChange={e => setProfile({...profile, prep_time_minutes: Number(e.target.value)})} className={inputClass} />
          </div>
          <div><label className={labelClass}>Store Description</label>
            <textarea rows={3} value={profile.description} onChange={e => setProfile({...profile, description: e.target.value})} className={inputClass + ' resize-none'} placeholder="Tell customers about your store..." />
          </div>

          {/* ── OPERATING HOURS ───────────────────────────────────────────────────
              Your store auto-shows as OPEN/CLOSED on the homepage and to Dal
              based on these hours. Use the override below only for one-off
              situations (closing early today, staying open late tonight) —
              it's not meant to replace setting your normal hours correctly.
          ──────────────────────────────────────────────────────────────────────── */}
          <div className="bg-gray-800/50 border border-gray-700 rounded-xl p-4 space-y-3">
            <div>
              <p className="text-xs font-black text-gray-300 uppercase tracking-widest">Operating Hours</p>
              <p className="text-[10px] text-gray-500 mt-0.5">
                Your store automatically shows as closed outside these hours — customers and Dal won&apos;t see it.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>Opens At</label>
                <input
                  type="time"
                  value={profile.opens_at}
                  onChange={e => setProfile({ ...profile, opens_at: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Closes At</label>
                <input
                  type="time"
                  value={profile.closes_at}
                  onChange={e => setProfile({ ...profile, closes_at: e.target.value })}
                  className={inputClass}
                />
              </div>
            </div>

            <div>
              <label className={labelClass}>Stop Accepting Orders (minutes before closing)</label>
              <input
                type="number"
                min="0"
                max="120"
                step="5"
                value={profile.last_order_minutes_before_close}
                onChange={e => setProfile({ ...profile, last_order_minutes_before_close: Math.max(0, parseInt(e.target.value, 10) || 0) })}
                className={inputClass}
              />
              <p className="text-[10px] text-gray-500 mt-1">
                Example: if you close at 9:00 PM and set this to 15, customers can&apos;t place new orders after 8:45 PM — even though your store still shows as open until 9:00. This gives your kitchen and rider enough time to actually finish the order before closing.
              </p>
            </div>

            <div>
              <label className={labelClass}>Manual Override</label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setProfile({ ...profile, manual_override: null })}
                  className={
                    'text-xs font-black py-2.5 rounded-lg transition-colors ' +
                    (profile.manual_override === null
                      ? 'bg-orange-600 text-white'
                      : 'bg-gray-800 text-gray-400 border border-gray-700 hover:border-gray-600')
                  }
                >
                  Follow Hours
                </button>
                <button
                  type="button"
                  onClick={() => setProfile({ ...profile, manual_override: 'open' })}
                  className={
                    'text-xs font-black py-2.5 rounded-lg transition-colors ' +
                    (profile.manual_override === 'open'
                      ? 'bg-green-600 text-white'
                      : 'bg-gray-800 text-gray-400 border border-gray-700 hover:border-gray-600')
                  }
                >
                  Force Open
                </button>
                <button
                  type="button"
                  onClick={() => setProfile({ ...profile, manual_override: 'closed' })}
                  className={
                    'text-xs font-black py-2.5 rounded-lg transition-colors ' +
                    (profile.manual_override === 'closed'
                      ? 'bg-red-600 text-white'
                      : 'bg-gray-800 text-gray-400 border border-gray-700 hover:border-gray-600')
                  }
                >
                  Force Closed
                </button>
              </div>
              {profile.manual_override === 'open' && (
                <p className="text-[10px] text-green-400 mt-2">
                  Your store will show as OPEN right now regardless of the hours above. Remember to switch back to &quot;Follow Hours&quot; later.
                </p>
              )}
              {profile.manual_override === 'closed' && (
                <p className="text-[10px] text-red-400 mt-2">
                  Your store is hidden from customers right now, even during your normal hours. Switch back to &quot;Follow Hours&quot; when you reopen.
                </p>
              )}
            </div>
          </div>

          {/* Fix M: show payout percentage read-only */}
          {payoutPct !== null && (
            <div className="bg-gray-800/50 border border-gray-700 rounded-xl px-4 py-3 flex items-center justify-between">
              <div>
                <p className="text-xs font-black text-gray-400 uppercase tracking-widest">Your Payout Rate</p>
                <p className="text-[10px] text-gray-500 mt-0.5">Percentage of each order you receive</p>
              </div>
              <span className="text-xl font-black text-orange-400">{payoutPct}%</span>
            </div>
          )}

          <button onClick={saveProfile} disabled={savingProfile}
            className="w-full bg-orange-600 hover:bg-orange-500 text-white font-black text-sm py-3 rounded-xl disabled:opacity-50 flex items-center justify-center gap-2 transition-colors">
            {savingProfile ? 'Saving...' : <>{icons.check} Save Profile</>}
          </button>
        </section>

        {/* Bank Details */}
        <section className="bg-gray-900 border border-gray-800 rounded-2xl p-5 space-y-4">
          <h2 className="font-black text-xs uppercase tracking-widest text-gray-400 flex items-center gap-2">{icons.bank} Bank Details</h2>
          <div><label className={labelClass}>Bank Name</label><input type="text" value={profile.bank_name} onChange={e => setProfile({...profile, bank_name: e.target.value})} className={inputClass} placeholder="e.g. GTBank" /></div>
          <div><label className={labelClass}>Account Number</label><input type="text" value={profile.account_number} onChange={e => setProfile({...profile, account_number: e.target.value})} className={inputClass} placeholder="10-digit account number" /></div>
          <div><label className={labelClass}>Account Name</label><input type="text" value={profile.account_name} onChange={e => setProfile({...profile, account_name: e.target.value})} className={inputClass} /></div>
          <button onClick={saveProfile} disabled={savingProfile}
            className="w-full bg-orange-600 hover:bg-orange-500 text-white font-black text-sm py-3 rounded-xl disabled:opacity-50 flex items-center justify-center gap-2 transition-colors">
            {savingProfile ? 'Saving...' : <>{icons.check} Save Bank Details</>}
          </button>
        </section>

        {/* Change Password */}
        <section className="bg-gray-900 border border-gray-800 rounded-2xl p-5 space-y-4">
          <h2 className="font-black text-xs uppercase tracking-widest text-gray-400 flex items-center gap-2">{icons.lock} Change Password</h2>
          {pwMsg && <p className={msgClass(pwMsg.type)}>{pwMsg.text}</p>}
          <div><label className={labelClass}>Current Password</label><input type="password" value={pwForm.currentPassword} onChange={e => setPwForm({...pwForm, currentPassword: e.target.value})} className={inputClass} /></div>
          <div>
            <label className={labelClass}>New Password</label>
            <input type="password" value={pwForm.newPassword} onChange={e => setPwForm({...pwForm, newPassword: e.target.value})} className={inputClass} />
            <p className="text-[10px] text-gray-600 mt-1">Min 8 characters, must include at least one number</p>
          </div>
          <div><label className={labelClass}>Confirm New Password</label><input type="password" value={pwForm.confirmPassword} onChange={e => setPwForm({...pwForm, confirmPassword: e.target.value})} className={inputClass} /></div>
          <button onClick={changePassword} disabled={savingPw}
            className="w-full bg-gray-700 hover:bg-gray-600 text-white font-black text-sm py-3 rounded-xl disabled:opacity-50 flex items-center justify-center gap-2 transition-colors">
            {savingPw ? 'Changing...' : <>{icons.lock} Change Password</>}
          </button>
        </section>

        <div className="pb-8" />
      </main>
    </div>
  );
}
