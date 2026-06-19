import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

function generateOrderCode() {
  const ts   = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).slice(2, 5).toUpperCase();
  return `INS-${ts}-${rand}`;
}

function buildWhatsAppMessage(order) {
  const items   = order.items || [];
  const summary = items.length > 0
    ? items.map(i => `  • ${i.quantity || 1}x ${i.name} — ₦${Number((i.price || 0) * (i.quantity || 1)).toLocaleString()}`).join('\n')
    : '  • (no items)';

  return [
    `✅ *Order Confirmed — Instadal*`,
    ``,
    `Hi ${order.customer_name || 'there'}! Your order is confirmed and being processed.`,
    ``,
    `🧾 *Order Code:* ${order.order_code}`,
    ``,
    `🛒 *Your Items:*`,
    summary,
    ``,
    `💰 *Total Paid:* ₦${Number(order.total_amount).toLocaleString()}`,
    `📍 *Deliver to:* ${order.delivery_address}`,
    `⏱ *Estimated Delivery:* ~30 minutes`,
    ``,
    `Track your order: ${process.env.NEXT_PUBLIC_APP_URL || 'https://instadal.vercel.app'}/orders`,
    ``,
    `Need help? Reply to this message. — Instadal Team`,
  ].join('\n');
}

export async function POST(req) {
  const {
    reference,
    customerName, customerEmail, customerPhone,
    deliveryAddress, city,
    items, subtotal, deliveryFee, total,
    nickname,
    vendorIds,
    scheduledFor,
  } = await req.json();

  if (!reference) return NextResponse.json({ error: 'No reference' }, { status: 400 });

  const { data: existing } = await supabase
    .from('orders')
    .select('id, status, order_code')
    .eq('paystack_reference', reference)
    .single();

  if (existing) {
    return NextResponse.json({ success: true, order: existing, alreadySaved: true });
  }

  const paystackRes  = await fetch('https://api.paystack.co/transaction/verify/' + reference, {
    headers: { Authorization: 'Bearer ' + process.env.PAYSTACK_SECRET_KEY },
  });
  const paystackData = await paystackRes.json();

  if (!paystackData.status || !paystackData.data || paystackData.data.status !== 'success') {
    return NextResponse.json({ error: 'Payment not verified' }, { status: 402 });
  }

  const paidAmount = paystackData.data.amount / 100;
  if (Math.abs(paidAmount - total) > 1) {
    return NextResponse.json(
      { error: `Payment amount mismatch. Expected ₦${total} but received ₦${paidAmount}` },
      { status: 402 }
    );
  }

  const orderCode = generateOrderCode();

  const pendingOrder = { customer_name: customerName, customer_phone: customerPhone, delivery_address: deliveryAddress, total_amount: total, order_code: orderCode, items: items || [] };
  const whatsappMessage = buildWhatsAppMessage(pendingOrder);

  const isScheduled    = !!(scheduledFor);
  const scheduledForTs = scheduledFor ? new Date(scheduledFor).toISOString() : null;

  const { data: order, error } = await supabase
    .from('orders')
    .insert({
      customer_name:            customerName,
      customer_email:           customerEmail,
      customer_phone:           customerPhone,
      delivery_address:         deliveryAddress,
      city:                     city || 'Port Harcourt',
      total_amount:             total,
      paystack_reference:       reference,
      status:                   'pending',
      items:                    items,
      order_code:               orderCode,
      nickname:                 nickname || null,
      vendor_ids:               vendorIds || [],
      pending_whatsapp_message: whatsappMessage,
      is_scheduled:             isScheduled,
      scheduled_for:            scheduledForTs,
      scheduled_status:         isScheduled ? 'waiting' : null,
    })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ success: true, order });
}

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const email    = searchParams.get('email');
  const phone    = searchParams.get('phone');
  const id       = searchParams.get('id');
  const nickname = searchParams.get('nickname');

  if (id) {
    const { data: order } = await supabase.from('orders').select('id, status').eq('id', id).single();
    return NextResponse.json({ order: order || null });
  }

  if (nickname) {
    const { data: orders, error } = await supabase.from('orders').select('*').eq('nickname', nickname.toLowerCase().trim()).order('created_at', { ascending: false }).limit(20);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ orders: orders || [] });
  }

  if (!email && !phone) return NextResponse.json({ error: 'Nickname, email, or phone required' }, { status: 400 });

  let query = supabase.from('orders').select('*').order('created_at', { ascending: false }).limit(20);
  if (email) query = query.eq('customer_email', email);
  else if (phone) query = query.eq('customer_phone', phone);

  const { data: orders, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ orders: orders || [] });
}
