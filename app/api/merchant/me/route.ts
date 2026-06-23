export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { getVendorId } from '@/lib/checkMerchant';

export async function GET() {
  const vendorId = await getVendorId();
  if (!vendorId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: vendor } = await supabase
    .from('vendors')
    .select('id, name, email, phone, category, city, prep_time_minutes, payout_percentage')
    .eq('id', vendorId)
    .single();

  if (!vendor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const now = new Date();
  const todayStart = new Date(now); todayStart.setHours(0,0,0,0);
  const weekStart  = new Date(now); weekStart.setDate(now.getDate() - 7);
  const monthStart = new Date(now); monthStart.setDate(1); monthStart.setHours(0,0,0,0);

  const [
    { count: newOrders },
    { count: weekOrders },
    { count: liveProducts },
    { count: pendingProducts },
    { data: todaySlices },
    { data: weekSlices },
    { data: monthSlices },
    { data: allSlices },
    { data: payouts },
    { data: topItemsRaw },
  ] = await Promise.all([
    supabase.from('order_slices').select('*', { count: 'exact', head: true }).eq('vendor_id', vendorId).eq('status', 'sent'),
    supabase.from('order_slices').select('*', { count: 'exact', head: true }).eq('vendor_id', vendorId).gte('created_at', weekStart.toISOString()),
    supabase.from('products').select('*', { count: 'exact', head: true }).eq('vendor_id', vendorId).eq('status', 'approved'),
    supabase.from('products').select('*', { count: 'exact', head: true }).eq('vendor_id', vendorId).eq('status', 'pending_review'),
    // Revenue: today
    supabase.from('order_slices').select('subtotal, created_at').eq('vendor_id', vendorId).in('status', ['confirmed','ready','delivered']).gte('created_at', todayStart.toISOString()),
    // Revenue: this week
    supabase.from('order_slices').select('subtotal, created_at').eq('vendor_id', vendorId).in('status', ['confirmed','ready','delivered']).gte('created_at', weekStart.toISOString()),
    // Revenue: this month
    supabase.from('order_slices').select('subtotal, created_at').eq('vendor_id', vendorId).in('status', ['confirmed','ready','delivered']).gte('created_at', monthStart.toISOString()),
    // All completed slices for analytics (last 30 days)
    supabase.from('order_slices').select('subtotal, created_at, items, status').eq('vendor_id', vendorId).in('status', ['confirmed','ready','delivered']).gte('created_at', new Date(now.getTime() - 30*24*60*60*1000).toISOString()).order('created_at', { ascending: true }),
    // Payout history
    supabase.from('payouts').select('amount, created_at, period_start, period_end, note, is_processed').eq('vendor_id', vendorId).order('created_at', { ascending: false }).limit(20),
    // Products for top items calculation
    supabase.from('order_slices').select('items').eq('vendor_id', vendorId).in('status', ['confirmed','ready','delivered']).gte('created_at', weekStart.toISOString()),
  ]);

  const payoutPct = vendor.payout_percentage || 70;

  const todayRevenue  = (todaySlices  || []).reduce((s, r) => s + (r.subtotal || 0), 0);
  const weekRevenue   = (weekSlices   || []).reduce((s, r) => s + (r.subtotal || 0), 0);
  const monthRevenue  = (monthSlices  || []).reduce((s, r) => s + (r.subtotal || 0), 0);
  const todayEarning  = (todayRevenue  * payoutPct) / 100;
  const weekEarning   = (weekRevenue   * payoutPct) / 100;
  const monthEarning  = (monthRevenue  * payoutPct) / 100;

  const totalPaidOut  = (payouts || []).filter(p => p.is_processed).reduce((s, p) => s + (p.amount || 0), 0);
  const pendingPayout = Math.max(0, monthEarning - totalPaidOut);

  // Daily revenue chart — last 7 days
  const dailyMap: Record<string, number> = {};
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now); d.setDate(now.getDate() - i); d.setHours(0,0,0,0);
    dailyMap[d.toISOString().slice(0,10)] = 0;
  }
  (weekSlices || []).forEach(s => {
    const day = new Date(s.created_at).toISOString().slice(0,10);
    if (dailyMap[day] !== undefined) dailyMap[day] += s.subtotal || 0;
  });
  const dailyRevenue = Object.entries(dailyMap).map(([date, revenue]) => ({ date, revenue }));

  // Peak hours — last 30 days
  const hourMap: Record<number, number> = {};
  for (let h = 0; h < 24; h++) hourMap[h] = 0;
  (allSlices || []).forEach(s => {
    const h = new Date(s.created_at).getHours();
    hourMap[h] = (hourMap[h] || 0) + 1;
  });
  const peakHours = Object.entries(hourMap).map(([hour, count]) => ({ hour: parseInt(hour), count }));

  // Top selling items — last 7 days
  const itemCount: Record<string, { name: string; count: number; revenue: number }> = {};
  (topItemsRaw || []).forEach(slice => {
    (slice.items || []).forEach((item: any) => {
      const key = item.name || 'Unknown';
      if (!itemCount[key]) itemCount[key] = { name: key, count: 0, revenue: 0 };
      itemCount[key].count   += item.quantity || 1;
      itemCount[key].revenue += (item.price || 0) * (item.quantity || 1);
    });
  });
  const topItems = Object.values(itemCount).sort((a, b) => b.count - a.count).slice(0, 5);

  // Avg order value
  const completedCount = (weekSlices || []).length;
  const avgOrderValue  = completedCount > 0 ? weekRevenue / completedCount : 0;

  return NextResponse.json({
    vendor,
    stats: {
      newOrders, weekOrders, liveProducts, pendingProducts,
      todayRevenue, weekRevenue, monthRevenue,
      todayEarning, weekEarning, monthEarning,
      pendingPayout, totalPaidOut,
      avgOrderValue, completedCount,
      dailyRevenue, peakHours, topItems,
    },
    payouts: payouts || [],
  });
}
