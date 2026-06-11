import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { supabase } from '@/lib/supabase';

// ── Infinite order code (same formula as orders/route.js) ────────────────────
function generateOrderCode() {
  const ts   = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).slice(2, 5).toUpperCase();
  return `INS-${ts}-${rand}`;
}

// ── WhatsApp confirmation via wa.me (free, no API needed) ────────────────────
// Sends a pre-filled WhatsApp message to the customer's phone.
// Works by opening the wa.me link server-side — no third-party service needed.
// NOTE: This approach works when the customer has WhatsApp. The link opens
// a message from Instadal's number to the customer.
// For server-initiated messages, you need WhatsApp Business API (paid).
// Instead, we store the message in the order and the admin/support sends it.
// The REAL solution is implemented below: we save a pending_whatsapp_message
// on the order, and the admin orders page shows a one-click "Send WA" button.
async function scheduleWhatsAppConfirmation(order, waNumber) {
  if (!waNumber || !order.customer_phone) return;

  const items  = (order.items || []);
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
    `⏱ *Est. delivery:* ~30 minutes`,
    ``,
    `Track your order here: ${process.env.NEXT_PUBLIC_APP_URL}/orders`,
    ``,
    `Questions? Reply to this message.`,
  ].join('\n');

  // Save the message on the order so admin can send it with one click
  await supabase
    .from('orders')
    .update({ pending_whatsapp_message: message })
    .eq('id', order.id);
}

export async function POST(req) {
  const signature = req.headers.get('x-paystack-signature');
  const body      = await req.text();

  // Verify the request is genuinely from Paystack
  const hmac = crypto.createHmac('sha512', process.env.PAYSTACK_SECRET_KEY);
  const hash = hmac.update(body).digest('hex');

  if (hash !== signature) {
    return NextResponse.json({ message: 'Invalid signature' }, { status: 400 });
  }

  const event = JSON.parse(body);

  if (event.event === 'charge.success') {
    const { reference, metadata, amount } = event.data;

    // Check for duplicate — don't double-save
    const { data: existing } = await supabase
      .from('orders')
      .select('id')
      .eq('paystack_reference', reference)
      .single();

    if (!existing && metadata) {
      // Fix 1: include ALL required columns that the normal orders route includes
      const orderCode = generateOrderCode();

      const { data: newOrder, error } = await supabase
        .from('orders')
        .insert({
          customer_name:     metadata.customer_name     || '',
          customer_email:    metadata.customer_email    || '',
          customer_phone:    metadata.customer_phone    || '',
          delivery_address:  metadata.delivery_address  || '',
          city:              metadata.city              || 'Port Harcourt',
          total_amount:      (amount || 0) / 100,
          paystack_reference: reference,
          status:            'pending',
          items:             metadata.cart_items        || [],
          order_code:        orderCode,                         // Fix 1: was missing
          nickname:          metadata.nickname          || null, // Fix 1: was missing
          vendor_ids:        metadata.vendor_ids        || [],   // Fix 1: was missing
        })
        .select()
        .single();

      if (!error && newOrder) {
        // Get admin WhatsApp number to attach confirmation message
        const { data: waSetting } = await supabase
          .from('app_settings')
          .select('value')
          .eq('key', 'whatsapp_support')
          .single();

        await scheduleWhatsAppConfirmation(newOrder, waSetting?.value);
      }
    }
  }

  return NextResponse.json({ received: true }, { status: 200 });
}
