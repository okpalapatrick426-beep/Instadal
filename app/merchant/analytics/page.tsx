"use client";
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';

const back = <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>;

function fmt(n: number) { return '₦' + Math.round(n).toLocaleString(); }

function BarChart({ data }: { data: { date: string; revenue: number }[] }) {
  if (!data || data.length === 0) return <div className="h-32 flex items-center justify-center text-gray-600 text-xs">No data yet</div>;
  const max = Math.max(...data.map(d => d.revenue), 1);
  return (
    <div className="space-y-2">
      <div className="flex items-end gap-1.5 h-32">
        {data.map((d, i) => {
          const pct = (d.revenue / max) * 100;
          const label = new Date(d.date + 'T12:00:00').toLocaleDateString('en', { weekday: 'short' });
          return (
            <div key={i} className="flex-1 flex flex-col items-center gap-1 group relative">
              {d.revenue > 0 && (
                <div className="absolute -top-7 left-1/2 -translate-x-1/2 bg-gray-700 text-white text-[9px] font-black px-1.5 py-0.5 rounded whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity z-10">
                  {fmt(d.revenue)}
                </div>
              )}
              <div className="w-full rounded-t-md bg-gray-800 relative" style={{ height: '100px' }}>
                <div className="absolute bottom-0 left-0 right-0 rounded-t-md bg-orange-500 transition-all duration-700"
                  style={{ height: pct + '%', minHeight: d.revenue > 0 ? '4px' : '0' }} />
              </div>
              <span className="text-[9px] text-gray-500 font-bold">{label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function PeakHoursChart({ data }: { data: { hour: number; count: number }[] }) {
  if (!data || data.length === 0) return <div className="h-16 flex items-center justify-center text-gray-600 text-xs">No data yet</div>;
  const relevant = data.filter(d => d.hour >= 6 && d.hour <= 23);
  const max = Math.max(...relevant.map(d => d.count), 1);
  return (
    <div className="flex items-end gap-0.5 h-16">
      {relevant.map((d) => {
        const pct = (d.count / max) * 100;
        const isAM = d.hour < 12;
        return (
          <div key={d.hour} className="flex-1 flex flex-col items-center gap-0.5 group relative">
            {d.count > 0 && (
              <div className="absolute -top-6 left-1/2 -translate-x-1/2 bg-gray-700 text-white text-[8px] font-black px-1 py-0.5 rounded whitespace-nowrap opacity-0 group-hover:opacity-100 z-10">
                {d.hour > 12 ? d.hour - 12 : d.hour || 12}{isAM ? 'am' : 'pm'}: {d.count}
              </div>
            )}
            <div className="w-full rounded-t bg-gray-800 relative" style={{ height: '48px' }}>
              <div className="absolute bottom-0 left-0 right-0 rounded-t transition-all duration-700"
                style={{ height: pct + '%', minHeight: d.count > 0 ? '3px' : '0', background: pct > 70 ? '#f97316' : pct > 40 ? '#fb923c' : '#374151' }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function MerchantAnalytics() {
  const router = useRouter();
  const [stats, setStats]   = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/merchant/me')
      .then(r => { if (r.status === 401) { router.push('/merchant/login'); return null; } return r.json(); })
      .then(d => { if (!d) return; setStats(d.stats); setLoading(false); })
      .catch(() => setLoading(false));
  }, [router]);

  if (loading) return (
    <div className="min-h-screen bg-gray-950 flex items-center justify-center">
      <div className="w-8 h-8 border-2 border-orange-600 border-t-transparent rounded-full animate-spin" />
    </div>
  );

  const topItems    = stats?.topItems    || [];
  const dailyRev    = stats?.dailyRevenue || [];
  const peakHours   = stats?.peakHours   || [];
  const weekRev     = stats?.weekRevenue  || 0;
  const avgOrder    = stats?.avgOrderValue || 0;
  const completedCnt = stats?.completedCount || 0;

  const peakHour = peakHours.length > 0 ? peakHours.reduce((a: any, b: any) => a.count > b.count ? a : b, { hour: 0, count: 0 }) : null;
  const peakLabel = peakHour && peakHour.count > 0
    ? `${peakHour.hour > 12 ? peakHour.hour - 12 : peakHour.hour || 12}${peakHour.hour < 12 ? 'am' : 'pm'}`
    : '—';

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <header className="border-b border-gray-800 px-5 py-4 flex items-center gap-3 sticky top-0 bg-gray-950 z-10">
        <button onClick={() => router.push('/merchant/dashboard')} className="text-gray-400 hover:text-white p-1">{back}</button>
        <img src="/logo.jpeg" alt="Instadal" className="h-7 w-auto object-contain" />
        <span className="text-xs font-black tracking-widest text-gray-500 uppercase">Analytics</span>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-6 space-y-6">
        <div>
          <h1 className="text-xl font-black">Sales Analytics</h1>
          <p className="text-gray-500 text-xs mt-0.5">Last 7 days · updated live</p>
        </div>

        {/* Summary row */}
        <div className="grid grid-cols-3 gap-3">
          {[
            { label: 'Revenue',    value: fmt(weekRev),        color: 'text-orange-400' },
            { label: 'Avg Order',  value: fmt(avgOrder),       color: 'text-blue-400'   },
            { label: 'Completed',  value: String(completedCnt),color: 'text-green-400'  },
          ].map(c => (
            <div key={c.label} className="bg-gray-900 border border-gray-800 rounded-2xl p-4">
              <p className="text-[10px] text-gray-500 font-black uppercase tracking-widest mb-1">{c.label}</p>
              <p className={'text-lg font-black ' + c.color}>{c.value}</p>
            </div>
          ))}
        </div>

        {/* Daily Revenue Chart */}
        <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5 space-y-4">
          <p className="text-xs font-black text-gray-400 uppercase tracking-widest">Daily Revenue (7 days)</p>
          <BarChart data={dailyRev} />
          {dailyRev.length > 0 && (
            <p className="text-[10px] text-gray-600">Hover over bars to see exact amounts</p>
          )}
        </div>

        {/* Peak Hours */}
        <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-black text-gray-400 uppercase tracking-widest">Peak Hours (30 days)</p>
            {peakHour && peakHour.count > 0 && (
              <span className="text-[10px] font-black bg-orange-600/20 text-orange-400 px-2 py-1 rounded-lg">🔥 Busiest: {peakLabel}</span>
            )}
          </div>
          <PeakHoursChart data={peakHours} />
          <p className="text-[10px] text-gray-600">Orange = your busiest hours. Staff up then!</p>
        </div>

        {/* Top Items */}
        <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5 space-y-4">
          <p className="text-xs font-black text-gray-400 uppercase tracking-widest">🏆 Top Selling Items (7 days)</p>
          {topItems.length === 0 ? (
            <p className="text-gray-600 text-sm text-center py-4">No completed orders yet this week</p>
          ) : (
            <div className="space-y-3">
              {topItems.map((item: any, i: number) => {
                const maxCount = topItems[0]?.count || 1;
                const pct = (item.count / maxCount) * 100;
                return (
                  <div key={i} className="space-y-1">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className={'text-xs font-black ' + (i === 0 ? 'text-yellow-400' : i === 1 ? 'text-gray-400' : i === 2 ? 'text-orange-700' : 'text-gray-600')}>
                          #{i + 1}
                        </span>
                        <span className="text-sm font-bold text-white">{item.name}</span>
                      </div>
                      <div className="text-right">
                        <span className="text-xs font-black text-orange-400">{item.count}x</span>
                        <span className="text-[10px] text-gray-500 ml-1">{fmt(item.revenue)}</span>
                      </div>
                    </div>
                    <div className="h-1.5 bg-gray-800 rounded-full overflow-hidden">
                      <div className="h-full bg-orange-500 rounded-full transition-all duration-700" style={{ width: pct + '%' }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
