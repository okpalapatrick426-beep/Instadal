export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { checkAdmin } from '@/lib/checkAdmin';

// Admin-as-Vendor API
// Allows admin to fully manage any vendor's products and orders
// without needing to log in as the vendor

// GET /api/admin/vendor-manage?vendor_id=xxx&type=products|orders|stats
export async function GET(req: NextRequest) {
  if (!await checkAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const vendorId = searchParams.get('vendor_id');
  const type = searchParams.get('type') || 'products';

  if (!vendorId) return NextResponse.json({ error: 'vendor_id required' }, { status: 400 });

  if (type === 'products') {
    const { data, error } = await supabase
      .from('products')
      .select('*')
      .eq('vendor_id', vendorId)
      .order('created_at', { ascending: false });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ products: data || [] });
  }

  if (type === 'orders') {
    const { data, error } = await supabase
      .from('order_slices')
      .select('*, orders!inner(order_code, customer_name, delivery_address, customer_phone, city, created_at, total_amount)')
      .eq('vendor_id', vendorId)
      .order('created_at', { ascending: false })
      .limit(30);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ orders: data || [] });
  }

  if (type === 'stats') {
    const todayStart = new Date(); todayStart.setHours(0,0,0,0);
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const [{ data: today }, { data: week }, { data: allTime }] = await Promise.all([
      supabase.from('order_slices').select('subtotal, status').eq('vendor_id', vendorId).gte('created_at', todayStart.toISOString()),
      supabase.from('order_slices').select('subtotal, status').eq('vendor_id', vendorId).gte('created_at', weekAgo.toISOString()),
      supabase.from('order_slices').select('subtotal, status').eq('vendor_id', vendorId),
    ]);
    const rev = (arr: any[]) => (arr || []).filter(s => s.status === 'delivered').reduce((s, o) => s + (o.subtotal || 0), 0);
    return NextResponse.json({
      today: { orders: (today || []).length, revenue: rev(today || []) },
      week: { orders: (week || []).length, revenue: rev(week || []) },
      allTime: { orders: (allTime || []).length, revenue: rev(allTime || []) },
    });
  }

  return NextResponse.json({ error: 'Invalid type' }, { status: 400 });
}

// POST — admin adds a product for a vendor (auto-approved)
export async function POST(req: NextRequest) {
  if (!await checkAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json();
  const { vendor_id, name, description, price, customer_price, category, image_urls, is_available } = body;

  if (!vendor_id || !name || !price) {
    return NextResponse.json({ error: 'vendor_id, name and price required' }, { status: 400 });
  }

  const { data, error } = await supabase.from('products').insert({
    vendor_id,
    name,
    description: description || '',
    price: parseFloat(price),
    customer_price: customer_price ? parseFloat(customer_price) : parseFloat(price) * 1.3,
    category: category || 'General',
    image_urls: image_urls || [],
    status: 'approved', // Admin-added products are auto-approved
    is_available: is_available !== false,
    markup_percentage: customer_price ? (((parseFloat(customer_price) - parseFloat(price)) / parseFloat(price)) * 100) : 30,
  }).select().single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ product: data });
}

// PUT — admin edits a product for any vendor
export async function PUT(req: NextRequest) {
  if (!await checkAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json();
  const { id, name, description, price, customer_price, category, is_available, status } = body;

  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });

  const { error } = await supabase.from('products').update({
    name, description, price: price ? parseFloat(price) : undefined,
    customer_price: customer_price ? parseFloat(customer_price) : undefined,
    category, is_available,
    status: status || 'approved',
    updated_at: new Date().toISOString(),
  }).eq('id', id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}

// PATCH — update order slice status on behalf of vendor
export async function PATCH(req: NextRequest) {
  if (!await checkAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { slice_id, status } = await req.json();
  if (!slice_id || !status) return NextResponse.json({ error: 'slice_id and status required' }, { status: 400 });

  const { error } = await supabase.from('order_slices').update({ status }).eq('id', slice_id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}

// DELETE — remove a product
export async function DELETE(req: NextRequest) {
  if (!await checkAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });

  const { error } = await supabase.from('products').delete().eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}
