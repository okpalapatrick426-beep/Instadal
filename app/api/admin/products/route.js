import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { supabase } from '@/lib/supabase';

async function checkAdmin() {
  const cookieStore = await cookies();
  return cookieStore.get('admin_session')?.value === 'authenticated';
}

// GET — fetch products with vendor info, optionally filtered by status
export async function GET(req) {
  if (!await checkAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const status = searchParams.get('status'); // 'pending_review' | 'approved' | 'rejected' | null (all)

  let query = supabase
    .from('products')
    .select('*, vendors(id, name, email, payout_percentage)')
    .order('created_at', { ascending: false });

  if (status) query = query.eq('status', status);

  const { data: products, error } = await query;

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ products: products || [] });
}

// PATCH — approve or reject a product
export async function PATCH(req) {
  if (!await checkAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json();
  const { id, action, markup_percentage, customer_price, rejection_note } = body;

  if (!id || !action) return NextResponse.json({ error: 'Missing id or action' }, { status: 400 });

  if (action === 'approve') {
    if (!customer_price) return NextResponse.json({ error: 'customer_price is required to approve' }, { status: 400 });

    const { error } = await supabase
      .from('products')
      .update({
        status: 'approved',
        customer_price: parseFloat(customer_price),
        markup_percentage: markup_percentage ? parseFloat(markup_percentage) : null,
        rejection_note: null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  }

  if (action === 'reject') {
    const { error } = await supabase
      .from('products')
      .update({
        status: 'rejected',
        rejection_note: rejection_note || 'Rejected by admin.',
        updated_at: new Date().toISOString(),
      })
      .eq('id', id);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  }

  if (action === 'unpublish') {
    const { error } = await supabase
      .from('products')
      .update({ status: 'pending_review', updated_at: new Date().toISOString() })
      .eq('id', id);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  }

  return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
}