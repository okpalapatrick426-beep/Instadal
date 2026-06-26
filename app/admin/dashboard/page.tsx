"use client";
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';

const icons = {
  orders:    <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>,
  products:  <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>,
  vendors:   <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>,
  banners:   <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></svg>,
  payouts:   <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>,
  riders:    <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>,
  settings:  <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>,
  analytics: <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/><line x1="2" y1="20" x2="22" y2="20"/></svg>,
  logout:    <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>,
};

const navItems = [
  { label: 'Orders',    icon: icons.orders,    path: '/admin/orders',    desc: 'View & push to vendors',       accent: 'text-orange-400', border: 'hover:border-orange-600/60' },
  { label: 'Products',  icon: icons.products,  path: '/admin/products',  desc: 'Approve vendor submissions',   accent: 'text-blue-400',   border: 'hover:border-blue-600/60' },
  { label: 'Vendors',   icon: icons.vendors,   path: '/admin/vendors',   desc: 'Manage all vendor accounts',   accent: 'text-green-400',  border: 'hover:border-green-600/60' },
  { label: 'Banners',   icon: icons.banners,   path: '/admin/banners',   desc: 'Homepage carousel control',    accent: 'text-purple-400', border: 'hover:border-purple-600/60' },
  { label: 'Payouts',   icon: icons.payouts,   path: '/admin/payouts',   desc: 'Process vendor payments',      accent: 'text-yellow-400', border: 'hover:border-yellow-600/60' },
  { label: 'Riders',    icon: icons.riders,    path: '/admin/riders',    desc: 'Manage delivery riders',       accent: 'text-cyan-400',   border: 'hover:border-cyan-600/60' },
  { label: 'Analytics', icon: icons.analytics, path: '/admin/analytics', desc: 'Revenue, customers, merchants', accent: 'text-pink-400',   border: 'hover:border-pink-600/60' },
  { label: 'Settings',  icon: icons.settings,  path: '/admin/settings',  desc: 'Zones, categories, flags',     accent: 'text-gray-400',   border: 'hover:border-gray-600/60' },
];

export default function AdminDashboard() {
  const router  = useRouter();
  const [stats,   setStats]   = useState(null);
  const [loading, setLoading] = useState(true);
  const [adminInfo, setAdminInfo] = useState({ name: 'Admin', role: 'super' });

  useEffect(() => {
    fetch('/api/admin/stats', { credentials: 'include' })
      .then(r => { if (r.status === 401) { router.push('/admin/login'); return null; } return r.json(); })
      .then(d => { if (!d) return; setStats(d); if (d.admin) setAdminInfo(d.admin); setLoading(false); });
  }, [router]);

  const statCards = [
    { label: 'Total Orders',     value: stats?.orders          ?? 0, color: 'text-orange-400', path: '/admin/orders' },
    { label: 'Pending Orders',   value: stats?.pending         ?? 0, color: 'text-yellow-400', path: '/admin/orders' },
    { label: 'Active Vendors',   value: stats?.vendors         ?? 0, color: 'text-green-400',  path: '/admin/vendors' },
    { label: 'Pending Products', value: stats?.pendingProducts ?? 0, color: 'text-blue-400',   path: '/admin/products' },
  ];

  // Zone admins only see analytics + orders (no payouts, products, vendors)
  const visibleNav = adminInfo.role === 'zone'
    ? navItems.filter(n => ['Orders', 'Analytics'].includes(n.label))
    : navItems;

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <header className="border-b border-gray-800 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <img src="/logo.jpeg" alt="Instadal" className="h-8 w-auto object-contain" />
          <span className="text-xs font-black tracking-widest text-gray-500 uppercase">Admin</span>
          {adminInfo.role === 'zone' && (
            <span className="text-xs bg-orange-900/30 text-orange-400 px-2 py-0.5 rounded-full font-bold">
              {adminInfo.zone}
            </span>
          )}
        </div>
        <div className="flex items-center gap-4">
          <span className="text-xs text-gray-600 hidden sm:block">{adminInfo.name}</span>
          <button
            onClick={async () => { await fetch('/api/admin/logout', { method: 'POST' }); router.push('/admin/login'); }}
            className="text-xs font-black text-gray-500 hover:text-red-400 transition-colors flex items-center gap-1.5"
          >
            {icons.logout} Sign out
          </button>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-8 space-y-8">
        <div>
          <h1 className="text-2xl font-black tracking-tight">Operations Dashboard</h1>
          <p className="text-gray-500 text-sm mt-1">
            {adminInfo.role === 'zone' ? `Zone admin — ${adminInfo.zone}` : 'Instadal admin — full control panel'}
          </p>
        </div>

        {/* Stat cards */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {statCards.map(s => (
            <button key={s.label} onClick={() => router.push(s.path)}
              className="bg-gray-900 border border-gray-800 rounded-2xl p-4 text-left hover:border-gray-600 transition-colors">
              <p className="text-gray-500 text-xs font-bold mb-1">{s.label}</p>
              <p className={'text-2xl font-black ' + s.color}>{loading ? '—' : s.value}</p>
            </button>
          ))}
        </div>

        {/* Nav grid */}
        <div className="grid grid-cols-2 gap-3">
          {visibleNav.map(item => (
            <button
              key={item.label}
              onClick={() => router.push(item.path)}
              className={'bg-gray-900 border border-gray-800 rounded-2xl p-5 text-left transition-all group ' + item.border}
            >
              <span className={'mb-3 block transition-colors ' + item.accent}>{item.icon}</span>
              <p className="font-black text-sm text-white">{item.label}</p>
              <p className="text-xs text-gray-500 mt-0.5">{item.desc}</p>
            </button>
          ))}
        </div>
      </main>
    </div>
  );
}

