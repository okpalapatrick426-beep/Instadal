import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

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

  const nationwide = nationwideSetting?.value === 'true';

  // Build vendor query
  let vendorQuery = supabase
    .from('vendors')
    .select('id, name, category, city, zone, prep_time_minutes, logo_url, description, delivery_mode, latitude, longitude')
    .eq('is_active', true)
    .order('name');

  // Fix 13 (audit): only filter by city if nationwide is off
  if (!nationwide) {
    vendorQuery = vendorQuery.eq('city', city);
  }

  const [
    { data: vendors },
    { data: banners },
    { data: settings },
  ] = await Promise.all([
    vendorQuery,
    supabase.from('banners').select('id, title, subtitle, bg_class, image_url').eq('is_active', true).order('display_order'),
    supabase.from('app_settings').select('key, value').in('key', ['categories', 'cities']),
  ]);

  const vendorList = vendors || [];

  // Fix 5: fetch products filtered by vendor IDs — NOT all products in DB
  // This is the critical scale fix: was fetching every product from every vendor
  let productsByVendor = {};
  if (vendorList.length > 0) {
    const vendorIds = vendorList.map(v => v.id);

    const { data: products } = await supabase
      .from('products')
      .select('id, vendor_id, name, description, customer_price, price, image_urls, category, is_available')
      .eq('status', 'approved')
      .eq('is_available', true)
      .in('vendor_id', vendorIds); // Fix 5: scoped to these vendors only

    (products || []).forEach(p => {
      if (!productsByVendor[p.vendor_id]) productsByVendor[p.vendor_id] = [];
      // Fix 7: fallback to price if customer_price is null
      productsByVendor[p.vendor_id].push({
        ...p,
        customer_price: p.customer_price ?? p.price ?? 0,
      });
    });
  }

  const vendorsWithProducts = vendorList.map(v => ({
    ...v,
    products: productsByVendor[v.id] || [],
  }));

  // Parse settings for cities + categories (Fix 27/28)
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
  });
}
