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

// ── Auto-push: create order_slices and notify vendors immediately ────────────
// This is called right after the order is created so there is zero delay —
// the vendor gets the WA message the moment Paystack confirms payment.
// Admin gets a summary WA and sees the order arrive live in the dashboard
// via Supabase realtime, with all slices already created.
async function autoPushToVendors(order: any) {
  const { data: vendors } = await supabase
    .from('vendors')
    .select('id, name, phone, delivery_mode')
    .eq('is_active', true);

  if (!vendors || vendors.length === 0) return;

  const vendorMap:  Record<string, any[]> = {};
  const vendorInfo: Record<string, any>   = {};
  vendors.forEach(v => { vendorInfo[v.id] = v; });

  const items = order.items || [];
  items.forEach((item: any) => {
    // Use item.vendorId to route to the right vendor;
    // fall back to first active vendor only if vendorId is missing (shouldn't happen post-checkout fix)
    const vid = item.vendorId || vendors[0].id;
    if (!vendorMap[vid]) vendorMap[vid] = [];
    vendorMap[vid].push(item);
  });

  // Only push slices for vendors that actually have items in this order
  const relevantVendorIds = Object.keys(vendorMap);
  if (relevantVendorIds.length === 0) return;

  const slices = relevantVendorIds.map(vendorId => ({
    order_id:      order.id,
    vendor_id:     vendorId,
    items:         vendorMap[vendorId],
    subtotal:      vendorMap[vendorId].reduce((s: number, i: any) => s + (i.price * (i.quantity || 1)), 0),
    status:        'sent',
    delivery_mode: vendorInfo[vendorId] && vendorInfo[vendorId].delivery_mode ? vendorInfo[vendorId].delivery_mode : 'instadal_delivers',
  }));

  await supabase.from('order_slices').insert(slices);

  await supabase.from('orders')
    .update({ status: 'processing', pushed_at: new Date().toISOString() })
    .eq('id', order.id);

  // In-app notifications for each vendor
  await supabase.from('notifications').insert(
    relevantVendorIds.map(vendorId => ({
      vendor_id: vendorId,
      title:     'New Order Received',
      message:   `${(vendorMap[vendorId] || []).length} item(s) in order ${order.order_code}`,
      is_read:   false,
    }))
  );

  // WhatsApp to each vendor
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://instadal.vercel.app';

  for (const vendorId of relevantVendorIds) {
    const vendor = vendorInfo[vendorId];
    if (!vendor || !vendor.phone) continue;

    const vendorItems = vendorMap[vendorId];
    const itemList = vendorItems
      .map((i: any) => `• ${i.quantity || 1}× ${i.name} — ${fmt(i.price * (i.quantity || 1))}`)
      .join('\n');
    const subtotal = vendorItems.reduce((s: number, i: any) => s + (i.price * (i.quantity || 1)), 0);

    const msg = [
      `🍽 *New Order — ${vendor.name}*`,
      ``,
      `📦 *Order:* ${order.order_code}`,
      ``,
      `🛒 *Your items:*`,
      itemList,
      ``,
      `💰 *Your subtotal: ${fmt(subtotal)}*`,
      ``,
      `✅ Reply *confirm 1* to confirm this order.`,
      `📦 Reply *ready 1* when it's packed.`,
      ``,
      `Or manage on your portal: ${appUrl}/merchant/orders`,
    ].join('\n');

    await sendWA(vendor.phone, msg);
  }

  // WhatsApp summary to admin
  const adminPhone = process.env.WA_ADMIN_PHONE;
  if (adminPhone) {
    const vendorNames = relevantVendorIds.map(vid => vendorInfo[vid] && vendorInfo[vid].name ? vendorInfo[vid].name : vid).join(', ');
    await sendWA(adminPhone,
      `🚀 *Auto-pushed: ${order.order_code}*\nVendors notified: ${vendorNames}\nCustomer: ${order.customer_name}\nTotal: ${fmt(order.total_amount)}\n\nType *a_orders* to monitor.`
    );
  }
}

async function notifyCustomer(order: any) {
  if (!order.customer_phone) return;

  const items   = order.items || [];
  const summary = items.map((i: any) => `• ${i.quantity || 1}× ${i.name}`).join('\n');
  const appUrl  = process.env.NEXT_PUBLIC_APP_URL || 'https://instadal.vercel.app';

  const msg = [
    `✅ *Order Received — Instadal*`,
    ``,
    `Hi ${order.customer_name || 'there'}! We got your order and it's being prepared now.`,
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
      const orderCode      = generateOrderCode();
      const scheduledForTs = metadata.scheduled_for ? new Date(metadata.scheduled_for).toISOString() : null;

      const { data: newOrder, error } = await supabase
        .from('orders')
        .insert({
          customer_name:      metadata.customer_name    || '',
          customer_email:     metadata.customer_email   || '',
          customer_phone:     metadata.customer_phone   || '',
          delivery_address:   metadata.delivery_address || '',
          city:               metadata.city             || '',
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
        // Notify customer first, then auto-push to vendors immediately.
        // Scheduled orders skip auto-push — they wait until scheduled_for time.
        await notifyCustomer(newOrder);
        if (!scheduledForTs) {
          await autoPushToVendors(newOrder);
        }
      }
    }
  }

  return NextResponse.json({ received: true }, { status: 200 });
}
