import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

// ── helpers ──────────────────────────────────────────────────────────────────

// Fix 3: Infinite order codes — timestamp (base36) + random suffix.
// e.g. INS-LQZK48-X7F. Never repeats, handles billions of orders.
function generateOrderCode() {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).slice(2, 5).toUpperCase();
  return `INS-${ts}-${rand}`;
}

// POST — verify payment with Paystack and save order to Supabase
export async function POST(req) {
  const {
    reference,
    customerName, customerEmail, customerPhone,
    deliveryAddress, city,
    items, subtotal, deliveryFee, total,
    nickname,              // Fix 2: nickname-based order lookup
    vendorIds,             // Fix 11: which vendors are in this order
  } = await req.json();

  if (!reference) return NextResponse.json({ error: 'No reference' }, { status: 400 });

  // Prevent duplicates on double-call
  const { data: existing } = await supabase
    .from('orders')
    .select('id, status')
    .eq('paystack_reference', reference)
    .single();

  if (existing) {
    return NextResponse.json({ success: true, order: existing, alreadySaved: true });
  }

  // Verify payment with Paystack
  const paystackRes = await fetch('https://api.paystack.co/transaction/verify/' + reference, {
    headers: { Authorization: 'Bearer ' + process.env.PAYSTACK_SECRET_KEY },
  });
  const paystackData = await paystackRes.json();

  if (!paystackData.status || paystackData.data?.status !== 'success') {
    return NextResponse.json({ error: 'Payment not verified' }, { status: 402 });
  }

  // Fix 1: Server-side amount verification — compare what Paystack received vs
  // what the client claims. Allow ₦1 tolerance for rounding.
  const paidAmount = paystackData.data.amount / 100; // kobo → naira
  if (Math.abs(paidAmount - total) > 1) {
    return NextResponse.json(
      { error: 'Payment amount mismatch. Expected ₦' + total + ' but received ₦' + paidAmount },
      { status: 402 }
    );
  }

  // Save order
  const orderCode = generateOrderCode();
  const { data: order, error } = await supabase
    .from('orders')
    .insert({
      customer_name: customerName,
      customer_email: customerEmail,
      customer_phone: customerPhone,
      delivery_address: deliveryAddress,
      city: city || 'Port Harcourt',
      total_amount: total,
      paystack_reference: reference,
      status: 'pending',
      items: items,
      order_code: orderCode,
      nickname: nickname || null,          // Fix 2
      vendor_ids: vendorIds || [],          // Fix 11
    })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ success: true, order });
}

// GET — fetch orders by nickname, email, phone, or single order by id
export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const email    = searchParams.get('email');
  const phone    = searchParams.get('phone');
  const id       = searchParams.get('id');
  const nickname = searchParams.get('nickname'); // Fix 2

  // Single order status poll (for 1-second polling — Fix 8)
  if (id) {
    const { data: order } = await supabase
      .from('orders')
      .select('id, status')
      .eq('id', id)
      .single();
    return NextResponse.json({ order: order || null });
  }

  // Fix 2: nickname lookup
  if (nickname) {
    const { data: orders, error } = await supabase
      .from('orders')
      .select('*')
      .eq('nickname', nickname.toLowerCase().trim())
      .order('created_at', { ascending: false })
      .limit(20);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ orders: orders || [] });
  }

  if (!email && !phone) {
    return NextResponse.json({ error: 'Nickname, email, or phone required' }, { status: 400 });
  }

  let query = supabase
    .from('orders')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(20);

  if (email) query = query.eq('customer_email', email);
  else if (phone) query = query.eq('customer_phone', phone);

  const { data: orders, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ orders: orders || [] });
}
