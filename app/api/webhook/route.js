import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { supabase } from '@/lib/supabase';

function generateOrderCode() {
  const ts   = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).slice(2, 5).toUpperCase();
  return `INS-${ts}-${rand}`;
}

// ── Notify YOU (admin) on WhatsApp via CallMeBot (free, no API approval) ─────
// One-time setup: Send "I allow callmebot to send me messages" to +34 644 59 78 64 on WhatsApp
// Then add CALLMEBOT_PHONE and CALLMEBOT_APIKEY to your Vercel env vars
async function notifyAdminWhatsApp(order) {
  const phone  = process.env.CALLMEBOT_PHONE;   // your WA number e.g. 2348012345678
  const apiKey = process.env.CALLMEBOT_APIKEY;  // key CallMeBot sends you after activation
  if (!phone || !apiKey) return;

  const items   = (order.items || []);
  const summary = items.map(i => `${i.quantity || 1}x ${i.name}`).join(', ');
  const message = [
    `🛵 *NEW ORDER — Instadal*`,
    `📦 ${order.order_code}`,
    `👤 ${order.customer_name} · ${order.customer_phone}`,
    `📍 ${order.delivery_address}, ${order.city}`,
    `🛒 ${summary}`,
    `💰 ₦${Number(order.total_amount).toLocaleString()}`,
    `🔗 instadal.vercel.app/admin/orders`,
  ].join('\n');

  const url = `https://api.callmebot.com/whatsapp.php?phone=${phone}&text=${encodeURIComponent(message)}&apikey=${apiKey}`;
  try { await fetch(url); } catch (e) { console.error('CallMeBot error:', e); }
}

// ── Save pending WA confirmation message for customer (admin sends with 1 click) ──
async function scheduleCustomerWhatsApp(order) {
  if (!order.customer_phone) return;

  const items   = (order.items || []);
  const summary = items.map(i => `${i.quantity || 1}x ${i.name}`).join(', ');
  const message = [
    `✅ *Order Confirmed — Instadal*`,
    ``,
    `Hi ${order.customer_name || 'there'}! Your order has been received.`,
    ``,
    `📦 *Order:* ${order.order_code}`,
    `🛒 *Items:* ${summary}`,
    `💰 *Total:* ₦${Number(order.total_amount).toLocaleString()}`,
    `📍 *Delivery to:* ${order.delivery_address}`,
    `⏱ *Est. delivery:* ~30–45 minutes`,
    ``,
    `Track your order: ${process.env.NEXT_PUBLIC_APP_URL || 'https://instadal.vercel.app'}/orders`,
    ``,
    `Questions? Reply to this message.`,
  ].join('\n');

  await supabase
    .from('orders')
    .update({ pending_whatsapp_message: message })
    .eq('id', order.id);
}

// ── Decrement stock for tracked products after a successful order ───────────
// Only touches products that have track_stock = true — untracked ("made to
// order") products are intentionally left alone, exactly as before. Each
// tracked product is clamped at 0 and auto-flipped to is_available = false
// the moment it hits zero, so it disappears from the storefront immediately
// rather than relying on the vendor to notice and hide it manually.
async function decrementStock(items) {
  if (!Array.isArray(items) || items.length === 0) return;

  const ids = items.map(i => i.id).filter(Boolean);
  if (ids.length === 0) return;

  const { data: products } = await supabase
    .from('products')
    .select('id, track_stock, stock_quantity')
    .in('id', ids);

  if (!products || products.length === 0) return;

  const updates = products
    .filter(p => p.track_stock)
    .map(p => {
      const orderedItem = items.find(i => i.id === p.id);
      const qtyOrdered = (orderedItem && orderedItem.quantity) || 1;
      const next = Math.max(0, (p.stock_quantity || 0) - qtyOrdered);
      return { id: p.id, stock_quantity: next, is_available: next > 0 };
    });

  // Supabase JS has no native bulk-update-with-different-values, so each
  // tracked product is updated individually. Order volume per webhook call
  // is small (one customer's cart), so this stays well within limits.
  await Promise.all(
    updates.map(u =>
      supabase.from('products').update({ stock_quantity: u.stock_quantity, is_available: u.is_available }).eq('id', u.id)
    )
  );
}

export async function POST(req) {
  const signature = req.headers.get('x-paystack-signature');
  const body      = await req.text();

  const hmac = crypto.createHmac('sha512', process.env.PAYSTACK_SECRET_KEY);
  const hash = hmac.update(body).digest('hex');
  if (hash !== signature) {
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
      const orderCode = generateOrderCode();
      const scheduledForTs = metadata.scheduled_for ? new Date(metadata.scheduled_for).toISOString() : null;

      const { data: newOrder, error } = await supabase
        .from('orders')
        .insert({
          customer_name:      metadata.customer_name     || '',
          customer_email:     metadata.customer_email    || '',
          customer_phone:     metadata.customer_phone    || '',
          delivery_address:   metadata.delivery_address  || '',
          city:               metadata.city              || 'Awka',
          total_amount:       (amount || 0) / 100,
          paystack_reference: reference,
          status:             'pending',
          items:              metadata.cart_items        || [],
          order_code:         orderCode,
          nickname:           metadata.nickname          || null,
          vendor_ids:         metadata.vendor_ids        || [],
          is_scheduled:       !!(scheduledForTs),
          scheduled_for:      scheduledForTs,
          scheduled_status:   scheduledForTs ? 'waiting' : null,
        })
        .select()
        .single();

      if (!error && newOrder) {
        // Fire both in parallel
        await Promise.all([
          notifyAdminWhatsApp(newOrder),
          scheduleCustomerWhatsApp(newOrder),
          decrementStock(newOrder.items),
        ]);
      }
    }
  }

  return NextResponse.json({ received: true }, { status: 200 });
}
