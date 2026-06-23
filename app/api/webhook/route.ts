export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { supabase } from '@/lib/supabase';
import { sendWA } from '@/lib/whatsapp';

function generateOrderCode() {
  const ts   = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).slice(2, 5).toUpperCase();
  return `INS-${ts}-${rand}`;
}

function fmt(n: number) { return `₦${Number(n).toLocaleString('en-NG')}`; }

async function notifyAdmin(order: any) {
  const adminPhone = process.env.WA_ADMIN_PHONE;
  if (!adminPhone) return;

  const items   = order.items || [];
  const summary = items.map((i: any) => `• ${i.quantity || 1}× ${i.name} — ${fmt(i.price * (i.quantity || 1))}`).join('\n');

  const msg = [
    `🛎 *New Order — Instadal*`,
    ``,
    `📦 *${order.order_code}*`,
    `👤 ${order.customer_name}`,
    `📞 ${order.customer_phone}`,
    `📍 ${order.delivery_address}, ${order.city}`,
    ``,
    `🛒 *Items:*`,
    summary,
    ``,
    `💰 *Total: ${fmt(order.total_amount)}*`,
    ``,
    `Reply *a_orders* to see all active orders.`,
    `Reply *push [n]* after typing a_orders to dispatch.`,
  ].join('\n');

  await sendWA(adminPhone, msg);
}

async function notifyCustomer(order: any) {
  if (!order.customer_phone) return;

  const items   = order.items || [];
  const summary = items.map((i: any) => `• ${i.quantity || 1}× ${i.name}`).join('\n');
  const appUrl  = process.env.NEXT_PUBLIC_APP_URL || 'https://instadal.vercel.app';

  const msg = [
    `✅ *Order Received — Instadal*`,
    ``,
    `Hi ${order.customer_name || 'there'}! We got your order.`,
    ``,
    `📦 *Order Code:* ${order.order_code}`,
    ``,
    `🛒 *Items:*`,
    summary,
    ``,
    `💰 *Total: ${fmt(order.total_amount)}*`,
    `📍 *Deliver to:* ${order.delivery_address}`,
    `⏱ *Est. delivery:* 30–45 minutes`,
    ``,
    `Type *track* here to check your order status anytime.`,
    `Or visit: ${appUrl}/orders`,
  ].join('\n');

  await sendWA(order.customer_phone, msg);
}

export async function POST(req: NextRequest) {
  const signature = req.headers.get('x-paystack-signature');
  const body      = await req.text();

  const hmac = crypto.createHmac('sha512', process.env.PAYSTACK_SECRET_KEY!);
  const hash = hmac.update(body).digest('hex');

  let validSignature = false;
  try {
    validSignature = !!signature && crypto.timingSafeEqual(
      Buffer.from(hash,      'hex'),
      Buffer.from(signature, 'hex')
    );
  } catch { validSignature = false; }

  if (!validSignature) {
    return NextResponse.json({ message: 'Invalid signature' }, { status: 400 });
  }

  const event = JSON.parse(body);

  if (event.event === 'charge.success') {
    const { reference, metadata, amount } = event.data;

    const { data: existing } = await supabase
      .from('orders')
      .select('id')
      .eq('paystack_reference', reference)
      .single();

    if (!existing && metadata) {
      const orderCode        = generateOrderCode();
      const scheduledForTs   = metadata.scheduled_for ? new Date(metadata.scheduled_for).toISOString() : null;

      const { data: newOrder, error } = await supabase
        .from('orders')
        .insert({
          customer_name:      metadata.customer_name    || '',
          customer_email:     metadata.customer_email   || '',
          customer_phone:     metadata.customer_phone   || '',
          delivery_address:   metadata.delivery_address || '',
          city:               metadata.city             || 'Awka',
          total_amount:       (amount || 0) / 100,
          paystack_reference: reference,
          status:             'pending',
          items:              metadata.cart_items       || [],
          order_code:         orderCode,
          nickname:           metadata.nickname         || null,
          vendor_ids:         metadata.vendor_ids       || [],
          is_scheduled:       !!(scheduledForTs),
          scheduled_for:      scheduledForTs,
          scheduled_status:   scheduledForTs ? 'waiting' : null,
        })
        .select()
        .single();

      if (!error && newOrder) {
        await Promise.all([
          notifyAdmin(newOrder),
          notifyCustomer(newOrder),
        ]);
      }
    }
  }

  return NextResponse.json({ received: true }, { status: 200 });
}
