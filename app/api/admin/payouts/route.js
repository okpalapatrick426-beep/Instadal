import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { supabase } from '@/lib/supabase';

async function checkAdmin() {
  const cookieStore = await cookies();
  return cookieStore.get('admin_session')?.value === 'authenticated';
}

// GET — earnings summary per vendor for a date range + payout history
export async function GET(req) {
  if (!await checkAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const from = searchParams.get('from'); // ISO date string
  const to = searchParams.get('to');

  // Get all vendors
  const { data: vendors } = await supabase
    .from('vendors')
    .select('id, name, payout_percentage, bank_name, account_number, account_name')
    .eq('is_active', true)
    .order('name');

  // Get order slices in date range with status ready/confirmed (earned)
  let sliceQuery = supabase
    .from('order_slices')
    .select('vendor_id, subtotal, status, created_at')
    .in('status', ['ready', 'confirmed', 'seen']);

  if (from) sliceQuery = sliceQuery.gte('created_at', from);
  if (to) sliceQuery = sliceQuery.lte('created_at', to + 'T23:59:59');

  const { data: slices } = await sliceQuery;

  // Calculate earnings per vendor
  const earningsByVendor = {};
  (slices || []).forEach(s => {
    if (!earningsByVendor[s.vendor_id]) earningsByVendor[s.vendor_id] = 0;
    earningsByVendor[s.vendor_id] += s.subtotal || 0;
  });

  const summary = (vendors || []).map(v => {
    const grossRevenue = earningsByVendor[v.id] || 0;
    const payoutPct = v.payout_percentage || 70;
    const vendorEarning = (grossRevenue * payoutPct) / 100;
    const instadalMargin = grossRevenue - vendorEarning;
    return {
      ...v,
      gross_revenue: grossRevenue,
      vendor_earning: vendorEarning,
      instadal_margin: instadalMargin,
    };
  }).filter(v => v.gross_revenue > 0); // only show vendors with activity

  // Get payout history
  const { data: history } = await supabase
    .from('payouts')
    .select('*, vendors(name)')
    .order('created_at', { ascending: false })
    .limit(50);

  return NextResponse.json({ summary, history: history || [] });
}

// POST — mark a vendor payout as processed
export async function POST(req) {
  if (!await checkAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { vendor_id, amount, period_start, period_end, note } = await req.json();

  const { error } = await supabase
    .from('payouts')
    .insert({
      vendor_id,
      amount,
      period_start,
      period_end,
      note: note || '',
      is_processed: true,
      processed_at: new Date().toISOString(),
    });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}