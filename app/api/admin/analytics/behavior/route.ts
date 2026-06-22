export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { checkAdmin } from '@/lib/checkAdmin';

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/admin/analytics/behavior?from=YYYY-MM-DD&to=YYYY-MM-DD
//
// This is the "how are people actually using the product" companion to
// /api/admin/analytics (which covers GMV/orders). Reads from
// analytics_events — see supabase_migrations/analytics_events.sql.
// ─────────────────────────────────────────────────────────────────────────────

function topN(map, n = 20) {
  return Object.entries(map)
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, n);
}

export async function GET(req: NextRequest) {
  const admin = await checkAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const rawFrom = searchParams.get('from');
  const rawTo   = searchParams.get('to');

  const to   = rawTo   || new Date().toISOString().slice(0, 10);
  const from = rawFrom || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const fromTs = from;
  const toTs   = to + 'T23:59:59';

  // Pull everything in range. For very high volume this should move to a
  // SQL aggregation (a Postgres function or materialized view) instead of
  // pulling raw rows — fine for the scale this project is at now.
  let query = supabase
    .from('analytics_events')
    .select('event_type, session_id, path, referrer, utm_source, utm_medium, utm_campaign, city, search_query, target_type, target_id, target_name, value_ngn, device_type, created_at')
    .gte('created_at', fromTs)
    .lte('created_at', toTs)
    .limit(50000);

  if (!admin.isSuperAdmin && admin.zone) {
    query = query.eq('city', admin.zone);
  }

  const { data: events, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const all = events || [];

  // ── Sessions ──────────────────────────────────────────────────────────────
  const sessionIds = new Set(all.map(e => e.session_id));
  const pageViews   = all.filter(e => e.event_type === 'page_view');
  const sessions    = all.filter(e => e.event_type === 'session_start');

  // ── Daily sessions/page views trend ──────────────────────────────────────
  const dayMap = {};
  all.forEach(e => {
    const day = e.created_at.slice(0, 10);
    if (!dayMap[day]) dayMap[day] = { date: day, pageViews: 0, sessions: 0, searches: 0, purchases: 0 };
    if (e.event_type === 'page_view')     dayMap[day].pageViews += 1;
    if (e.event_type === 'session_start') dayMap[day].sessions  += 1;
    if (e.event_type === 'search' || e.event_type === 'dal_message') dayMap[day].searches += 1;
    if (e.event_type === 'purchase')      dayMap[day].purchases += 1;
  });
  const dailyTrend = Object.values(dayMap).sort((a, b) => a.date.localeCompare(b.date));

  // ── Top searches (search box + Dal chat combined) ────────────────────────
  const searchMap = {};
  all.filter(e => (e.event_type === 'search' || e.event_type === 'dal_message') && e.search_query)
    .forEach(e => {
      const q = e.search_query.trim().toLowerCase();
      searchMap[q] = (searchMap[q] || 0) + 1;
    });
  const topSearches = topN(searchMap, 30);

  // ── Top clicked vendors/products/categories ──────────────────────────────
  const vendorClickMap   = {};
  const productClickMap  = {};
  const categoryClickMap = {};
  all.filter(e => e.event_type === 'click').forEach(e => {
    const label = e.target_name || e.target_id || 'unknown';
    if (e.target_type === 'vendor')   vendorClickMap[label]   = (vendorClickMap[label]   || 0) + 1;
    if (e.target_type === 'product')  productClickMap[label]  = (productClickMap[label]  || 0) + 1;
    if (e.target_type === 'category') categoryClickMap[label] = (categoryClickMap[label] || 0) + 1;
  });
  const topVendorClicks   = topN(vendorClickMap, 15);
  const topProductClicks  = topN(productClickMap, 15);
  const topCategoryClicks = topN(categoryClickMap, 15);

  // ── Traffic sources — where people clicked our link from ────────────────
  const sourceMap = {};
  sessions.forEach(e => {
    let label;
    if (e.utm_source) {
      label = e.utm_source + (e.utm_medium ? ' / ' + e.utm_medium : '');
    } else if (e.referrer) {
      try {
        const host = new URL(e.referrer).hostname.replace(/^www\./, '');
        label = host;
      } catch {
        label = 'other';
      }
    } else {
      label = 'direct';
    }
    sourceMap[label] = (sourceMap[label] || 0) + 1;
  });
  const trafficSources = topN(sourceMap, 20);

  // ── UTM campaign breakdown ────────────────────────────────────────────────
  const campaignMap = {};
  sessions.filter(e => e.utm_campaign).forEach(e => {
    campaignMap[e.utm_campaign] = (campaignMap[e.utm_campaign] || 0) + 1;
  });
  const topCampaigns = topN(campaignMap, 20);

  // ── Device breakdown ──────────────────────────────────────────────────────
  const deviceMap = {};
  pageViews.forEach(e => {
    const d = e.device_type || 'unknown';
    deviceMap[d] = (deviceMap[d] || 0) + 1;
  });

  // ── City breakdown (where traffic is coming from geographically) ────────
  const cityMap = {};
  sessions.forEach(e => {
    const c = e.city || 'unknown';
    cityMap[c] = (cityMap[c] || 0) + 1;
  });
  const topCities = topN(cityMap, 20);

  // ── Funnel: session → page_view → search/click → add_to_cart →
  //    begin_checkout → purchase ───────────────────────────────────────────
  const sessionsWithEvent = (type) => new Set(all.filter(e => e.event_type === type).map(e => e.session_id)).size;
  const funnel = [
    { stage: 'Visited',          count: sessionIds.size },
    { stage: 'Browsed/Searched', count: new Set(all.filter(e => ['search', 'click', 'dal_message'].includes(e.event_type)).map(e => e.session_id)).size },
    { stage: 'Added to Cart',    count: sessionsWithEvent('add_to_cart') },
    { stage: 'Began Checkout',   count: sessionsWithEvent('begin_checkout') },
    { stage: 'Purchased',        count: sessionsWithEvent('purchase') },
  ];

  // ── App install funnel (PWA "Add to Home Screen") ────────────────────────
  const installPrompted = all.filter(e => e.event_type === 'pwa_install_prompted').length;
  const installAccepted = all.filter(e => e.event_type === 'pwa_install_accepted').length;

  // ── Most visited pages ────────────────────────────────────────────────────
  const pathMap = {};
  pageViews.forEach(e => {
    const p = e.path || '/';
    pathMap[p] = (pathMap[p] || 0) + 1;
  });
  const topPages = topN(pathMap, 20);

  return NextResponse.json({
    meta: { from, to, zone: admin.zone || 'all' },
    overview: {
      totalSessions:   sessionIds.size,
      totalPageViews:  pageViews.length,
      totalSearches:   Object.values(searchMap).reduce((s, c) => s + c, 0),
      totalPurchaseEvents: sessionsWithEvent('purchase'),
      installPrompted,
      installAccepted,
      installConversionRate: installPrompted ? Math.round((installAccepted / installPrompted) * 100) : 0,
    },
    dailyTrend,
    topSearches,
    topVendorClicks,
    topProductClicks,
    topCategoryClicks,
    trafficSources,
    topCampaigns,
    deviceBreakdown: deviceMap,
    topCities,
    funnel,
    topPages,
  });
}
