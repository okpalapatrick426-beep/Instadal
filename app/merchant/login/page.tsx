"use client";
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function MerchantLogin() {
  const router = useRouter();
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [error, setError]       = useState('');
  const [loading, setLoading]   = useState(false);
  const [showPw, setShowPw]     = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    const res  = await fetch('/api/merchant/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();
    if (data.success) {
      router.push('/merchant/dashboard');
    } else {
      setError(data.error || 'Invalid email or password.');
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-950 flex flex-col">
      {/* Top gradient accent */}
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-orange-600 via-orange-400 to-orange-600" />

      <div className="flex-1 flex flex-col items-center justify-center px-5 py-12">
        {/* Logo + branding */}
        <div className="flex flex-col items-center mb-10">
          <div className="relative mb-4">
            <div className="absolute inset-0 bg-orange-500/20 blur-2xl rounded-full scale-150" />
            <img src="/logo.jpeg" alt="Instadal" className="relative h-16 w-16 object-cover rounded-2xl shadow-xl shadow-orange-900/40" />
          </div>
          <h1 className="text-2xl font-black text-white tracking-tight">Instadal</h1>
          <p className="text-xs font-black tracking-[0.25em] text-orange-500 uppercase mt-1">Vendor Portal</p>
        </div>

        {/* Card */}
        <div className="w-full max-w-sm">
          <div className="bg-gray-900 border border-gray-800 rounded-3xl p-7 shadow-2xl shadow-black/60">
            <div className="mb-6">
              <h2 className="text-lg font-black text-white">Sign in to your store</h2>
              <p className="text-gray-500 text-xs mt-1">Manage orders, products and earnings</p>
            </div>

            <form onSubmit={handleLogin} className="space-y-4">
              {/* Email */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-gray-500 uppercase tracking-widest">Email</label>
                <input
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  className="w-full bg-gray-800 border border-gray-700 rounded-2xl px-4 py-3.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500/30 transition-all"
                  required
                  autoComplete="email"
                />
              </div>

              {/* Password */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-gray-500 uppercase tracking-widest">Password</label>
                <div className="relative">
                  <input
                    type={showPw ? 'text' : 'password'}
                    placeholder="••••••••"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    className="w-full bg-gray-800 border border-gray-700 rounded-2xl px-4 py-3.5 pr-12 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500/30 transition-all"
                    required
                    autoComplete="current-password"
                  />
                  <button type="button" onClick={() => setShowPw(p => !p)}
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300 transition-colors">
                    {showPw
                      ? <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                      : <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                    }
                  </button>
                </div>
              </div>

              {error && (
                <div className="flex items-center gap-2 bg-red-900/20 border border-red-800/40 rounded-xl px-3 py-2.5">
                  <svg width="14" height="14" fill="none" stroke="#f87171" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
                  <p className="text-red-400 text-xs font-bold">{error}</p>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-orange-600 hover:bg-orange-500 active:bg-orange-700 text-white font-black text-sm py-4 rounded-2xl transition-all disabled:opacity-50 flex items-center justify-center gap-2 shadow-lg shadow-orange-900/30"
              >
                {loading ? (
                  <><svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/></svg> Signing in...</>
                ) : 'Enter Portal →'}
              </button>
            </form>
          </div>

          {/* Features teaser */}
          <div className="mt-6 grid grid-cols-3 gap-3 text-center">
            {[
              { icon: '📦', label: 'Live Orders' },
              { icon: '📊', label: 'Analytics' },
              { icon: '💳', label: 'Payouts' },
            ].map(f => (
              <div key={f.label} className="bg-gray-900/60 border border-gray-800 rounded-2xl py-3">
                <p className="text-lg mb-0.5">{f.icon}</p>
                <p className="text-[10px] font-black text-gray-500">{f.label}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      <p className="text-center text-gray-700 text-xs pb-6">Instadal Vendor Portal · Private Access</p>
    </div>
  );
}
