import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

// GET /api/storefront?city=Port+Harcourt
// Returns active vendors, their approved products, and active banners
export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const city = searchParams.get('city') || 'Port Harcourt';

  const [
    { data: vendors },
    { data: products },
    { data: banners },
  ] = await Promise.all([
    supabase
      .from('vendors')
      .select('id, name, category, city, zone, prep_time_minutes, logo_url, description')
      .eq('is_active', true)
      .eq('city', city)
      .order('name'),

    supabase
      .from('products')
      .select('id, vendor_id, name, description, customer_price, image_urls, category, is_available')
      .eq('status', 'approved')
      .eq('is_available', true),

    supabase
      .from('banners')
      .select('id, title, subtitle, bg_class')
      .eq('is_active', true)
      .order('display_order'),
  ]);

  // Group products by vendor_id for easy lookup
  const productsByVendor = {};
  (products || []).forEach(p => {
    if (!productsByVendor[p.vendor_id]) productsByVendor[p.vendor_id] = [];
    productsByVendor[p.vendor_id].push(p);
  });

  // Attach products to each vendor
  const vendorsWithProducts = (vendors || []).map(v => ({
    ...v,
    products: productsByVendor[v.id] || [],
  }));

  return NextResponse.json({
    vendors: vendorsWithProducts,
    banners: banners || [],
  });
}