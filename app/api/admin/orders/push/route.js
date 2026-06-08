import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { supabase } from '@/lib/supabase';

// Fix C: was missing auth entirely
async function checkAdmin() {
  const cookieStore = await cookies();
  return cookieStore.get('admin_session')?.value === 'authenticated';
}

export async function POST(req) {
  // Fix C: protect push endpoint
  if (!await checkAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { orderId } = await req.json();

  const { data: order, error: orderError } = await supabase
    .from('orders')
    .select('*')
    .eq('id', orderId)
    .single();

  if (orderError || !order) {
    return NextResponse.json({ error: 'Order not found' }, { status: 404 });
  }

  // Fix 5: Double-push guard — only pending orders can be pushed
  if (order.status !== 'pending') {
    return NextResponse.json(
      { error: `Cannot push: order is already "${order.status}". Only pending orders can be pushed.` },
      { status: 409 }
    );
  }

  const { data: vendors } = await supabase
    .from('vendors')
    .select('id, name, delivery_mode')
    .eq('is_active', true);

  if (!vendors || vendors.length === 0) {
    return NextResponse.json({ error: 'No active vendors found' }, { status: 400 });
  }

  const vendorDeliveryMode = {};
  vendors.forEach(v => { vendorDeliveryMode[v.id] = v.delivery_mode || 'instadal_delivers'; });

  // Group items by vendor_id
  const vendorMap = {};
  const items = order.items || [];
  items.forEach(item => {
    const vid = item.vendorId || vendors[0].id;
    if (!vendorMap[vid]) vendorMap[vid] = [];
    vendorMap[vid].push(item);
  });

  const slices = Object.entries(vendorMap).map(([vendorId, vendorItems]) => ({
    order_id: orderId,
    vendor_id: vendorId,
    items: vendorItems,
    subtotal: vendorItems.reduce((sum, i) => sum + (i.price * (i.quantity || 1)), 0),
    status: 'sent',
    delivery_mode: vendorDeliveryMode[vendorId] || 'instadal_delivers',
  }));

  const { error: sliceError } = await supabase.from('order_slices').insert(slices);
  if (sliceError) return NextResponse.json({ error: sliceError.message }, { status: 500 });

  await supabase.from('orders').update({ status: 'processing' }).eq('id', orderId);

  const notifInserts = Object.entries(vendorMap).map(([vendorId, vendorItems]) => ({
    vendor_id: vendorId,
    title: 'New Order Received',
    message: vendorItems.length + ' item' + (vendorItems.length !== 1 ? 's' : '') + ' in order ' + (order.order_code || orderId.slice(0, 8)),
    is_read: false,
  }));
  await supabase.from('notifications').insert(notifInserts);

  return NextResponse.json({ success: true, slicesCreated: slices.length });
}
