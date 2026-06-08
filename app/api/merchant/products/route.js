import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { supabase } from '@/lib/supabase';

async function getVendorId() {
  const cookieStore = await cookies();
  return cookieStore.get('merchant_session')?.value || null;
}

// GET — list all products for this vendor
export async function GET() {
  const vendorId = await getVendorId();
  if (!vendorId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: products, error } = await supabase
    .from('products')
    .select('*')
    .eq('vendor_id', vendorId)
    .order('created_at', { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ products: products || [] });
}

// POST — add a new product (goes straight to pending_review)
export async function POST(req) {
  const vendorId = await getVendorId();
  if (!vendorId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json();
  const { name, description, price, category, image_urls, stock_quantity } = body;

  if (!name || !price) {
    return NextResponse.json({ error: 'Name and price are required' }, { status: 400 });
  }

  const { data, error } = await supabase
    .from('products')
    .insert({
      vendor_id: vendorId,
      name,
      description: description || '',
      price: parseFloat(price),
      category: category || 'General',
      image_urls: image_urls || [],
      status: 'pending_review',
      is_available: true,
      stock_quantity: stock_quantity != null ? parseInt(stock_quantity) : null,
    })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ product: data });
}

// PUT — edit an existing product (resets to pending_review)
export async function PUT(req) {
  const vendorId = await getVendorId();
  if (!vendorId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json();
  const { id, name, description, price, category, image_urls, stock_quantity } = body;

  // Verify ownership
  const { data: existing } = await supabase
    .from('products')
    .select('id, vendor_id')
    .eq('id', id)
    .single();

  if (!existing || existing.vendor_id !== vendorId) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const { error } = await supabase
    .from('products')
    .update({
      name,
      description: description || '',
      price: parseFloat(price),
      category: category || 'General',
      image_urls: image_urls || [],
      status: 'pending_review',
      stock_quantity: stock_quantity != null ? parseInt(stock_quantity) : null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ success: true });
}

// PATCH — toggle availability only (no re-review triggered)
export async function PATCH(req) {
  const vendorId = await getVendorId();
  if (!vendorId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id, is_available } = await req.json();

  // Verify ownership
  const { data: existing } = await supabase
    .from('products')
    .select('id, vendor_id')
    .eq('id', id)
    .single();

  if (!existing || existing.vendor_id !== vendorId) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const { error } = await supabase
    .from('products')
    .update({ is_available })
    .eq('id', id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ success: true });
}