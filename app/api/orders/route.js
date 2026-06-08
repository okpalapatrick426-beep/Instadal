import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

// POST — verify payment with Paystack and save order to Supabase
export async function POST(req) {
  const { reference, customerName, customerEmail, customerPhone, deliveryAddress, city, items, subtotal, deliveryFee, total } = await req.json();

  if (!reference) return NextResponse.json({ error: 'No reference' }, { status: 400 });

  // Check if order already saved (prevent duplicates on double-call)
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
    headers: {
      Authorization: 'Bearer ' + process.env.PAYSTACK_SECRET_KEY,
    },
  });
  const paystackData = await paystackRes.json();

  if (!paystackData.status || paystackData.data?.status !== 'success') {
    return NextResponse.json({ error: 'Payment not verified' }, { status: 402 });
  }

  // Save order to Supabase
  const orderCode = 'INS-' + Math.floor(1000 + Math.random() * 9000);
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
    })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ success: true, order });
}

// GET — fetch orders by customer email, phone, or single order by id
export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const email = searchParams.get('email');
  const phone = searchParams.get('phone');
  const id = searchParams.get('id');

  // Single order status poll
  if (id) {
    const { data: order } = await supabase
      .from('orders')
      .select('id, status')
      .eq('id', id)
      .single();
    return NextResponse.json({ order: order || null });
  }

  if (!email && !phone) {
    return NextResponse.json({ error: 'Email or phone required' }, { status: 400 });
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