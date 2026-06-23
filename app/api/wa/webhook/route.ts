export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { sendWA, sendWAInteractive, sendWAList, normalisePhone } from '@/lib/whatsapp';
import { getSession, updateSession, resetSession } from '@/lib/waSession';
import { getVendorsWithProducts } from '@/lib/storefrontData';

// ─────────────────────────────────────────────────────────────────────────────
// INSTADAL WHATSAPP BOT
//
// One webhook handles three personas automatically:
//   👤 CUSTOMER  — browse menu, place orders, track orders
//   🏪 VENDOR    — see incoming orders, confirm/reject, toggle availability  
//   👑 ADMIN     — live order dashboard, push orders, platform overview
//
// Flow detection:
//   - We check the sender's phone against vendors table and admin phone env
//   - Customers are everyone else
//   - Role auto-detected on first message; user can type "menu" to restart
//
// WhatsApp Cloud API webhook:
//   GET  /api/wa/webhook — verification challenge from Meta
//   POST /api/wa/webhook — incoming messages
// ─────────────────────────────────────────────────────────────────────────────

const ADMIN_PHONE = process.env.WA_ADMIN_PHONE || ''; // e.g. "2348012345678"

// ── Helpers ──────────────────────────────────────────────────────────────────

function fmt(n: number) { return `₦${Number(n).toLocaleString('en-NG')}`; }
function timeAgo(d: string) {
  const m = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  return m < 60 ? `${m}min ago` : `${Math.floor(m/60)}h ago`;
}

async function detectRole(phone: string): Promise<{ role: 'admin' | 'vendor' | 'customer'; vendorId?: string; vendorName?: string }> {
  const norm = normalisePhone(phone);
  // Admin check
  if (ADMIN_PHONE && normalisePhone(ADMIN_PHONE) === norm) {
    return { role: 'admin' };
  }
  // Vendor check — look up by phone in vendors table
  const { data: vendor } = await supabase
    .from('vendors')
    .select('id, name, phone')
    .eq('is_active', true)
    .single()
    .or(`phone.eq.${norm},phone.eq.0${norm.slice(3)}`);
  if (vendor) return { role: 'vendor', vendorId: vendor.id, vendorName: vendor.name };
  return { role: 'customer' };
}

async function findVendorByPhone(phone: string) {
  const norm = normalisePhone(phone);
  const { data } = await supabase
    .from('vendors')
    .select('id, name, phone, manual_override, opens_at, closes_at')
    .eq('is_active', true)
    .or(`phone.eq.${norm},phone.eq.0${norm.slice(3)}`)
    .limit(1)
    .single();
  return data;
}

// ══════════════════════════════════════════════════════════════════════════════
// CUSTOMER FLOWS
// ══════════════════════════════════════════════════════════════════════════════

async function handleCustomer(phone: string, text: string, buttonId?: string) {
  const session = getSession(phone);
  const input   = (buttonId || text).trim().toLowerCase();

  // ── RESET ────────────────────────────────────────────────────────────────
  if (input === 'menu' || input === 'hi' || input === 'hello' || input === 'start' || input === '0') {
    resetSession(phone);
    return sendWAInteractive(
      phone,
      `Welcome to *Instadal* 🛵\nNigeria's fastest delivery platform.\n\nWhat would you like to do?`,
      [
        { id: 'cust_order',  title: '🛒 Order Food' },
        { id: 'cust_track',  title: '📦 Track Order' },
        { id: 'cust_help',   title: '💬 Help' },
      ],
      'Hi there! 👋'
    );
  }

  // ── MAIN MENU CHOICES ────────────────────────────────────────────────────
  if (input === 'cust_order' || session.step === 'choose_city') {
    // Get available cities
    const { data: settings } = await supabase.from('app_settings').select('value').eq('key', 'cities').single();
    let cities: string[] = ['Awka', 'Onitsha', 'Port Harcourt'];
    try { cities = JSON.parse(settings?.value || '[]'); } catch {}
    cities = cities.slice(0, 10);

    updateSession(phone, { step: 'choose_city' });

    if (cities.length <= 3) {
      return sendWAInteractive(
        phone,
        'Which city are you ordering from?',
        cities.map(c => ({ id: `city_${c}`, title: c }))
      );
    }
    return sendWAList(
      phone,
      'Which city are you ordering from?',
      'Choose City',
      [{ title: 'Available Cities', rows: cities.map(c => ({ id: `city_${c}`, title: c })) }]
    );
  }

  if (input.startsWith('city_') || session.step === 'browse_vendors') {
    const city = input.startsWith('city_') ? input.replace('city_', '') : session.city || '';
    if (city) updateSession(phone, { step: 'browse_vendors', city });

    const { vendors } = await getVendorsWithProducts(session.city || city);
    const open = vendors.filter(v => v.status === 'open');
    const closed = vendors.filter(v => v.status !== 'open');

    if (open.length === 0 && closed.length === 0) {
      return sendWA(phone, `😔 No vendors in ${city} yet. We're expanding soon!\n\nType *menu* to go back.`);
    }

    let msg = `*Vendors in ${session.city || city}*\n\n`;
    if (open.length > 0) {
      msg += `✅ *Open Now:*\n`;
      open.slice(0, 8).forEach((v, i) => {
        msg += `${i + 1}. *${v.name}* — ${v.category}\n    ${v.products?.length || 0} items | ~${v.prep_time_minutes}min\n`;
      });
    }
    if (closed.length > 0) {
      msg += `\n⛔ *Currently Closed:*\n`;
      closed.slice(0, 4).forEach(v => { msg += `• ${v.name} (opens ${v.opens_at || '8:00'})\n`; });
    }
    msg += `\nReply with the *number* to browse a vendor's menu.\nType *menu* to go back.`;
    
    updateSession(phone, { step: 'pick_vendor', data: { vendors: open } });
    return sendWA(phone, msg);
  }

  // Pick vendor by number
  if (session.step === 'pick_vendor') {
    const n = parseInt(input);
    const vendors: any[] = session.data?.vendors || [];
    const vendor = vendors[n - 1];
    if (!vendor) {
      return sendWA(phone, `Please reply with a number between 1 and ${vendors.length}.\nType *menu* to go back.`);
    }
    updateSession(phone, { step: 'browse_menu', data: { ...session.data, vendor } });

    const products = (vendor.products || []).slice(0, 20);
    if (products.length === 0) {
      return sendWA(phone, `${vendor.name} has no items available right now.\n\nType *back* to choose another vendor or *menu* to restart.`);
    }

    let msg = `🍽 *${vendor.name}*\n${vendor.category} · ~${vendor.prep_time_minutes}min\n\n`;
    products.forEach((p: any, i: number) => {
      msg += `${i + 1}. *${p.name}* — ${fmt(p.customer_price)}\n`;
      if (p.description) msg += `    ${p.description.slice(0, 60)}\n`;
    });
    msg += `\n📝 Reply with item numbers (e.g. *1, 3*) to add to cart.\nType *menu* to start over.`;

    updateSession(phone, { step: 'add_to_cart', data: { ...session.data, vendor, products } });
    return sendWA(phone, msg);
  }

  // Add items to cart
  if (session.step === 'add_to_cart') {
    if (input === 'back') {
      updateSession(phone, { step: 'browse_vendors' });
      return handleCustomer(phone, 'browse_vendors');
    }

    const products: any[] = session.data?.products || [];
    const vendor = session.data?.vendor;
    const nums = input.split(/[,\s]+/).map(n => parseInt(n.trim())).filter(n => !isNaN(n) && n >= 1 && n <= products.length);

    if (nums.length === 0) {
      return sendWA(phone, `Please reply with item numbers like *1, 3* or *2*.\nType *menu* to start over.`);
    }

    const cart = nums.map(n => {
      const p = products[n - 1];
      return { id: p.id, name: p.name, price: p.customer_price, qty: 1, vendorId: vendor.id };
    });

    updateSession(phone, { step: 'confirm_cart', cart });

    const total = cart.reduce((s, i) => s + i.price * i.qty, 0);
    let msg = `🛒 *Your Cart:*\n\n`;
    cart.forEach(i => { msg += `• ${i.name} — ${fmt(i.price)}\n`; });
    msg += `\n💰 *Subtotal: ${fmt(total)}*\n(+ delivery fee)\n`;

    return sendWAInteractive(
      phone,
      msg,
      [
        { id: 'cart_checkout', title: '✅ Checkout' },
        { id: 'cart_add_more', title: '➕ Add More' },
        { id: 'cart_clear',    title: '🗑 Clear Cart' },
      ]
    );
  }

  // Cart actions
  if (input === 'cart_add_more') {
    updateSession(phone, { step: 'add_to_cart' });
    const products: any[] = session.data?.products || [];
    const vendor = session.data?.vendor;
    let msg = `What else from *${vendor?.name}*?\n\n`;
    products.forEach((p: any, i: number) => { msg += `${i + 1}. *${p.name}* — ${fmt(p.customer_price)}\n`; });
    msg += `\nReply with item numbers.`;
    return sendWA(phone, msg);
  }

  if (input === 'cart_clear') {
    resetSession(phone);
    return sendWA(phone, `Cart cleared! 🗑\n\nType *menu* to start over.`);
  }

  if (input === 'cart_checkout' || session.step === 'checkout_name') {
    if (input === 'cart_checkout') {
      updateSession(phone, { step: 'checkout_name' });
      return sendWA(phone, `Let's get your order details.\n\n*What's your full name?*`);
    }
  }

  if (session.step === 'checkout_name') {
    updateSession(phone, { step: 'checkout_address', data: { ...session.data, name: text } });
    return sendWA(phone, `Thanks *${text}*!\n\n📍 *What's your delivery address?*\n(Be specific — street, area, landmarks)`);
  }

  if (session.step === 'checkout_address') {
    updateSession(phone, { step: 'checkout_confirm', data: { ...session.data, address: text } });
    const cart = session.cart || [];
    const total = cart.reduce((s: number, i: any) => s + i.price * i.qty, 0);

    let msg = `📋 *Order Summary*\n\n`;
    msg += `👤 *Name:* ${session.data?.name}\n`;
    msg += `📍 *Deliver to:* ${text}\n\n`;
    msg += `*Items:*\n`;
    cart.forEach((i: any) => { msg += `• ${i.name} — ${fmt(i.price)}\n`; });
    msg += `\n💰 *Subtotal: ${fmt(total)}*\n`;
    msg += `\n⚠️ *Payment is done on the website.*\nWe'll send you a link to complete checkout & pay.`;

    return sendWAInteractive(
      phone,
      msg,
      [
        { id: 'order_confirm', title: '✅ Get Payment Link' },
        { id: 'order_cancel',  title: '❌ Cancel' },
      ]
    );
  }

  if (input === 'order_confirm' && session.step === 'checkout_confirm') {
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://instadal.vercel.app';
    const city = encodeURIComponent(session.city || 'Awka');
    const link = `${appUrl}/?city=${city}`;
    updateSession(phone, { step: 'start' });
    return sendWA(
      phone,
      `🎉 Great! Visit the link below to complete your order and pay securely:\n\n${link}\n\nYour items will be waiting in the cart.\n\nQuestions? Just reply here! Type *track* to check an existing order.`
    );
  }

  if (input === 'order_cancel') {
    resetSession(phone);
    return sendWA(phone, `Order cancelled. Type *menu* whenever you're ready to try again! 👋`);
  }

  // ── TRACK ORDER ──────────────────────────────────────────────────────────
  if (input === 'cust_track' || input === 'track') {
    updateSession(phone, { step: 'track_order' });
    return sendWA(phone, `📦 *Track your order*\n\nReply with your:\n• *Order code* (e.g. INS-ABC-123), or\n• *Nickname* you used at checkout\n\nType *menu* to go back.`);
  }

  if (session.step === 'track_order') {
    const q = text.trim().toUpperCase();
    let orders = null;

    if (q.startsWith('INS-')) {
      const { data } = await supabase.from('orders').select('order_code, status, customer_name, total_amount, created_at, delivery_address, items').eq('order_code', q).limit(1);
      orders = data;
    } else {
      const { data } = await supabase.from('orders').select('order_code, status, customer_name, total_amount, created_at, delivery_address').eq('nickname', q.toLowerCase()).order('created_at', { ascending: false }).limit(3);
      orders = data;
    }

    if (!orders || orders.length === 0) {
      return sendWA(phone, `😔 No order found for "${text}".\n\nDouble-check your order code or nickname and try again.\nType *menu* to go back.`);
    }

    const STATUS_LABELS: Record<string, string> = {
      pending: '🟡 Waiting to be processed',
      processing: '🔵 Sent to vendor',
      confirmed: '🟠 Vendor confirmed',
      ready: '📦 Ready for pickup',
      out_for_delivery: '🛵 On the way to you!',
      delivered: '✅ Delivered',
      cancelled: '❌ Cancelled',
    };

    let msg = orders.length === 1
      ? `📦 *Order ${orders[0].order_code}*\n\n`
      : `📦 *Your recent orders:*\n\n`;

    orders.forEach((o: any) => {
      msg += `*${o.order_code}*\n`;
      msg += `Status: ${STATUS_LABELS[o.status] || o.status}\n`;
      msg += `Amount: ${fmt(o.total_amount)}\n`;
      msg += `Placed: ${timeAgo(o.created_at)}\n\n`;
    });
    msg += `Type *menu* to go back.`;

    return sendWA(phone, msg);
  }

  // ── HELP ─────────────────────────────────────────────────────────────────
  if (input === 'cust_help' || input === 'help') {
    return sendWA(
      phone,
      `💬 *Instadal Help*\n\n` +
      `🛒 *Order* — Type *menu* and choose "Order Food"\n` +
      `📦 *Track* — Type *track* then your order code\n` +
      `🔄 *Restart* — Type *menu* at any time\n\n` +
      `📞 *Speak to us:* ${process.env.WA_SUPPORT_PHONE || 'Reply here and we\'ll get back to you'}\n\n` +
      `🌐 Website: ${process.env.NEXT_PUBLIC_APP_URL || 'instadal.vercel.app'}`
    );
  }

  // Fallback
  return sendWA(phone, `I didn't get that 😅\n\nType *menu* to see what I can do for you!`);
}

// ══════════════════════════════════════════════════════════════════════════════
// VENDOR FLOWS
// ══════════════════════════════════════════════════════════════════════════════

async function handleVendor(phone: string, text: string, buttonId?: string, vendorId: string, vendorName: string) {
  const session = getSession(phone);
  const input   = (buttonId || text).trim().toLowerCase();

  // Main menu / reset
  if (input === 'menu' || input === 'hi' || input === 'hello' || input === 'start' || input === '0') {
    resetSession(phone);
    updateSession(phone, { role: 'vendor', vendorId, step: 'vendor_menu' });

    // Fetch pending orders
    const { data: slices } = await supabase
      .from('order_slices')
      .select('id, status, subtotal, items, created_at, orders(order_code, customer_name, delivery_address)')
      .eq('vendor_id', vendorId)
      .in('status', ['sent', 'confirmed'])
      .order('created_at', { ascending: true })
      .limit(5);

    const pending = slices || [];
    const pendingText = pending.length > 0
      ? `\n\n⚡ *${pending.length} order${pending.length > 1 ? 's' : ''} need your attention!*`
      : '\n\n✅ No pending orders right now.';

    return sendWAInteractive(
      phone,
      `Welcome back, *${vendorName}* 🍽${pendingText}\n\nWhat would you like to do?`,
      [
        { id: 'v_orders',       title: `📋 Orders${pending.length > 0 ? ` (${pending.length})` : ''}` },
        { id: 'v_availability', title: '🟢 Set Availability' },
        { id: 'v_stats',        title: '📊 Today\'s Stats' },
      ]
    );
  }

  // View orders
  if (input === 'v_orders' || session.step === 'vendor_orders') {
    updateSession(phone, { step: 'vendor_orders', vendorId });

    const { data: slices } = await supabase
      .from('order_slices')
      .select('id, status, subtotal, items, created_at, orders!inner(order_code, customer_name, delivery_address, customer_phone)')
      .eq('vendor_id', vendorId)
      .in('status', ['sent', 'confirmed'])
      .order('created_at', { ascending: true })
      .limit(8);

    if (!slices || slices.length === 0) {
      return sendWAInteractive(
        phone,
        '✅ No pending orders right now!\n\nYou\'re all caught up.',
        [{ id: 'menu', title: '🏠 Main Menu' }]
      );
    }

    // Show each order with action buttons
    let msg = `📋 *Pending Orders:*\n\n`;
    slices.slice(0, 5).forEach((s: any, i: number) => {
      const order = s.orders;
      const items = (s.items || []).map((it: any) => `${it.quantity || 1}× ${it.name}`).join(', ');
      const age   = Math.round((Date.now() - new Date(s.created_at).getTime()) / 60000);
      msg += `*${i + 1}. ${order?.order_code}* (${age}min ago)\n`;
      msg += `   👤 ${order?.customer_name}\n`;
      msg += `   🛒 ${items}\n`;
      msg += `   💰 ${fmt(s.subtotal)}\n`;
      msg += `   📍 ${order?.delivery_address}\n\n`;
    });
    msg += `Reply *confirm [number]* (e.g. "confirm 1") to confirm an order.\nReply *ready [number]* when it's packed and ready.\nType *menu* to go back.`;

    updateSession(phone, { step: 'vendor_manage_order', data: { slices } });
    return sendWA(phone, msg);
  }

  // Confirm/ready order by number
  if ((input.startsWith('confirm ') || input.startsWith('ready ')) && session.step === 'vendor_manage_order') {
    const parts  = input.split(' ');
    const action = parts[0]; // 'confirm' or 'ready'
    const num    = parseInt(parts[1]);
    const slices = session.data?.slices || [];
    const slice  = slices[num - 1];

    if (!slice) {
      return sendWA(phone, `No order #${num} found.\nType *v_orders* to see current orders.`);
    }

    const newStatus = action === 'confirm' ? 'confirmed' : 'ready';
    await supabase.from('order_slices').update({ status: newStatus }).eq('id', slice.id);

    // Notify admin on WhatsApp
    const adminPhone = ADMIN_PHONE;
    const order = slice.orders;
    if (adminPhone) {
      const adminMsg = action === 'confirm'
        ? `✅ *${vendorName}* confirmed order *${order?.order_code}* — ${fmt(slice.subtotal)}`
        : `📦 *${vendorName}* says order *${order?.order_code}* is READY for pickup!`;
      await sendWA(adminPhone, adminMsg);
    }

    const confirmMsg = action === 'confirm'
      ? `✅ Order *${order?.order_code}* confirmed!\nAdmin has been notified.\n\nType *ready ${num}* when the food is packed.`
      : `📦 Order *${order?.order_code}* marked as READY!\nAdmin is sending a rider now.`;

    return sendWAInteractive(
      phone,
      confirmMsg,
      [
        { id: 'v_orders', title: '📋 View Orders' },
        { id: 'menu',     title: '🏠 Main Menu' },
      ]
    );
  }

  // Set availability
  if (input === 'v_availability') {
    const vendor = await findVendorByPhone(phone);
    const currentOverride = vendor?.manual_override || null;
    const status = currentOverride === 'open' ? '🟢 Force Open'
                 : currentOverride === 'closed' ? '🔴 Force Closed'
                 : '🕐 Following Schedule';

    return sendWAInteractive(
      phone,
      `*Store Availability*\n\nCurrent status: *${status}*\n\nChoose an option:`,
      [
        { id: 'v_open',     title: '🟢 Open Now' },
        { id: 'v_closed',   title: '🔴 Close Now' },
        { id: 'v_schedule', title: '🕐 Follow Schedule' },
      ]
    );
  }

  if (input === 'v_open' || input === 'v_closed' || input === 'v_schedule') {
    const override = input === 'v_open' ? 'open' : input === 'v_closed' ? 'closed' : null;
    await supabase.from('vendors').update({ manual_override: override }).eq('id', vendorId);

    const statusMsg = override === 'open'   ? '🟢 Your store is now *OPEN* — customers can order!'
                    : override === 'closed' ? '🔴 Your store is now *CLOSED* — no new orders until you reopen.'
                    : '🕐 Your store is now *following your set schedule*.';

    // Alert admin of status change
    if (ADMIN_PHONE) {
      await sendWA(ADMIN_PHONE, `ℹ️ *${vendorName}* changed availability: ${statusMsg.replace(/\*/g, '')}`);
    }

    return sendWAInteractive(
      phone,
      statusMsg,
      [
        { id: 'v_orders', title: '📋 View Orders' },
        { id: 'menu',     title: '🏠 Main Menu' },
      ]
    );
  }

  // Stats
  if (input === 'v_stats') {
    const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [{ data: todaySlices }, { data: weekSlices }] = await Promise.all([
      supabase.from('order_slices').select('subtotal, status').eq('vendor_id', vendorId).gte('created_at', todayStart.toISOString()),
      supabase.from('order_slices').select('subtotal, status').eq('vendor_id', vendorId).gte('created_at', weekAgo.toISOString()),
    ]);

    const todayRev = (todaySlices || []).filter(s => s.status === 'delivered').reduce((s: number, o: any) => s + (o.subtotal || 0), 0);
    const weekRev  = (weekSlices  || []).filter(s => s.status === 'delivered').reduce((s: number, o: any) => s + (o.subtotal || 0), 0);
    const todayOrders = (todaySlices || []).length;
    const weekOrders  = (weekSlices  || []).length;

    return sendWAInteractive(
      phone,
      `📊 *Your Stats*\n\n` +
      `*Today:*\n  📦 ${todayOrders} orders | 💰 ${fmt(todayRev)}\n\n` +
      `*This Week:*\n  📦 ${weekOrders} orders | 💰 ${fmt(weekRev)}\n\n` +
      `Visit your dashboard for full analytics:\n${process.env.NEXT_PUBLIC_APP_URL}/merchant/analytics`,
      [
        { id: 'v_orders', title: '📋 View Orders' },
        { id: 'menu',     title: '🏠 Main Menu' },
      ]
    );
  }

  // Fallback
  return sendWA(phone, `Type *menu* to see your options, ${vendorName} 👋`);
}

// ══════════════════════════════════════════════════════════════════════════════
// ADMIN FLOWS
// ══════════════════════════════════════════════════════════════════════════════

async function handleAdmin(phone: string, text: string, buttonId?: string) {
  const session = getSession(phone);
  const input   = (buttonId || text).trim().toLowerCase();

  if (input === 'menu' || input === 'hi' || input === 'hello' || input === 'start' || input === '0') {
    resetSession(phone);
    updateSession(phone, { role: 'admin', step: 'admin_menu' });

    // Quick stats
    const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
    const [{ data: todayOrders }, { data: pendingOrders }] = await Promise.all([
      supabase.from('orders').select('total_amount').gte('created_at', todayStart.toISOString()),
      supabase.from('orders').select('id').in('status', ['pending', 'processing']),
    ]);
    const todayGmv  = (todayOrders || []).reduce((s: number, o: any) => s + (o.total_amount || 0), 0);
    const pendCount = (pendingOrders || []).length;

    return sendWAInteractive(
      phone,
      `👑 *Instadal Admin Panel*\n\n` +
      `📊 Today: *${fmt(todayGmv)}* | 🔴 Active: *${pendCount} orders*\n\n` +
      `What do you need?`,
      [
        { id: 'a_orders',   title: `📋 Orders (${pendCount} active)` },
        { id: 'a_stats',    title: '📊 Platform Stats' },
        { id: 'a_vendors',  title: '🏪 Vendor Status' },
      ]
    );
  }

  // Active orders
  if (input === 'a_orders') {
    const { data: orders } = await supabase
      .from('orders')
      .select('id, order_code, status, customer_name, total_amount, city, created_at')
      .in('status', ['pending', 'processing', 'confirmed', 'ready'])
      .order('created_at', { ascending: true })
      .limit(8);

    if (!orders || orders.length === 0) {
      return sendWAInteractive(
        phone,
        '✅ No active orders right now! Platform is clear.',
        [{ id: 'menu', title: '🏠 Main Menu' }]
      );
    }

    const STATUS_E: Record<string, string> = { pending: '🔴', processing: '🟡', confirmed: '🟠', ready: '📦' };

    let msg = `📋 *Active Orders (${orders.length}):*\n\n`;
    orders.slice(0, 6).forEach((o: any, i: number) => {
      msg += `*${i + 1}. ${o.order_code}* ${STATUS_E[o.status] || ''}\n`;
      msg += `   ${o.customer_name} · ${fmt(o.total_amount)} · ${o.city}\n`;
      msg += `   ${timeAgo(o.created_at)} · Status: ${o.status}\n\n`;
    });
    msg += `Reply *push [number]* to push a pending order to vendors.\nReply *cancel [number]* to cancel.\nType *menu* to go back.`;

    updateSession(phone, { step: 'admin_manage_order', data: { orders } });
    return sendWA(phone, msg);
  }

  // Push order by number
  if (input.startsWith('push ') && session.step === 'admin_manage_order') {
    const num   = parseInt(input.split(' ')[1]);
    const orders = session.data?.orders || [];
    const order  = orders[num - 1];

    if (!order || order.status !== 'pending') {
      return sendWA(phone, `Order #${num} is not in pending status or doesn't exist.\nType *a_orders* to refresh.`);
    }

    // Call the push endpoint internally
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://instadal.vercel.app';
    await sendWA(phone, `⏳ Pushing order *${order.order_code}* to vendors...`);

    // Direct DB push (avoid HTTP auth complexity in bot context)
    const { data: vendors } = await supabase
      .from('vendors')
      .select('id, name, phone, delivery_mode')
      .eq('is_active', true);

    const vendorMap: Record<string, any[]> = {};
    const vendorInfo: Record<string, any>  = {};
    (vendors || []).forEach((v: any) => { vendorInfo[v.id] = v; });

    const { data: fullOrder } = await supabase.from('orders').select('*').eq('id', order.id).single();
    (fullOrder?.items || []).forEach((item: any) => {
      const vid = item.vendorId || (vendors && vendors[0]?.id);
      if (!vid) return;
      if (!vendorMap[vid]) vendorMap[vid] = [];
      vendorMap[vid].push(item);
    });

    const slices = Object.entries(vendorMap).map(([vendorId, items]) => ({
      order_id:      order.id,
      vendor_id:     vendorId,
      items,
      subtotal:      items.reduce((s: number, i: any) => s + (i.price * (i.quantity || 1)), 0),
      status:        'sent',
      delivery_mode: vendorInfo[vendorId]?.delivery_mode || 'instadal_delivers',
    }));

    if (slices.length > 0) {
      await supabase.from('order_slices').insert(slices);
      await supabase.from('orders').update({ status: 'processing', pushed_at: new Date().toISOString() }).eq('id', order.id);

      // Notify each vendor on WhatsApp
      for (const [vendorId, items] of Object.entries(vendorMap)) {
        const vendor = vendorInfo[vendorId];
        if (vendor?.phone) {
          const itemList = items.map((i: any) => `• ${i.quantity || 1}× ${i.name} — ${fmt(i.price * (i.quantity || 1))}`).join('\n');
          const vendorMsg = `🍽 *New Order — ${vendor.name}*\n\n` +
            `Order: *${order.order_code}*\n\n${itemList}\n\n` +
            `👤 ${fullOrder?.customer_name} · 📍 ${fullOrder?.delivery_address}\n\n` +
            `Reply *confirm 1* or visit:\n${appUrl}/merchant/orders`;
          // Store the vendor session so they can reply "confirm 1"
          await sendWA(vendor.phone, vendorMsg);
        }
      }
    }

    return sendWAInteractive(
      phone,
      `✅ Order *${order.order_code}* pushed to ${slices.length} vendor(s)!\nThey've been notified on WhatsApp.`,
      [
        { id: 'a_orders', title: '📋 View Orders' },
        { id: 'menu',     title: '🏠 Main Menu' },
      ]
    );
  }

  // Platform stats
  if (input === 'a_stats') {
    const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
    const weekAgo    = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const monthAgo   = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const [{ data: today }, { data: week }, { data: month }, { data: activeVendors }] = await Promise.all([
      supabase.from('orders').select('total_amount').gte('created_at', todayStart.toISOString()),
      supabase.from('orders').select('total_amount').gte('created_at', weekAgo.toISOString()),
      supabase.from('orders').select('total_amount').gte('created_at', monthAgo.toISOString()),
      supabase.from('vendors').select('id').eq('is_active', true),
    ]);

    const todayGmv  = (today  || []).reduce((s: number, o: any) => s + (o.total_amount || 0), 0);
    const weekGmv   = (week   || []).reduce((s: number, o: any) => s + (o.total_amount || 0), 0);
    const monthGmv  = (month  || []).reduce((s: number, o: any) => s + (o.total_amount || 0), 0);

    return sendWAInteractive(
      phone,
      `📊 *Platform Stats*\n\n` +
      `💰 *Today:*   ${fmt(todayGmv)} (${(today||[]).length} orders)\n` +
      `📅 *Week:*    ${fmt(weekGmv)} (${(week||[]).length} orders)\n` +
      `📆 *Month:*   ${fmt(monthGmv)} (${(month||[]).length} orders)\n\n` +
      `🏪 *Active vendors:* ${(activeVendors||[]).length}\n\n` +
      `Full dashboard: ${process.env.NEXT_PUBLIC_APP_URL}/admin/dashboard`,
      [
        { id: 'a_orders',  title: '📋 Active Orders' },
        { id: 'a_vendors', title: '🏪 Vendor Status' },
        { id: 'menu',      title: '🏠 Main Menu' },
      ]
    );
  }

  // Vendor status overview
  if (input === 'a_vendors') {
    const { data: vendors } = await supabase
      .from('vendors')
      .select('name, city, manual_override, opens_at, closes_at')
      .eq('is_active', true)
      .order('name');

    if (!vendors || vendors.length === 0) {
      return sendWA(phone, `No active vendors yet.\n\nType *menu* to go back.`);
    }

    let msg = `🏪 *Vendor Status (${vendors.length}):*\n\n`;
    vendors.slice(0, 15).forEach((v: any) => {
      const status = v.manual_override === 'open'   ? '🟢 Open'
                   : v.manual_override === 'closed' ? '🔴 Closed'
                   : `🕐 ${v.opens_at || '8:00'}–${v.closes_at || '22:00'}`;
      msg += `• *${v.name}* (${v.city})\n  ${status}\n`;
    });
    if (vendors.length > 15) msg += `\n...and ${vendors.length - 15} more.\n`;
    msg += `\nType *menu* to go back.`;

    return sendWA(phone, msg);
  }

  // Fallback
  return sendWAInteractive(
    phone,
    `Type *menu* to see admin options 👑`,
    [{ id: 'menu', title: '🏠 Main Menu' }]
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// WEBHOOK ENTRY POINTS
// ══════════════════════════════════════════════════════════════════════════════

// GET — Meta webhook verification
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const mode      = searchParams.get('hub.mode');
  const token     = searchParams.get('hub.verify_token');
  const challenge = searchParams.get('hub.challenge');

  if (mode === 'subscribe' && token === process.env.WA_VERIFY_TOKEN) {
    console.log('[WA Bot] Webhook verified');
    return new NextResponse(challenge, { status: 200 });
  }
  return new NextResponse('Forbidden', { status: 403 });
}

// POST — incoming messages
export async function POST(req: NextRequest) {
  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ ok: true }); }

  // Extract message from WhatsApp Cloud API payload
  const entry   = body?.entry?.[0];
  const changes = entry?.changes?.[0];
  const value   = changes?.value;
  const message = value?.messages?.[0];

  if (!message) return NextResponse.json({ ok: true });

  const phone    = message.from; // sender phone (international format)
  const msgType  = message.type;
  let text       = '';
  let buttonId: string | undefined;

  if (msgType === 'text') {
    text = message.text?.body?.trim() || '';
  } else if (msgType === 'interactive') {
    const inter = message.interactive;
    if (inter?.type === 'button_reply') {
      buttonId = inter.button_reply?.id;
      text     = inter.button_reply?.title || '';
    } else if (inter?.type === 'list_reply') {
      buttonId = inter.list_reply?.id;
      text     = inter.list_reply?.title || '';
    }
  } else {
    // Unsupported message type (image, audio, etc.)
    await sendWA(phone, `I can only handle text messages right now 😊\nType *menu* to get started!`);
    return NextResponse.json({ ok: true });
  }

  if (!text && !buttonId) return NextResponse.json({ ok: true });

  // Detect who is messaging
  const session = getSession(phone);
  let role    = session.role;
  let vendorId   = session.vendorId;
  let vendorName = '';

  if (!role) {
    const detected = await detectRole(phone);
    role = detected.role;
    vendorId   = detected.vendorId;
    vendorName = (detected as any).vendorName || '';
    updateSession(phone, { role, vendorId });
  } else if (role === 'vendor' && vendorId) {
    const v = await supabase.from('vendors').select('name').eq('id', vendorId).single();
    vendorName = v.data?.name || '';
  }

  // Route to correct handler
  try {
    if (role === 'admin') {
      await handleAdmin(phone, text, buttonId);
    } else if (role === 'vendor' && vendorId) {
      await handleVendor(phone, text, buttonId, vendorId, vendorName);
    } else {
      await handleCustomer(phone, text, buttonId);
    }
  } catch (err) {
    console.error('[WA Bot] Handler error:', err);
    await sendWA(phone, `Something went wrong on our end 😅\nPlease try again or type *menu*.`);
  }

  return NextResponse.json({ ok: true });
}
