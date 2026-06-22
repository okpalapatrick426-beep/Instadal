"use client";
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function RiderLogin() {
  const router = useRouter();
  const [phone, setPhone] = useState('');
  const [pin,   setPin]   = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    if (!phone.trim() || pin.length !== 4) {
      setError('Enter your phone number and 4-digit PIN.');
      return;
    }
    setLoading(true); setError('');
    const r = await fetch('/api/rider/login', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ phone, pin }),
    });
    const d = await r.json();
    setLoading(false);
    if (d.success) router.push('/rider/orders');
    else setError(d.error || 'Invalid credentials');
  };

  return (
    <div className="min-h-screen bg-gray-950 text-white flex flex-col items-center justify-center px-6">
      <div className="w-full max-w-sm space-y-8">
        <div className="text-center space-y-2">
          <img src="/logo.jpeg" alt="Instadal" className="h-10 w-auto object-contain mx-auto" />
          <h1 className="text-2xl font-black">Rider Portal</h1>
          <p className="text-gray-500 text-sm">Enter your phone number and PIN</p>
        </div>

        <div className="space-y-3">
          <div>
            <label className="text-xs font-black text-gray-500 uppercase tracking-wide block mb-1.5">Phone number</label>
            <input
              type="tel"
              value={phone}
              onChange={e => setPhone(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleLogin()}
              placeholder="08012345678"
              className="w-full bg-gray-900 border border-gray-800 rounded-xl px-4 py-3.5 text-white placeholder-gray-600 text-sm focus:outline-none focus:border-orange-600 transition-colors"
            />
          </div>

          <div>
            <label className="text-xs font-black text-gray-500 uppercase tracking-wide block mb-1.5">4-digit PIN</label>
            <input
              type="password"
              inputMode="numeric"
              maxLength={4}
              value={pin}
              onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
              onKeyDown={e => e.key === 'Enter' && handleLogin()}
              placeholder="••••"
              className="w-full bg-gray-900 border border-gray-800 rounded-xl px-4 py-3.5 text-white placeholder-gray-600 text-sm focus:outline-none focus:border-orange-600 transition-colors tracking-[0.5em] text-center text-lg"
            />
          </div>

          {error && (
            <p className="text-red-400 text-xs font-bold text-center">{error}</p>
          )}

          <button
            onClick={handleLogin}
            disabled={loading || !phone.trim() || pin.length !== 4}
            className="w-full bg-orange-600 hover:bg-orange-500 disabled:opacity-40 text-white font-black text-sm py-4 rounded-xl transition-colors"
          >
            {loading ? 'Signing in…' : 'Sign in'}
          </button>
        </div>

        <p className="text-center text-gray-700 text-xs">
          Contact your zone admin if you forgot your PIN.
        </p>
      </div>
    </div>
  );
}
