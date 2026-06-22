export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

// GET /api/storefront/vendor?id=<vendor_uuid>
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');

  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });

  const [{ data: vendor }, { data: products }] = await Promise.all([
    supabase
      .from('vendors')
      .select('id, name, category, city, zone, prep_time_minutes, logo_url, description, delivery_mode, latitude, longitude') // Fix 29: include lat/lng
      .eq('id', id)
      .eq('is_active', true)
      .single(),

    supabase
      .from('products')
      .select('id, name, description, customer_price, price, image_urls, category, is_available, track_stock, stock_quantity')
      .eq('vendor_id', id)
      .eq('status', 'approved')
      .eq('is_available', true)
      .order('category'),
  ]);

  if (!vendor) return NextResponse.json({ error: 'Vendor not found' }, { status: 404 });

  // Fix 7: fallback customer_price → price
  const safeProducts = (products || []).map(p => ({
    ...p,
    customer_price: p.customer_price ?? p.price ?? 0,
  }));

  return NextResponse.json({ vendor, products: safeProducts });
}
