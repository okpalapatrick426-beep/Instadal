export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { checkAdmin } from '@/lib/checkAdmin';
import { sendWA } from '@/lib/whatsapp';

function fmt(n: number) { return `₦${Number(n).toLocaleString('en-NG')}`; }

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
      { error: `Order already pushed (status: ${order.status})` },
      { status: 409 }
    );
  }

  const { data: vendors } = await supabase
    .from('vendors')
    .select('id, name, phone, delivery_mode')
    .eq('is_active', true);

  if (!vendors || vendors.length === 0) {
    return NextResponse.json({ error: 'No active vendors found' }, { status: 400 });
  }

  const vendorMap:  Record<string, any[]> = {};
  const vendorInfo: Record<string, any>   = {};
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
    subtotal:      vendorItems.reduce((s, i) => s + (i.price * (i.quantity || 1)), 0),
    status:        'sent',
    delivery_mode: vendorInfo[vendorId]?.delivery_mode || 'instadal_delivers',
  }));

  const { error: sliceError } = await supabase.from('order_slices').insert(slices);
  if (sliceError) return NextResponse.json({ error: sliceError.message }, { status: 500 });

  await supabase.from('orders')
    .update({ status: 'processing', pushed_at: new Date().toISOString() })
    .eq('id', orderId);

  // In-app notifications
  await supabase.from('notifications').insert(
    Object.entries(vendorMap).map(([vendorId, vendorItems]) => ({
      vendor_id: vendorId,
      title:     'New Order Received',
      message:   `${vendorItems.length} item(s) in order ${order.order_code}`,
      is_read:   false,
    }))
  );

  // WhatsApp to each vendor
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://instadal.vercel.app';
  const waResults: any[] = [];

  for (const [vendorId, vendorItems] of Object.entries(vendorMap)) {
    const vendor = vendorInfo[vendorId];
    if (!vendor?.phone) { waResults.push({ vendorId, skipped: 'no phone' }); continue; }

    const itemList = vendorItems
      .map(i => `• ${i.quantity || 1}× ${i.name} — ${fmt(i.price * (i.quantity || 1))}`)
      .join('\n');

    const subtotal = vendorItems.reduce((s, i) => s + (i.price * (i.quantity || 1)), 0);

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
      `👤 Customer: ${order.customer_name}`,
      `📍 Deliver to: ${order.delivery_address}`,
      ``,
      `✅ Reply *confirm 1* to confirm this order.`,
      `📦 Reply *ready 1* when it's packed.`,
      ``,
      `Or manage on your portal: ${appUrl}/merchant/orders`,
    ].join('\n');

    const result = await sendWA(vendor.phone, msg);
    waResults.push({ vendorId, vendorName: vendor.name, ...result });
  }

  // WhatsApp summary to admin
  const adminPhone = process.env.WA_ADMIN_PHONE;
  if (adminPhone) {
    const vendorNames = Object.keys(vendorMap).map(vid => vendorInfo[vid]?.name || vid).join(', ');
    await sendWA(adminPhone,
      `✅ *Pushed: ${order.order_code}*\nVendors notified: ${vendorNames}\nType *a_orders* to monitor.`
    );
  }

  return NextResponse.json({ success: true, slicesCreated: slices.length, waResults });
}
