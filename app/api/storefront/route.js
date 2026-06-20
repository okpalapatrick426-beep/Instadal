import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

// ─────────────────────────────────────────────────────────────────────────────
// VENDOR STATUS LOGIC — open / closing_soon / closed
//
// Previously, closed vendors were filtered out of the response entirely.
// Now every vendor is returned with a `status` field so customers can SEE
// closed stores (rather than them vanishing with no explanation) and Dal
// can offer to schedule an order for when they reopen.
//
//   status: 'open'         — accepting orders normally right now
//   status: 'closing_soon' — still technically open, but within the vendor's
//                             last_order_minutes_before_close cutoff window,
//                             so NEW orders are blocked even though the
//                             store hasn't hit its closing time yet. This
//                             gives the kitchen enough time to actually
//                             finish and deliver before closing (#3).
//   status: 'closed'       — outside operating hours or manually closed.
//                             Still shown to the customer, just not orderable
//                             right now — can be scheduled instead (#4).
//
// `can_order_now` is a simple boolean derived from status, so frontend code
// doesn't need to know the status strings to decide whether to allow
// "Add to cart" vs. only "Schedule for later".
// ─────────────────────────────────────────────────────────────────────────────

function getNigeriaTimeString() {
  // Nigeria is fixed UTC+1, no daylight saving — safe to compute directly
  // rather than relying on Intl.DateTimeFormat timezone data availability.
  const now = new Date();
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60000; // normalize to UTC
  const nigeriaMs = utcMs + 60 * 60000; // UTC+1
  const nigeriaDate = new Date(nigeriaMs);
  const hh = String(nigeriaDate.getHours()).padStart(2, '0');
  const mm = String(nigeriaDate.getMinutes()).padStart(2, '0');
  return hh + ':' + mm;
}

// Converts "HH:MM" into minutes-since-midnight for easy arithmetic
function timeStrToMinutes(t) {
  const parts = t.split(':');
  const h = parseInt(parts[0], 10) || 0;
  const m = parseInt(parts[1], 10) || 0;
  return h * 60 + m;
}

function getVendorStatus(vendor, currentTimeStr) {
  if (vendor.manual_override === 'open')   return 'open';
  if (vendor.manual_override === 'closed') return 'closed';

  const opens  = vendor.opens_at  || '08:00';
  const closes = vendor.closes_at || '21:00';
  const cutoffMinutes = (vendor.last_order_minutes_before_close !== null && vendor.last_order_minutes_before_close !== undefined)
    ? vendor.last_order_minutes_before_close
    : 15;

  const nowM    = timeStrToMinutes(currentTimeStr);
  const opensM  = timeStrToMinutes(opens);
  let   closesM = timeStrToMinutes(closes);
  let   nowAdj  = nowM;

  // Handle overnight hours (e.g. opens 18:00, closes 02:00 next day) by
  // shifting everything into a continuous 0-2880 minute range so simple
  // comparisons work without special-casing the midnight wraparound.
  if (closesM < opensM) {
    closesM += 24 * 60;
    if (nowAdj < opensM) nowAdj += 24 * 60;
  }

  const isWithinHours = nowAdj >= opensM && nowAdj < closesM;
  if (!isWithinHours) return 'closed';

  const cutoffM = closesM - cutoffMinutes;
  if (nowAdj >= cutoffM) return 'closing_soon';

  return 'open';
}

// GET /api/storefront?city=Port+Harcourt
export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const city = searchParams.get('city') || 'Port Harcourt';

  // Check nationwide delivery setting
  const { data: nationwideSetting } = await supabase
    .from('app_settings')
    .select('value')
    .eq('key', 'nationwide_delivery')
    .single();

  const nationwide = nationwideSetting && nationwideSetting.value === 'true';

  // Build vendor query — now also pulling hours + override + cutoff columns
  let vendorQuery = supabase
    .from('vendors')
    .select(
      'id, name, category, city, zone, prep_time_minutes, logo_url, description, ' +
      'delivery_mode, latitude, longitude, opens_at, closes_at, manual_override, ' +
      'last_order_minutes_before_close'
    )
    .eq('is_active', true)
    .order('name');

  if (!nationwide) {
    vendorQuery = vendorQuery.eq('city', city);
  }

  const [
    { data: vendors },
    { data: banners },
    { data: settings },
  ] = await Promise.all([
    vendorQuery,
    supabase.from('banners').select('id, title, subtitle, bg_class, image_url, image_position, link_type, link_target').eq('is_active', true).order('display_order'),
    supabase.from('app_settings').select('key, value').in('key', ['categories', 'cities']),
  ]);

  const allVendors = vendors || [];

  // ── Attach status to every vendor instead of filtering anything out ─────────
  const currentTimeStr = getNigeriaTimeString();
  const vendorsWithStatus = allVendors.map(v => {
    const status = getVendorStatus(v, currentTimeStr);
    return {
      ...v,
      status,
      can_order_now: status === 'open',
    };
  });

  const openCount        = vendorsWithStatus.filter(v => v.status === 'open').length;
  const closingSoonCount = vendorsWithStatus.filter(v => v.status === 'closing_soon').length;
  const closedCount      = vendorsWithStatus.filter(v => v.status === 'closed').length;

  let productsByVendor = {};
  if (vendorsWithStatus.length > 0) {
    const vendorIds = vendorsWithStatus.map(v => v.id);

    const { data: products } = await supabase
      .from('products')
      .select('id, vendor_id, name, description, customer_price, price, image_urls, category, is_available, track_stock, stock_quantity')
      .eq('status', 'approved')
      .eq('is_available', true)
      .in('vendor_id', vendorIds);

    (products || []).forEach(p => {
      if (!productsByVendor[p.vendor_id]) productsByVendor[p.vendor_id] = [];
      const price =
        (p.customer_price !== null && p.customer_price !== undefined) ? p.customer_price :
        (p.price !== null && p.price !== undefined) ? p.price : 0;
      productsByVendor[p.vendor_id].push({
        ...p,
        customer_price: price,
      });
    });
  }

  const vendorsWithProducts = vendorsWithStatus.map(v => ({
    ...v,
    products: productsByVendor[v.id] || [],
  }));

  const settingsMap = {};
  (settings || []).forEach(s => { settingsMap[s.key] = s.value; });

  let categories = [];
  let cities     = [];
  try { categories = JSON.parse(settingsMap.categories || '[]'); } catch {}
  try { cities     = JSON.parse(settingsMap.cities     || '[]'); } catch {}

  return NextResponse.json({
    vendors:    vendorsWithProducts,
    banners:    banners || [],
    categories: categories.length > 0 ? categories : ['Restaurants', 'Supermarkets', 'Malls & Retail', 'Pharmacy'],
    cities:     cities.length > 0 ? cities : ['Port Harcourt'],
    nationwide,
    // Counts by status — used for homepage messaging and Dal's awareness
    openCount,
    closingSoonCount,
    closedCount,
  });
}
