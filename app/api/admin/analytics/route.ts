import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { checkAdmin, scopeToZone } from '@/lib/checkAdmin';

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/admin/analytics?from=YYYY-MM-DD&to=YYYY-MM-DD&zone=Awka
//
// Returns a unified analytics payload covering:
//   - Overview KPIs (GMV, orders, margin, avg order value)
//   - Daily order trend (chart data)
//   - Customer cohort breakdown (repeat vs one-time)
//   - Top customers by LTV
//   - Vendor performance table
//   - Hourly order heatmap
//   - Status funnel
// ─────────────────────────────────────────────────────────────────────────────

export async function GET(req: NextRequest) {
  const admin = await checkAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const rawFrom = searchParams.get('from');
  const rawTo   = searchParams.get('to');

  // Default: last 30 days
  const to   = rawTo   || new Date().toISOString().slice(0, 10);
  const from = rawFrom || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const fromTs = from;
  const toTs   = to + 'T23:59:59';

  // Scope helpers
  const zoneFilter = (q) => admin.isSuperAdmin ? q : q.eq('city', admin.zone);

  // ── 1. Raw orders in range ────────────────────────────────────────────────
  const { data: orders } = await zoneFilter(
    supabase
      .from('orders')
      .select('id, status, total_amount, city, created_at, delivered_at, customer_phone, customer_name, vendor_ids')
      .gte('created_at', fromTs)
      .lte('created_at', toTs)
  );

  const allOrders      = orders || [];
  const delivered      = allOrders.filter(o => o.status === 'delivered');
  const cancelled      = allOrders.filter(o => o.status === 'cancelled');
  const gmv            = allOrders.reduce((s, o) => s + (o.total_amount || 0), 0);
  const deliveredGmv   = delivered.reduce((s, o) => s + (o.total_amount || 0), 0);
  const avgOrderValue  = allOrders.length ? gmv / allOrders.length : 0;

  // ── 2. Vendor payouts to compute margin ──────────────────────────────────
  const { data: slices } = await supabase
    .from('order_slices')
    .select('vendor_id, subtotal, status, created_at, confirmed_at, ready_at, vendors(payout_percentage, name, city, zone, category)')
    .gte('created_at', fromTs)
    .lte('created_at', toTs);

  const allSlices = slices || [];

  // Instadal margin = subtotal * (1 - payout_pct/100)
  const totalVendorPayout = allSlices.reduce((s, sl) => {
    const pct = sl.vendors?.payout_percentage || 70;
    return s + (sl.subtotal || 0) * (pct / 100);
  }, 0);
  const instadalMargin = allSlices.reduce((s, sl) => {
    const pct = sl.vendors?.payout_percentage || 70;
    return s + (sl.subtotal || 0) * (1 - pct / 100);
  }, 0);

  // ── 3. Daily trend ────────────────────────────────────────────────────────
  const dayMap = {};
  allOrders.forEach(o => {
    const day = o.created_at.slice(0, 10);
    if (!dayMap[day]) dayMap[day] = { date: day, orders: 0, gmv: 0, delivered: 0 };
    dayMap[day].orders += 1;
    dayMap[day].gmv    += o.total_amount || 0;
    if (o.status === 'delivered') dayMap[day].delivered += 1;
  });
  const dailyTrend = Object.values(dayMap).sort((a, b) => a.date.localeCompare(b.date));

  // ── 4. Hourly heatmap (orders per hour of day, Nigeria time = UTC+1) ────
  const hourMap = Array.from({ length: 24 }, (_, h) => ({ hour: h, orders: 0 }));
  allOrders.forEach(o => {
    const utcH  = new Date(o.created_at).getUTCHours();
    const localH = (utcH + 1) % 24; // WAT = UTC+1
    hourMap[localH].orders += 1;
  });

  // ── 5. Status funnel ─────────────────────────────────────────────────────
  const statusCount = {};
  allOrders.forEach(o => {
    statusCount[o.status] = (statusCount[o.status] || 0) + 1;
  });
  const funnel = ['pending', 'confirmed', 'ready', 'out_for_delivery', 'delivered', 'cancelled']
    .map(s => ({ status: s, count: statusCount[s] || 0 }));

  // ── 6. Customer cohort ────────────────────────────────────────────────────
  const customerMap = {};
  allOrders.filter(o => o.status !== 'cancelled').forEach(o => {
    const key = o.customer_phone;
    if (!customerMap[key]) {
      customerMap[key] = { phone: key, name: o.customer_name, orders: 0, ltv: 0 };
    }
    customerMap[key].orders += 1;
    customerMap[key].ltv    += o.total_amount || 0;
  });
  const customers     = Object.values(customerMap);
  const repeatCustomers   = customers.filter(c => c.orders > 1);
  const oneTimeCustomers  = customers.filter(c => c.orders === 1);
  const topCustomers      = [...customers].sort((a, b) => b.ltv - a.ltv).slice(0, 10);

  const cohort = {
    total:        customers.length,
    repeat:       repeatCustomers.length,
    oneTime:      oneTimeCustomers.length,
    repeatRate:   customers.length ? Math.round((repeatCustomers.length / customers.length) * 100) : 0,
  };

  // ── 7. Vendor performance ─────────────────────────────────────────────────
  const vendorMap = {};
  allSlices.forEach(sl => {
    const vid = sl.vendor_id;
    if (!vendorMap[vid]) {
      vendorMap[vid] = {
        id:             vid,
        name:           sl.vendors?.name || 'Unknown',
        city:           sl.vendors?.city || '',
        category:       sl.vendors?.category || '',
        payout_pct:     sl.vendors?.payout_percentage || 70,
        slices:         0,
        confirmed:      0,
        issues:         0,
        grossRevenue:   0,
        confirmTimes:   [],
      };
    }
    const v = vendorMap[vid];
    v.slices       += 1;
    v.grossRevenue += sl.subtotal || 0;
    if (sl.status === 'confirmed' || sl.status === 'ready') v.confirmed += 1;
    if (sl.status === 'issue') v.issues += 1;
    if (sl.confirmed_at && sl.created_at) {
      const mins = (new Date(sl.confirmed_at) - new Date(sl.created_at)) / 60000;
      if (mins > 0 && mins < 120) v.confirmTimes.push(mins);
    }
  });

  const vendorPerformance = Object.values(vendorMap).map(v => ({
    ...v,
    confirmRate:    v.slices ? Math.round((v.confirmed / v.slices) * 100) : 0,
    issueRate:      v.slices ? Math.round((v.issues / v.slices) * 100) : 0,
    avgConfirmMins: v.confirmTimes.length
      ? Math.round(v.confirmTimes.reduce((s, t) => s + t, 0) / v.confirmTimes.length)
      : null,
    vendorEarning:  Math.round(v.grossRevenue * v.payout_pct / 100),
    margin:         Math.round(v.grossRevenue * (1 - v.payout_pct / 100)),
    confirmTimes:   undefined, // strip raw array
  })).sort((a, b) => b.grossRevenue - a.grossRevenue);

  // ── 8. Zone breakdown (super admin only) ─────────────────────────────────
  let zoneBreakdown = null;
  if (admin.isSuperAdmin) {
    const zoneMap = {};
    allOrders.forEach(o => {
      const z = o.city || 'Unknown';
      if (!zoneMap[z]) zoneMap[z] = { zone: z, orders: 0, gmv: 0 };
      zoneMap[z].orders += 1;
      zoneMap[z].gmv    += o.total_amount || 0;
    });
    zoneBreakdown = Object.values(zoneMap).sort((a, b) => b.orders - a.orders);
  }

  // ── 9. Rider performance ──────────────────────────────────────────────────
  const { data: riderOrders } = await zoneFilter(
    supabase
      .from('orders')
      .select('id, status, total_amount, rider_id, picked_up_at, delivered_at, created_at, riders(id, name, zone)')
      .not('rider_id', 'is', null)
      .gte('created_at', fromTs)
      .lte('created_at', toTs)
  );

  const riderMap = {};
  (riderOrders || []).forEach(o => {
    const rid = o.rider_id;
    if (!rid) return;
    if (!riderMap[rid]) {
      riderMap[rid] = {
        id:           rid,
        name:         o.riders?.name || 'Unknown',
        zone:         o.riders?.zone || '',
        assigned:     0,
        delivered:    0,
        deliveryTimes: [],  // minutes from picked_up to delivered
      };
    }
    const r = riderMap[rid];
    r.assigned += 1;
    if (o.status === 'delivered') {
      r.delivered += 1;
      if (o.picked_up_at && o.delivered_at) {
        const mins = (new Date(o.delivered_at) - new Date(o.picked_up_at)) / 60000;
        if (mins > 0 && mins < 180) r.deliveryTimes.push(mins);
      }
    }
  });

  const riderPerformance = Object.values(riderMap).map(r => ({
    id:              r.id,
    name:            r.name,
    zone:            r.zone,
    assigned:        r.assigned,
    delivered:       r.delivered,
    completionRate:  r.assigned ? Math.round((r.delivered / r.assigned) * 100) : 0,
    avgDeliveryMins: r.deliveryTimes.length
      ? Math.round(r.deliveryTimes.reduce((s,t) => s+t, 0) / r.deliveryTimes.length)
      : null,
    // Score: 0–100. Weighted: 60% completion rate + 40% speed (sub-30min = 100, over 60min = 0)
    score: (() => {
      const completionScore = r.assigned ? (r.delivered / r.assigned) * 60 : 0;
      const avgMins = r.deliveryTimes.length
        ? r.deliveryTimes.reduce((s,t) => s+t, 0) / r.deliveryTimes.length
        : null;
      const speedScore = avgMins === null ? 20
        : avgMins <= 30 ? 40
        : avgMins <= 45 ? 30
        : avgMins <= 60 ? 20
        : 10;
      return Math.round(completionScore + speedScore);
    })(),
  })).sort((a, b) => b.score - a.score);

  return NextResponse.json({
    meta: { from, to, zone: admin.zone || 'all', role: admin.role },

    overview: {
      totalOrders:     allOrders.length,
      deliveredOrders: delivered.length,
      cancelledOrders: cancelled.length,
      deliveryRate:    allOrders.length ? Math.round((delivered.length / allOrders.length) * 100) : 0,
      gmv:             Math.round(gmv),
      deliveredGmv:    Math.round(deliveredGmv),
      avgOrderValue:   Math.round(avgOrderValue),
      vendorPayout:    Math.round(totalVendorPayout),
      instadalMargin:  Math.round(instadalMargin),
      marginRate:      gmv ? Math.round((instadalMargin / gmv) * 100) : 0,
    },

    dailyTrend,
    hourlyHeatmap: hourMap,
    funnel,
    cohort,
    topCustomers,
    vendorPerformance,
    zoneBreakdown,
    riderPerformance,
  });
}
