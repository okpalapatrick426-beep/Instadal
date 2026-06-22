"use client";
import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import DagWidget from '../../components/DagWidget';

const icons = {
  orders:   <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="2"/><path d="M9 12h6M9 16h4"/></svg>,
  products: <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>,
  settings: <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>,
  logout:   <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>,
  bell:     <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>,
  arrow:    <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M9 18l6-6-6-6"/></svg>,
};

export default function MerchantDashboard() {
  const router = useRouter();
  const [vendor, setVendor] = useState(null);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState(null);
  const [hasNewAlert, setHasNewAlert] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifications, setNotifications] = useState([]);

  const fetchNotifications = useCallback(() => {
    fetch('/api/merchant/notifications')
      .then(r => r.json())
      .then(d => setNotifications(d.notifications || []))
      .catch(() => {});
  }, []);

  const fetchData = useCallback((isBackground = false) => {
    if (!isBackground) setLoading(true);
    fetch('/api/merchant/me')
      .then(r => {
        if (r.status === 401) { router.push('/merchant/login'); return null; }
        return r.json();
      })
      .then(d => {
        if (!d) return;
        setVendor(d.vendor);
        setStats(prev => {
          const prevNew = prev ? (prev.newOrders || 0) : 0;
          const currNew = d.stats ? (d.stats.newOrders || 0) : 0;
          if (prev !== null && currNew > prevNew) {
            setHasNewAlert(true);
            // Browser notification if tab is in background
            if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
              new Notification('New order on Instadal!', { body: 'You have a new order waiting.', icon: '/logo.jpeg' });
            }
          }
          return d.stats;
        });
        setLastRefresh(new Date());
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [router]);

  useEffect(() => { fetchData(); }, [fetchData]);
  useEffect(() => { fetchNotifications(); }, [fetchNotifications]);

  // Fix 12: was 30 seconds — now 1 second
  useEffect(() => {
    const t = setInterval(() => fetchData(true), 1000);
    return () => clearInterval(t);
  }, [fetchData]);

  useEffect(() => {
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      Notification.requestPermission();
    }
  }, []);

  const newOrders    = stats?.newOrders    || 0;
  const weekOrders   = stats?.weekOrders   || 0;
  const liveProducts = stats?.liveProducts || 0;
  const pendingProds = stats?.pendingProducts || 0;

  const statCards = [
    { label: 'New Orders',     value: newOrders,    color: 'text-orange-400', border: 'hover:border-orange-600/60', path: '/merchant/orders',   hot: newOrders > 0 },
    { label: 'This Week',      value: weekOrders,   color: 'text-blue-400',   border: 'hover:border-blue-600/60',   path: '/merchant/orders' },
    { label: 'Products Live',  value: liveProducts, color: 'text-green-400',  border: 'hover:border-green-600/60',  path: '/merchant/products' },
    { label: 'Pending Review', value: pendingProds, color: 'text-yellow-400', border: 'hover:border-yellow-600/60', path: '/merchant/products' },
  ];

  const navItems = [
    { label: 'My Orders',   icon: icons.orders,   path: '/merchant/orders',   desc: 'View and confirm your order slices', accent: 'group-hover:text-orange-400' },
    { label: 'My Products', icon: icons.products, path: '/merchant/products', desc: 'Manage and submit products',           accent: 'group-hover:text-green-400' },
    { label: 'Settings',    icon: icons.settings, path: '/merchant/settings', desc: 'Store profile and bank details',       accent: 'group-hover:text-purple-400' },
  ];

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-950 flex flex-col items-center justify-center gap-3">
        <div className="w-10 h-10 rounded-full border-2 border-orange-600 border-t-transparent animate-spin" />
        <p className="text-gray-600 text-xs font-bold">Loading your dashboard...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <header className="border-b border-gray-800 px-5 py-4 flex items-center justify-between sticky top-0 bg-gray-950 z-20">
        <div className="flex items-center gap-3">
          <img src="/logo.jpeg" alt="Instadal" className="h-7 w-auto object-contain" />
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse inline-block" />
            <span className="text-xs font-black tracking-widest text-gray-500 uppercase">Live · 1s</span>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => { setHasNewAlert(false); setShowNotifications(p => !p); fetchNotifications(); }}
            className="relative text-gray-400 hover:text-white transition-colors"
          >
            {icons.bell}
            {hasNewAlert && <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-orange-500 rounded-full animate-ping" />}
            {hasNewAlert && <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-orange-500 rounded-full" />}
          </button>
          <button
            onClick={async () => { await fetch('/api/merchant/logout', { method: 'POST' }); router.push('/merchant/login'); }}
            className="flex items-center gap-1.5 text-xs font-bold text-gray-500 hover:text-red-400 transition-colors"
          >
            {icons.logout}
          </button>
        </div>
      </header>

      {/* Notification panel */}
      {showNotifications && (
        <div className="border-b border-gray-800 bg-gray-900">
          <div className="max-w-2xl mx-auto px-4 py-4">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-black text-gray-400 uppercase tracking-widest">Notifications</p>
              <div className="flex items-center gap-3">
                {notifications.some(n => !n.is_read) && (
                  <button
                    onClick={async () => {
                      await fetch('/api/merchant/notifications', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ markAllRead: true }) });
                      fetchNotifications();
                    }}
                    className="text-[10px] font-black text-orange-400 uppercase tracking-widest"
                  >
                    Mark all read
                  </button>
                )}
                {notifications.length > 0 && (
                  <button
                    onClick={async () => {
                      await fetch('/api/merchant/notifications', { method: 'DELETE' });
                      fetchNotifications();
                    }}
                    className="text-[10px] font-black text-red-500 uppercase tracking-widest"
                  >
                    Clear all
                  </button>
                )}
              </div>
            </div>
            {notifications.length === 0 ? (
              <p className="text-gray-600 text-xs text-center py-4">No notifications yet</p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {notifications.map(n => (
                  <div key={n.id} className={'flex items-start gap-3 rounded-xl px-3 py-2.5 ' + (n.is_read ? 'bg-gray-800/40' : 'bg-orange-900/20 border border-orange-800/30')}>
                    <div className={'w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 ' + (n.is_read ? 'bg-gray-600' : 'bg-orange-500')} />
                    <div className="flex-1 min-w-0">
                      <p className={'text-xs font-bold ' + (n.is_read ? 'text-gray-400' : 'text-white')}>{n.title || 'Notification'}</p>
                      <p className="text-[10px] text-gray-500 mt-0.5">{n.message}</p>
                      <p className="text-[9px] text-gray-700 mt-0.5">{new Date(n.created_at).toLocaleString()}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <main className="max-w-2xl mx-auto px-4 py-7 space-y-7">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-gray-500 text-xs uppercase tracking-widest font-black mb-1">Welcome back</p>
            <h1 className="text-2xl font-black tracking-tight">{vendor?.name || ''}</h1>
            <p className="text-gray-500 text-xs mt-1">{vendor?.category || ''} · {vendor?.city || ''}</p>
          </div>
          {lastRefresh && (
            <div className="text-right">
              <p className="text-[10px] text-gray-600 font-bold">Updated</p>
              <p className="text-[10px] text-gray-500">{lastRefresh.toLocaleTimeString()}</p>
            </div>
          )}
        </div>

        {newOrders > 0 && (
          <button onClick={() => router.push('/merchant/orders')}
            className="w-full bg-orange-600 hover:bg-orange-500 transition-colors rounded-2xl px-5 py-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <svg width="22" height="22" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
              <div className="text-left">
                <p className="font-black text-white text-sm">{newOrders} new order{newOrders !== 1 ? 's' : ''} waiting!</p>
                <p className="text-orange-200 text-xs">Tap to confirm now</p>
              </div>
            </div>
            {icons.arrow}
          </button>
        )}

        <div className="grid grid-cols-2 gap-3">
          {statCards.map(s => (
            <button key={s.label} onClick={() => router.push(s.path)}
              className={'bg-gray-900 border border-gray-800 rounded-2xl p-4 text-left transition-all ' + s.border + (s.hot ? ' border-orange-600/40 bg-orange-950/20' : '')}>
              <p className="text-gray-500 text-xs font-bold mb-1">{s.label}</p>
              <p className={'text-2xl font-black ' + s.color}>{s.value}</p>
              {s.hot && <p className="text-orange-500 text-[10px] font-black mt-0.5 uppercase tracking-widest">Needs attention</p>}
            </button>
          ))}
        </div>

        <div className="space-y-2">
          {navItems.map(item => (
            <button key={item.label} onClick={() => router.push(item.path)}
              className="group w-full bg-gray-900 border border-gray-800 hover:border-gray-600 rounded-2xl p-5 text-left transition-all flex items-center gap-4">
              <div className={'text-gray-500 shrink-0 transition-colors ' + item.accent}>{item.icon}</div>
              <div>
                <p className="font-black text-sm text-white">{item.label}</p>
                <p className="text-xs text-gray-500 mt-0.5">{item.desc}</p>
              </div>
              <div className="ml-auto text-gray-700 group-hover:text-gray-400 transition-colors">{icons.arrow}</div>
            </button>
          ))}
        </div>
      </main>
      <DagWidget vendorName={vendor?.name} />
    </div>
  );
}
