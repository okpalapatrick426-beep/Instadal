export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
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

// ─────────────────────────────────────────────────────────────────────────────
// SECURITY HISTORY — read before touching this file:
//
// This route used to take customerName/email/phone, items, subtotal,
// deliveryFee, total, nickname, vendorIds, and scheduledFor straight from
// the request body, only checking that the client's claimed `total` matched
// what Paystack actually charged. But the charged amount was ALSO set by
// the client (via /api/checkout), and item prices were never checked
// against the product catalog at all — someone could pay a token amount
// and still get an order created for whatever expensive items they listed.
//
// FIX: /api/checkout now writes the verified items/subtotal/delivery_fee/
// scheduling info into the Paystack transaction's metadata at creation time
// (server-side, from the database). This endpoint reads the order's
// contents from THAT metadata — which only our server could have set —
// rather than from whatever the client sends here. `reference` is the only
// thing that needs to come from the client. This mirrors exactly what
// /api/webhook already does (the two paths must agree, since either one
// might be the one that actually creates the order).
// ─────────────────────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { reference } = body;

  if (!reference) return NextResponse.json({ error: 'No reference' }, { status: 400 });

  const { data: existing } = await supabase
    .from('orders')
    .select('*')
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

  const { amount, metadata } = paystackData.data;
  if (!metadata || !Array.isArray(metadata.cart_items)) {
    // Should never happen for transactions created via our own /api/checkout,
    // but guard against malformed/foreign references rather than falling
    // back to trusting the request body.
    return NextResponse.json({ error: 'Order details missing from transaction' }, { status: 422 });
  }

  const items        = metadata.cart_items;
  const totalAmount  = (amount || 0) / 100; // what was actually charged — source of truth
  const subtotal     = typeof metadata.subtotal === 'number' ? metadata.subtotal : items.reduce((s, i) => s + (i.price || 0) * (i.quantity || 1), 0);
  const deliveryFee  = typeof metadata.delivery_fee === 'number' ? metadata.delivery_fee : Math.max(0, totalAmount - subtotal);

  const scheduledForTs = metadata.scheduled_for ? new Date(metadata.scheduled_for).toISOString() : null;
  const orderCode = generateOrderCode();

  const pendingOrder = {
    customer_name: metadata.customer_name,
    customer_phone: metadata.customer_phone,
    delivery_address: metadata.delivery_address,
    total_amount: totalAmount,
    order_code: orderCode,
    items,
  };
  const whatsappMessage = buildWhatsAppMessage(pendingOrder);

  const { data: order, error } = await supabase
    .from('orders')
    .insert({
      customer_name:            metadata.customer_name      || '',
      customer_email:           metadata.customer_email     || '',
      customer_phone:           metadata.customer_phone     || '',
      delivery_address:         metadata.delivery_address   || '',
      city:                     metadata.city                || 'Port Harcourt',
      total_amount:             totalAmount,
      paystack_reference:       reference,
      status:                   'pending',
      items:                    items,
      order_code:               orderCode,
      nickname:                 metadata.nickname           || null,
      vendor_ids:               metadata.vendor_ids || [],
      is_scheduled:             !!(scheduledForTs),
      scheduled_for:            scheduledForTs,
      scheduled_status:         scheduledForTs ? 'waiting' : null,
      pending_whatsapp_message: whatsappMessage,
    })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ success: true, order, subtotal, deliveryFee });
}

export async function GET(req: NextRequest) {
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
