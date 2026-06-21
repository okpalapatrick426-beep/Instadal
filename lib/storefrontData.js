import { supabase } from '@/lib/supabase';

// ─────────────────────────────────────────────────────────────────────────────
// SHARED, TRUSTED VENDOR/PRODUCT DATA — single source of truth for status,
// menus, and prices. Used by:
//   - /api/storefront        (renders homepage)
//   - /api/dal                (the AI assistant's menu + pricing knowledge)
//   - /api/checkout           (validating cart items before charging anyone)
//
// IMPORTANT: previously /api/dal accepted a client-supplied `vendors` array
// and treated it as truth for both what's on the menu AND for resolving
// build_order tool calls into actual prices — letting a crafted request
// fabricate a menu with low prices. Centralizing the logic here means
// nothing downstream ever has to trust a number the browser sent.
//
// This mirrors the open/closing_soon/closed status logic that lives in
// /api/storefront — see that file's header comment for the full rationale
// on why closed vendors are still returned (with status) rather than
// filtered out.
// ─────────────────────────────────────────────────────────────────────────────

export function getNigeriaTimeString() {
  const now = new Date();
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
  const nigeriaMs = utcMs + 60 * 60000; // UTC+1, no DST
  const nigeriaDate = new Date(nigeriaMs);
  const hh = String(nigeriaDate.getHours()).padStart(2, '0');
  const mm = String(nigeriaDate.getMinutes()).padStart(2, '0');
  return hh + ':' + mm;
}

function timeStrToMinutes(t) {
  const parts = t.split(':');
  const h = parseInt(parts[0], 10) || 0;
  const m = parseInt(parts[1], 10) || 0;
  return h * 60 + m;
}

export function getVendorStatus(vendor, currentTimeStr) {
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

function normalizeProductPrice(p) {
  const price =
    (p.customer_price !== null && p.customer_price !== undefined) ? p.customer_price :
    (p.price !== null && p.price !== undefined) ? p.price : 0;
  return { ...p, customer_price: price };
}

/**
 * Fetches all active vendors for a city (or nationwide) with their
 * currently-approved, available products attached, with trusted prices and
 * a computed status (open / closing_soon / closed). Mirrors exactly what
 * /api/storefront returns, so every surface (homepage, Dal, checkout) agrees
 * on what's real.
 */
export async function getVendorsWithProducts(city) {
  const { data: nationwideSetting } = await supabase
    .from('app_settings')
    .select('value')
    .eq('key', 'nationwide_delivery')
    .single();

  const nationwide = !!(nationwideSetting && nationwideSetting.value === 'true');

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

  const { data: vendors } = await vendorQuery;
  const allVendors = vendors || [];

  const currentTimeStr = getNigeriaTimeString();
  const vendorsWithStatus = allVendors.map(v => {
    const status = getVendorStatus(v, currentTimeStr);
    return { ...v, status, can_order_now: status === 'open' };
  });

  let productsByVendor = {};
  if (vendorsWithStatus.length > 0) {
    const vendorIds = vendorsWithStatus.map(v => v.id);

    const { data: products } = await supabase
      .from('products')
      .select('id, vendor_id, name, description, customer_price, price, image_urls, category, is_available')
      .eq('status', 'approved')
      .eq('is_available', true)
      .in('vendor_id', vendorIds);

    (products || []).forEach(p => {
      if (!productsByVendor[p.vendor_id]) productsByVendor[p.vendor_id] = [];
      productsByVendor[p.vendor_id].push(normalizeProductPrice(p));
    });
  }

  const vendorsWithProducts = vendorsWithStatus.map(v => ({
    ...v,
    products: productsByVendor[v.id] || [],
  }));

  return {
    vendors: vendorsWithProducts,
    nationwide,
    openCount:        vendorsWithProducts.filter(v => v.status === 'open').length,
    closingSoonCount: vendorsWithProducts.filter(v => v.status === 'closing_soon').length,
    closedCount:      vendorsWithProducts.filter(v => v.status === 'closed').length,
  };
}

/**
 * Looks up a single product by id, verifying it is a real, approved,
 * available product belonging to an active vendor — and returns the
 * vendor's current status, so checkout can refuse (or allow only as
 * "scheduled") an order placed against a closed/closing-soon vendor,
 * exactly mirroring what Dal is told.
 */
export async function getVerifiedProduct(productId) {
  const { data: product } = await supabase
    .from('products')
    .select('id, vendor_id, name, customer_price, price, status, is_available')
    .eq('id', productId)
    .single();

  if (!product || product.status !== 'approved' || !product.is_available) return null;

  const { data: vendor } = await supabase
    .from('vendors')
    .select('id, name, is_active, latitude, longitude, opens_at, closes_at, manual_override, last_order_minutes_before_close')
    .eq('id', product.vendor_id)
    .single();

  if (!vendor || !vendor.is_active) return null;

  const { customer_price } = normalizeProductPrice(product);
  const status = getVendorStatus(vendor, getNigeriaTimeString());

  return {
    id: product.id,
    name: product.name,
    price: customer_price,
    vendorId: vendor.id,
    vendorName: vendor.name,
    vendorLat: vendor.latitude || null,
    vendorLng: vendor.longitude || null,
    vendorStatus: status,
    canOrderNow: status === 'open',
  };
}
