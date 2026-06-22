"use client";
import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';

export const dynamic = 'force-dynamic';

const fmt = (n) => Number(n || 0).toLocaleString('en-NG');

function KpiCard({ label, value, sub, color = 'text-white' }) {
  return (
    <div className="bg-gray-900 border border-gray-800 rounded-2xl p-4">
      <p className="text-gray-500 text-xs font-bold mb-1 uppercase tracking-wide">{label}</p>
      <p className={`text-2xl font-black ${color}`}>{value}</p>
      {sub && <p className="text-gray-500 text-xs mt-1">{sub}</p>}
    </div>
  );
}

function Section({ title, children }) {
  return (
    <div className="space-y-3">
      <h2 className="text-sm font-black text-gray-400 uppercase tracking-widest">{title}</h2>
      {children}
    </div>
  );
}

function RankedList({ items, formatValue, emptyLabel = 'No data yet' }) {
  if (!items || items.length === 0) {
    return <p className="text-gray-600 text-xs py-6 text-center">{emptyLabel}</p>;
  }
  const max = Math.max(...items.map(i => i.count), 1);
  return (
    <div className="space-y-1.5">
      {items.map((i, idx) => (
        <div key={idx} className="flex items-center gap-2">
          <span className="text-gray-500 text-xs w-6 shrink-0 text-right">{idx + 1}</span>
          <span className="text-gray-300 text-xs flex-1 truncate" title={i.key}>{i.key}</span>
          <div className="w-24 bg-gray-800 rounded-full h-2 overflow-hidden shrink-0">
            <div className="h-full bg-orange-500 rounded-full" style={{ width: `${(i.count / max) * 100}%` }} />
          </div>
          <span className="text-gray-400 text-xs w-10 text-right shrink-0">{formatValue ? formatValue(i.count) : fmt(i.count)}</span>
        </div>
      ))}
    </div>
  );
}

function FunnelViz({ funnel }) {
  if (!funnel || funnel.length === 0) return null;
  const max = funnel[0]?.count || 1;
  return (
    <div className="space-y-2">
      {funnel.map((f, i) => {
        const pct = max ? Math.round((f.count / max) * 100) : 0;
        const dropFromPrev = i > 0 && funnel[i - 1].count
          ? Math.round((1 - f.count / funnel[i - 1].count) * 100)
          : null;
        return (
          <div key={i}>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="text-gray-300 font-bold">{f.stage}</span>
              <span className="text-gray-400">
                {fmt(f.count)}{dropFromPrev !== null && dropFromPrev > 0 && (
                  <span className="text-red-400 ml-2">−{dropFromPrev}%</span>
                )}
              </span>
            </div>
            <div className="bg-gray-800 rounded-full h-3 overflow-hidden">
              <div className="h-full bg-orange-500 rounded-full transition-all" style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function MiniLineChart({ data, keys }) {
  if (!data || data.length < 2) return <div className="h-24 flex items-center justify-center text-gray-700 text-xs">Not enough data yet</div>;
  const colors = { pageViews: '#f97316', sessions: '#60a5fa', searches: '#34d399', purchases: '#f472b6' };
  const allVals = keys.flatMap(k => data.map(d => d[k] || 0));
  const maxVal = Math.max(...allVals, 1);
  const W = 600, H = 90, pad = 4;
  return (
    <svg width="100%" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-24">
      {keys.map(k => {
        const pts = data.map((d, i) => {
          const x = pad + (i / (data.length - 1)) * (W - 2 * pad);
          const y = H - pad - ((d[k] || 0) / maxVal) * (H - 2 * pad);
          return `${x},${y}`;
        }).join(' ');
        return <polyline key={k} fill="none" stroke={colors[k] || '#999'} strokeWidth="2" strokeLinejoin="round" points={pts} />;
      })}
    </svg>
  );
}

export default function BehaviorAnalyticsPage() {
  const router = useRouter();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [from, setFrom] = useState(() => new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10));
  const [to, setTo]     = useState(() => new Date().toISOString().slice(0, 10));

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const r = await fetch(`/api/admin/analytics/behavior?from=${from}&to=${to}`);
      if (r.status === 401) { router.push('/admin/login'); return; }
      if (!r.ok) throw new Error('Failed');
      setData(await r.json());
    } catch {
      setError('Could not load behavior analytics.');
    } finally {
      setLoading(false);
    }
  }, [from, to, router]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <header className="border-b border-gray-800 px-6 py-4 flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <button onClick={() => router.push('/admin/analytics')} className="text-gray-500 hover:text-white text-xs font-black">← Analytics</button>
          <span className="text-gray-700">|</span>
          <span className="font-black text-sm">Behavior</span>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <input type="date" value={from} onChange={e => setFrom(e.target.value)} className="bg-gray-900 border border-gray-800 text-gray-300 px-2 py-1.5 rounded-lg outline-none text-xs" />
          <span className="text-gray-600">→</span>
          <input type="date" value={to} onChange={e => setTo(e.target.value)} className="bg-gray-900 border border-gray-800 text-gray-300 px-2 py-1.5 rounded-lg outline-none text-xs" />
          <button onClick={load} className="bg-orange-600 hover:bg-orange-500 text-white font-black px-3 py-1.5 rounded-lg transition-colors">Go</button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-8 space-y-10">
        {loading && (
          <div className="flex items-center justify-center py-20">
            <div className="w-6 h-6 rounded-full border-2 border-orange-500 border-t-transparent animate-spin" />
          </div>
        )}
        {error && <p className="text-red-400 text-sm text-center py-10">{error}</p>}

        {data && !loading && (
          <>
            <Section title="Overview">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <KpiCard label="Sessions" value={fmt(data.overview.totalSessions)} sub={`${from} → ${to}`} />
                <KpiCard label="Page Views" value={fmt(data.overview.totalPageViews)} />
                <KpiCard label="Searches" value={fmt(data.overview.totalSearches)} sub="search box + Dal chat" />
                <KpiCard label="Sessions That Purchased" value={fmt(data.overview.totalPurchaseEvents)} color="text-green-400" />
                <KpiCard label="App Install Prompts Shown" value={fmt(data.overview.installPrompted)} />
                <KpiCard label="App Installs" value={fmt(data.overview.installAccepted)} sub={`${data.overview.installConversionRate}% conversion`} color="text-blue-400" />
              </div>
            </Section>

            <Section title="Activity Trend">
              <div className="bg-gray-900 border border-gray-800 rounded-2xl p-4">
                <MiniLineChart data={data.dailyTrend} keys={['pageViews', 'sessions', 'searches', 'purchases']} />
                <div className="flex gap-4 mt-3 text-[10px] flex-wrap">
                  <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-orange-500" /> Page views</span>
                  <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-blue-400" /> Sessions</span>
                  <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-green-400" /> Searches</span>
                  <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-pink-400" /> Purchases</span>
                </div>
              </div>
            </Section>

            <Section title="Conversion Funnel">
              <div className="bg-gray-900 border border-gray-800 rounded-2xl p-4">
                <FunnelViz funnel={data.funnel} />
              </div>
            </Section>

            <div className="grid sm:grid-cols-2 gap-6">
              <Section title="What People Search For">
                <div className="bg-gray-900 border border-gray-800 rounded-2xl p-4">
                  <RankedList items={data.topSearches} emptyLabel="No searches logged yet" />
                </div>
              </Section>

              <Section title="Where Traffic Comes From">
                <div className="bg-gray-900 border border-gray-800 rounded-2xl p-4">
                  <RankedList items={data.trafficSources} emptyLabel="No sessions yet" />
                </div>
              </Section>

              <Section title="Most Clicked Vendors">
                <div className="bg-gray-900 border border-gray-800 rounded-2xl p-4">
                  <RankedList items={data.topVendorClicks} emptyLabel="No vendor clicks logged yet" />
                </div>
              </Section>

              <Section title="Most Clicked Products">
                <div className="bg-gray-900 border border-gray-800 rounded-2xl p-4">
                  <RankedList items={data.topProductClicks} emptyLabel="No product clicks logged yet" />
                </div>
              </Section>

              <Section title="Most Clicked Categories">
                <div className="bg-gray-900 border border-gray-800 rounded-2xl p-4">
                  <RankedList items={data.topCategoryClicks} emptyLabel="No category clicks logged yet" />
                </div>
              </Section>

              <Section title="Campaigns (UTM)">
                <div className="bg-gray-900 border border-gray-800 rounded-2xl p-4">
                  <RankedList items={data.topCampaigns} emptyLabel="No tagged campaign links used yet — add ?utm_campaign=... to links you share" />
                </div>
              </Section>

              <Section title="Most Visited Pages">
                <div className="bg-gray-900 border border-gray-800 rounded-2xl p-4">
                  <RankedList items={data.topPages} emptyLabel="No page views yet" />
                </div>
              </Section>

              <Section title="Cities (Sessions)">
                <div className="bg-gray-900 border border-gray-800 rounded-2xl p-4">
                  <RankedList items={data.topCities} emptyLabel="No sessions yet" />
                </div>
              </Section>
            </div>

            <Section title="Devices">
              <div className="bg-gray-900 border border-gray-800 rounded-2xl p-4 flex gap-6 flex-wrap">
                {Object.entries(data.deviceBreakdown || {}).map(([device, count]) => (
                  <div key={device} className="text-center">
                    <p className="text-2xl font-black">{fmt(count)}</p>
                    <p className="text-gray-500 text-xs uppercase font-bold">{device}</p>
                  </div>
                ))}
                {Object.keys(data.deviceBreakdown || {}).length === 0 && (
                  <p className="text-gray-600 text-xs">No data yet</p>
                )}
              </div>
            </Section>

            <p className="text-gray-600 text-[10px] text-center pb-6">
              Tracking starts from when this update went live — historical data before that isn&rsquo;t available.
            </p>
          </>
        )}
      </main>
    </div>
  );
}
