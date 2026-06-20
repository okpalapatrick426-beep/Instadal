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
  const { name, description, price, category, image_urls, stock_quantity, track_stock } = body;

  if (!name || !price) {
    return NextResponse.json({ error: 'Name and price are required' }, { status: 400 });
  }

  // track_stock=true requires a real non-negative number — otherwise we'd be
  // claiming to track inventory while silently treating it as unlimited,
  // which is exactly the misleading state we're trying to eliminate.
  const tracking = !!track_stock;
  const qty = tracking ? Math.max(0, parseInt(stock_quantity) || 0) : null;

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
      is_available: tracking ? qty > 0 : true,
      track_stock: tracking,
      stock_quantity: qty,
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
  const { id, name, description, price, category, image_urls, stock_quantity, track_stock } = body;

  // Verify ownership
  const { data: existing } = await supabase
    .from('products')
    .select('id, vendor_id, is_available')
    .eq('id', id)
    .single();

  if (!existing || existing.vendor_id !== vendorId) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const tracking = !!track_stock;
  const qty = tracking ? Math.max(0, parseInt(stock_quantity) || 0) : null;

  const { error } = await supabase
    .from('products')
    .update({
      name,
      description: description || '',
      price: parseFloat(price),
      category: category || 'General',
      image_urls: image_urls || [],
      status: 'pending_review',
      track_stock: tracking,
      stock_quantity: qty,
      // If they just turned tracking on with 0 left, don't silently keep it
      // "available" — but if tracking is off, restore availability since
      // unlimited items shouldn't be hidden by a stale stock state.
      is_available: tracking ? qty > 0 : true,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ success: true });
}

// PATCH — toggle availability and/or adjust stock quantity. No re-review
// triggered: this is the fast path vendors use dozens of times a day, so it
// must never get routed back through admin moderation.
export async function PATCH(req) {
  const vendorId = await getVendorId();
  if (!vendorId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id, is_available, stock_quantity, stock_delta } = await req.json();

  // Verify ownership
  const { data: existing } = await supabase
    .from('products')
    .select('id, vendor_id, track_stock, stock_quantity')
    .eq('id', id)
    .single();

  if (!existing || existing.vendor_id !== vendorId) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const updates = {};

  if (is_available !== undefined) {
    updates.is_available = is_available;
  }

  // Two ways to update quantity: an absolute set (typed in), or a relative
  // delta (+1 / -1 from the quick stepper). Both only apply if this product
  // actually has tracking turned on — otherwise there's no number to adjust.
  if (existing.track_stock && (stock_quantity !== undefined || stock_delta !== undefined)) {
    const current = existing.stock_quantity || 0;
    const next = stock_quantity !== undefined
      ? Math.max(0, parseInt(stock_quantity) || 0)
      : Math.max(0, current + (parseInt(stock_delta) || 0));
    updates.stock_quantity = next;
    // Honesty guardrail: hit zero -> auto-hide from the storefront so the
    // listing can never silently oversell. Restock above zero -> bring it
    // back automatically too, so the vendor doesn't have to remember a
    // second manual step.
    updates.is_available = next > 0;
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: 'Nothing to update' }, { status: 400 });
  }

  const { data, error } = await supabase
    .from('products')
    .update(updates)
    .eq('id', id)
    .select('id, is_available, stock_quantity')
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ success: true, product: data });
}
