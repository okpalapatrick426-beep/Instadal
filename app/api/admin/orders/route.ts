export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { checkAdmin, scopeToZone } from '@/lib/checkAdmin';

export async function GET() {
  const admin = await checkAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: orders, error } = await scopeToZone(
    supabase
      .from('orders')
      .select(`*, order_slices ( id, status, subtotal, seen_at, items, delivery_mode, vendors ( id, name, phone ) )`)
      .order('created_at', { ascending: false }),
    admin
  );

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ orders });
}

export async function PATCH(req: NextRequest) {
  const admin = await checkAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { orderId, status, action } = await req.json();

  // Status transitions admin can trigger
  const allowedStatuses = ['out_for_delivery', 'delivered', 'cancelled'];
  if (status && allowedStatuses.includes(status)) {
    const updates = { status };
    if (status === 'delivered') updates.delivered_at = new Date().toISOString();
    if (status === 'out_for_delivery') updates.picked_up_at = new Date().toISOString();
    const { error } = await supabase.from('orders').update(updates).eq('id', orderId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  }

  if (action === 'whatsapp_sent') {
    const { error } = await supabase
      .from('orders')
      .update({ whatsapp_sent: true, pending_whatsapp_message: null })
      .eq('id', orderId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  }

  return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
}
