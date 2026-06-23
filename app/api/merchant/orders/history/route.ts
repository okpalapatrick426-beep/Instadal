export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { getVendorId } from '@/lib/checkMerchant';

export async function GET(req: NextRequest) {
  const vendorId = await getVendorId();
  if (!vendorId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const page   = parseInt(searchParams.get('page')  || '1', 10);
  const limit  = 20;
  const offset = (page - 1) * limit;

  const { data: slices, error, count } = await supabase
    .from('order_slices')
    .select('*, orders(order_code, customer_name, customer_phone, delivery_address, city)', { count: 'exact' })
    .eq('vendor_id', vendorId)
    .in('status', ['ready', 'delivered', 'confirmed'])
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ slices: slices || [], total: count || 0, page, limit });
}
