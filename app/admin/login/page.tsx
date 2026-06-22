"use client";
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function AdminLogin() {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });

    const data = await res.json();

    if (data.success) {
      router.push('/admin/dashboard');
    } else {
      setError('Wrong password. Try again.');
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-950 flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center mb-8">
          <img src="/logo.jpeg" alt="Instadal" className="h-12 w-auto object-contain mb-3" />
          <span className="text-xs font-black tracking-widest text-gray-500 uppercase">Admin Panel</span>
        </div>
        <div className="bg-gray-900 border border-gray-800 rounded-3xl p-8">
          <h1 className="text-white font-black text-lg mb-1">Welcome back</h1>
          <p className="text-gray-500 text-xs mb-6">Enter your admin password to continue</p>
          <form onSubmit={handleLogin} className="space-y-4">
            <input
              type="password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full bg-gray-800 border border-gray-700 rounded-2xl px-4 py-3.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-orange-500 transition-colors"
              required
            />
            {error && <p className="text-red-400 text-xs font-bold">{error}</p>}
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-orange-600 hover:bg-orange-500 text-white font-black text-sm py-3.5 rounded-2xl transition-colors disabled:opacity-50"
            >
              {loading ? 'Checking...' : 'Enter Dashboard'}
            </button>
          </form>
        </div>
        <p className="text-center text-gray-600 text-xs mt-6">Instadal Operations · Private Access</p>
      </div>
    </div>
  );
}