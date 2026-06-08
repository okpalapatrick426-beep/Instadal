import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { supabase } from '@/lib/supabase';

async function checkAdmin() {
  const cookieStore = await cookies();
  return cookieStore.get('admin_session')?.value === 'authenticated';
}

// Fix B: GET was missing auth — now protected
export async function GET() {
  if (!await checkAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: orders, error } = await supabase
    .from('orders')
    .select(`
      *,
      order_slices (
        id, status, subtotal, seen_at, items, delivery_mode,
        vendors ( id, name, phone )
      )
    `)
    .order('created_at', { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ orders });
}

// Fix H: Mark order as delivered (was impossible before — orders stuck at "ready" forever)
export async function PATCH(req) {
  if (!await checkAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { orderId, status } = await req.json();

  const allowed = ['delivered', 'cancelled'];
  if (!orderId || !allowed.includes(status)) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  const { error } = await supabase
    .from('orders')
    .update({ status, ...(status === 'delivered' ? { delivered_at: new Date().toISOString() } : {}) })
    .eq('id', orderId);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}
