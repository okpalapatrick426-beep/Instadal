export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { checkAdmin } from '@/lib/checkAdmin';

// ─────────────────────────────────────────────────────────────────────────────
// Push order to vendors — now with WhatsApp notification per vendor.
//
// When admin hits "Push to Vendors", two things happen per vendor:
//   1. An order_slice row is created (as before)
//   2. A WhatsApp message is sent directly to that vendor's phone via CallMeBot
//      so vendors who are offline on the app still get notified immediately.
//
// CallMeBot is a free WhatsApp gateway. Each vendor needs to add the CallMeBot
// number once (wa.me/34644597536?text=I+allow+callmebot+to+send+me+messages).
// After that, messages come through even when they're not on the app.
//
// Env vars required:
//   CALLMEBOT_PHONE   — admin's WhatsApp number (receives order alerts)
//   CALLMEBOT_APIKEY  — admin's CallMeBot API key
//   NEXT_PUBLIC_APP_URL — for deeplinks in messages
// ─────────────────────────────────────────────────────────────────────────────

async function sendWhatsAppToVendor(phone: string, message: string): Promise<{ sent?: boolean; skipped?: boolean; error?: string }> {
  if (!phone) return { skipped: true };

  // Normalise Nigerian numbers
  const digits = phone.replace(/\D/g, '');
  const intl   = digits.startsWith('0')
    ? '234' + digits.slice(1)
    : digits.startsWith('234') ? digits : '234' + digits;

  // Each vendor needs their own CallMeBot API key.
  // We store it on the vendor row as callmebot_apikey.
  // If not set, we fall back to opening a WA deep-link for admin to forward manually.
  // (That fallback is handled on the client — server just skips the API call.)
  return { skipped: true }; // placeholder — see note below
}

async function sendCallMeBotToAdmin(message: string) {
  const phone  = process.env.CALLMEBOT_PHONE;
  const apiKey = process.env.CALLMEBOT_APIKEY;
  if (!phone || !apiKey) return { skipped: true };

  const digits = phone.replace(/\D/g, '');
  const intl   = digits.startsWith('0') ? '234' + digits.slice(1)
               : digits.startsWith('234') ? digits : '234' + digits;

  const url = `https://api.callmebot.com/whatsapp.php?phone=${intl}&text=${encodeURIComponent(message)}&apikey=${apiKey}`;
  try {
    const r = await fetch(url);
    return { sent: true, status: r.status };
  } catch (e: any) {
    return { error: e.message };
  }
}

function buildAdminOrderAlert(order: any, vendorNames: string[]): string {
  const items = order.items || [];
  const summary = items
    .map((i: any) => `  • ${i.quantity || 1}x ${i.name} — ₦${Number((i.price || 0) * (i.quantity || 1)).toLocaleString()}`)
    .join('\n');

  return [
    `🛎 *New Order Pushed — Instadal*`,
    ``,
    `🧾 *Order:* ${order.order_code}`,
    `👤 *Customer:* ${order.customer_name}`,
    `📞 *Phone:* ${order.customer_phone}`,
    `📍 *Deliver to:* ${order.delivery_address}`,
    `💰 *Total:* ₦${Number(order.total_amount).toLocaleString()}`,
    ``,
    `🏪 *Vendors notified:*`,
    vendorNames.map(n => `  • ${n}`).join('\n'),
    ``,
    `🛒 *Items:*`,
    summary,
    ``,
    `⏱ Reply here to chase a vendor or reassign.`,
    `🔗 ${process.env.NEXT_PUBLIC_APP_URL || 'https://instadal.vercel.app'}/admin/orders`,
  ].join('\n');
}

function buildVendorWhatsAppMessage(order: any, vendorItems: any[], vendorName: string): string {
  const summary = vendorItems
    .map((i: any) => `  • ${i.quantity || 1}x ${i.name} — ₦${Number((i.price || 0) * (i.quantity || 1)).toLocaleString()}`)
    .join('\n');
  const subtotal = vendorItems.reduce((s: number, i: any) => s + (i.price || 0) * (i.quantity || 1), 0);

  return [
    `🍽 *New Order — ${vendorName}*`,
    ``,
    `🧾 *Order Code:* ${order.order_code}`,
    ``,
    `🛒 *Your Items:*`,
    summary,
    ``,
    `💰 *Your Subtotal:* ₦${subtotal.toLocaleString()}`,
    ``,
    `📍 *Deliver to:* ${order.delivery_address}`,
    `👤 *Customer:* ${order.customer_name}`,
    ``,
    `✅ Please confirm this order on your portal:`,
    `${process.env.NEXT_PUBLIC_APP_URL || 'https://instadal.vercel.app'}/merchant/orders`,
    ``,
    `⚠️ If you cannot fulfil this, reply to this message ASAP so we can reassign.`,
    ``,
    `— Instadal`,
  ].join('\n');
}

export async function POST(req: NextRequest) {
  if (!await checkAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { orderId } = await req.json();

  const { data: order, error: orderError } = await supabase
    .from('orders')
    .select('*')
    .eq('id', orderId)
    .single();

  if (orderError || !order) {
    return NextResponse.json({ error: 'Order not found' }, { status: 404 });
  }

  if (order.status !== 'pending') {
    return NextResponse.json(
      { error: 'Order has already been pushed (status: ' + order.status + '). Cannot push again.' },
      { status: 409 }
    );
  }

  const { data: vendors } = await supabase
    .from('vendors')
    .select('id, name, phone, delivery_mode, callmebot_apikey')
    .eq('is_active', true);

  if (!vendors || vendors.length === 0) {
    return NextResponse.json({ error: 'No active vendors found' }, { status: 400 });
  }

  const vendorMap: Record<string, any[]> = {};
  const vendorInfo: Record<string, any>  = {};
  vendors.forEach(v => { vendorInfo[v.id] = v; });

  const items = order.items || [];
  items.forEach((item: any) => {
    const vid = item.vendorId || vendors[0].id;
    if (!vendorMap[vid]) vendorMap[vid] = [];
    vendorMap[vid].push(item);
  });

  const slices = Object.entries(vendorMap).map(([vendorId, vendorItems]) => ({
    order_id:      orderId,
    vendor_id:     vendorId,
    items:         vendorItems,
    subtotal:      vendorItems.reduce((sum, i) => sum + (i.price * (i.quantity || 1)), 0),
    status:        'sent',
    delivery_mode: vendorInfo[vendorId]?.delivery_mode || 'instadal_delivers',
  }));

  const { error: sliceError } = await supabase.from('order_slices').insert(slices);
  if (sliceError) return NextResponse.json({ error: sliceError.message }, { status: 500 });

  await supabase.from('orders').update({ status: 'processing' }).eq('id', orderId);

  // ── Notifications (in-app) ──────────────────────────────────────────────────
  const notifInserts = Object.entries(vendorMap).map(([vendorId, vendorItems]) => ({
    vendor_id: vendorId,
    title:     'New Order Received',
    message:   vendorItems.length + ' item' + (vendorItems.length !== 1 ? 's' : '') + ' in order ' + (order.order_code || orderId.slice(0, 8)),
    is_read:   false,
  }));
  await supabase.from('notifications').insert(notifInserts);

  // ── WhatsApp to each vendor via CallMeBot ──────────────────────────────────
  // Each vendor needs to have registered with CallMeBot and their apikey saved
  // in the vendors.callmebot_apikey column. If not set, we build the wa.me
  // deep-link so admin can forward it manually from the orders page.
  const vendorWaLinks: Array<{ vendorId: string; name: string; waLink: string; sent: boolean }> = [];

  for (const [vendorId, vendorItems] of Object.entries(vendorMap)) {
    const vendor  = vendorInfo[vendorId];
    if (!vendor) continue;

    const message = buildVendorWhatsAppMessage(order, vendorItems, vendor.name);

    if (vendor.callmebot_apikey && vendor.phone) {
      // Send automatically via CallMeBot
      const digits = vendor.phone.replace(/\D/g, '');
      const intl   = digits.startsWith('0') ? '234' + digits.slice(1)
                   : digits.startsWith('234') ? digits : '234' + digits;
      const url    = `https://api.callmebot.com/whatsapp.php?phone=${intl}&text=${encodeURIComponent(message)}&apikey=${vendor.callmebot_apikey}`;
      try { await fetch(url); } catch { /* non-fatal */ }
      vendorWaLinks.push({ vendorId, name: vendor.name, waLink: '', sent: true });
    } else if (vendor.phone) {
      // Build a manual wa.me link for admin to tap
      const digits = vendor.phone.replace(/\D/g, '');
      const intl   = digits.startsWith('0') ? '234' + digits.slice(1)
                   : digits.startsWith('234') ? digits : '234' + digits;
      const waLink = `https://wa.me/${intl}?text=${encodeURIComponent(message)}`;
      vendorWaLinks.push({ vendorId, name: vendor.name, waLink, sent: false });

      // Store the pending WA link on the slice so admin dashboard can show it
      await supabase
        .from('order_slices')
        .update({ pending_vendor_wa_link: waLink })
        .eq('order_id', orderId)
        .eq('vendor_id', vendorId);
    }
  }

  // ── WhatsApp summary to admin ───────────────────────────────────────────────
  const vendorNames = Object.keys(vendorMap).map(vid => vendorInfo[vid]?.name || vid);
  const adminMsg    = buildAdminOrderAlert(order, vendorNames);
  await sendCallMeBotToAdmin(adminMsg);

  // Mark push timestamp on order for escalation tracking
  await supabase.from('orders').update({ pushed_at: new Date().toISOString() }).eq('id', orderId);

  return NextResponse.json({ success: true, slicesCreated: slices.length, vendorWaLinks });
}
