import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

export async function GET() {
  const { data: orders, error } = await supabase
    .from('orders')
    .select(`
      *,
      order_slices (
        id, status, subtotal, seen_at, items,
        vendors ( id, name, phone )
      )
    `)
    .order('created_at', { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ orders });
}