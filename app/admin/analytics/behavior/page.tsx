"use client";
import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';

const fmt = function(n) { return Number(n || 0).toLocaleString('en-NG'); };

function KpiCard({ label, value, sub, color }) {
  const c = color || 'text-white';
  return (
    <div className="bg-gray-900 border border-gray-800 rounded-2xl p-4">
      <p className="text-gray-500 text-xs font-bold mb-1 uppercase tracking-wide">{label}</p>
      <p className={'text-2xl font-black ' + c}>{value}</p>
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

function RankedList({ items, emptyLabel }) {
  const empty = emptyLabel || 'No data yet';
  if (!items || items.length === 0) {
    return <p className="text-gray-600 text-xs py-6 text-center">{empty}</p>;
  }
  const max = Math.max.apply(null, items.map(function(i) { return i.count; }).concat([1]));
  return (
    <div className="space-y-1.5">
      {items.map(function(item, idx) {
        return (
          <div key={idx} className="flex items-center gap-2">
            <span className="text-gray-500 text-xs w-6 shrink-0 text-right">{idx + 1}</span>
            <span className="text-gray-300 text-xs flex-1 truncate" title={item.key}>{item.key}</span>
            <div className="w-24 bg-gray-800 rounded-full h-2 overflow-hidden shrink-0">
              <div className="h-full bg-orange-500 rounded-full" style={{ width: ((item.count / max) * 100) + '%' }} />
            </div>
            <span className="text-gray-400 text-xs w-10 text-right shrink-0">{fmt(item.count)}</span>
          </div>
        );
      })}
    </div>
  );
}

function FunnelViz({ funnel }) {
  if (!funnel || funnel.length === 0) return null;
  const firstCount = (funnel[0] && funnel[0].count) ? funnel[0].count : 1;
  return (
    <div className="space-y-2">
      {funnel.map(function(f, i) {
        const pct = firstCount ? Math.round((f.count / firstCount) * 100) : 0;
        const prev = funnel[i - 1];
        const dropFromPrev = (i > 0 && prev && prev.count)
          ? Math.round((1 - f.count / prev.count) * 100)
          : null;
        return (
          <div key={i}>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="text-gray-300 font-bold">{f.stage}</span>
              <span className="text-gray-400">
                {fmt(f.count)}
                {dropFromPrev !== null && dropFromPrev > 0 && (
                  <span className="text-red-400 ml-2">-{dropFromPrev}%</span>
                )}
              </span>
            </div>
            <div className="bg-gray-800 rounded-full h-3 overflow-hidden">
              <div className="h-full bg-orange-500 rounded-full transition-all" style={{ width: pct + '%' }} />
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
  const allVals = [];
  keys.forEach(function(k) { data.forEach(function(d) { allVals.push(d[k] || 0); }); });
  const maxVal = Math.max.apply(null, allVals.concat([1]));
  const W = 600, H = 90, pad = 4;
  return (
    <svg width="100%" viewBox={'0 0 ' + W + ' ' + H} preserveAspectRatio="none" className="h-24">
      {keys.map(function(k) {
        const pts = data.map(function(d, i) {
          const x = pad + (i / (data.length - 1)) * (W - 2 * pad);
          const y = H - pad - ((d[k] || 0) / maxVal) * (H - 2 * pad);
          return x + ',' + y;
        }).join(' ');
        return <polyline key={k} fill="none" stroke={colors[k] || '#999'} strokeWidth="2" strokeLinejoin="round" points={pts} />;
      })}
    </svg>
  );
}

export default function BehaviorAnalyticsPage() {
  const router = useRouter();
  const [data,    setData]    = useState(null);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState('');
  const [from, setFrom] = useState(function() { return new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10); });
  const [to,   setTo]   = useState(function() { return new Date().toISOString().slice(0, 10); });

  const load = useCallback(function() {
    setLoading(true); setError('');
    fetch('/api/admin/analytics/behavior?from=' + from + '&to=' + to, { credentials: 'include' })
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
        setError('Could not load behavior analytics.');
        setLoading(false);
      });
  }, [from, to, router]);

  useEffect(function() { load(); }, [load]);

  // Safe accessors
  const overview         = (data && data.overview)         || {};
  const dailyTrend       = (data && data.dailyTrend)       || [];
  const funnel           = (data && data.funnel)           || [];
  const topSearches      = (data && data.topSearches)      || [];
  const trafficSources   = (data && data.trafficSources)   || [];
  const topVendorClicks  = (data && data.topVendorClicks)  || [];
  const topProductClicks = (data && data.topProductClicks) || [];
  const topCategoryClicks= (data && data.topCategoryClicks)|| [];
  const topCampaigns     = (data && data.topCampaigns)     || [];
  const topPages         = (data && data.topPages)         || [];
  const topCities        = (data && data.topCities)        || [];
  const deviceBreakdown  = (data && data.deviceBreakdown)  || {};

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <header className="border-b border-gray-800 px-6 py-4 flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <button onClick={function() { router.push('/admin/analytics'); }} className="text-gray-500 hover:text-white text-xs font-black">&larr; Analytics</button>
          <span className="text-gray-700">|</span>
          <span className="font-black text-sm">Behavior</span>
          <span className="text-[10px] bg-purple-900/40 text-purple-400 border border-purple-800/40 px-2 py-0.5 rounded-full font-black">User Activity</span>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <input type="date" value={from} onChange={function(e) { setFrom(e.target.value); }} className="bg-gray-900 border border-gray-800 text-gray-300 px-2 py-1.5 rounded-lg outline-none text-xs" />
          <span className="text-gray-600">&rarr;</span>
          <input type="date" value={to} onChange={function(e) { setTo(e.target.value); }} className="bg-gray-900 border border-gray-800 text-gray-300 px-2 py-1.5 rounded-lg outline-none text-xs" />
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
          <div className="space-y-10">
            <Section title="Overview">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <KpiCard label="Sessions"    value={fmt(overview.totalSessions)}   sub={from + ' \u2192 ' + to} color="text-orange-400" />
                <KpiCard label="Page Views"  value={fmt(overview.totalPageViews)}  color="text-blue-400" />
                <KpiCard label="Searches"    value={fmt(overview.totalSearches)}   sub="search box + Dal" color="text-green-400" />
                <KpiCard label="Purchased"   value={fmt(overview.totalPurchaseEvents)} color="text-green-400" />
                <KpiCard label="Install Prompts" value={fmt(overview.installPrompted)} color="text-gray-400" />
                <KpiCard label="App Installs" value={fmt(overview.installAccepted)} sub={overview.installConversionRate + '% conversion'} color="text-blue-400" />
              </div>
            </Section>

            <Section title="Activity Trend">
              <div className="bg-gray-900 border border-gray-800 rounded-2xl p-4">
                <MiniLineChart data={dailyTrend} keys={['pageViews', 'sessions', 'searches', 'purchases']} />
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
                <FunnelViz funnel={funnel} />
              </div>
            </Section>

            <div className="grid sm:grid-cols-2 gap-6">
              <Section title="What People Search For">
                <div className="bg-gray-900 border border-gray-800 rounded-2xl p-4">
                  <RankedList items={topSearches} emptyLabel="No searches logged yet" />
                </div>
              </Section>

              <Section title="Traffic Sources">
                <div className="bg-gray-900 border border-gray-800 rounded-2xl p-4">
                  <RankedList items={trafficSources} emptyLabel="No sessions yet" />
                </div>
              </Section>

              <Section title="Most Clicked Vendors">
                <div className="bg-gray-900 border border-gray-800 rounded-2xl p-4">
                  <RankedList items={topVendorClicks} emptyLabel="No vendor clicks yet" />
                </div>
              </Section>

              <Section title="Most Clicked Products">
                <div className="bg-gray-900 border border-gray-800 rounded-2xl p-4">
                  <RankedList items={topProductClicks} emptyLabel="No product clicks yet" />
                </div>
              </Section>

              <Section title="Most Clicked Categories">
                <div className="bg-gray-900 border border-gray-800 rounded-2xl p-4">
                  <RankedList items={topCategoryClicks} emptyLabel="No category clicks yet" />
                </div>
              </Section>

              <Section title="Campaigns (UTM)">
                <div className="bg-gray-900 border border-gray-800 rounded-2xl p-4">
                  <RankedList items={topCampaigns} emptyLabel="No UTM links used yet — add ?utm_campaign=... to links you share" />
                </div>
              </Section>

              <Section title="Most Visited Pages">
                <div className="bg-gray-900 border border-gray-800 rounded-2xl p-4">
                  <RankedList items={topPages} emptyLabel="No page views yet" />
                </div>
              </Section>

              <Section title="Cities (Sessions)">
                <div className="bg-gray-900 border border-gray-800 rounded-2xl p-4">
                  <RankedList items={topCities} emptyLabel="No sessions yet" />
                </div>
              </Section>
            </div>

            <Section title="Devices">
              <div className="bg-gray-900 border border-gray-800 rounded-2xl p-4 flex gap-6 flex-wrap">
                {Object.keys(deviceBreakdown).length === 0
                  ? <p className="text-gray-600 text-xs">No data yet</p>
                  : Object.entries(deviceBreakdown).map(function(entry) {
                      const device = entry[0];
                      const count  = entry[1];
                      return (
                        <div key={device} className="text-center">
                          <p className="text-2xl font-black">{fmt(count)}</p>
                          <p className="text-gray-500 text-xs uppercase font-bold">{device}</p>
                        </div>
                      );
                    })
                }
              </div>
            </Section>

            <p className="text-gray-600 text-[10px] text-center pb-6">
              Tracking starts from when this update went live — historical data before that isn&rsquo;t available.
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
