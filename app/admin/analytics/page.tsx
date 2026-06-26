"use client";
import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';

// ─── Tiny helpers ─────────────────────────────────────────────────────────────
const fmt  = (n) => Number(n || 0).toLocaleString('en-NG');
const fmtN = (n) => `₦${fmt(n)}`;
const pct  = (n) => `${n ?? 0}%`;
const ago  = (iso) => {
  if (!iso) return '—';
  const d = Math.floor((Date.now() - new Date(iso)) / 86400000);
  return d === 0 ? 'Today' : d === 1 ? 'Yesterday' : `${d}d ago`;
};

const STATUS_COLORS = {
  pending:          'text-yellow-400',
  confirmed:        'text-blue-400',
  ready:            'text-purple-400',
  out_for_delivery: 'text-orange-400',
  delivered:        'text-green-400',
  cancelled:        'text-red-400',
};

// ─── Sub-components ───────────────────────────────────────────────────────────

function KpiCard({ label, value, sub, color = 'text-white', onClick }) {
  return (
    <button
      onClick={onClick}
      className={`bg-gray-900 border border-gray-800 rounded-2xl p-4 text-left w-full transition-colors ${onClick ? 'hover:border-gray-600 cursor-pointer' : 'cursor-default'}`}
    >
      <p className="text-gray-500 text-xs font-bold mb-1 uppercase tracking-wide">{label}</p>
      <p className={`text-2xl font-black ${color}`}>{value}</p>
      {sub && <p className="text-gray-500 text-xs mt-1">{sub}</p>}
    </button>
  );
}

function Section({ title, children, action }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-black text-gray-400 uppercase tracking-widest">{title}</h2>
        {action}
      </div>
      {children}
    </div>
  );
}

function BarChart({ data, valueKey, labelKey, color = 'bg-orange-500', max, formatValue }) {
  const maxVal = max || Math.max(...data.map(d => d[valueKey] || 0), 1);
  return (
    <div className="space-y-1.5">
      {data.map((d, i) => (
        <div key={i} className="flex items-center gap-2">
          <span className="text-gray-500 text-xs w-20 shrink-0 text-right">{d[labelKey]}</span>
          <div className="flex-1 bg-gray-800 rounded-full h-2 overflow-hidden">
            <div
              className={`h-full ${color} rounded-full transition-all`}
              style={{ width: `${maxVal ? (d[valueKey] / maxVal) * 100 : 0}%` }}
            />
          </div>
          <span className="text-gray-400 text-xs w-16 text-right shrink-0">
            {formatValue ? formatValue(d[valueKey]) : fmt(d[valueKey])}
          </span>
        </div>
      ))}
    </div>
  );
}

function MiniLineChart({ data, valueKey }) {
  if (!data || data.length < 2) return <div className="h-20 flex items-center justify-center text-gray-700 text-xs">Not enough data</div>;
  const vals   = data.map(d => d[valueKey] || 0);
  const maxVal = Math.max(...vals, 1);
  const W = 400, H = 60, pad = 4;
  const pts = vals.map((v, i) => {
    const x = pad + (i / (vals.length - 1)) * (W - 2 * pad);
    const y = H - pad - ((v / maxVal) * (H - 2 * pad));
    return `${x},${y}`;
  }).join(' ');
  return (
    <svg width="100%" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-20">
      <polyline fill="none" stroke="#f97316" strokeWidth="2" strokeLinejoin="round" points={pts} />
      <polyline
        fill="url(#grad)" stroke="none"
        points={`${pad},${H} ${pts} ${W - pad},${H}`}
      />
      <defs>
        <linearGradient id="grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f97316" stopOpacity="0.3" />
          <stop offset="100%" stopColor="#f97316" stopOpacity="0" />
        </linearGradient>
      </defs>
    </svg>
  );
}

function HeatmapRow({ hourlyData }) {
  if (!hourlyData) return null;
  const max = Math.max(...hourlyData.map(h => h.orders), 1);
  const hours = ['12a','1','2','3','4','5','6','7','8','9','10','11','12p','1','2','3','4','5','6','7','8','9','10','11'];
  return (
    <div className="space-y-1">
      <div className="flex gap-0.5">
        {hourlyData.map((h, i) => {
          const intensity = max ? h.orders / max : 0;
          const bg = intensity === 0
            ? 'bg-gray-800'
            : intensity < 0.33
            ? 'bg-orange-900/60'
            : intensity < 0.66
            ? 'bg-orange-600/80'
            : 'bg-orange-400';
          return (
            <div key={i} className="flex-1 flex flex-col items-center gap-0.5">
              <div className={`w-full h-6 rounded-sm ${bg}`} title={`${hours[i]}: ${h.orders} orders`} />
            </div>
          );
        })}
      </div>
      <div className="flex gap-0.5">
        {hours.map((h, i) => (
          <div key={i} className="flex-1 text-center text-gray-700" style={{ fontSize: '8px' }}>{i % 3 === 0 ? h : ''}</div>
        ))}
      </div>
      <p className="text-gray-600 text-xs">Peak hour: {hours[hourlyData.reduce((mi, h, i, a) => h.orders > a[mi].orders ? i : mi, 0)]} (Nigeria time)</p>
    </div>
  );
}

function FunnelViz({ funnel }) {
  if (!funnel) return null;
  const total = funnel[0]?.count || 1;
  return (
    <div className="space-y-1.5">
      {funnel.map((f, i) => {
        const w = total ? (f.count / total) * 100 : 0;
        return (
          <div key={i} className="flex items-center gap-3">
            <span className={`text-xs w-28 shrink-0 capitalize ${STATUS_COLORS[f.status] || 'text-gray-400'}`}>
              {f.status.replace(/_/g, ' ')}
            </span>
            <div className="flex-1 bg-gray-800 rounded-full h-2">
              <div className={`h-full rounded-full ${f.status === 'cancelled' ? 'bg-red-600' : f.status === 'delivered' ? 'bg-green-500' : 'bg-orange-500'}`} style={{ width: `${w}%` }} />
            </div>
            <span className="text-gray-400 text-xs w-12 text-right">{fmt(f.count)}</span>
            <span className="text-gray-600 text-xs w-10 text-right">{Math.round(w)}%</span>
          </div>
        );
      })}
    </div>
  );
}

function VendorTable({ vendors }) {
  const [sort, setSort] = useState('grossRevenue');
  if (!vendors || vendors.length === 0) return <p className="text-gray-600 text-sm">No vendor data for this period.</p>;
  const sorted = [...vendors].sort((a, b) => (b[sort] || 0) - (a[sort] || 0));
  const cols = [
    { key: 'grossRevenue',    label: 'Revenue',     fmt: fmtN },
    { key: 'confirmRate',     label: 'Confirm %',   fmt: pct },
    { key: 'avgConfirmMins',  label: 'Avg confirm', fmt: v => v != null ? `${v}m` : '—' },
    { key: 'issueRate',       label: 'Issue %',     fmt: pct },
    { key: 'margin',          label: 'Our margin',  fmt: fmtN },
  ];
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="text-gray-600 border-b border-gray-800">
            <th className="text-left py-2 pr-3 font-bold">Vendor</th>
            {cols.map(c => (
              <th key={c.key}
                className={`text-right py-2 px-2 font-bold cursor-pointer transition-colors ${sort === c.key ? 'text-orange-400' : 'hover:text-gray-400'}`}
                onClick={() => setSort(c.key)}
              >{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map(v => (
            <tr key={v.id} className="border-b border-gray-900 hover:bg-gray-900/50">
              <td className="py-2 pr-3">
                <p className="font-bold text-white">{v.name}</p>
                <p className="text-gray-600">{v.city} · {v.category}</p>
              </td>
              {cols.map(c => (
                <td key={c.key} className={`text-right px-2 py-2 ${c.key === 'issueRate' && (v[c.key] || 0) > 15 ? 'text-red-400' : c.key === 'confirmRate' && (v[c.key] || 0) > 80 ? 'text-green-400' : 'text-gray-300'}`}>
                  {c.fmt(v[c.key])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SubAdminPanel({ onClose }) {
  const [admins, setAdmins]   = useState([]);
  const [form,   setForm]     = useState({ name: '', email: '', password: '', role: 'zone', zone: '' });
  const [saving, setSaving]   = useState(false);
  const [error,  setError]    = useState('');

  useEffect(() => {
    fetch('/api/admin/sub-admins', { credentials: 'include' }).then(r => r.json()).then(d => setAdmins(d.admins || []));
  }, []);

  const create = async () => {
    setSaving(true); setError('');
    const r = await fetch('/api/admin/sub-admins', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
    const d = await r.json();
    if (!r.ok) { setError(d.error || 'Error'); setSaving(false); return; }
    setForm({ name: '', email: '', password: '', role: 'zone', zone: '' });
    const rd = await fetch('/api/admin/sub-admins', { credentials: 'include' }).then(r => r.json());
    setAdmins(rd.admins || []);
    setSaving(false);
  };

  const toggle = async (id, is_active) => {
    await fetch('/api/admin/sub-admins', { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, is_active }) });
    setAdmins(prev => prev.map(a => a.id === id ? { ...a, is_active } : a));
  };

  return (
    <div className="fixed inset-0 bg-black/80 z-50 flex items-start justify-center pt-16 px-4 overflow-y-auto">
      <div className="bg-gray-950 border border-gray-800 rounded-2xl w-full max-w-2xl p-6 space-y-6">
        <div className="flex items-center justify-between">
          <h2 className="font-black text-lg">Sub-admin management</h2>
          <button onClick={onClose} className="text-gray-500 hover:text-white text-sm">Close</button>
        </div>

        {/* Create form */}
        <div className="bg-gray-900 rounded-xl p-4 space-y-3">
          <p className="text-xs font-black text-gray-500 uppercase tracking-wide">Add zone admin</p>
          <div className="grid grid-cols-2 gap-2">
            <input className="bg-gray-800 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-600 outline-none" placeholder="Name" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
            <input className="bg-gray-800 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-600 outline-none" placeholder="Email" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} />
            <input type="password" className="bg-gray-800 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-600 outline-none" placeholder="Password" value={form.password} onChange={e => setForm(f => ({ ...f, password: e.target.value }))} />
            <input className="bg-gray-800 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-600 outline-none" placeholder="Zone (e.g. Awka)" value={form.zone} onChange={e => setForm(f => ({ ...f, zone: e.target.value }))} />
          </div>
          {error && <p className="text-red-400 text-xs">{error}</p>}
          <button onClick={create} disabled={saving} className="bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white text-xs font-black px-4 py-2 rounded-lg transition-colors">
            {saving ? 'Creating…' : 'Create admin'}
          </button>
        </div>

        {/* List */}
        <div className="space-y-2">
          {admins.map(a => (
            <div key={a.id} className="flex items-center justify-between bg-gray-900 rounded-xl px-4 py-3">
              <div>
                <p className="font-bold text-sm text-white">{a.name} <span className="text-gray-600 text-xs">({a.role})</span></p>
                <p className="text-gray-500 text-xs">{a.email} · {a.zone || 'all zones'} · last login: {ago(a.last_login_at)}</p>
              </div>
              <button
                onClick={() => toggle(a.id, !a.is_active)}
                className={`text-xs font-black px-3 py-1.5 rounded-lg transition-colors ${a.is_active ? 'bg-green-900/50 text-green-400 hover:bg-red-900/50 hover:text-red-400' : 'bg-gray-800 text-gray-500 hover:bg-green-900/50 hover:text-green-400'}`}
              >
                {a.is_active ? 'Active' : 'Inactive'}
              </button>
            </div>
          ))}
          {admins.length === 0 && <p className="text-gray-600 text-sm text-center py-4">No sub-admins yet.</p>}
        </div>
      </div>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function AnalyticsDashboard() {
  const router  = useRouter();
  const [data,      setData]      = useState(null);
  const [loading,   setLoading]   = useState(true);
  const [error,     setError]     = useState('');
  const [from,      setFrom]      = useState(() => new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10));
  const [to,        setTo]        = useState(() => new Date().toISOString().slice(0, 10));
  const [tab,       setTab]       = useState('overview');
  const [showAdmins,setShowAdmins]= useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const r = await fetch(`/api/admin/analytics?from=${from}&to=${to}`, { credentials: 'include' });
      if (r.status === 401) { router.push('/admin/login'); return; }
      if (!r.ok) throw new Error('Failed');
      const d = await r.json();
      setData(d);
    } catch {
      setError('Could not load analytics.');
    } finally {
      setLoading(false);
    }
  }, [from, to, router]);

  useEffect(() => { load(); }, [load]);

  const isSuperAdmin = data?.meta?.role === 'super';

  const tabs = [
    { id: 'overview',  label: 'Overview' },
    { id: 'customers', label: 'Customers' },
    { id: 'vendors',   label: 'Merchants' },
    { id: 'riders',    label: 'Riders' },
    { id: 'ops',       label: 'Ops' },
  ];

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      {showAdmins && <SubAdminPanel onClose={() => setShowAdmins(false)} />}

      {/* Header */}
      <header className="border-b border-gray-800 px-6 py-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button onClick={() => router.push('/admin/dashboard')} className="text-gray-500 hover:text-white text-xs font-black">← Dashboard</button>
          <span className="text-gray-700">|</span>
          <span className="font-black text-sm">Analytics</span>
          {data?.meta?.zone !== 'all' && (
            <span className="text-xs bg-orange-900/40 text-orange-400 px-2 py-0.5 rounded-full font-bold">{data.meta.zone}</span>
          )}
        </div>
        <div className="flex items-center gap-3">
          {/* Date range */}
          <div className="flex items-center gap-2 text-xs">
            <input type="date" value={from} onChange={e => setFrom(e.target.value)} className="bg-gray-900 border border-gray-800 text-gray-300 px-2 py-1.5 rounded-lg outline-none text-xs" />
            <span className="text-gray-600">→</span>
            <input type="date" value={to} onChange={e => setTo(e.target.value)} className="bg-gray-900 border border-gray-800 text-gray-300 px-2 py-1.5 rounded-lg outline-none text-xs" />
            <button onClick={load} className="bg-orange-600 hover:bg-orange-500 text-white font-black px-3 py-1.5 rounded-lg transition-colors">Go</button>
          </div>
          {isSuperAdmin && (
            <button onClick={() => setShowAdmins(true)} className="text-xs font-black text-gray-500 hover:text-white border border-gray-800 px-3 py-1.5 rounded-lg transition-colors">
              Admins
            </button>
          )}
          <button
            onClick={async () => {
              const r = await fetch('/api/admin/alerts', { credentials: 'include' });
              const d = await r.json();
              alert(d.stale === 0 ? '✅ No stale orders.' : `⚠️ ${d.stale} stale order(s) — WA alert sent.`);
            }}
            className="text-xs font-black text-yellow-500 hover:text-yellow-300 border border-yellow-900/50 px-3 py-1.5 rounded-lg transition-colors"
          >
            Check alerts
          </button>
        </div>
      </header>

      {/* Tabs */}
      <div className="border-b border-gray-800 px-6 flex gap-1">
        {tabs.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={`py-3 px-4 text-xs font-black transition-colors border-b-2 ${tab === t.id ? 'border-orange-500 text-white' : 'border-transparent text-gray-600 hover:text-gray-400'}`}>
            {t.label}
          </button>
        ))}
      </div>

      <main className="max-w-5xl mx-auto px-4 py-8 space-y-10">
        {loading && (
          <div className="flex items-center justify-center py-20">
            <div className="w-6 h-6 border-2 border-orange-500 border-t-transparent rounded-full animate-spin" />
          </div>
        )}
        {error && <p className="text-red-400 text-center py-12">{error}</p>}

        {!loading && !error && data && (
          <>
            {/* ── OVERVIEW TAB ── */}
            {tab === 'overview' && (
              <div className="space-y-8">
                {/* KPI grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <KpiCard label="Total orders"      value={fmt(data.overview.totalOrders)}    sub={`${data.meta.from} → ${data.meta.to}`}    color="text-orange-400" />
                  <KpiCard label="GMV"               value={fmtN(data.overview.gmv)}           sub={`Delivered: ${fmtN(data.overview.deliveredGmv)}`} color="text-green-400" />
                  <KpiCard label="Instadal margin"   value={fmtN(data.overview.instadalMargin)} sub={`${pct(data.overview.marginRate)} of GMV`} color="text-blue-400" />
                  <KpiCard label="Avg order value"   value={fmtN(data.overview.avgOrderValue)} sub={`Delivery rate: ${pct(data.overview.deliveryRate)}`} color="text-yellow-400" />
                </div>

                {/* Trend chart */}
                <Section title="Order trend">
                  <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5">
                    <MiniLineChart data={data.dailyTrend} valueKey="orders" />
                    <div className="mt-2 flex justify-between text-gray-700 text-xs">
                      <span>{data.dailyTrend[0]?.date}</span>
                      <span>{data.dailyTrend[data.dailyTrend.length - 1]?.date}</span>
                    </div>
                  </div>
                </Section>

                {/* Status funnel */}
                <Section title="Order funnel">
                  <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5">
                    <FunnelViz funnel={data.funnel} />
                  </div>
                </Section>

                {/* Zone breakdown — super admin only */}
                {isSuperAdmin && data.zoneBreakdown && (
                  <Section title="Zone breakdown">
                    <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5">
                      <BarChart
                        data={data.zoneBreakdown}
                        valueKey="orders"
                        labelKey="zone"
                        color="bg-purple-500"
                      />
                    </div>
                  </Section>
                )}
              </div>
            )}

            {/* ── CUSTOMERS TAB ── */}
            {tab === 'customers' && (
              <div className="space-y-8">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <KpiCard label="Total customers" value={fmt(data.cohort.total)}       color="text-blue-400" />
                  <KpiCard label="Repeat customers" value={fmt(data.cohort.repeat)}     sub={`${pct(data.cohort.repeatRate)} repeat rate`} color="text-green-400" />
                  <KpiCard label="One-time"         value={fmt(data.cohort.oneTime)}    color="text-gray-400" />
                  <KpiCard label="Repeat rate"      value={pct(data.cohort.repeatRate)} sub="Target: 40%+"   color={data.cohort.repeatRate >= 40 ? 'text-green-400' : 'text-yellow-400'} />
                </div>

                <Section title="Peak order hours">
                  <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5">
                    <HeatmapRow hourlyData={data.hourlyHeatmap} />
                  </div>
                </Section>

                <Section title="Top customers by lifetime value">
                  <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-gray-600 border-b border-gray-800">
                          <th className="text-left py-2 font-bold">Customer</th>
                          <th className="text-right py-2 font-bold px-3">Orders</th>
                          <th className="text-right py-2 font-bold">Lifetime value</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.topCustomers.map((c, i) => (
                          <tr key={i} className="border-b border-gray-900 hover:bg-gray-900/50">
                            <td className="py-2">
                              <p className="font-bold text-white">{c.name || 'Unknown'}</p>
                              <p className="text-gray-600">{c.phone}</p>
                            </td>
                            <td className="text-right px-3 text-orange-400 font-black">{c.orders}</td>
                            <td className="text-right text-green-400 font-black">{fmtN(c.ltv)}</td>
                          </tr>
                        ))}
                        {data.topCustomers.length === 0 && (
                          <tr><td colSpan={3} className="text-center text-gray-600 py-6">No customer data</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </Section>
              </div>
            )}

            {/* ── MERCHANTS TAB ── */}
            {tab === 'vendors' && (
              <div className="space-y-8">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <KpiCard label="Active merchants" value={fmt(data.vendorPerformance.length)}  color="text-green-400" />
                  <KpiCard label="Vendor payouts"   value={fmtN(data.overview.vendorPayout)}    sub="Total owed this period" color="text-yellow-400" />
                  <KpiCard label="Our cut"          value={fmtN(data.overview.instadalMargin)}  sub={pct(data.overview.marginRate)} color="text-blue-400" />
                </div>

                <Section title="Merchant performance" action={<span className="text-gray-600 text-xs">Click column to sort</span>}>
                  <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5">
                    <VendorTable vendors={data.vendorPerformance} />
                  </div>
                </Section>
              </div>
            )}

            {/* ── RIDERS TAB ── */}
            {tab === 'riders' && (
              <div className="space-y-8">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <KpiCard label="Active riders"   value={fmt(data.riderPerformance?.length || 0)} color="text-cyan-400" />
                  <KpiCard label="Top scorer"      value={data.riderPerformance?.[0]?.name || '—'} sub={`Score: ${data.riderPerformance?.[0]?.score ?? '—'}/100`} color="text-green-400" />
                  <KpiCard label="Avg delivery"    value={(() => { const times = (data.riderPerformance||[]).map(r=>r.avgDeliveryMins).filter(Boolean); return times.length ? `${Math.round(times.reduce((a,b)=>a+b,0)/times.length)}m` : '—'; })()} color="text-yellow-400" />
                </div>

                <Section title="Rider performance scores">
                  <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5">
                    {(!data.riderPerformance || data.riderPerformance.length === 0) ? (
                      <p className="text-gray-600 text-sm text-center py-4">No rider data for this period.</p>
                    ) : (
                      <div className="space-y-4">
                        {data.riderPerformance.map((r, i) => (
                          <div key={r.id} className="space-y-1.5">
                            <div className="flex items-center justify-between">
                              <div>
                                <p className="text-sm font-black text-white">{r.name}</p>
                                <p className="text-xs text-gray-500">{r.zone || 'All zones'} · {r.delivered}/{r.assigned} delivered · {r.avgDeliveryMins ? `avg ${r.avgDeliveryMins}m` : 'no times yet'}</p>
                              </div>
                              <div className="text-right">
                                <span className={`text-lg font-black ${r.score >= 80 ? 'text-green-400' : r.score >= 60 ? 'text-yellow-400' : 'text-red-400'}`}>
                                  {r.score}
                                </span>
                                <p className="text-gray-600 text-[10px]">/100</p>
                              </div>
                            </div>
                            <div className="bg-gray-800 rounded-full h-2">
                              <div
                                className={`h-full rounded-full transition-all ${r.score >= 80 ? 'bg-green-500' : r.score >= 60 ? 'bg-yellow-500' : 'bg-red-500'}`}
                                style={{ width: `${r.score}%` }}
                              />
                            </div>
                            <div className="flex gap-4 text-[10px] text-gray-600">
                              <span>Completion: <span className="text-gray-400 font-bold">{r.completionRate}%</span></span>
                              <span>Speed score: <span className="text-gray-400 font-bold">{r.avgDeliveryMins ? (r.avgDeliveryMins <= 30 ? 'Excellent' : r.avgDeliveryMins <= 45 ? 'Good' : 'Slow') : 'N/A'}</span></span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </Section>
              </div>
            )}

            {/* ── OPS TAB ── */}
            {tab === 'ops' && (
              <div className="space-y-8">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <KpiCard label="Delivered"    value={fmt(data.overview.deliveredOrders)}  sub={pct(data.overview.deliveryRate)} color="text-green-400" />
                  <KpiCard label="Cancelled"    value={fmt(data.overview.cancelledOrders)}  color="text-red-400" />
                  <KpiCard label="In progress"  value={fmt(data.overview.totalOrders - data.overview.deliveredOrders - data.overview.cancelledOrders)} color="text-orange-400" />
                  <KpiCard label="Total GMV"    value={fmtN(data.overview.gmv)} color="text-white" />
                </div>

                <Section title="Order funnel">
                  <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5">
                    <FunnelViz funnel={data.funnel} />
                  </div>
                </Section>

                <Section title="Revenue by day (GMV)">
                  <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5">
                    <BarChart
                      data={data.dailyTrend.slice(-14)}
                      valueKey="gmv"
                      labelKey="date"
                      color="bg-green-600"
                      formatValue={fmtN}
                    />
                  </div>
                </Section>

                <Section title="Peak order hours">
                  <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5">
                    <HeatmapRow hourlyData={data.hourlyHeatmap} />
                  </div>
                </Section>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}

