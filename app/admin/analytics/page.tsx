"use client";
import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';

const fmt  = function(n) { return Number(n || 0).toLocaleString('en-NG'); };
const fmtN = function(n) { return '\u20a6' + fmt(n); };
const pct  = function(n) { return '' + (n != null ? n : 0) + '%'; };

const STATUS_COLORS = {
  pending:          'text-yellow-400',
  confirmed:        'text-blue-400',
  ready:            'text-purple-400',
  out_for_delivery: 'text-orange-400',
  delivered:        'text-green-400',
  cancelled:        'text-red-400',
};

function KpiCard({ label, value, sub, color, onClick }) {
  const c = color || 'text-white';
  return (
    <button
      onClick={onClick}
      className={'bg-gray-900 border border-gray-800 rounded-2xl p-4 text-left w-full transition-colors ' + (onClick ? 'hover:border-gray-600 cursor-pointer' : 'cursor-default')}
    >
      <p className="text-gray-500 text-xs font-bold mb-1 uppercase tracking-wide">{label}</p>
      <p className={'text-2xl font-black ' + c}>{value}</p>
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

function BarChart({ data, valueKey, labelKey, color, formatValue }) {
  const c = color || 'bg-orange-500';
  const maxVal = Math.max.apply(null, data.map(function(d) { return d[valueKey] || 0; }).concat([1]));
  return (
    <div className="space-y-1.5">
      {data.map(function(d, i) {
        return (
          <div key={i} className="flex items-center gap-2">
            <span className="text-gray-500 text-xs w-20 shrink-0 text-right">{d[labelKey]}</span>
            <div className="flex-1 bg-gray-800 rounded-full h-2 overflow-hidden">
              <div className={'h-full ' + c + ' rounded-full transition-all'} style={{ width: (maxVal ? (d[valueKey] / maxVal) * 100 : 0) + '%' }} />
            </div>
            <span className="text-gray-400 text-xs w-16 text-right shrink-0">
              {formatValue ? formatValue(d[valueKey]) : fmt(d[valueKey])}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function MiniLineChart({ data, valueKey }) {
  if (!data || data.length < 2) return <div className="h-20 flex items-center justify-center text-gray-700 text-xs">Not enough data</div>;
  const vals   = data.map(function(d) { return d[valueKey] || 0; });
  const maxVal = Math.max.apply(null, vals.concat([1]));
  const W = 400, H = 60, pad = 4;
  const pts = vals.map(function(v, i) {
    const x = pad + (i / (vals.length - 1)) * (W - 2 * pad);
    const y = H - pad - ((v / maxVal) * (H - 2 * pad));
    return x + ',' + y;
  }).join(' ');
  return (
    <svg width="100%" viewBox={'0 0 ' + W + ' ' + H} preserveAspectRatio="none" className="h-20">
      <polyline fill="none" stroke="#f97316" strokeWidth="2" strokeLinejoin="round" points={pts} />
      <polyline fill="url(#grad)" stroke="none" points={pad + ',' + H + ' ' + pts + ' ' + (W - pad) + ',' + H} />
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
  const max = Math.max.apply(null, hourlyData.map(function(h) { return h.orders; }).concat([1]));
  const hours = ['12a','1','2','3','4','5','6','7','8','9','10','11','12p','1','2','3','4','5','6','7','8','9','10','11'];
  let peakIdx = 0;
  hourlyData.forEach(function(h, i) { if (h.orders > hourlyData[peakIdx].orders) peakIdx = i; });
  return (
    <div className="space-y-1">
      <div className="flex gap-0.5">
        {hourlyData.map(function(h, i) {
          const intensity = max ? h.orders / max : 0;
          const bg = intensity === 0 ? 'bg-gray-800' : intensity < 0.33 ? 'bg-orange-900/60' : intensity < 0.66 ? 'bg-orange-600/80' : 'bg-orange-400';
          return (
            <div key={i} className="flex-1 flex flex-col items-center gap-0.5">
              <div className={'w-full h-6 rounded-sm ' + bg} title={hours[i] + ': ' + h.orders + ' orders'} />
            </div>
          );
        })}
      </div>
      <div className="flex gap-0.5">
        {hours.map(function(h, i) {
          return <div key={i} className="flex-1 text-center text-gray-700" style={{ fontSize: '8px' }}>{i % 3 === 0 ? h : ''}</div>;
        })}
      </div>
      <p className="text-gray-600 text-xs">Peak hour: {hours[peakIdx]} (Nigeria time)</p>
    </div>
  );
}

function FunnelViz({ funnel }) {
  if (!funnel) return null;
  const total = (funnel[0] && funnel[0].count) ? funnel[0].count : 1;
  return (
    <div className="space-y-1.5">
      {funnel.map(function(f, i) {
        const w = total ? (f.count / total) * 100 : 0;
        return (
          <div key={i} className="flex items-center gap-3">
            <span className={'text-xs w-28 shrink-0 capitalize ' + (STATUS_COLORS[f.status] || 'text-gray-400')}>
              {f.status.replace(/_/g, ' ')}
            </span>
            <div className="flex-1 bg-gray-800 rounded-full h-2">
              <div className={'h-full rounded-full ' + (f.status === 'cancelled' ? 'bg-red-600' : f.status === 'delivered' ? 'bg-green-500' : 'bg-orange-500')} style={{ width: w + '%' }} />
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
  const sorted = vendors.slice().sort(function(a, b) { return (b[sort] || 0) - (a[sort] || 0); });
  const cols = [
    { key: 'grossRevenue',   label: 'Revenue',     fn: fmtN },
    { key: 'confirmRate',    label: 'Confirm %',   fn: pct },
    { key: 'avgConfirmMins', label: 'Avg confirm', fn: function(v) { return v != null ? v + 'm' : '\u2014'; } },
    { key: 'issueRate',      label: 'Issue %',     fn: pct },
    { key: 'margin',         label: 'Our margin',  fn: fmtN },
  ];
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="text-gray-600 border-b border-gray-800">
            <th className="text-left py-2 pr-3 font-bold">Vendor</th>
            {cols.map(function(c) {
              return (
                <th key={c.key}
                  className={'text-right py-2 px-2 font-bold cursor-pointer transition-colors ' + (sort === c.key ? 'text-orange-400' : 'hover:text-gray-400')}
                  onClick={function() { setSort(c.key); }}>{c.label}</th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map(function(v) {
            return (
              <tr key={v.id} className="border-b border-gray-900 hover:bg-gray-900/50">
                <td className="py-2 pr-3">
                  <p className="font-bold text-white">{v.name}</p>
                  <p className="text-gray-600">{v.city} · {v.category}</p>
                </td>
                {cols.map(function(c) {
                  const isIssue   = c.key === 'issueRate'   && (v[c.key] || 0) > 15;
                  const isGood    = c.key === 'confirmRate' && (v[c.key] || 0) > 80;
                  return (
                    <td key={c.key} className={'text-right px-2 py-2 ' + (isIssue ? 'text-red-400' : isGood ? 'text-green-400' : 'text-gray-300')}>
                      {c.fn(v[c.key])}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function AnalyticsDashboard() {
  const router = useRouter();
  const [data,    setData]    = useState(null);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState('');
  const [from, setFrom] = useState(function() { return new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10); });
  const [to,   setTo]   = useState(function() { return new Date().toISOString().slice(0, 10); });
  const [tab,  setTab]  = useState('overview');

  const load = useCallback(function() {
    setLoading(true); setError('');
    fetch('/api/admin/analytics?from=' + from + '&to=' + to, { credentials: 'include' })
      .then(function(r) {
        if (r.status === 401) { router.push('/admin/login'); return null; }
        if (!r.ok) throw new Error('Failed');
        return r.json();
      })
      .then(function(d) {
        if (!d) return;
        setData(d);
        setLoading(false);
      })
      .catch(function() {
        setError('Could not load analytics. Check your connection and try again.');
        setLoading(false);
      });
  }, [from, to, router]);

  useEffect(function() { load(); }, [load]);

  const isSuperAdmin      = data && data.meta && data.meta.role === 'super';
  const overview          = (data && data.overview)          || {};
  const dailyTrend        = (data && data.dailyTrend)        || [];
  const hourlyHeatmap     = (data && data.hourlyHeatmap)     || null;
  const funnel            = (data && data.funnel)            || null;
  const cohort            = (data && data.cohort)            || {};
  const topCustomers      = (data && data.topCustomers)      || [];
  const vendorPerformance = (data && data.vendorPerformance) || [];
  const zoneBreakdown     = (data && data.zoneBreakdown)     || null;
  const riderPerformance  = (data && data.riderPerformance)  || [];
  const metaZone          = (data && data.meta && data.meta.zone) || 'all';

  const riderTimes = riderPerformance.map(function(r) { return r.avgDeliveryMins; }).filter(Boolean);
  const avgRiderTime = riderTimes.length
    ? Math.round(riderTimes.reduce(function(a, b) { return a + b; }, 0) / riderTimes.length) + 'm'
    : '\u2014';

  const topRider   = riderPerformance[0] || null;
  const firstTrend = dailyTrend[0] || null;
  const lastTrend  = dailyTrend[dailyTrend.length - 1] || null;

  const tabs = [
    { id: 'overview',  label: 'Overview' },
    { id: 'customers', label: 'Customers' },
    { id: 'vendors',   label: 'Merchants' },
    { id: 'riders',    label: 'Riders' },
    { id: 'ops',       label: 'Ops' },
    { id: 'behavior',  label: 'Behavior \u2197', external: true },
  ];

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <header className="border-b border-gray-800 px-6 py-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button onClick={function() { router.push('/admin/dashboard'); }} className="text-gray-500 hover:text-white text-xs font-black">&larr; Dashboard</button>
          <span className="text-gray-700">|</span>
          <span className="font-black text-sm">Analytics</span>
          {metaZone !== 'all' && (
            <span className="text-xs bg-orange-900/40 text-orange-400 px-2 py-0.5 rounded-full font-bold">{metaZone}</span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 text-xs">
            <input type="date" value={from} onChange={function(e) { setFrom(e.target.value); }} className="bg-gray-900 border border-gray-800 text-gray-300 px-2 py-1.5 rounded-lg outline-none text-xs" />
            <span className="text-gray-600">&rarr;</span>
            <input type="date" value={to} onChange={function(e) { setTo(e.target.value); }} className="bg-gray-900 border border-gray-800 text-gray-300 px-2 py-1.5 rounded-lg outline-none text-xs" />
            <button onClick={load} className="bg-orange-600 hover:bg-orange-500 text-white font-black px-3 py-1.5 rounded-lg transition-colors">Go</button>
          </div>
        </div>
      </header>

      <div className="border-b border-gray-800 px-6 flex gap-1 overflow-x-auto">
        {tabs.map(function(t) {
          if (t.external) {
            return (
              <button key={t.id}
                onClick={function() { router.push('/admin/analytics/behavior'); }}
                className="py-3 px-4 text-xs font-black transition-colors border-b-2 border-transparent text-purple-400 hover:text-purple-300 whitespace-nowrap">
                {t.label}
              </button>
            );
          }
          return (
            <button key={t.id} onClick={function() { setTab(t.id); }}
              className={'py-3 px-4 text-xs font-black transition-colors border-b-2 whitespace-nowrap ' + (tab === t.id ? 'border-orange-500 text-white' : 'border-transparent text-gray-600 hover:text-gray-400')}>
              {t.label}
            </button>
          );
        })}
      </div>

      <main className="max-w-5xl mx-auto px-4 py-8 space-y-10">
        {loading && (
          <div className="flex items-center justify-center py-20">
            <div className="w-6 h-6 border-2 border-orange-500 border-t-transparent rounded-full animate-spin" />
          </div>
        )}
        {error && <p className="text-red-400 text-center py-12">{error}</p>}

        {!loading && !error && data && (
          <div>
            {tab === 'overview' && (
              <div className="space-y-8">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <KpiCard label="Total orders"    value={fmt(overview.totalOrders)}    sub={(firstTrend && firstTrend.date) + ' \u2192 ' + (lastTrend && lastTrend.date)} color="text-orange-400" />
                  <KpiCard label="GMV"             value={fmtN(overview.gmv)}           sub={'Delivered: ' + fmtN(overview.deliveredGmv)} color="text-green-400" />
                  <KpiCard label="Instadal margin" value={fmtN(overview.instadalMargin)} sub={pct(overview.marginRate) + ' of GMV'} color="text-blue-400" />
                  <KpiCard label="Avg order value" value={fmtN(overview.avgOrderValue)} sub={'Delivery rate: ' + pct(overview.deliveryRate)} color="text-yellow-400" />
                </div>

                <Section title="Order trend">
                  <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5">
                    <MiniLineChart data={dailyTrend} valueKey="orders" />
                    <div className="mt-2 flex justify-between text-gray-700 text-xs">
                      <span>{firstTrend && firstTrend.date}</span>
                      <span>{lastTrend && lastTrend.date}</span>
                    </div>
                  </div>
                </Section>

                <Section title="Order funnel">
                  <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5">
                    <FunnelViz funnel={funnel} />
                  </div>
                </Section>

                {isSuperAdmin && zoneBreakdown && (
                  <Section title="Zone breakdown">
                    <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5">
                      <BarChart data={zoneBreakdown} valueKey="orders" labelKey="zone" color="bg-purple-500" />
                    </div>
                  </Section>
                )}
              </div>
            )}

            {tab === 'customers' && (
              <div className="space-y-8">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <KpiCard label="Total customers"  value={fmt(cohort.total)}      color="text-blue-400" />
                  <KpiCard label="Repeat customers" value={fmt(cohort.repeat)}     sub={pct(cohort.repeatRate) + ' repeat rate'} color="text-green-400" />
                  <KpiCard label="One-time"         value={fmt(cohort.oneTime)}    color="text-gray-400" />
                  <KpiCard label="Repeat rate"      value={pct(cohort.repeatRate)} sub="Target: 40%+" color={(cohort.repeatRate || 0) >= 40 ? 'text-green-400' : 'text-yellow-400'} />
                </div>

                <Section title="Peak order hours">
                  <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5">
                    <HeatmapRow hourlyData={hourlyHeatmap} />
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
                        {topCustomers.map(function(c, i) {
                          return (
                            <tr key={i} className="border-b border-gray-900 hover:bg-gray-900/50">
                              <td className="py-2">
                                <p className="font-bold text-white">{c.name || 'Unknown'}</p>
                                <p className="text-gray-600">{c.phone}</p>
                              </td>
                              <td className="text-right px-3 text-orange-400 font-black">{c.orders}</td>
                              <td className="text-right text-green-400 font-black">{fmtN(c.ltv)}</td>
                            </tr>
                          );
                        })}
                        {topCustomers.length === 0 && (
                          <tr><td colSpan={3} className="text-center text-gray-600 py-6">No customer data yet</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </Section>
              </div>
            )}

            {tab === 'vendors' && (
              <div className="space-y-8">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <KpiCard label="Active merchants" value={fmt(vendorPerformance.length)} color="text-green-400" />
                  <KpiCard label="Vendor payouts"   value={fmtN(overview.vendorPayout)}   sub="Total owed this period" color="text-yellow-400" />
                  <KpiCard label="Our cut"          value={fmtN(overview.instadalMargin)}  sub={pct(overview.marginRate)} color="text-blue-400" />
                </div>
                <Section title="Merchant performance" action={<span className="text-gray-600 text-xs">Click column to sort</span>}>
                  <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5">
                    <VendorTable vendors={vendorPerformance} />
                  </div>
                </Section>
              </div>
            )}

            {tab === 'riders' && (
              <div className="space-y-8">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <KpiCard label="Active riders" value={fmt(riderPerformance.length)} color="text-cyan-400" />
                  <KpiCard label="Top scorer"    value={topRider ? topRider.name : '\u2014'} sub={topRider ? ('Score: ' + topRider.score + '/100') : ''} color="text-green-400" />
                  <KpiCard label="Avg delivery"  value={avgRiderTime} color="text-yellow-400" />
                </div>
                <Section title="Rider performance scores">
                  <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5">
                    {riderPerformance.length === 0 ? (
                      <p className="text-gray-600 text-sm text-center py-4">No rider data for this period.</p>
                    ) : (
                      <div className="space-y-4">
                        {riderPerformance.map(function(r) {
                          const sc = r.score >= 80 ? 'text-green-400' : r.score >= 60 ? 'text-yellow-400' : 'text-red-400';
                          const bc = r.score >= 80 ? 'bg-green-500'  : r.score >= 60 ? 'bg-yellow-500'  : 'bg-red-500';
                          const sp = r.avgDeliveryMins ? (r.avgDeliveryMins <= 30 ? 'Excellent' : r.avgDeliveryMins <= 45 ? 'Good' : 'Slow') : 'N/A';
                          return (
                            <div key={r.id} className="space-y-1.5">
                              <div className="flex items-center justify-between">
                                <div>
                                  <p className="text-sm font-black text-white">{r.name}</p>
                                  <p className="text-xs text-gray-500">{r.zone || 'All zones'} · {r.delivered}/{r.assigned} delivered · {r.avgDeliveryMins ? ('avg ' + r.avgDeliveryMins + 'm') : 'no times yet'}</p>
                                </div>
                                <div className="text-right">
                                  <span className={'text-lg font-black ' + sc}>{r.score}</span>
                                  <p className="text-gray-600 text-[10px]">/100</p>
                                </div>
                              </div>
                              <div className="bg-gray-800 rounded-full h-2">
                                <div className={'h-full rounded-full transition-all ' + bc} style={{ width: r.score + '%' }} />
                              </div>
                              <div className="flex gap-4 text-[10px] text-gray-600">
                                <span>Completion: <span className="text-gray-400 font-bold">{r.completionRate}%</span></span>
                                <span>Speed: <span className="text-gray-400 font-bold">{sp}</span></span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </Section>
              </div>
            )}

            {tab === 'ops' && (
              <div className="space-y-8">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <KpiCard label="Delivered"   value={fmt(overview.deliveredOrders)} sub={pct(overview.deliveryRate)} color="text-green-400" />
                  <KpiCard label="Cancelled"   value={fmt(overview.cancelledOrders)} color="text-red-400" />
                  <KpiCard label="In progress" value={fmt((overview.totalOrders || 0) - (overview.deliveredOrders || 0) - (overview.cancelledOrders || 0))} color="text-orange-400" />
                  <KpiCard label="Total GMV"   value={fmtN(overview.gmv)} color="text-white" />
                </div>
                <Section title="Order funnel">
                  <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5">
                    <FunnelViz funnel={funnel} />
                  </div>
                </Section>
                <Section title="Revenue by day (GMV)">
                  <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5">
                    <BarChart data={dailyTrend.slice(-14)} valueKey="gmv" labelKey="date" color="bg-green-600" formatValue={fmtN} />
                  </div>
                </Section>
                <Section title="Peak order hours">
                  <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5">
                    <HeatmapRow hourlyData={hourlyHeatmap} />
                  </div>
                </Section>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
