export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { sendWA, sendWAInteractive, sendWAList, normalisePhone } from '@/lib/whatsapp';
import { getSession, updateSession, resetSession } from '@/lib/waSession';
import { getVendorsWithProducts } from '@/lib/storefrontData';

// ─────────────────────────────────────────────────────────────────────────────
// INSTADAL WHATSAPP BOT v2
//
// Upgrades over v1:
//   ✅ Pidgin / Igbo-English natural language detection
//   ✅ Personalization memory — remembers usual order, name, city
//   ✅ Post-order rating flow — triggered after delivery
//   ✅ Voice note handling — transcribe via Groq Whisper
//   ✅ Image handling — graceful response + food photo hint
//   ✅ Deep-link checkout — cart pre-filled from bot session
//   ✅ Trending meals — shown on main menu
//   ✅ Combo suggestions — "people who order X also get Y"
//   ✅ Session persistence via Supabase (survives cold starts)
// ─────────────────────────────────────────────────────────────────────────────

const ADMIN_PHONE = process.env.WA_ADMIN_PHONE || '';
const APP_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://instadal.vercel.app';
const GROQ_KEY = process.env.GROQ_API_KEY || '';

// ── Helpers ──────────────────────────────────────────────────────────────────

function fmt(n: number) { return `₦${Number(n).toLocaleString('en-NG')}`; }
function timeAgo(d: string) {
  const m = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  return m < 60 ? `${m}min ago` : `${Math.floor(m / 60)}h ago`;
}

// Normalise Pidgin/slang greetings to standard intents
function normalisePidgin(text: string): string {
  const t = text.toLowerCase().trim();
  const greetMap: Record<string, string> = {
    'oya': 'menu', 'na me': 'menu', 'i dey': 'menu', 'wetin dey': 'menu',
    'sup': 'menu', 'watsup': 'menu', 'wazup': 'menu', 'how far': 'menu',
    'i wan chop': 'cust_order', 'i wan order': 'cust_order', 'make i order': 'cust_order',
    'i dey hungry': 'cust_order', 'abeg food': 'cust_order', 'hunger dey catch me': 'cust_order',
    'where my order': 'cust_track', 'my order': 'cust_track', 'check my order': 'cust_track',
    'e don reach': 'cust_track', 'where food': 'cust_track',
    'help me': 'cust_help', 'abeg help': 'cust_help',
  };
  for (const [pid, std] of Object.entries(greetMap)) {
    if (t.includes(pid)) return std;
  }
  return t;
}

// Get user profile (personalization memory)
async function getUserProfile(phone: string) {
  const norm = normalisePhone(phone);
  const { data } = await supabase
    .from('wa_user_profiles')
    .select('*')
    .eq('phone', norm)
    .single();
  return data;
}

async function upsertUserProfile(phone: string, updates: Record<string, any>) {
  const norm = normalisePhone(phone);
  await supabase.from('wa_user_profiles').upsert({ phone: norm, ...updates, updated_at: new Date().toISOString() }, { onConflict: 'phone' });
}

// Get trending meals from order history
async function getTrendingMeals(city?: string): Promise<string[]> {
  try {
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const { data: orders } = await supabase
      .from('orders')
      .select('items, city')
      .gte('created_at', since)
      .eq('status', 'delivered');

    const counts: Record<string, number> = {};
    (orders || []).forEach((o: any) => {
      if (city && o.city !== city) return;
      (o.items || []).forEach((item: any) => {
        const name = item.name || '';
        if (name) counts[name] = (counts[name] || 0) + (item.quantity || 1);
      });
    });
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([name]) => name);
  } catch { return []; }
}

// Transcribe voice note via Groq Whisper
async function transcribeAudio(mediaUrl: string): Promise<string | null> {
  if (!GROQ_KEY || !mediaUrl) return null;
  try {
    // Fetch the audio from Meta
    const audioRes = await fetch(mediaUrl, {
      headers: { Authorization: `Bearer ${process.env.WA_ACCESS_TOKEN}` }
    });
    const audioBuffer = await audioRes.arrayBuffer();
    const audioBlob = new Blob([audioBuffer], { type: 'audio/ogg' });

    const form = new FormData();
    form.append('file', audioBlob, 'voice.ogg');
    form.append('model', 'whisper-large-v3');
    form.append('language', 'en');

    const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${GROQ_KEY}` },
      body: form,
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.text?.trim() || null;
  } catch { return null; }
}

// Build deep-link checkout URL with cart encoded
function buildCheckoutLink(city: string, cart: any[], name?: string): string {
  const cartParam = encodeURIComponent(JSON.stringify(cart.map(i => ({ id: i.id, qty: i.qty }))));
  const cityParam = encodeURIComponent(city);
  const nameParam = name ? `&name=${encodeURIComponent(name)}` : '';
  return `${APP_URL}/checkout?city=${cityParam}&cart=${cartParam}${nameParam}`;
}

// Log message for analytics
async function logMessage(phone: string, role: string, direction: string, message: string) {
  try {
    await supabase.from('wa_message_logs').insert({ phone: normalisePhone(phone), role, direction, message });
  } catch {}
}

async function detectRole(phone: string): Promise<{ role: 'admin' | 'vendor' | 'customer'; vendorId?: string; vendorName?: string }> {
  const norm = normalisePhone(phone);
  if (ADMIN_PHONE && normalisePhone(ADMIN_PHONE) === norm) return { role: 'admin' };
  const { data: vendor } = await supabase
    .from('vendors')
    .select('id, name')
    .eq('is_active', true)
    .or(`phone.eq.${norm},phone.eq.0${norm.slice(3)}`)
    .single();
  if (vendor) return { role: 'vendor', vendorId: vendor.id, vendorName: vendor.name };
  return { role: 'customer' };
}

// ══════════════════════════════════════════════════════════════════════════════
// CUSTOMER FLOWS
// ══════════════════════════════════════════════════════════════════════════════

async function handleCustomer(phone: string, text: string, buttonId?: string) {
  const session = getSession(phone);
  const rawInput = (buttonId || text).trim();
  const input = normalisePidgin(rawInput);

  // ── MAIN MENU ────────────────────────────────────────────────────────────
  if (['menu', 'hi', 'hello', 'start', '0', 'hey'].includes(input) || input.length === 0) {
    resetSession(phone);
    const profile = await getUserProfile(phone);
    const trending = await getTrendingMeals(profile?.preferred_city);

    let welcomeMsg = `Welcome to *Instadal* 🛵\n_Nigeria's fastest delivery platform_\n\n`;

    if (profile?.display_name) {
      welcomeMsg = `Welcome back, *${profile.display_name}*! 🛵\n\n`;
      if (profile.last_order_name) {
        welcomeMsg += `💡 Last time you ordered *${profile.last_order_name}*.\n`;
      }
    }

    if (trending.length > 0) {
      welcomeMsg += `🔥 *Trending now:* ${trending.join(', ')}\n\n`;
    }

    welcomeMsg += `What would you like to do?`;

    const buttons: { id: string; title: string }[] = [
      { id: 'cust_order', title: '🛒 Order Food' },
      { id: 'cust_track', title: '📦 Track Order' },
      { id: 'cust_help', title: '💬 Help' },
    ];

    return sendWAInteractive(phone, welcomeMsg, buttons, 'Instadal 🛵');
  }

  // ── USUAL ORDER SHORTCUT ─────────────────────────────────────────────────
  if (input === 'usual' || rawInput.toLowerCase().includes('usual')) {
    const profile = await getUserProfile(phone);
    if (profile?.last_order_name && profile?.last_vendor_name) {
      return sendWAInteractive(
        phone,
        `Repeat your last order?\n\n*${profile.last_order_name}*\nfrom *${profile.last_vendor_name}*\n\nType *menu* to browse instead.`,
        [
          { id: 'cust_order', title: '🛒 Yes, order again' },
          { id: 'cust_track', title: '📦 Track last order' },
        ]
      );
    }
    return sendWAInteractive(phone, `No saved order yet! Let's find you something good 🍽`, [{ id: 'cust_order', title: '🛒 Browse Menu' }]);
  }

  // ── CITY SELECTION ───────────────────────────────────────────────────────
  if (input === 'cust_order' || session.step === 'choose_city') {
    const { data: settings } = await supabase.from('app_settings').select('value').eq('key', 'cities').single();
    let cities: string[] = ['Awka', 'Onitsha', 'Nnewi'];
    try { cities = JSON.parse(settings?.value || '[]'); } catch {}
    cities = cities.slice(0, 10);
    updateSession(phone, { step: 'choose_city' });
    if (cities.length <= 3) {
      return sendWAInteractive(phone, '📍 Which city are you ordering from?', cities.map(c => ({ id: `city_${c}`, title: c })));
    }
    return sendWAList(phone, '📍 Which city are you ordering from?', 'Choose City', [{ title: 'Available Cities', rows: cities.map(c => ({ id: `city_${c}`, title: c })) }]);
  }

  // ── BROWSE VENDORS ───────────────────────────────────────────────────────
  if (input.startsWith('city_') || session.step === 'browse_vendors') {
    const city = input.startsWith('city_') ? input.replace('city_', '') : session.city || '';
    if (city) updateSession(phone, { step: 'browse_vendors', city });
    const { vendors } = await getVendorsWithProducts(session.city || city);
    const open = vendors.filter(v => v.status === 'open');
    const closed = vendors.filter(v => v.status !== 'open');
    if (open.length === 0 && closed.length === 0) {
      return sendWA(phone, `😔 No vendors in ${city} yet. We're growing fast!\n\nType *menu* to go back.`);
    }
    let msg = `*Restaurants in ${session.city || city}* 🍽\n\n`;
    if (open.length > 0) {
      msg += `✅ *Open Now:*\n`;
      open.slice(0, 8).forEach((v, i) => {
        msg += `${i + 1}. *${v.name}* — ${v.category}\n    ${v.products?.length || 0} items | ~${v.prep_time_minutes}min\n`;
      });
    }
    if (closed.length > 0) {
      msg += `\n⛔ *Closed:*\n`;
      closed.slice(0, 3).forEach(v => { msg += `• ${v.name}\n`; });
    }
    msg += `\nReply with *number* to see their menu.\nType *menu* to go back.`;
    updateSession(phone, { step: 'pick_vendor', data: { vendors: open } });
    return sendWA(phone, msg);
  }

  // ── PICK VENDOR ──────────────────────────────────────────────────────────
  if (session.step === 'pick_vendor') {
    const n = parseInt(input);
    const vendors: any[] = session.data?.vendors || [];
    const vendor = vendors[n - 1];
    if (!vendor) return sendWA(phone, `Please reply with a number 1–${vendors.length}.\nType *menu* to go back.`);
    const products = (vendor.products || []).slice(0, 20);
    if (products.length === 0) return sendWA(phone, `${vendor.name} has no items right now.\n\nType *back* to pick another vendor.`);
    let msg = `🍽 *${vendor.name}*\n${vendor.category} · ~${vendor.prep_time_minutes}min\n\n`;
    products.forEach((p: any, i: number) => {
      msg += `${i + 1}. *${p.name}* — ${fmt(p.customer_price)}\n`;
      if (p.description) msg += `    _${p.description.slice(0, 55)}_\n`;
    });
    msg += `\n📝 Reply with item number(s) e.g. *1, 3*\nType *menu* to start over.`;
    updateSession(phone, { step: 'add_to_cart', data: { ...session.data, vendor, products } });
    return sendWA(phone, msg);
  }

  // ── ADD TO CART ──────────────────────────────────────────────────────────
  if (session.step === 'add_to_cart') {
    if (input === 'back') { updateSession(phone, { step: 'browse_vendors' }); return handleCustomer(phone, 'browse_vendors'); }
    const products: any[] = session.data?.products || [];
    const vendor = session.data?.vendor;
    const nums = input.split(/[,\s]+/).map(n => parseInt(n.trim())).filter(n => !isNaN(n) && n >= 1 && n <= products.length);
    if (nums.length === 0) return sendWA(phone, `Reply with item numbers like *1, 3*.\nType *menu* to start over.`);
    const cart = nums.map(n => {
      const p = products[n - 1];
      return { id: p.id, name: p.name, price: p.customer_price, qty: 1, vendorId: vendor.id, vendorName: vendor.name };
    });
    updateSession(phone, { step: 'confirm_cart', cart });
    const total = cart.reduce((s, i) => s + i.price * i.qty, 0);
    let msg = `🛒 *Your Cart:*\n\n`;
    cart.forEach(i => { msg += `• ${i.name} — ${fmt(i.price)}\n`; });
    msg += `\n💰 *Subtotal: ${fmt(total)}*\n_(+ delivery fee)_`;

    // Combo suggestion
    try {
      const { data: recent } = await supabase.from('orders').select('items').eq('status', 'delivered').limit(100);
      const combos: Record<string, number> = {};
      const cartNames = new Set(cart.map(i => i.name));
      (recent || []).forEach((o: any) => {
        const names = (o.items || []).map((i: any) => i.name);
        names.forEach((n: string) => {
          if (!cartNames.has(n)) combos[n] = (combos[n] || 0) + 1;
        });
      });
      const top = Object.entries(combos).sort((a, b) => b[1] - a[1])[0];
      if (top) msg += `\n\n💡 *People also add:* ${top[0]}`;
    } catch {}

    return sendWAInteractive(phone, msg, [
      { id: 'cart_checkout', title: '✅ Checkout' },
      { id: 'cart_add_more', title: '➕ Add More' },
      { id: 'cart_clear', title: '🗑 Clear Cart' },
    ]);
  }

  if (input === 'cart_add_more') {
    updateSession(phone, { step: 'add_to_cart' });
    const products: any[] = session.data?.products || [];
    const vendor = session.data?.vendor;
    let msg = `What else from *${vendor?.name}*?\n\n`;
    products.forEach((p: any, i: number) => { msg += `${i + 1}. *${p.name}* — ${fmt(p.customer_price)}\n`; });
    return sendWA(phone, msg);
  }
  if (input === 'cart_clear') { resetSession(phone); return sendWA(phone, `Cart cleared 🗑\n\nType *menu* to start over.`); }

  // ── CHECKOUT ─────────────────────────────────────────────────────────────
  if (input === 'cart_checkout' || session.step === 'checkout_name') {
    if (input === 'cart_checkout') {
      const profile = await getUserProfile(phone);
      if (profile?.display_name) {
        updateSession(phone, { step: 'checkout_address', data: { ...session.data, name: profile.display_name } });
        return sendWA(phone, `Using your saved name *${profile.display_name}* ✅\n\n📍 *What's your delivery address?*\n_(Street, area, landmarks)_`);
      }
      updateSession(phone, { step: 'checkout_name' });
      return sendWA(phone, `Let's get your details.\n\n*What's your full name?*`);
    }
  }
  if (session.step === 'checkout_name') {
    updateSession(phone, { step: 'checkout_address', data: { ...session.data, name: rawInput } });
    await upsertUserProfile(phone, { display_name: rawInput });
    return sendWA(phone, `Thanks *${rawInput}*! 👋\n\n📍 *What's your delivery address?*\n_(Street, area, landmarks)_`);
  }
  if (session.step === 'checkout_address') {
    updateSession(phone, { step: 'checkout_confirm', data: { ...session.data, address: rawInput } });
    const cart = session.cart || [];
    const total = cart.reduce((s: number, i: any) => s + i.price * i.qty, 0);
    let msg = `📋 *Order Summary*\n\n`;
    msg += `👤 *Name:* ${session.data?.name}\n`;
    msg += `📍 *Deliver to:* ${rawInput}\n\n`;
    msg += `*Items:*\n`;
    cart.forEach((i: any) => { msg += `• ${i.name} — ${fmt(i.price)}\n`; });
    msg += `\n💰 *Subtotal: ${fmt(total)}* _(+ delivery)_\n\n`;
    msg += `Tap *Get Payment Link* — your cart will be pre-filled on the website.`;
    return sendWAInteractive(phone, msg, [
      { id: 'order_confirm', title: '✅ Get Payment Link' },
      { id: 'order_cancel', title: '❌ Cancel' },
    ]);
  }

  if (input === 'order_confirm' && session.step === 'checkout_confirm') {
    const cart = session.cart || [];
    const city = session.city || 'Awka';
    const name = session.data?.name;
    // Build deep-link with cart pre-filled
    const link = buildCheckoutLink(city, cart, name);
    // Save personalization
    if (cart.length > 0) {
      await upsertUserProfile(phone, {
        preferred_city: city,
        last_order_name: cart.map((i: any) => i.name).join(', '),
        last_vendor_name: cart[0]?.vendorName || '',
        last_order_at: new Date().toISOString(),
      });
    }
    resetSession(phone);
    return sendWA(phone,
      `🎉 Your cart is ready!\n\nTap below to pay securely:\n${link}\n\n_Your items are pre-filled — just enter your details and pay._\n\nType *track* anytime to check your order.`
    );
  }
  if (input === 'order_cancel') { resetSession(phone); return sendWA(phone, `Order cancelled. Type *menu* whenever you're ready! 👋`); }

  // ── TRACK ────────────────────────────────────────────────────────────────
  if (input === 'cust_track' || input === 'track') {
    updateSession(phone, { step: 'track_order' });
    return sendWA(phone, `📦 *Track your order*\n\nReply with your:\n• *Order code* (e.g. INS-ABC-123), or\n• *Phone number* you used at checkout\n\nType *menu* to go back.`);
  }

  if (session.step === 'track_order') {
    const q = rawInput.trim().toUpperCase();
    let orders = null;
    if (q.startsWith('INS-')) {
      const { data } = await supabase.from('orders').select('order_code, status, customer_name, total_amount, created_at, delivery_address').eq('order_code', q).limit(1);
      orders = data;
    } else {
      const norm = normalisePhone(rawInput);
      const { data } = await supabase.from('orders').select('order_code, status, customer_name, total_amount, created_at').eq('customer_phone', norm).order('created_at', { ascending: false }).limit(3);
      orders = data;
    }
    if (!orders || orders.length === 0) return sendWA(phone, `😔 No order found for "${rawInput}".\n\nCheck your order code and try again.\nType *menu* to go back.`);
    const STATUS_LABELS: Record<string, string> = {
      pending: '🟡 Waiting', processing: '🔵 Sent to vendor', confirmed: '🟠 Vendor confirmed',
      ready: '📦 Ready for pickup', out_for_delivery: '🛵 On the way!', delivered: '✅ Delivered', cancelled: '❌ Cancelled',
    };
    let msg = `📦 *Your Order${orders.length > 1 ? 's' : ''}:*\n\n`;
    orders.forEach((o: any) => {
      msg += `*${o.order_code}*\nStatus: ${STATUS_LABELS[o.status] || o.status}\nAmount: ${fmt(o.total_amount)}\nPlaced: ${timeAgo(o.created_at)}\n\n`;
    });
    msg += `Type *menu* to go back.`;
    return sendWA(phone, msg);
  }

  // ── HELP ─────────────────────────────────────────────────────────────────
  if (input === 'cust_help' || input === 'help') {
    return sendWA(phone,
      `💬 *Instadal Help*\n\n` +
      `🛒 *Order* — Type *menu* → Order Food\n` +
      `📦 *Track* — Type *track* + order code\n` +
      `🔁 *Usual* — Type *usual* for your last order\n` +
      `🔄 *Restart* — Type *menu* anytime\n\n` +
      `📞 *Talk to us:* wa.me/${process.env.WA_SUPPORT_PHONE || ADMIN_PHONE}\n` +
      `🌐 *Website:* ${APP_URL}`
    );
  }

  // Fallback — try to be helpful
  return sendWAInteractive(
    phone,
    `I didn't catch that 😅\n\nHere's what I can do:`,
    [
      { id: 'cust_order', title: '🛒 Order Food' },
      { id: 'cust_track', title: '📦 Track Order' },
      { id: 'cust_help', title: '💬 Help' },
    ]
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// VENDOR FLOWS — unchanged from v1, kept clean
// ══════════════════════════════════════════════════════════════════════════════

async function handleVendor(phone: string, text: string, buttonId?: string, vendorId = '', vendorName = '') {
  const session = getSession(phone);
  const input = (buttonId || text).trim().toLowerCase();

  if (['menu', 'hi', 'hello', 'start', '0'].includes(input)) {
    resetSession(phone);
    updateSession(phone, { role: 'vendor', vendorId, step: 'vendor_menu' });
    const { data: slices } = await supabase
      .from('order_slices')
      .select('id, status, subtotal, items, created_at, orders(order_code, customer_name, delivery_address)')
      .eq('vendor_id', vendorId)
      .in('status', ['sent', 'confirmed'])
      .order('created_at', { ascending: true })
      .limit(5);
    const pending = slices || [];
    return sendWAInteractive(
      phone,
      `Welcome back, *${vendorName}* 🍽${pending.length > 0 ? `\n\n⚡ *${pending.length} order(s) need attention!*` : '\n\n✅ No pending orders.'}`,
      [
        { id: 'v_orders', title: `📋 Orders${pending.length > 0 ? ` (${pending.length})` : ''}` },
        { id: 'v_availability', title: '🟢 Set Availability' },
        { id: 'v_stats', title: '📊 Today\'s Stats' },
      ]
    );
  }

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
      return sendWAInteractive(phone, '✅ No pending orders! You\'re all caught up.', [{ id: 'menu', title: '🏠 Main Menu' }]);
    }
    let msg = `📋 *Pending Orders:*\n\n`;
    slices.slice(0, 5).forEach((s: any, i: number) => {
      const order = s.orders;
      const items = (s.items || []).map((it: any) => `${it.quantity || 1}× ${it.name}`).join(', ');
      const age = Math.round((Date.now() - new Date(s.created_at).getTime()) / 60000);
      msg += `*${i + 1}. ${order?.order_code}* (${age}min ago)\n   👤 ${order?.customer_name}\n   🛒 ${items}\n   💰 ${fmt(s.subtotal)}\n\n`;
    });
    msg += `Reply *confirm [n]* or *ready [n]* to update.`;
    updateSession(phone, { step: 'vendor_manage_order', data: { slices } });
    return sendWA(phone, msg);
  }

  if ((input.startsWith('confirm ') || input.startsWith('ready ')) && session.step === 'vendor_manage_order') {
    const parts = input.split(' ');
    const action = parts[0];
    const num = parseInt(parts[1]);
    const slices = session.data?.slices || [];
    const slice = slices[num - 1];
    if (!slice) return sendWA(phone, `No order #${num} found. Type *v_orders* to refresh.`);
    const newStatus = action === 'confirm' ? 'confirmed' : 'ready';
    await supabase.from('order_slices').update({ status: newStatus }).eq('id', slice.id);
    if (ADMIN_PHONE) {
      const order = slice.orders;
      await sendWA(ADMIN_PHONE, action === 'confirm'
        ? `✅ *${vendorName}* confirmed order *${order?.order_code}*`
        : `📦 *${vendorName}* says order *${order?.order_code}* is READY!`);
    }
    return sendWAInteractive(phone,
      action === 'confirm' ? `✅ Order confirmed! Admin notified.\nType *ready ${num}* when food is packed.` : `📦 Order marked READY! Rider is coming.`,
      [{ id: 'v_orders', title: '📋 View Orders' }, { id: 'menu', title: '🏠 Main Menu' }]
    );
  }

  if (input === 'v_availability') {
    const { data: vendor } = await supabase.from('vendors').select('manual_override').eq('id', vendorId).single();
    const cur = vendor?.manual_override === 'open' ? '🟢 Force Open' : vendor?.manual_override === 'closed' ? '🔴 Force Closed' : '🕐 Schedule';
    return sendWAInteractive(phone, `*Store Availability*\nCurrent: *${cur}*\n\nChoose:`,
      [{ id: 'v_open', title: '🟢 Open Now' }, { id: 'v_closed', title: '🔴 Close Now' }, { id: 'v_schedule', title: '🕐 Follow Schedule' }]
    );
  }

  if (['v_open', 'v_closed', 'v_schedule'].includes(input)) {
    const override = input === 'v_open' ? 'open' : input === 'v_closed' ? 'closed' : null;
    await supabase.from('vendors').update({ manual_override: override }).eq('id', vendorId);
    if (ADMIN_PHONE) await sendWA(ADMIN_PHONE, `ℹ️ *${vendorName}* is now: ${override || 'following schedule'}`);
    return sendWAInteractive(phone,
      override === 'open' ? '🟢 Store is now *OPEN*!' : override === 'closed' ? '🔴 Store is now *CLOSED*.' : '🕐 Following schedule.',
      [{ id: 'v_orders', title: '📋 View Orders' }, { id: 'menu', title: '🏠 Main Menu' }]
    );
  }

  if (input === 'v_stats') {
    const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const [{ data: todaySlices }, { data: weekSlices }] = await Promise.all([
      supabase.from('order_slices').select('subtotal, status').eq('vendor_id', vendorId).gte('created_at', todayStart.toISOString()),
      supabase.from('order_slices').select('subtotal, status').eq('vendor_id', vendorId).gte('created_at', weekAgo.toISOString()),
    ]);
    const todayRev = (todaySlices || []).filter(s => s.status === 'delivered').reduce((s: number, o: any) => s + (o.subtotal || 0), 0);
    const weekRev = (weekSlices || []).filter(s => s.status === 'delivered').reduce((s: number, o: any) => s + (o.subtotal || 0), 0);
    return sendWAInteractive(phone,
      `📊 *Your Stats*\n\n*Today:* ${(todaySlices || []).length} orders | ${fmt(todayRev)}\n*This Week:* ${(weekSlices || []).length} orders | ${fmt(weekRev)}\n\nFull dashboard: ${APP_URL}/merchant/analytics`,
      [{ id: 'v_orders', title: '📋 View Orders' }, { id: 'menu', title: '🏠 Main Menu' }]
    );
  }

  return sendWA(phone, `Type *menu* to see your options 👋`);
}

// ══════════════════════════════════════════════════════════════════════════════
// ADMIN FLOWS — kept same as v1 with one addition: cancel order
// ══════════════════════════════════════════════════════════════════════════════

async function handleAdmin(phone: string, text: string, buttonId?: string) {
  const session = getSession(phone);
  const input = (buttonId || text).trim().toLowerCase();

  if (['menu', 'hi', 'hello', 'start', '0'].includes(input)) {
    resetSession(phone);
    updateSession(phone, { role: 'admin', step: 'admin_menu' });
    const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
    const [{ data: todayOrders }, { data: pendingOrders }] = await Promise.all([
      supabase.from('orders').select('total_amount').gte('created_at', todayStart.toISOString()),
      supabase.from('orders').select('id').in('status', ['pending', 'processing']),
    ]);
    const todayGmv = (todayOrders || []).reduce((s: number, o: any) => s + (o.total_amount || 0), 0);
    const pendCount = (pendingOrders || []).length;
    return sendWAInteractive(phone,
      `👑 *Instadal Admin Panel*\n\n📊 Today: *${fmt(todayGmv)}* | 🔴 Active: *${pendCount} orders*\n\nWhat do you need?`,
      [
        { id: 'a_orders', title: `📋 Orders (${pendCount} active)` },
        { id: 'a_stats', title: '📊 Platform Stats' },
        { id: 'a_vendors', title: '🏪 Vendor Status' },
      ]
    );
  }

  if (input === 'a_orders') {
    const { data: orders } = await supabase
      .from('orders')
      .select('id, order_code, status, customer_name, total_amount, city, created_at')
      .in('status', ['pending', 'processing', 'confirmed', 'ready'])
      .order('created_at', { ascending: true })
      .limit(8);
    if (!orders || orders.length === 0) {
      return sendWAInteractive(phone, '✅ No active orders! Platform is clear.', [{ id: 'menu', title: '🏠 Main Menu' }]);
    }
    const STATUS_E: Record<string, string> = { pending: '🔴', processing: '🟡', confirmed: '🟠', ready: '📦' };
    let msg = `📋 *Active Orders (${orders.length}):*\n\n`;
    orders.slice(0, 6).forEach((o: any, i: number) => {
      msg += `*${i + 1}. ${o.order_code}* ${STATUS_E[o.status] || ''}\n   ${o.customer_name} · ${fmt(o.total_amount)} · ${o.city}\n   ${timeAgo(o.created_at)}\n\n`;
    });
    msg += `Reply *push [n]* to dispatch. *cancel [n]* to cancel.`;
    updateSession(phone, { step: 'admin_manage_order', data: { orders } });
    return sendWA(phone, msg);
  }

  if (input.startsWith('push ') && session.step === 'admin_manage_order') {
    const num = parseInt(input.split(' ')[1]);
    const orders = session.data?.orders || [];
    const order = orders[num - 1];
    if (!order || order.status !== 'pending') return sendWA(phone, `Order #${num} is not pending. Type *a_orders* to refresh.`);
    await sendWA(phone, `⏳ Pushing order *${order.order_code}* to vendors...`);
    const { data: vendors } = await supabase.from('vendors').select('id, name, phone, delivery_mode').eq('is_active', true);
    const vendorInfo: Record<string, any> = {};
    (vendors || []).forEach((v: any) => { vendorInfo[v.id] = v; });
    const { data: fullOrder } = await supabase.from('orders').select('*').eq('id', order.id).single();
    const vendorMap: Record<string, any[]> = {};
    (fullOrder?.items || []).forEach((item: any) => {
      const vid = item.vendorId || (vendors && vendors[0]?.id);
      if (!vid) return;
      if (!vendorMap[vid]) vendorMap[vid] = [];
      vendorMap[vid].push(item);
    });
    const slices = Object.entries(vendorMap).map(([vendorId, items]) => ({
      order_id: order.id, vendor_id: vendorId, items,
      subtotal: items.reduce((s: number, i: any) => s + (i.price * (i.quantity || 1)), 0),
      status: 'sent',
      delivery_mode: vendorInfo[vendorId]?.delivery_mode || 'instadal_delivers',
    }));
    if (slices.length > 0) {
      await supabase.from('order_slices').insert(slices);
      await supabase.from('orders').update({ status: 'processing', pushed_at: new Date().toISOString() }).eq('id', order.id);
      for (const [vendorId, items] of Object.entries(vendorMap)) {
        const vendor = vendorInfo[vendorId];
        if (vendor?.phone) {
          const itemList = items.map((i: any) => `• ${i.quantity || 1}× ${i.name} — ${fmt(i.price * (i.quantity || 1))}`).join('\n');
          await sendWA(vendor.phone, `🍽 *New Order — ${vendor.name}*\n\nOrder: *${order.order_code}*\n\n${itemList}\n\n👤 ${fullOrder?.customer_name} · 📍 ${fullOrder?.delivery_address}\n\nReply *confirm 1* to confirm!`);
        }
      }
    }
    return sendWAInteractive(phone, `✅ *${order.order_code}* dispatched to ${slices.length} vendor(s)!`,
      [{ id: 'a_orders', title: '📋 View Orders' }, { id: 'menu', title: '🏠 Main Menu' }]
    );
  }

  if (input.startsWith('cancel ') && session.step === 'admin_manage_order') {
    const num = parseInt(input.split(' ')[1]);
    const orders = session.data?.orders || [];
    const order = orders[num - 1];
    if (!order) return sendWA(phone, `No order #${num} found.`);
    await supabase.from('orders').update({ status: 'cancelled' }).eq('id', order.id);
    if (order.customer_phone) await sendWA(order.customer_phone, `😔 Your order *${order.order_code}* was cancelled.\n\nPlease contact us for a refund or to reorder.\nType *menu* to order again.`);
    return sendWAInteractive(phone, `❌ Order *${order.order_code}* cancelled. Customer notified.`,
      [{ id: 'a_orders', title: '📋 View Orders' }, { id: 'menu', title: '🏠 Main Menu' }]
    );
  }

  if (input === 'a_stats') {
    const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const monthAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const [{ data: today }, { data: week }, { data: month }, { data: activeVendors }] = await Promise.all([
      supabase.from('orders').select('total_amount').gte('created_at', todayStart.toISOString()),
      supabase.from('orders').select('total_amount').gte('created_at', weekAgo.toISOString()),
      supabase.from('orders').select('total_amount').gte('created_at', monthAgo.toISOString()),
      supabase.from('vendors').select('id').eq('is_active', true),
    ]);
    const r = (arr: any[]) => arr.reduce((s, o) => s + (o.total_amount || 0), 0);
    return sendWAInteractive(phone,
      `📊 *Platform Stats*\n\n💰 *Today:* ${fmt(r(today || []))} (${(today || []).length} orders)\n📅 *Week:* ${fmt(r(week || []))}\n📆 *Month:* ${fmt(r(month || []))}\n\n🏪 *Active vendors:* ${(activeVendors || []).length}\n\nDashboard: ${APP_URL}/admin/dashboard`,
      [{ id: 'a_orders', title: '📋 Active Orders' }, { id: 'a_vendors', title: '🏪 Vendor Status' }, { id: 'menu', title: '🏠 Main Menu' }]
    );
  }

  if (input === 'a_vendors') {
    const { data: vendors } = await supabase.from('vendors').select('name, city, manual_override, opens_at, closes_at').eq('is_active', true).order('name');
    if (!vendors || vendors.length === 0) return sendWA(phone, `No active vendors yet.\nType *menu* to go back.`);
    let msg = `🏪 *Vendors (${vendors.length}):*\n\n`;
    vendors.slice(0, 15).forEach((v: any) => {
      const status = v.manual_override === 'open' ? '🟢' : v.manual_override === 'closed' ? '🔴' : '🕐';
      msg += `${status} *${v.name}* (${v.city})\n`;
    });
    return sendWA(phone, msg);
  }

  return sendWAInteractive(phone, `Type *menu* to see admin options 👑`, [{ id: 'menu', title: '🏠 Main Menu' }]);
}

// ══════════════════════════════════════════════════════════════════════════════
// RATING FLOW — triggered externally when order is delivered
// ══════════════════════════════════════════════════════════════════════════════

export async function triggerRatingRequest(customerPhone: string, orderCode: string, vendorName: string) {
  await sendWAInteractive(
    customerPhone,
    `Hi! How was your order from *${vendorName}*? 🍽\n\nOrder: *${orderCode}*\n\nRate your experience:`,
    [
      { id: `rate_5_${orderCode}`, title: '⭐⭐⭐⭐⭐ Excellent' },
      { id: `rate_3_${orderCode}`, title: '⭐⭐⭐ Average' },
      { id: `rate_1_${orderCode}`, title: '⭐ Poor' },
    ]
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// WEBHOOK ENTRY POINTS
// ══════════════════════════════════════════════════════════════════════════════

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get('hub.mode');
  const token = searchParams.get('hub.verify_token');
  const challenge = searchParams.get('hub.challenge');
  if (mode === 'subscribe' && token === process.env.WA_VERIFY_TOKEN) {
    return new NextResponse(challenge, { status: 200 });
  }
  return new NextResponse('Forbidden', { status: 403 });
}

export async function POST(req: NextRequest) {
  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ ok: true }); }

  const entry = body?.entry?.[0];
  const changes = entry?.changes?.[0];
  const value = changes?.value;
  const message = value?.messages?.[0];
  if (!message) return NextResponse.json({ ok: true });

  const phone = message.from;
  const msgType = message.type;
  let text = '';
  let buttonId: string | undefined;

  if (msgType === 'text') {
    text = message.text?.body?.trim() || '';
  } else if (msgType === 'interactive') {
    const inter = message.interactive;
    if (inter?.type === 'button_reply') {
      buttonId = inter.button_reply?.id;
      text = inter.button_reply?.title || '';
    } else if (inter?.type === 'list_reply') {
      buttonId = inter.list_reply?.id;
      text = inter.list_reply?.title || '';
    }
  } else if (msgType === 'audio') {
    // Voice note — transcribe via Groq Whisper
    const mediaId = message.audio?.id;
    if (mediaId && GROQ_KEY) {
      await sendWA(phone, `🎙 Got your voice note! Transcribing...`);
      try {
        // Get media URL from Meta
        const metaRes = await fetch(`https://graph.facebook.com/v20.0/${mediaId}`, {
          headers: { Authorization: `Bearer ${process.env.WA_ACCESS_TOKEN}` }
        });
        const metaData = await metaRes.json();
        const transcribed = await transcribeAudio(metaData.url);
        if (transcribed) {
          text = transcribed;
          await sendWA(phone, `_I heard: "${transcribed}"_`);
        } else {
          return sendWA(phone, `Couldn't transcribe that 😅\n\nPlease type your order instead.\nType *menu* to get started.`).then(() => NextResponse.json({ ok: true }));
        }
      } catch {
        return sendWA(phone, `Voice notes are coming soon! 🎙\n\nFor now, please type your order.\nType *menu* to get started.`).then(() => NextResponse.json({ ok: true }));
      }
    } else {
      await sendWA(phone, `🎙 Voice ordering coming soon!\n\nFor now, type your order.\nType *menu* to get started.`);
      return NextResponse.json({ ok: true });
    }
  } else if (msgType === 'image') {
    // Image — food photo ordering hint
    await sendWA(phone,
      `📸 I can see you sent a food photo!\n\n_Image search is coming soon_ 🔜\n\nFor now, tell me what you're craving and I'll find it:\n\n*"I want jollof rice"*\n*"Find shawarma near me"*\n\nOr type *menu* to browse.`
    );
    return NextResponse.json({ ok: true });
  } else {
    await sendWA(phone, `I can handle text and voice messages 😊\nType *menu* to get started!`);
    return NextResponse.json({ ok: true });
  }

  // Handle ratings
  if (buttonId?.startsWith('rate_')) {
    const parts = buttonId.split('_');
    const rating = parseInt(parts[1]);
    const orderCode = parts.slice(2).join('_');
    try {
      await supabase.from('orders').update({ rating }).eq('order_code', orderCode);
      const msgs: Record<number, string> = {
        5: `🌟 Amazing! Thank you for the love! We'll keep delivering greatness 🚀`,
        3: `👍 Thanks for the feedback! We're working to improve every order.`,
        1: `😔 So sorry about that. We'll make it right. What went wrong?`,
      };
      await sendWA(phone, msgs[rating] || `Thanks for rating! Type *menu* to order again.`);
    } catch {}
    return NextResponse.json({ ok: true });
  }

  if (!text && !buttonId) return NextResponse.json({ ok: true });

  // Detect role
  const session = getSession(phone);
  let role = session.role;
  let vendorId = session.vendorId;
  let vendorName = '';

  if (!role) {
    const detected = await detectRole(phone);
    role = detected.role;
    vendorId = detected.vendorId;
    vendorName = (detected as any).vendorName || '';
    updateSession(phone, { role, vendorId });
  } else if (role === 'vendor' && vendorId) {
    const v = await supabase.from('vendors').select('name').eq('id', vendorId).single();
    vendorName = v.data?.name || '';
  }

  // Log inbound
  await logMessage(phone, role || 'unknown', 'inbound', text || buttonId || '');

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
    await sendWA(phone, `Something went wrong 😅\nPlease try again or type *menu*.`);
  }

  return NextResponse.json({ ok: true });
}
