import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { supabase } from '@/lib/supabase';

async function getVendorId() {
  const cookieStore = await cookies();
  return cookieStore.get('merchant_session')?.value || null;
}

// POST — bulk insert products from CSV data
// Body: { products: [{ name, description, price, category, stock_quantity }] }
export async function POST(req) {
  const vendorId = await getVendorId();
  if (!vendorId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { products } = await req.json();

  if (!Array.isArray(products) || products.length === 0) {
    return NextResponse.json({ error: 'No products provided' }, { status: 400 });
  }

  if (products.length > 500) {
    return NextResponse.json({ error: 'Maximum 500 products per batch' }, { status: 400 });
  }

  // Validate and clean rows
  const rows = [];
  const errors = [];

  products.forEach((p, i) => {
    const name = (p.name || '').trim();
    const price = parseFloat(p.price);
    if (!name) { errors.push('Row ' + (i + 1) + ': name is required'); return; }
    if (isNaN(price) || price <= 0) { errors.push('Row ' + (i + 1) + ': price must be a positive number'); return; }

    // A CSV row that includes a stock number is an explicit signal the
    // vendor wants this item tracked — leaving the column blank keeps the
    // product unlimited, same as the manual "Add Product" form.
    const hasQty = p.stock_quantity !== undefined && String(p.stock_quantity).trim() !== '';
    const qty = hasQty ? Math.max(0, parseInt(p.stock_quantity) || 0) : null;

    rows.push({
      vendor_id: vendorId,
      name,
      description: (p.description || '').trim(),
      price,
      category: (p.category || 'General').trim(),
      image_urls: [],
      status: 'pending_review',
      track_stock: hasQty,
      is_available: hasQty ? qty > 0 : true,
      stock_quantity: qty,
    });
  });

  if (errors.length > 0) {
    return NextResponse.json({ error: 'Validation errors', details: errors }, { status: 400 });
  }

  // Insert in batches of 100
  const batchSize = 100;
  let inserted = 0;
  for (let i = 0; i < rows.length; i += batchSize) {
    const batch = rows.slice(i, i + batchSize);
    const { error } = await supabase.from('products').insert(batch);
    if (error) return NextResponse.json({ error: 'DB error: ' + error.message }, { status: 500 });
    inserted += batch.length;
  }

  return NextResponse.json({ success: true, inserted });
}
