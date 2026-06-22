export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { getVendorsWithProducts } from '@/lib/storefrontData';

// ─────────────────────────────────────────────────────────────────────────────
// VENDOR STATUS LOGIC — open / closing_soon / closed
//
// Every vendor is returned with a `status` field so customers can SEE closed
// stores (rather than them vanishing with no explanation) and Dal can offer
// to schedule an order for when they reopen.
//
//   status: 'open'         — accepting orders normally right now
//   status: 'closing_soon' — still technically open, but within the vendor's
//                             last_order_minutes_before_close cutoff window,
//                             so NEW orders are blocked even though the
//                             store hasn't hit its closing time yet.
//   status: 'closed'       — outside operating hours or manually closed.
//                             Still shown to the customer, just not orderable
//                             right now — can be scheduled instead.
//
// `can_order_now` is a simple boolean derived from status. The actual
// status/cutoff math now lives in lib/storefrontData.js, shared with
// /api/dal and /api/checkout, so every surface agrees on what's real.
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/storefront?city=Port+Harcourt
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const city = searchParams.get('city') || 'Port Harcourt';

  const [
    { vendors: vendorsWithProducts, nationwide, openCount, closingSoonCount, closedCount },
    { data: banners },
    { data: settings },
  ] = await Promise.all([
    getVendorsWithProducts(city),
    supabase.from('banners').select('id, title, subtitle, bg_class, image_url').eq('is_active', true).order('display_order'),
    supabase.from('app_settings').select('key, value').in('key', ['categories', 'cities']),
  ]);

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
    openCount,
    closingSoonCount,
    closedCount,
  });
}
