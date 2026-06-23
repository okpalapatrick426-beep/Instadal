"use client";
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';

const back = <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>;

function fmt(n: number) { return '₦' + Math.round(n).toLocaleString(); }

export default function MerchantPayouts() {
  const router = useRouter();
  const [stats, setStats]   = useState<any>(null);
  const [payouts, setPayouts] = useState<any[]>([]);
  const [vendor, setVendor] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/merchant/me')
      .then(r => { if (r.status === 401) { router.push('/merchant/login'); return null; } return r.json(); })
      .then(d => {
        if (!d) return;
        setStats(d.stats);
        setVendor(d.vendor);
        setPayouts(d.payouts || []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [router]);

  if (loading) return (
    <div className="min-h-screen bg-gray-950 flex items-center justify-center">
      <div className="w-8 h-8 border-2 border-orange-600 border-t-transparent rounded-full animate-spin" />
    </div>
  );

  const monthRevenue  = stats?.monthRevenue  || 0;
  const monthEarning  = stats?.monthEarning  || 0;
  const pendingPayout = stats?.pendingPayout  || 0;
  const totalPaidOut  = stats?.totalPaidOut   || 0;
  const payoutPct     = vendor?.payout_percentage || 70;

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <header className="border-b border-gray-800 px-5 py-4 flex items-center gap-3 sticky top-0 bg-gray-950 z-10">
        <button onClick={() => router.push('/merchant/dashboard')} className="text-gray-400 hover:text-white p-1">{back}</button>
        <img src="/logo.jpeg" alt="Instadal" className="h-7 w-auto object-contain" />
        <span className="text-xs font-black tracking-widest text-gray-500 uppercase">Payouts</span>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-6 space-y-6">
        <div>
          <h1 className="text-xl font-black">Earnings & Payouts</h1>
          <p className="text-gray-500 text-xs mt-0.5">This month's breakdown</p>
        </div>

        {/* Payout rate banner */}
        <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-black text-gray-500 uppercase tracking-widest mb-1">Your Payout Rate</p>
            <p className="text-sm text-gray-400">You keep <span className="text-white font-black">{payoutPct}%</span> of every order</p>
            <p className="text-[10px] text-gray-600 mt-0.5">Instadal takes {100 - payoutPct}% for delivery & platform</p>
          </div>
          <span className="text-4xl font-black text-orange-400">{payoutPct}%</span>
        </div>

        {/* This month summary */}
        <div className="grid grid-cols-1 gap-3">
          <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5">
            <p className="text-xs font-black text-gray-500 uppercase tracking-widest mb-3">This Month</p>
            <div className="space-y-3">
              <div className="flex justify-between items-center py-2 border-b border-gray-800">
                <span className="text-sm text-gray-400">Gross Sales</span>
                <span className="text-sm font-black text-white">{fmt(monthRevenue)}</span>
              </div>
              <div className="flex justify-between items-center py-2 border-b border-gray-800">
                <span className="text-sm text-gray-400">Your Earnings ({payoutPct}%)</span>
                <span className="text-sm font-black text-green-400">{fmt(monthEarning)}</span>
              </div>
              <div className="flex justify-between items-center py-2 border-b border-gray-800">
                <span className="text-sm text-gray-400">Already Paid Out</span>
                <span className="text-sm font-black text-blue-400">{fmt(totalPaidOut)}</span>
              </div>
              <div className="flex justify-between items-center pt-1">
                <span className="text-sm font-black text-white">Pending Payout</span>
                <span className={'text-lg font-black ' + (pendingPayout > 0 ? 'text-orange-400' : 'text-gray-500')}>{fmt(pendingPayout)}</span>
              </div>
            </div>
          </div>
        </div>

        {pendingPayout > 0 && (
          <div className="bg-orange-900/20 border border-orange-700/40 rounded-2xl px-5 py-4">
            <p className="text-sm font-black text-orange-300">💳 {fmt(pendingPayout)} will be sent to your registered bank account.</p>
            <p className="text-[11px] text-orange-400/70 mt-1">Payouts are processed by Instadal admin. Contact support if overdue.</p>
          </div>
        )}

        {/* Payout History */}
        <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5 space-y-4">
          <p className="text-xs font-black text-gray-400 uppercase tracking-widest">Payout History</p>
          {payouts.length === 0 ? (
            <p className="text-gray-600 text-sm text-center py-6">No payouts recorded yet</p>
          ) : (
            <div className="space-y-3">
              {payouts.map((p: any, i: number) => (
                <div key={i} className="flex items-start justify-between py-3 border-b border-gray-800 last:border-0">
                  <div>
                    <p className="text-sm font-black text-white">{fmt(p.amount)}</p>
                    <p className="text-[10px] text-gray-500 mt-0.5">
                      {p.period_start && p.period_end
                        ? `${new Date(p.period_start).toLocaleDateString('en', { day: 'numeric', month: 'short' })} – ${new Date(p.period_end).toLocaleDateString('en', { day: 'numeric', month: 'short' })}`
                        : new Date(p.created_at).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </p>
                    {p.note && <p className="text-[10px] text-gray-600 mt-0.5">{p.note}</p>}
                  </div>
                  <span className={'text-[10px] font-black px-2 py-1 rounded-lg ' + (p.is_processed ? 'bg-green-900/40 text-green-400' : 'bg-yellow-900/40 text-yellow-400')}>
                    {p.is_processed ? '✓ Paid' : 'Pending'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Bank details reminder */}
        <div className="bg-gray-900 border border-gray-800 rounded-2xl px-5 py-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-black text-gray-400 uppercase tracking-widest mb-1">Bank Account</p>
            <p className="text-sm text-gray-300">Make sure your bank details are up to date</p>
          </div>
          <button onClick={() => router.push('/merchant/settings')} className="text-xs font-black text-orange-400 bg-orange-900/20 px-3 py-2 rounded-xl hover:bg-orange-900/40 transition-colors">
            Update
          </button>
        </div>
      </main>
    </div>
  );
}
