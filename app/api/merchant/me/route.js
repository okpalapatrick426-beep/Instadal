export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { getVendorId } from '@/lib/checkMerchant';

export async function GET() {
  const vendorId = await getVendorId();

  if (!vendorId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { data: vendor } = await supabase
    .from('vendors')
    .select('id, name, email, phone, category, city, prep_time_minutes, payout_percentage')
    .eq('id', vendorId)
    .single();

  if (!vendor) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const oneWeekAgo = new Date();
  oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);

  const [
    { count: newOrders },
    { count: weekOrders },
    { count: liveProducts },
    { count: pendingProducts },
  ] = await Promise.all([
    supabase.from('order_slices').select('*', { count: 'exact', head: true }).eq('vendor_id', vendorId).eq('status', 'sent'),
    supabase.from('order_slices').select('*', { count: 'exact', head: true }).eq('vendor_id', vendorId).gte('created_at', oneWeekAgo.toISOString()),
    supabase.from('products').select('*', { count: 'exact', head: true }).eq('vendor_id', vendorId).eq('status', 'approved'),
    supabase.from('products').select('*', { count: 'exact', head: true }).eq('vendor_id', vendorId).eq('status', 'pending_review'),
  ]);

  return NextResponse.json({
    vendor,
    stats: { newOrders, weekOrders, liveProducts, pendingProducts },
  });
}
