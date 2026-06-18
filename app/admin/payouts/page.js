"use client";
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';

const icons = {
  back:    <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>,
  refresh: <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>,
  check:   <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5"/></svg>,
  bank:    <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><rect x="3" y="10" width="18" height="11" rx="1"/><path d="M3 10l9-7 9 7"/><line x1="12" y1="10" x2="12" y2="21"/></svg>,
  close:   <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></svg>,
  history: <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>,
};

const TABS = ['earnings', 'history'];

function formatDate(d) {
  if (!d) return '';
  return new Date(d).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' });
}

function todayISO() { return new Date().toISOString().split('T')[0]; }
function monthStartISO() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().split('T')[0];
}

export default function AdminPayouts() {
  const router = useRouter();
  const [tab, setTab] = useState('earnings');
  const [summary, setSummary] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [from, setFrom] = useState(monthStartISO());
  const [to, setTo] = useState(todayISO());
  const [payingOut, setPayingOut] = useState(null); // vendor summary object
  const [payoutNote, setPayoutNote] = useState('');
  const [processing, setProcessing] = useState(false);

  const fetchData = () => {
    setLoading(true);
    fetch('/api/admin/payouts?from=' + from + '&to=' + to)
      .then(r => { if (r.status === 401) { router.push('/admin/login'); return null; } return r.json(); })
      .then(d => {
        if (!d) return;
        setSummary(d.summary || []);
        setHistory(d.history || []);
        setLoading(false);
      });
  };

  useEffect(() => { fetchData(); }, []);

  const totalVendorEarnings = summary.reduce((s, v) => s + v.vendor_earning, 0);
  const totalInstadalMargin = summary.reduce((s, v) => s + v.instadal_margin, 0);
  const totalGross = summary.reduce((s, v) => s + v.gross_revenue, 0);

  const handleMarkPaid = async () => {
    if (!payingOut) return;
    setProcessing(true);
    const res = await fetch('/api/admin/payouts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        vendor_id: payingOut.id,
        amount: payingOut.vendor_earning,
        period_start: from,
        period_end: to,
        note: payoutNote,
      }),
    });
    setProcessing(false);
    if (res.ok) {
      setPayingOut(null);
      setPayoutNote('');
      fetchData();
    }
  };

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <header className="border-b border-gray-800 px-6 py-4 flex items-center justify-between sticky top-0 bg-gray-950 z-10">
        <div className="flex items-center gap-3">
          <button onClick={() => router.push('/admin/dashboard')} className="text-gray-400 hover:text-white">{icons.back}</button>
          <img src="/logo.jpeg" alt="Instadal" className="h-7 w-auto object-contain" />
          <span className="text-xs font-black tracking-widest text-gray-500 uppercase">Payouts</span>
        </div>
        <button onClick={fetchData} className="text-gray-400 hover:text-white p-1.5">{icons.refresh}</button>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-6 space-y-5">
        <div>
          <h1 className="text-xl font-black">Vendor Payouts</h1>
          <p className="text-gray-500 text-xs mt-0.5">Calculate and record payments to vendors</p>
        </div>

        {/* Date range filter */}
        <div className="bg-gray-900 border border-gray-800 rounded-2xl p-4 flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[130px]">
            <label className="block text-xs font-black text-gray-500 mb-1.5 uppercase tracking-widest">From</label>
            <input type="date" value={from} onChange={e => setFrom(e.target.value)}
              className="w-full bg-gray-800 border border-gray-700 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-orange-500" />
          </div>
          <div className="flex-1 min-w-[130px]">
            <label className="block text-xs font-black text-gray-500 mb-1.5 uppercase tracking-widest">To</label>
            <input type="date" value={to} onChange={e => setTo(e.target.value)}
              className="w-full bg-gray-800 border border-gray-700 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-orange-500" />
          </div>
          <button onClick={fetchData} className="bg-orange-600 hover:bg-orange-500 text-white text-xs font-black px-5 py-2.5 rounded-xl transition-colors">
            Calculate
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-2">
          {TABS.map(t => (
            <button key={t} onClick={() => setTab(t)}
              className={'text-xs font-black px-4 py-1.5 rounded-lg capitalize transition-colors ' + (tab === t ? 'bg-orange-600 text-white' : 'bg-gray-900 text-gray-500 hover:text-white')}>
              {t === 'earnings' ? 'Earnings' : 'Payout History'}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="text-center py-16 text-gray-600 text-sm">Calculating...</div>
        ) : tab === 'earnings' ? (
          <div className="space-y-4">
            {/* Summary totals */}
            {summary.length > 0 && (
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-gray-900 border border-gray-800 rounded-xl p-3 text-center">
                  <p className="text-[10px] text-gray-500 uppercase tracking-widest font-black mb-1">Gross</p>
                  <p className="text-sm font-black text-white">₦{totalGross.toLocaleString()}</p>
                </div>
                <div className="bg-gray-900 border border-gray-800 rounded-xl p-3 text-center">
                  <p className="text-[10px] text-gray-500 uppercase tracking-widest font-black mb-1">To Vendors</p>
                  <p className="text-sm font-black text-orange-400">₦{totalVendorEarnings.toLocaleString()}</p>
                </div>
                <div className="bg-gray-900 border border-gray-800 rounded-xl p-3 text-center">
                  <p className="text-[10px] text-gray-500 uppercase tracking-widest font-black mb-1">Instadal</p>
                  <p className="text-sm font-black text-green-400">₦{totalInstadalMargin.toLocaleString()}</p>
                </div>
              </div>
            )}

            {summary.length === 0 ? (
              <div className="text-center py-12">
                <p className="text-gray-600 text-sm">No completed orders in this period.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {summary.map(v => (
                  <div key={v.id} className="bg-gray-900 border border-gray-800 rounded-2xl p-4">
                    <div className="flex items-start justify-between gap-3 mb-3">
                      <div>
                        <p className="font-black text-sm text-white">{v.name}</p>
                        <p className="text-xs text-gray-500 mt-0.5">{v.payout_percentage}% payout rate</p>
                      </div>
                      <button
                        onClick={() => { setPayingOut(v); setPayoutNote(''); }}
                        className="bg-green-600 hover:bg-green-500 text-white text-xs font-black px-3 py-1.5 rounded-lg flex items-center gap-1 transition-colors shrink-0"
                      >
                        {icons.check} Mark Paid
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="bg-gray-800/60 rounded-lg p-2">
                        <p className="text-[9px] text-gray-500 uppercase tracking-widest font-black">Gross Revenue</p>
                        <p className="text-xs font-black text-white mt-0.5">₦{v.gross_revenue.toLocaleString()}</p>
                      </div>
                      <div className="bg-orange-900/20 border border-orange-800/30 rounded-lg p-2">
                        <p className="text-[9px] text-gray-500 uppercase tracking-widest font-black">Vendor Gets</p>
                        <p className="text-xs font-black text-orange-400 mt-0.5">₦{Math.round(v.vendor_earning).toLocaleString()}</p>
                      </div>
                      <div className="bg-green-900/20 border border-green-800/30 rounded-lg p-2">
                        <p className="text-[9px] text-gray-500 uppercase tracking-widest font-black">Instadal</p>
                        <p className="text-xs font-black text-green-400 mt-0.5">₦{Math.round(v.instadal_margin).toLocaleString()}</p>
                      </div>
                    </div>

                    {/* Bank details */}
                    {v.bank_name && (
                      <div className="mt-3 flex items-center gap-2 text-xs text-gray-500">
                        <span className="text-gray-600">{icons.bank}</span>
                        <span>{v.bank_name} · {v.account_number} · {v.account_name}</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          /* Payout history tab */
          <div className="space-y-3">
            {history.length === 0 ? (
              <div className="text-center py-12">
                <p className="text-gray-600 text-sm">No payouts recorded yet.</p>
              </div>
            ) : (
              history.map(p => (
                <div key={p.id} className="bg-gray-900 border border-gray-800 rounded-2xl p-4 flex items-center justify-between">
                  <div>
                    <p className="font-black text-sm text-white">{p.vendors && p.vendors.name}</p>
                    <p className="text-xs text-gray-500 mt-0.5">
                      {formatDate(p.period_start)} → {formatDate(p.period_end)}
                    </p>
                    {p.note && <p className="text-xs text-gray-600 mt-0.5 italic">{p.note}</p>}
                  </div>
                  <div className="text-right">
                    <p className="font-black text-orange-400 text-sm">₦{(p.amount || 0).toLocaleString()}</p>
                    <p className="text-[10px] text-gray-600 mt-0.5">{formatDate(p.processed_at)}</p>
                    <span className="text-[9px] font-black text-green-400 bg-green-900/30 px-2 py-0.5 rounded-md">PAID</span>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </main>

      {/* Mark Paid modal */}
      {payingOut && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-end sm:items-center justify-center p-4">
          <div className="bg-gray-900 border border-gray-800 rounded-3xl w-full max-w-md">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-800">
              <h2 className="font-black text-sm">Confirm Payout</h2>
              <button onClick={() => setPayingOut(null)} className="text-gray-500 hover:text-white">{icons.close}</button>
            </div>
            <div className="p-6 space-y-4">
              <div className="bg-green-900/20 border border-green-800/40 rounded-xl p-4 space-y-2">
                <p className="font-black text-white">{payingOut.name}</p>
                <div className="flex justify-between text-xs">
                  <span className="text-gray-500">Period</span>
                  <span className="text-white font-bold">{formatDate(from)} → {formatDate(to)}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-gray-500">Amount to pay</span>
                  <span className="text-orange-400 font-black text-sm">₦{Math.round(payingOut.vendor_earning).toLocaleString()}</span>
                </div>
                {payingOut.bank_name && (
                  <div className="flex justify-between text-xs border-t border-green-800/30 pt-2 mt-1">
                    <span className="text-gray-500">Bank</span>
                    <span className="text-white font-bold">{payingOut.bank_name} · {payingOut.account_number}</span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-black text-gray-500 mb-1.5 uppercase tracking-widest">Note (optional)</label>
                <input type="text" value={payoutNote} onChange={e => setPayoutNote(e.target.value)}
                  placeholder="e.g. Transferred via GTBank"
                  className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-green-500" />
              </div>

              <div className="flex gap-3">
                <button onClick={() => setPayingOut(null)} className="flex-1 bg-gray-800 text-gray-400 font-black text-sm py-3 rounded-xl">Cancel</button>
                <button onClick={handleMarkPaid} disabled={processing}
                  className="flex-1 bg-green-600 hover:bg-green-500 text-white font-black text-sm py-3 rounded-xl disabled:opacity-50 flex items-center justify-center gap-2 transition-colors">
                  {processing ? 'Recording...' : <>{icons.check} Confirm Paid</>}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
