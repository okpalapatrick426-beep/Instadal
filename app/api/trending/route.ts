export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { getVendorsWithProducts } from '@/lib/storefrontData';

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/trending?city=Awka&limit=10
//
// Returns:
//   - trendingMeals:    most ordered products in last 7 days
//   - topVendors:       best rated + most ordered vendors
//   - fastestVendors:   vendors with lowest avg delivery time
//   - peakHour:         busiest hour today (for "ordering now" social proof)
//   - comboSuggestions: "people who order X also get Y" pairs
// ─────────────────────────────────────────────────────────────────────────────

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const city  = searchParams.get('city') || 'Port Harcourt';
  const limit = parseInt(searchParams.get('limit') || '8');

  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const [
    { data: recentOrders },
    { data: recentRatings },
    { vendors }
  ] = await Promise.all([
    supabase.from('orders')
      .select('items, total_amount, city, created_at')
      .eq('city', city)
      .gte('created_at', weekAgo)
      .in('status', ['delivered', 'out_for_delivery', 'confirmed', 'ready'])
      .limit(500),
    supabase.from('order_ratings')
      .select('vendor_id, food_rating')
      .gte('created_at', weekAgo)
      .not('food_rating', 'is', null),
    getVendorsWithProducts(city),
  ]);

  // ── Count product orders ──────────────────────────────────────────────────
  const productCount: Record<string, { name: string; count: number; vendorId: string; revenue: number }> = {};
  const pairCount:    Record<string, number> = {}; // combo tracking
  const vendorOrderCount: Record<string, number> = {};

  for (const order of (recentOrders || [])) {
    const items = order.items || [];

    // Vendor order counts
    const seenVendors = new Set<string>();
    items.forEach((i: any) => {
      if (i.vendorId) seenVendors.add(i.vendorId);
    });
    seenVendors.forEach(v => { vendorOrderCount[v] = (vendorOrderCount[v] || 0) + 1; });

    // Product counts
    items.forEach((item: any) => {
      const key = item.id || item.name;
      if (!key) return;
      if (!productCount[key]) productCount[key] = { name: item.name, count: 0, vendorId: item.vendorId || '', revenue: 0 };
      productCount[key].count   += item.quantity || 1;
      productCount[key].revenue += (item.price || 0) * (item.quantity || 1);
    });

    // Pair tracking (combo suggestions)
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const pair = [items[i].name, items[j].name].sort().join('|||');
        pairCount[pair] = (pairCount[pair] || 0) + 1;
      }
    }
  }

  // ── Trending meals (most ordered this week) ───────────────────────────────
  const productMap: Record<string, any> = {};
  vendors.forEach(v => {
    (v.products || []).forEach((p: any) => {
      productMap[p.id] = { ...p, vendorId: v.id, vendorName: v.name, vendorStatus: v.status };
    });
  });

  const trendingMeals = Object.entries(productCount)
    .sort(([, a], [, b]) => b.count - a.count)
    .slice(0, limit)
    .map(([id, data]) => {
      const product = productMap[id];
      return {
        id,
        name:    data.name,
        orders:  data.count,
        product: product || null,
        vendorId: data.vendorId,
      };
    })
    .filter(m => m.product); // only show items still on the menu

  // ── Top vendors (rating + order volume hybrid score) ──────────────────────
  const vendorRatingMap: Record<string, { total: number; count: number }> = {};
  (recentRatings || []).forEach((r: any) => {
    if (!vendorRatingMap[r.vendor_id]) vendorRatingMap[r.vendor_id] = { total: 0, count: 0 };
    vendorRatingMap[r.vendor_id].total += r.food_rating;
    vendorRatingMap[r.vendor_id].count += 1;
  });

  const topVendors = vendors
    .map(v => {
      const ratingData = vendorRatingMap[v.id];
      const avgRating  = ratingData ? ratingData.total / ratingData.count : (v.avg_rating || 0);
      const orderVol   = vendorOrderCount[v.id] || 0;
      // Score: 60% rating (0-5 → 0-60) + 40% order volume (log scale)
      const score = avgRating * 12 + Math.min(40, Math.log1p(orderVol) * 10);
      return { ...v, avgRating: Math.round(avgRating * 10) / 10, orderVol, score };
    })
    .filter(v => v.status === 'open')
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ score, ...v }) => v);

  // ── Fastest vendors (by prep_time_minutes) ────────────────────────────────
  const fastestVendors = vendors
    .filter(v => v.status === 'open' && v.prep_time_minutes)
    .sort((a, b) => (a.prep_time_minutes || 99) - (b.prep_time_minutes || 99))
    .slice(0, 5)
    .map(v => ({ id: v.id, name: v.name, prep_time_minutes: v.prep_time_minutes, category: v.category, logo_url: v.logo_url }));

  // ── Combo suggestions ─────────────────────────────────────────────────────
  const combos = Object.entries(pairCount)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 5)
    .map(([pair, count]) => {
      const [a, b] = pair.split('|||');
      return { items: [a, b], orderedTogether: count };
    });

  // ── Peak hour (for social proof "X people ordering now") ─────────────────
  const hourBuckets: Record<number, number> = {};
  (recentOrders || []).forEach(o => {
    const h = (new Date(o.created_at).getUTCHours() + 1) % 24;
    hourBuckets[h] = (hourBuckets[h] || 0) + 1;
  });
  const peakHour = Object.entries(hourBuckets).sort(([,a],[,b]) => b-a)[0];
  const currentHour = (new Date().getUTCHours() + 1) % 24;
  const ordersThisHour = hourBuckets[currentHour] || 0;

  return NextResponse.json({
    city,
    trendingMeals,
    topVendors,
    fastestVendors,
    combos,
    socialProof: {
      ordersThisHour,
      peakHour: peakHour ? parseInt(peakHour[0]) : null,
      message: ordersThisHour > 3
        ? `${ordersThisHour} people ordered in the last hour 🔥`
        : 'Be the first to order this hour! 🛵',
    },
  });
}
