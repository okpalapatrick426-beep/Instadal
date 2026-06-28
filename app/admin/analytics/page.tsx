"use client";
import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';

// ─── helpers ──────────────────────────────────────────────────────────────────
const fmt  = (n: number) => Number(n||0).toLocaleString('en-NG');
const fmtN = (n: number) => '₦' + fmt(n);
const pct  = (n: number) => (n??0) + '%';
const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

// ─── micro line spark ─────────────────────────────────────────────────────────
function Spark({ data, color = '#f97316', height = 40 }: { data: number[]; color?: string; height?: number }) {
  if (!data || data.length < 2) return <div style={{ height }} />;
  const max = Math.max(...data, 1);
  const W = 200, H = height, pad = 2;
  const pts = data.map((v, i) => {
    const x = pad + (i / (data.length - 1)) * (W - 2 * pad);
    const y = H - pad - (v / max) * (H - 2 * pad);
    return `${x},${y}`;
  }).join(' ');
  const fillPts = `${pad},${H} ${pts} ${W - pad},${H}`;
  return (
    <svg width="100%" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ height }}>
      <defs>
        <linearGradient id={`sg-${color.replace('#','')}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.25" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={fillPts} fill={`url(#sg-${color.replace('#','')})`} />
      <polyline fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" points={pts} />
    </svg>
  );
}

// ─── bar chart ────────────────────────────────────────────────────────────────
function Bar({ label, value, max, fmt: fmtFn, color = 'bg-orange-500', sub }: any) {
  const w = max ? clamp((value / max) * 100, 0, 100) : 0;
  return (
    <div className="flex items-center gap-3 group">
      <span className="text-[11px] text-gray-500 w-24 shrink-0 truncate text-right">{label}</span>
      <div className="flex-1 h-1.5 bg-gray-800 rounded-full overflow-hidden">
        <div className={`h-full ${color} rounded-full transition-all duration-700`} style={{ width: `${w}%` }} />
      </div>
      <span className="text-[11px] text-gray-300 w-20 text-right shrink-0">{fmtFn ? fmtFn(value) : fmt(value)}{sub ? ` ${sub}` : ''}</span>
    </div>
  );
}

// ─── stat card ────────────────────────────────────────────────────────────────
function StatCard({ label, value, sub, trend, spark, color = 'text-white', onClick, badge }: any) {
  return (
    <button
      onClick={onClick}
      className={`bg-gray-900 border border-gray-800/80 rounded-2xl p-4 text-left w-full group transition-all ${onClick ? 'hover:border-gray-600 cursor-pointer' : 'cursor-default'}`}
    >
      <div className="flex items-start justify-between mb-1">
        <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest leading-tight">{label}</p>
        {badge && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-orange-900/40 text-orange-400">{badge}</span>}
      </div>
      <p className={`text-2xl font-black ${color} leading-none mt-2`}>{value}</p>
      {sub && <p className="text-[11px] text-gray-500 mt-1">{sub}</p>}
      {trend !== undefined && (
        <p className={`text-[11px] mt-1 font-bold ${trend >= 0 ? 'text-green-400' : 'text-red-400'}`}>
          {trend >= 0 ? '↑' : '↓'} {Math.abs(trend)}% vs last period
        </p>
      )}
      {spark && spark.length > 1 && (
        <div className="mt-2 -mx-1">
          <Spark data={spark} />
        </div>
      )}
    </button>
  );
}

// ─── section wrapper ──────────────────────────────────────────────────────────
function Section({ title, sub, children, action, id }: any) {
  return (
    <div id={id} className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-[11px] font-black text-gray-400 uppercase tracking-widest">{title}</h2>
          {sub && <p className="text-[11px] text-gray-600 mt-0.5">{sub}</p>}
        </div>
        {action}
      </div>
      {children}
    </div>
  );
}

// ─── heatmap ──────────────────────────────────────────────────────────────────
function Heatmap({ hourlyData }: { hourlyData: any[] }) {
  if (!hourlyData) return null;
  const max = Math.max(...hourlyData.map(h => h.orders), 1);
  const labels = ['12a','1','2','3','4','5','6','7','8','9','10','11','12p','1','2','3','4','5','6','7','8','9','10','11'];
  return (
    <div className="space-y-2">
      <div className="flex gap-0.5">
        {hourlyData.map((h, i) => {
          const intensity = max ? h.orders / max : 0;
          const bg = intensity === 0 ? 'bg-gray-800'
            : intensity < 0.25 ? 'bg-orange-900/40'
            : intensity < 0.5  ? 'bg-orange-700/60'
            : intensity < 0.75 ? 'bg-orange-500/80'
            : 'bg-orange-400';
          return (
            <div key={i} title={`${labels[i]}: ${h.orders} orders`}
              className={`flex-1 h-8 rounded-sm ${bg} transition-colors cursor-default`} />
          );
        })}
      </div>
      <div className="flex gap-0.5">
        {labels.map((l, i) => (
          <div key={i} className="flex-1 text-center text-[8px] text-gray-700">{i % 3 === 0 ? l : ''}</div>
        ))}
      </div>
      <div className="flex items-center justify-between text-[10px] text-gray-600">
        <span>Midnight</span>
        <span className="text-orange-400 font-bold">
          Peak: {labels[hourlyData.reduce((pi, h, i, a) => h.orders > a[pi].orders ? i : pi, 0)]}
        </span>
        <span>11pm</span>
      </div>
    </div>
  );
}

// ─── funnel ───────────────────────────────────────────────────────────────────
function Funnel({ funnel }: { funnel: any[] }) {
  if (!funnel) return null;
  const total = funnel[0]?.count || 1;
  const labels: Record<string, string> = {
    pending: 'Order placed', confirmed: 'Vendor confirmed', ready: 'Ready for pickup',
    out_for_delivery: 'Out for delivery', delivered: 'Delivered', cancelled: 'Cancelled',
  };
  const colors: Record<string, string> = {
    pending: 'bg-yellow-500', confirmed: 'bg-blue-500', ready: 'bg-purple-500',
    out_for_delivery: 'bg-orange-500', delivered: 'bg-green-500', cancelled: 'bg-red-500',
  };
  return (
    <div className="space-y-2">
      {funnel.filter(s => s.status !== 'cancelled').map((s, i, arr) => {
        const dropOff = i > 0 ? arr[i-1].count - s.count : 0;
        const dropPct = i > 0 && arr[i-1].count > 0 ? Math.round((dropOff / arr[i-1].count) * 100) : 0;
        return (
          <div key={s.status} className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-gray-400">{labels[s.status]}</span>
              <div className="flex items-center gap-2">
                {dropOff > 0 && <span className="text-red-400">-{dropPct}%</span>}
                <span className="text-white font-bold">{fmt(s.count)}</span>
              </div>
            </div>
            <div className="h-2 bg-gray-800 rounded-full overflow-hidden">
              <div className={`h-full ${colors[s.status]} rounded-full transition-all duration-700`}
                style={{ width: `${total ? (s.count / total) * 100 : 0}%` }} />
            </div>
          </div>
        );
      })}
      {funnel.find(s => s.status === 'cancelled') && (() => {
        const c = funnel.find(s => s.status === 'cancelled')!;
        return (
          <div className="mt-3 pt-3 border-t border-gray-800">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-red-400">❌ Cancelled</span>
              <span className="text-red-400 font-bold">{fmt(c.count)} ({total ? Math.round((c.count/total)*100) : 0}%)</span>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

// ─── main ─────────────────────────────────────────────────────────────────────
export default function InstadalAnalytics() {
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [from, setFrom] = useState(() => new Date(Date.now() - 30 * 864e5).toISOString().slice(0,10));
  const [to, setTo] = useState(() => new Date().toISOString().slice(0,10));
  const [activeTab, setActiveTab] = useState('overview');
  const [showAlerts, setShowAlerts] = useState(false);
  const [alerts, setAlerts] = useState<any[]>([]);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const r = await fetch(`/api/admin/analytics?from=${from}&to=${to}`, { credentials: 'include' });
      if (r.status === 401) { router.push('/admin/login'); return; }
      if (!r.ok) throw new Error('Failed');
      const d = await r.json();
      if (d.error) throw new Error(d.error);
      setData(d);
    } catch (e: any) {
      setError(e.message || 'Failed to load analytics');
    }
    setLoading(false);
  }, [from, to, router]);

  const loadAlerts = useCallback(async () => {
    const r = await fetch('/api/admin/alerts', { credentials: 'include' });
    if (r.ok) { const d = await r.json(); setAlerts(d.alerts || []); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const ov = data?.overview || {};
  const dailySpark = (data?.dailyTrend || []).map((d: any) => d.gmv);
  const orderSpark = (data?.dailyTrend || []).map((d: any) => d.orders);

  const TABS = [
    { id: 'overview',  label: 'Overview' },
    { id: 'orders',    label: 'Orders' },
    { id: 'customers', label: 'Customers' },
    { id: 'vendors',   label: 'Vendors' },
    { id: 'riders',    label: 'Riders' },
    { id: 'zones',     label: 'Zones' },
  ];

  return (
    <div className="min-h-screen bg-gray-950 text-white">

      {/* ── sticky header ── */}
      <header className="sticky top-0 z-20 bg-gray-950/95 backdrop-blur border-b border-gray-800/60">
        <div className="max-w-5xl mx-auto px-4">
          <div className="flex items-center justify-between py-3">
            <div className="flex items-center gap-3">
              <button onClick={() => router.push('/admin/dashboard')} className="text-gray-500 hover:text-white">
                <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
              </button>
              <div>
                <h1 className="font-black text-sm">Analytics</h1>
                <p className="text-[10px] text-gray-600">{data?.meta?.from} → {data?.meta?.to}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {/* date range */}
              <div className="flex items-center gap-1 bg-gray-900 border border-gray-800 rounded-xl px-2 py-1.5">
                <input type="date" value={from} onChange={e => setFrom(e.target.value)}
                  className="bg-transparent text-[11px] text-gray-400 focus:outline-none w-28" />
                <span className="text-gray-700 text-[11px]">→</span>
                <input type="date" value={to} onChange={e => setTo(e.target.value)}
                  className="bg-transparent text-[11px] text-gray-400 focus:outline-none w-28" />
              </div>
              {/* quick ranges */}
              {[['7d', 7], ['30d', 30], ['90d', 90]].map(([label, days]) => (
                <button key={label} onClick={() => {
                  const d = new Date(); const f = new Date(Date.now() - Number(days)*864e5);
                  setTo(d.toISOString().slice(0,10)); setFrom(f.toISOString().slice(0,10));
                }} className="text-[10px] font-bold text-gray-500 hover:text-white px-2 py-1 rounded-lg hover:bg-gray-800 transition-colors">
                  {label}
                </button>
              ))}
              <button onClick={() => { loadAlerts(); setShowAlerts(true); }}
                className="relative p-1.5 rounded-lg hover:bg-gray-800 text-gray-500 hover:text-white">
                <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
              </button>
              <button onClick={load} className="p-1.5 rounded-lg hover:bg-gray-800 text-gray-500 hover:text-white">
                <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
              </button>
            </div>
          </div>

          {/* tabs */}
          <div className="flex gap-0 border-t border-gray-800/40 -mx-4 px-4 overflow-x-auto">
            {TABS.map(t => (
              <button key={t.id} onClick={() => setActiveTab(t.id)}
                className={`px-4 py-2.5 text-[11px] font-black whitespace-nowrap border-b-2 transition-colors ${activeTab === t.id ? 'border-orange-500 text-orange-400' : 'border-transparent text-gray-600 hover:text-gray-400'}`}>
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* ── alerts modal ── */}
      {showAlerts && (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-end sm:items-center justify-center p-4" onClick={() => setShowAlerts(false)}>
          <div className="bg-gray-900 border border-gray-800 rounded-2xl w-full max-w-sm p-5" onClick={e => e.stopPropagation()}>
            <h3 className="font-black text-sm mb-3">Platform Alerts</h3>
            {alerts.length === 0 ? <p className="text-gray-600 text-sm">No alerts right now ✅</p> : alerts.map((a, i) => (
              <div key={i} className="flex items-start gap-2 py-2 border-b border-gray-800 last:border-0">
                <span className="text-orange-400 mt-0.5">⚠️</span>
                <p className="text-xs text-gray-300">{a.message || a}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      <main className="max-w-5xl mx-auto px-4 py-6 space-y-8">

        {loading ? (
          <div className="flex items-center justify-center py-24 flex-col gap-3">
            <div className="w-8 h-8 border-2 border-orange-500 border-t-transparent rounded-full animate-spin" />
            <p className="text-gray-600 text-sm">Loading analytics...</p>
          </div>
        ) : error ? (
          <div className="bg-red-950/30 border border-red-800/40 rounded-2xl p-6 text-center">
            <p className="text-red-400 font-bold">{error}</p>
            <button onClick={load} className="mt-3 bg-red-900/40 text-red-400 text-xs font-bold px-4 py-2 rounded-xl">Retry</button>
          </div>
        ) : !data ? null : (

          <>
            {/* ════════════════ OVERVIEW ════════════════ */}
            {activeTab === 'overview' && (
              <div className="space-y-8">

                {/* KPI row */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <StatCard label="Total GMV" value={fmtN(ov.gmv)} sub={`${fmt(ov.deliveredGmv)} delivered`} spark={dailySpark} color="text-orange-400" badge="Revenue" />
                  <StatCard label="Total Orders" value={fmt(ov.totalOrders)} sub={`${ov.deliveryRate}% delivery rate`} spark={orderSpark} color="text-white" />
                  <StatCard label="Instadal Income" value={fmtN(ov.instadalMargin)}
                    sub={`${ov.marginRate}% of GMV · ₦${Number(ov.productMargin||0).toLocaleString('en-NG')} markup + ₦${Number(ov.deliveryFeeIncome||0).toLocaleString('en-NG')} delivery`}
                    color="text-green-400" badge="Total Income" />
                  <StatCard label="Avg Order Value" value={fmtN(ov.avgOrderValue)} sub={`${fmt(ov.cancelledOrders)} cancelled`} color="text-blue-400" />
                </div>

                {/* secondary KPIs */}
                <div className="grid grid-cols-3 md:grid-cols-6 gap-2">
                  {[
                    { label: 'Delivered', value: fmt(ov.deliveredOrders), color: 'text-green-400' },
                    { label: 'Cancelled', value: fmt(ov.cancelledOrders), color: 'text-red-400' },
                    { label: 'Vendor Payout', value: fmtN(ov.vendorPayout), color: 'text-purple-400' },
                    { label: 'Delivery Rate', value: pct(ov.deliveryRate), color: ov.deliveryRate >= 80 ? 'text-green-400' : 'text-yellow-400' },
                    { label: 'Repeat Rate', value: pct(data.cohort?.repeatRate), color: 'text-blue-400' },
                    { label: 'Unique Customers', value: fmt(data.cohort?.total), color: 'text-white' },
                  ].map(k => (
                    <div key={k.label} className="bg-gray-900 border border-gray-800/60 rounded-xl p-3 text-center">
                      <p className="text-[9px] text-gray-600 uppercase tracking-widest mb-1">{k.label}</p>
                      <p className={`text-base font-black ${k.color}`}>{k.value}</p>
                    </div>
                  ))}
                </div>

                {/* GMV area chart */}
                <Section title="Revenue Over Time" sub="Daily GMV for selected period">
                  <div className="bg-gray-900 border border-gray-800/60 rounded-2xl p-4">
                    {data.dailyTrend?.length > 1 ? (
                      <>
                        <div className="flex items-end gap-0.5 h-32">
                          {data.dailyTrend.map((d: any, i: number) => {
                            const maxGmv = Math.max(...data.dailyTrend.map((x: any) => x.gmv), 1);
                            const h = Math.round((d.gmv / maxGmv) * 100);
                            return (
                              <div key={i} className="flex-1 flex flex-col justify-end group relative">
                                <div className="w-full bg-orange-500/20 hover:bg-orange-500/40 rounded-t-sm transition-colors cursor-default"
                                  style={{ height: `${Math.max(h, 2)}%` }}
                                  title={`${d.date}: ${fmtN(d.gmv)} (${d.orders} orders)`} />
                                <div className="absolute bottom-full mb-1 left-1/2 -translate-x-1/2 bg-gray-800 text-white text-[9px] px-1.5 py-0.5 rounded whitespace-nowrap opacity-0 group-hover:opacity-100 pointer-events-none z-10">
                                  {d.date.slice(5)}: {fmtN(d.gmv)}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                        <div className="flex justify-between mt-1 text-[9px] text-gray-700">
                          <span>{data.dailyTrend[0]?.date?.slice(5)}</span>
                          <span>{data.dailyTrend[Math.floor(data.dailyTrend.length/2)]?.date?.slice(5)}</span>
                          <span>{data.dailyTrend[data.dailyTrend.length-1]?.date?.slice(5)}</span>
                        </div>
                      </>
                    ) : (
                      <div className="h-32 flex items-center justify-center text-gray-700 text-sm">No data for this period</div>
                    )}
                  </div>
                </Section>

                <div className="grid md:grid-cols-2 gap-6">
                  {/* Hourly heatmap */}
                  <Section title="Order Heatmap" sub="What time people order (WAT)">
                    <div className="bg-gray-900 border border-gray-800/60 rounded-2xl p-4">
                      <Heatmap hourlyData={data.hourlyHeatmap} />
                    </div>
                  </Section>

                  {/* Delivery funnel */}
                  <Section title="Delivery Funnel" sub="Order lifecycle drop-off">
                    <div className="bg-gray-900 border border-gray-800/60 rounded-2xl p-4">
                      <Funnel funnel={data.funnel} />
                    </div>
                  </Section>
                </div>

                {/* Zone breakdown */}
                {data.zoneBreakdown && (
                  <Section title="City Performance" sub="Orders and GMV by city">
                    <div className="bg-gray-900 border border-gray-800/60 rounded-2xl p-4 space-y-2">
                      {data.zoneBreakdown.map((z: any) => (
                        <Bar key={z.zone} label={z.zone} value={z.gmv}
                          max={Math.max(...data.zoneBreakdown.map((x: any) => x.gmv), 1)}
                          fmt={fmtN} sub={`(${fmt(z.orders)} orders)`} />
                      ))}
                    </div>
                  </Section>
                )}
              </div>
            )}

            {/* ════════════════ ORDERS ════════════════ */}
            {activeTab === 'orders' && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <StatCard label="Total Orders" value={fmt(ov.totalOrders)} color="text-white" />
                  <StatCard label="Delivered" value={fmt(ov.deliveredOrders)} color="text-green-400" sub={pct(ov.deliveryRate) + ' rate'} />
                  <StatCard label="Cancelled" value={fmt(ov.cancelledOrders)} color="text-red-400" />
                  <StatCard label="Avg Value" value={fmtN(ov.avgOrderValue)} color="text-orange-400" />
                </div>

                <Section title="Daily Orders" sub="Volume by day">
                  <div className="bg-gray-900 border border-gray-800/60 rounded-2xl p-4 space-y-1.5">
                    {(data.dailyTrend || []).slice(-14).reverse().map((d: any) => (
                      <div key={d.date} className="flex items-center gap-3">
                        <span className="text-[11px] text-gray-500 w-20 shrink-0">{d.date.slice(5)}</span>
                        <div className="flex-1 h-2 bg-gray-800 rounded-full overflow-hidden">
                          <div className="h-full bg-blue-500 rounded-full" style={{ width: `${data.dailyTrend.length ? (d.orders / Math.max(...data.dailyTrend.map((x: any) => x.orders), 1)) * 100 : 0}%` }} />
                        </div>
                        <span className="text-[11px] text-gray-400 w-16 text-right">{d.orders} orders</span>
                        <span className="text-[11px] text-orange-400 w-20 text-right">{fmtN(d.gmv)}</span>
                      </div>
                    ))}
                  </div>
                </Section>

                <Section title="Order Funnel" sub="Where orders drop off">
                  <div className="bg-gray-900 border border-gray-800/60 rounded-2xl p-5">
                    <Funnel funnel={data.funnel} />
                  </div>
                </Section>

                <Section title="Peak Hours" sub="When orders come in (WAT)">
                  <div className="bg-gray-900 border border-gray-800/60 rounded-2xl p-4">
                    <Heatmap hourlyData={data.hourlyHeatmap} />
                  </div>
                </Section>
              </div>
            )}

            {/* ════════════════ CUSTOMERS ════════════════ */}
            {activeTab === 'customers' && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <StatCard label="Total Customers" value={fmt(data.cohort?.total)} color="text-white" />
                  <StatCard label="Repeat Customers" value={fmt(data.cohort?.repeat)} color="text-green-400" sub="Ordered 2+ times" />
                  <StatCard label="One-Time" value={fmt(data.cohort?.oneTime)} color="text-yellow-400" sub="Conversion opportunity" />
                  <StatCard label="Repeat Rate" value={pct(data.cohort?.repeatRate)} color={data.cohort?.repeatRate >= 30 ? 'text-green-400' : 'text-orange-400'}
                    badge={data.cohort?.repeatRate >= 30 ? '🔥 Healthy' : '⚠️ Grow this'} />
                </div>

                {/* Retention insight */}
                <div className="bg-gradient-to-r from-orange-950/30 to-transparent border border-orange-900/30 rounded-2xl p-5">
                  <p className="text-xs font-black text-orange-400 uppercase tracking-widest mb-2">🧠 Retention Insight</p>
                  {data.cohort?.repeatRate >= 40
                    ? <p className="text-sm text-gray-300">Strong retention — <span className="text-orange-400 font-bold">{pct(data.cohort?.repeatRate)}</span> of customers re-order. Focus on acquiring new customers.</p>
                    : data.cohort?.repeatRate >= 20
                    ? <p className="text-sm text-gray-300">Moderate retention at <span className="text-orange-400 font-bold">{pct(data.cohort?.repeatRate)}</span>. Push notifications and personalized "usual order?" messages via WhatsApp could convert your <span className="text-white font-bold">{fmt(data.cohort?.oneTime)}</span> one-time customers.</p>
                    : <p className="text-sm text-gray-300">Low repeat rate at <span className="text-red-400 font-bold">{pct(data.cohort?.repeatRate)}</span>. Activate the Dal bot's personalization memory and send post-delivery rating prompts — these are your cheapest retention tools.</p>
                  }
                </div>

                <Section title="Top Customers by LTV" sub="Lifetime value — your most valuable users">
                  <div className="bg-gray-900 border border-gray-800/60 rounded-2xl overflow-hidden">
                    <div className="grid grid-cols-4 px-4 py-2 text-[10px] text-gray-600 uppercase tracking-widest border-b border-gray-800">
                      <span className="col-span-2">Customer</span>
                      <span className="text-right">Orders</span>
                      <span className="text-right">LTV</span>
                    </div>
                    {(data.topCustomers || []).map((c: any, i: number) => (
                      <div key={c.phone} className="grid grid-cols-4 px-4 py-3 border-b border-gray-800/40 last:border-0 hover:bg-gray-800/30 transition-colors">
                        <div className="col-span-2 flex items-center gap-2">
                          <span className="text-[10px] text-gray-600 w-4">{i+1}</span>
                          <div>
                            <p className="text-xs font-bold text-white">{c.name || 'Unknown'}</p>
                            <p className="text-[10px] text-gray-600">{c.phone}</p>
                          </div>
                        </div>
                        <p className="text-xs text-gray-400 text-right self-center">{c.orders}</p>
                        <p className="text-xs font-bold text-orange-400 text-right self-center">{fmtN(c.ltv)}</p>
                      </div>
                    ))}
                  </div>
                </Section>
              </div>
            )}

            {/* ════════════════ VENDORS ════════════════ */}
            {activeTab === 'vendors' && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                  <StatCard label="Active Vendors" value={fmt((data.vendorPerformance||[]).length)} color="text-white" />
                  <StatCard label="Total Vendor Payout" value={fmtN(ov.vendorPayout)} color="text-purple-400" />
                  <StatCard label="Instadal Margin" value={fmtN(ov.instadalMargin)} color="text-green-400" sub={pct(ov.marginRate) + ' of GMV'} />
                </div>

                <Section title="Vendor Performance" sub="Revenue, confirmation rate, response time">
                  <div className="bg-gray-900 border border-gray-800/60 rounded-2xl overflow-hidden">
                    <div className="grid grid-cols-5 px-4 py-2 text-[10px] text-gray-600 uppercase tracking-widest border-b border-gray-800">
                      <span className="col-span-2">Vendor</span>
                      <span className="text-right">Orders</span>
                      <span className="text-right">Confirm</span>
                      <span className="text-right">Revenue</span>
                    </div>
                    {(data.vendorPerformance || []).map((v: any, i: number) => (
                      <div key={v.id} className="grid grid-cols-5 px-4 py-3 border-b border-gray-800/40 last:border-0 hover:bg-gray-800/30 transition-colors">
                        <div className="col-span-2">
                          <p className="text-xs font-bold text-white">{v.name}</p>
                          <p className="text-[10px] text-gray-600">{v.city} · {v.category}</p>
                          {v.avgConfirmMins && <p className="text-[10px] text-blue-400">~{v.avgConfirmMins}min confirm</p>}
                        </div>
                        <p className="text-xs text-gray-400 text-right self-center">{v.slices}</p>
                        <div className="text-right self-center">
                          <p className={`text-xs font-bold ${v.confirmRate >= 80 ? 'text-green-400' : v.confirmRate >= 50 ? 'text-yellow-400' : 'text-red-400'}`}>{v.confirmRate}%</p>
                        </div>
                        <p className="text-xs font-bold text-orange-400 text-right self-center">{fmtN(v.grossRevenue)}</p>
                      </div>
                    ))}
                    {(!data.vendorPerformance || data.vendorPerformance.length === 0) && (
                      <div className="px-4 py-8 text-center text-gray-600 text-sm">No vendor data for this period</div>
                    )}
                  </div>
                </Section>

                {/* Vendor revenue bar */}
                <Section title="Revenue by Vendor">
                  <div className="bg-gray-900 border border-gray-800/60 rounded-2xl p-4 space-y-2">
                    {(data.vendorPerformance || []).slice(0, 10).map((v: any) => (
                      <Bar key={v.id} label={v.name} value={v.grossRevenue}
                        max={Math.max(...(data.vendorPerformance||[]).map((x: any) => x.grossRevenue), 1)}
                        fmt={fmtN} color="bg-purple-500" />
                    ))}
                  </div>
                </Section>
              </div>
            )}

            {/* ════════════════ RIDERS ════════════════ */}
            {activeTab === 'riders' && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                  <StatCard label="Active Riders" value={fmt((data.riderPerformance||[]).length)} color="text-white" />
                  <StatCard label="Avg Delivery Speed" value={(() => {
                    const times = (data.riderPerformance||[]).filter((r: any) => r.avgDeliveryMins).map((r: any) => r.avgDeliveryMins);
                    return times.length ? Math.round(times.reduce((a: number, b: number) => a + b, 0) / times.length) + 'min' : 'N/A';
                  })()} color="text-blue-400" />
                  <StatCard label="Avg Completion Rate" value={(() => {
                    const rates = (data.riderPerformance||[]).map((r: any) => r.completionRate);
                    return rates.length ? Math.round(rates.reduce((a: number, b: number) => a + b, 0) / rates.length) + '%' : 'N/A';
                  })()} color="text-green-400" />
                </div>

                <Section title="Rider Scoreboard" sub="Score = delivery rate × speed">
                  <div className="bg-gray-900 border border-gray-800/60 rounded-2xl overflow-hidden">
                    <div className="grid grid-cols-5 px-4 py-2 text-[10px] text-gray-600 uppercase tracking-widest border-b border-gray-800">
                      <span className="col-span-2">Rider</span>
                      <span className="text-right">Deliveries</span>
                      <span className="text-right">Speed</span>
                      <span className="text-right">Score</span>
                    </div>
                    {(data.riderPerformance || []).map((r: any, i: number) => (
                      <div key={r.id} className="grid grid-cols-5 px-4 py-3 border-b border-gray-800/40 last:border-0 hover:bg-gray-800/30 transition-colors">
                        <div className="col-span-2 flex items-center gap-2">
                          <span className="text-[10px] text-gray-600 w-4">{i+1}</span>
                          <div>
                            <p className="text-xs font-bold text-white">{r.name}</p>
                            <p className="text-[10px] text-gray-600">{r.zone} · {r.completionRate}% rate</p>
                          </div>
                        </div>
                        <p className="text-xs text-gray-400 text-right self-center">{r.delivered}/{r.assigned}</p>
                        <p className="text-xs text-blue-400 text-right self-center">{r.avgDeliveryMins ? `${r.avgDeliveryMins}m` : 'N/A'}</p>
                        <div className="text-right self-center">
                          <span className={`text-xs font-black px-2 py-0.5 rounded-full ${r.score >= 80 ? 'bg-green-900/40 text-green-400' : r.score >= 60 ? 'bg-yellow-900/40 text-yellow-400' : 'bg-red-900/40 text-red-400'}`}>
                            {r.score}
                          </span>
                        </div>
                      </div>
                    ))}
                    {(!data.riderPerformance || data.riderPerformance.length === 0) && (
                      <div className="px-4 py-8 text-center text-gray-600 text-sm">No rider data for this period</div>
                    )}
                  </div>
                </Section>
              </div>
            )}

            {/* ════════════════ ZONES ════════════════ */}
            {activeTab === 'zones' && (
              <div className="space-y-6">
                {data.zoneBreakdown ? (
                  <>
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                      {data.zoneBreakdown.slice(0, 6).map((z: any) => (
                        <StatCard key={z.zone} label={z.zone} value={fmtN(z.gmv)} sub={`${fmt(z.orders)} orders`} color="text-orange-400" />
                      ))}
                    </div>
                    <Section title="City Revenue Breakdown">
                      <div className="bg-gray-900 border border-gray-800/60 rounded-2xl p-4 space-y-2">
                        {data.zoneBreakdown.map((z: any) => (
                          <Bar key={z.zone} label={z.zone} value={z.gmv}
                            max={Math.max(...data.zoneBreakdown.map((x: any) => x.gmv), 1)}
                            fmt={fmtN} sub={`${z.orders} orders`} />
                        ))}
                      </div>
                    </Section>
                  </>
                ) : (
                  <div className="bg-gray-900 border border-gray-800/60 rounded-2xl p-8 text-center">
                    <p className="text-gray-600 text-sm">Zone breakdown is only available to Super Admins.</p>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}

