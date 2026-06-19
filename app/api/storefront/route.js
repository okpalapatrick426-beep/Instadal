import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

// ─────────────────────────────────────────────────────────────────────────────
// AUTO-CLOSE LOGIC
//
// A vendor is shown as OPEN on the storefront if:
//   1. is_active = true (admin hasn't disabled them entirely), AND
//   2. EITHER:
//        a. manual_override = 'open'   → always shown open, ignore hours
//        b. manual_override = 'closed' → always hidden, ignore hours
//        c. manual_override is NULL    → check opens_at/closes_at against
//                                          current time in Nigeria (WAT, UTC+1)
//
// Vendors that are closed (by hours or override) are filtered OUT of the
// storefront response entirely — Dal and the homepage never see them, so
// neither can recommend or display something unavailable right now.
//
// WHY SERVER-SIDE: time zone bugs are the #1 cause of "my store shows closed
// but it's not" issues. Computing this once on the server, in one place,
// using a fixed WAT offset (Nigeria does not observe DST) avoids each
// client device's local clock/timezone causing inconsistent results.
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

function isVendorOpen(vendor, currentTimeStr) {
  if (vendor.manual_override === 'open')   return true;
  if (vendor.manual_override === 'closed') return false;

  const opens  = vendor.opens_at  || '08:00';
  const closes = vendor.closes_at || '21:00';

  // Handle overnight hours (e.g. opens 18:00, closes 02:00 next day)
  if (closes < opens) {
    return currentTimeStr >= opens || currentTimeStr < closes;
  }
  return currentTimeStr >= opens && currentTimeStr < closes;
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

  // Build vendor query — now also pulling hours + override columns
  let vendorQuery = supabase
    .from('vendors')
    .select(
      'id, name, category, city, zone, prep_time_minutes, logo_url, description, ' +
      'delivery_mode, latitude, longitude, opens_at, closes_at, manual_override'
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
    supabase.from('banners').select('id, title, subtitle, bg_class, image_url, image_position').eq('is_active', true).order('display_order'),
    supabase.from('app_settings').select('key, value').in('key', ['categories', 'cities']),
  ]);

  const allVendors = vendors || [];

  // ── Filter to only currently-open vendors ──────────────────────────────────
  const currentTimeStr = getNigeriaTimeString();
  const vendorList = allVendors.filter(v => isVendorOpen(v, currentTimeStr));

  let productsByVendor = {};
  if (vendorList.length > 0) {
    const vendorIds = vendorList.map(v => v.id);

    const { data: products } = await supabase
      .from('products')
      .select('id, vendor_id, name, description, customer_price, price, image_urls, category, is_available')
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

  const vendorsWithProducts = vendorList.map(v => ({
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
    // How many vendors in this city/zone are closed right now (for UI messaging)
    closedCount: allVendors.length - vendorList.length,
  });
}
