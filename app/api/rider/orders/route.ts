import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { supabase } from '@/lib/supabase';

async function getRiderId() {
  const cookieStore = await cookies();
  return cookieStore.get('rider_session')?.value || null;
}

// GET — orders assigned to this rider that are active
export async function GET() {
  const riderId = await getRiderId();
  if (!riderId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // Verify rider exists and is active
  const { data: rider } = await supabase
    .from('riders')
    .select('id, name, zone, is_active')
    .eq('id', riderId)
    .single();

  if (!rider || !rider.is_active) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Fetch orders assigned to this rider (ready or out_for_delivery)
  // Also include recently delivered (last 24h) so rider has history
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  const { data: orders, error } = await supabase
    .from('orders')
    .select(`
      id, order_code, status, total_amount, city,
      customer_name, customer_phone, delivery_address, nickname,
      items, created_at, picked_up_at, delivered_at,
      order_slices ( id, status, subtotal, items, vendors ( id, name, phone, zone ) )
    `)
    .eq('rider_id', riderId)
    .or(`status.eq.ready,status.eq.out_for_delivery,and(status.eq.delivered,delivered_at.gte.${since})`)
    .order('created_at', { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ orders: orders || [], rider: { name: rider.name, zone: rider.zone }, rider_id: riderId });
}

// PATCH — rider taps "Picked Up" or "Delivered"
export async function PATCH(req: NextRequest) {
  const riderId = await getRiderId();
  if (!riderId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { orderId, action } = await req.json();

  // Verify the order is assigned to this rider
  const { data: order } = await supabase
    .from('orders')
    .select('id, status, rider_id')
    .eq('id', orderId)
    .single();

  if (!order || order.rider_id !== riderId) {
    return NextResponse.json({ error: 'Not your order' }, { status: 403 });
  }

  if (action === 'picked_up') {
    if (order.status !== 'ready') {
      return NextResponse.json({ error: 'Order not ready for pickup' }, { status: 409 });
    }
    const { error } = await supabase.from('orders').update({
      status:       'out_for_delivery',
      picked_up_at: new Date().toISOString(),
    }).eq('id', orderId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  }

  if (action === 'delivered') {
    if (order.status !== 'out_for_delivery') {
      return NextResponse.json({ error: 'Order not out for delivery' }, { status: 409 });
    }
    const { error } = await supabase.from('orders').update({
      status:       'delivered',
      delivered_at: new Date().toISOString(),
    }).eq('id', orderId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  }

  return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
}
