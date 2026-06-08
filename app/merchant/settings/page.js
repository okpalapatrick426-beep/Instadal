"use client";
import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';

const CLOUDINARY_CLOUD = 'dmv53apf6';
const CLOUDINARY_PRESET = 'ml_default';

const icons = {
  back: <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>,
  check: <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5"/></svg>,
  lock: <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>,
  store: <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>,
  bank: <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><rect x="3" y="10" width="18" height="11" rx="1"/><path d="M3 10l9-7 9 7"/><path d="M12 10v11"/><path d="M8 10v11M16 10v11"/></svg>,
};

const CATEGORIES = ['Restaurants', 'Fast Food', 'Groceries', 'Beverages', 'Bakery', 'Pharmacy', 'Supermarket', 'General'];
const CITIES = ['Port Harcourt', 'Awka', 'Lagos', 'Abuja', 'Enugu', 'Onitsha', 'Nnewi'];

export default function MerchantSettings() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);

  const fileInputRef = useRef(null);
  const [logoUrl, setLogoUrl] = useState('');
  const [logoUploading, setLogoUploading] = useState(false);
  const [logoMsg, setLogoMsg] = useState(null);

  // Store profile state
  const [profile, setProfile] = useState({
    name: '', phone: '', category: 'Restaurants', city: 'Port Harcourt', prep_time_minutes: 30,
    description: '',
    bank_name: '', account_number: '', account_name: '',
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState(null); // { type: 'success'|'error', text }

  // Password state
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [savingPw, setSavingPw] = useState(false);
  const [pwMsg, setPwMsg] = useState(null);

  useEffect(() => {
    fetch('/api/merchant/settings')
      .then(r => {
        if (r.status === 401) { router.push('/merchant/login'); return null; }
        return r.json();
      })
      .then(d => {
        if (!d) return;
        const v = d.vendor;
        setProfile({
          name: v.name || '',
          phone: v.phone || '',
          category: v.category || 'Restaurants',
          city: v.city || 'Port Harcourt',
          prep_time_minutes: v.prep_time_minutes || 30,
          description: v.description || '',
          bank_name: v.bank_name || '',
          account_number: v.account_number || '',
          account_name: v.account_name || '',
        });
        setLogoUrl(v.logo_url || '');
        setLoading(false);
      });
  }, []);

  const handleLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoUploading(true);
    setLogoMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('upload_preset', CLOUDINARY_PRESET);
      fd.append('folder', 'instadal-logos');
      const res = await fetch('https://api.cloudinary.com/v1_1/' + CLOUDINARY_CLOUD + '/image/upload', { method: 'POST', body: fd });
      const data = await res.json();
      if (data.secure_url) {
        setLogoUrl(data.secure_url);
        // Save to vendor immediately
        await fetch('/api/merchant/settings', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...profile, logo_url: data.secure_url }),
        });
        setLogoMsg({ type: 'success', text: 'Logo updated!' });
      } else {
        setLogoMsg({ type: 'error', text: 'Upload failed. Try again.' });
      }
    } catch {
      setLogoMsg({ type: 'error', text: 'Upload failed. Check your internet.' });
    }
    setLogoUploading(false);
    e.target.value = '';
  };

  const saveProfile = async () => {
    setProfileMsg(null);
    setSavingProfile(true);

    const res = await fetch('/api/merchant/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(profile),
    });

    const data = await res.json();
    setSavingProfile(false);

    if (res.ok) {
      setProfileMsg({ type: 'success', text: 'Profile saved successfully.' });
    } else {
      setProfileMsg({ type: 'error', text: data.error || 'Failed to save profile.' });
    }
  };

  const changePassword = async () => {
    setPwMsg(null);

    if (pwForm.newPassword !== pwForm.confirmPassword) {
      setPwMsg({ type: 'error', text: 'New passwords do not match.' });
      return;
    }
    if (pwForm.newPassword.length < 6) {
      setPwMsg({ type: 'error', text: 'Password must be at least 6 characters.' });
      return;
    }

    setSavingPw(true);

    const res = await fetch('/api/merchant/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword: pwForm.currentPassword, newPassword: pwForm.newPassword }),
    });

    const data = await res.json();
    setSavingPw(false);

    if (res.ok) {
      setPwMsg({ type: 'success', text: 'Password changed successfully.' });
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } else {
      setPwMsg({ type: 'error', text: data.error || 'Failed to change password.' });
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-950 flex items-center justify-center">
        <p className="text-gray-600 text-sm">Loading...</p>
      </div>
    );
  }

  const inputClass = "w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-orange-500 transition-colors";

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <header className="border-b border-gray-800 px-6 py-4 flex items-center gap-3 sticky top-0 bg-gray-950 z-10">
        <button onClick={() => router.push('/merchant/dashboard')} className="text-gray-400 hover:text-white transition-colors">{icons.back}</button>
        <img src="/logo.jpeg" alt="Instadal" className="h-7 w-auto object-contain" />
        <span className="text-xs font-black tracking-widest text-gray-500 uppercase">Settings</span>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-6 space-y-6">
        <div>
          <h1 className="text-xl font-black">Store Settings</h1>
          <p className="text-gray-500 text-xs mt-0.5">Update your store info and bank details</p>
        </div>

        {/* Store Profile */}
        <section className="bg-gray-900 border border-gray-800 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-800 flex items-center gap-2">
            <span className="text-orange-500">{icons.store}</span>
            <h2 className="font-black text-sm uppercase tracking-widest text-gray-400">Store Profile</h2>
          </div>
          <div className="p-5 space-y-4">
            {/* Logo upload */}
            <div>
              <label className="block text-xs font-black text-gray-500 mb-2 uppercase tracking-widest">Store Logo / Cover Photo</label>
              <div className="flex items-center gap-4">
                <div className="w-20 h-20 rounded-2xl bg-gray-800 border border-gray-700 overflow-hidden shrink-0 flex items-center justify-center">
                  {logoUrl
                    ? <img src={logoUrl} alt="Logo" className="w-full h-full object-cover" />
                    : <svg width="28" height="28" fill="none" stroke="#4b5563" strokeWidth="1.5" viewBox="0 0 24 24"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>}
                </div>
                <div className="flex-1">
                  <input ref={fileInputRef} type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    disabled={logoUploading}
                    className="w-full bg-gray-700 hover:bg-gray-600 disabled:opacity-50 text-white font-black text-xs py-2.5 rounded-xl flex items-center justify-center gap-2 transition-colors"
                  >
                    {logoUploading ? (
                      <><svg className="animate-spin" width="14" height="14" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/></svg> Uploading...</>
                    ) : (
                      <>{icons.store} Upload Logo</>
                    )}
                  </button>
                  {logoMsg && <p className={'text-[10px] font-bold mt-1 ' + (logoMsg.type === 'success' ? 'text-green-400' : 'text-red-400')}>{logoMsg.text}</p>}
                  {!logoMsg && <p className="text-[10px] text-gray-600 mt-1">Shows as your store banner on the customer app</p>}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-black text-gray-500 mb-1.5 uppercase tracking-widest">Store Name</label>
              <input
                type="text"
                value={profile.name}
                onChange={e => setProfile({ ...profile, name: e.target.value })}
                className={inputClass}
              />
            </div>

            <div>
              <label className="block text-xs font-black text-gray-500 mb-1.5 uppercase tracking-widest">Phone Number</label>
              <input
                type="tel"
                value={profile.phone}
                onChange={e => setProfile({ ...profile, phone: e.target.value })}
                className={inputClass}
                placeholder="+234..."
              />
            </div>

            <div>
              <label className="block text-xs font-black text-gray-500 mb-1.5 uppercase tracking-widest">Store Description</label>
              <textarea
                value={profile.description}
                onChange={e => setProfile({ ...profile, description: e.target.value })}
                className={inputClass + ' resize-none'}
                rows={3}
                maxLength={300}
                placeholder="Brief description of your store, specialties, or what makes you unique..."
              />
              <p className="text-[10px] text-gray-600 mt-1">{(profile.description || '').length}/300 chars · Shown on your store page</p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-black text-gray-500 mb-1.5 uppercase tracking-widest">Category</label>
                <select
                  value={profile.category}
                  onChange={e => setProfile({ ...profile, category: e.target.value })}
                  className={inputClass}
                >
                  {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-black text-gray-500 mb-1.5 uppercase tracking-widest">City</label>
                <select
                  value={profile.city}
                  onChange={e => setProfile({ ...profile, city: e.target.value })}
                  className={inputClass}
                >
                  {CITIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-black text-gray-500 mb-1.5 uppercase tracking-widest">Prep Time (minutes)</label>
              <input
                type="number"
                value={profile.prep_time_minutes}
                onChange={e => setProfile({ ...profile, prep_time_minutes: e.target.value })}
                className={inputClass}
                min="5"
                max="120"
              />
            </div>

            <div className="border-t border-gray-800 pt-4">
              <p className="text-xs font-black text-gray-500 uppercase tracking-widest mb-3">Bank Details</p>

              <div className="space-y-3">
                <input
                  type="text"
                  placeholder="Bank name (e.g. GTBank)"
                  value={profile.bank_name}
                  onChange={e => setProfile({ ...profile, bank_name: e.target.value })}
                  className={inputClass}
                />
                <input
                  type="text"
                  placeholder="Account number"
                  value={profile.account_number}
                  onChange={e => setProfile({ ...profile, account_number: e.target.value })}
                  className={inputClass}
                />
                <input
                  type="text"
                  placeholder="Account name"
                  value={profile.account_name}
                  onChange={e => setProfile({ ...profile, account_name: e.target.value })}
                  className={inputClass}
                />
              </div>
            </div>

            {profileMsg && (
              <p className={'text-xs font-bold ' + (profileMsg.type === 'success' ? 'text-green-400' : 'text-red-400')}>
                {profileMsg.text}
              </p>
            )}

            <button
              onClick={saveProfile}
              disabled={savingProfile}
              className="w-full bg-orange-600 hover:bg-orange-500 text-white font-black text-sm py-3 rounded-xl flex items-center justify-center gap-2 disabled:opacity-50 transition-colors"
            >
              {savingProfile ? 'Saving...' : (<>{icons.check} Save Profile</>)}
            </button>
          </div>
        </section>

        {/* Change Password */}
        <section className="bg-gray-900 border border-gray-800 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-800 flex items-center gap-2">
            <span className="text-orange-500">{icons.lock}</span>
            <h2 className="font-black text-sm uppercase tracking-widest text-gray-400">Change Password</h2>
          </div>
          <div className="p-5 space-y-4">
            <input
              type="password"
              placeholder="Current password"
              value={pwForm.currentPassword}
              onChange={e => setPwForm({ ...pwForm, currentPassword: e.target.value })}
              className={inputClass}
            />
            <input
              type="password"
              placeholder="New password (min 6 characters)"
              value={pwForm.newPassword}
              onChange={e => setPwForm({ ...pwForm, newPassword: e.target.value })}
              className={inputClass}
            />
            <input
              type="password"
              placeholder="Confirm new password"
              value={pwForm.confirmPassword}
              onChange={e => setPwForm({ ...pwForm, confirmPassword: e.target.value })}
              className={inputClass}
            />

            {pwMsg && (
              <p className={'text-xs font-bold ' + (pwMsg.type === 'success' ? 'text-green-400' : 'text-red-400')}>
                {pwMsg.text}
              </p>
            )}

            <button
              onClick={changePassword}
              disabled={savingPw || !pwForm.currentPassword || !pwForm.newPassword || !pwForm.confirmPassword}
              className="w-full bg-gray-700 hover:bg-gray-600 text-white font-black text-sm py-3 rounded-xl flex items-center justify-center gap-2 disabled:opacity-50 transition-colors"
            >
              {savingPw ? 'Changing...' : (<>{icons.lock} Change Password</>)}
            </button>
          </div>
        </section>

        <div className="pb-8" />
      </main>
    </div>
  );
}