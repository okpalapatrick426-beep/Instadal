import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { checkAdmin } from '@/lib/checkAdmin';

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/admin/alerts
//
// Scans for stale orders and sends WhatsApp alerts via CallMeBot.
// Call this route every 5 minutes via Vercel Cron or cron-job.org.
//
// Stale thresholds:
//   pending         > 5 min  → admin forgot to push
//   processing      > 10 min → vendor not confirming (was 20 — tightened)
//   confirmed/ready > 30 min → no rider / not picked up
//   out_for_delivery > 60 min → rider taking too long
//
// New: when an order has been pushed (has pushed_at) but no vendor has
// confirmed after VENDOR_SILENT_MINUTES, admin gets a specific escalation
// message so they can call the vendor directly.
// ─────────────────────────────────────────────────────────────────────────────

const THRESHOLDS = {
  pending:          5  * 60 * 1000,
  processing:       10 * 60 * 1000,  // tightened: 10 min instead of 20
  confirmed:        30 * 60 * 1000,
  ready:            30 * 60 * 1000,
  out_for_delivery: 60 * 60 * 1000,
};

const VENDOR_SILENT_MINUTES = 10; // escalate after this many minutes of no vendor response

const STATUS_EMOJI = {
  pending:          '🔴',
  processing:       '🟡',
  confirmed:        '🟠',
  ready:            '📦',
  out_for_delivery: '🛵',
};

async function sendCallMeBot(message: string) {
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

export async function GET(req: NextRequest) {
  const cronSecret = req.headers.get('x-cron-secret');
  const isValidCron = cronSecret && cronSecret === process.env.CRON_SECRET;

  if (!isValidCron) {
    const admin = await checkAdmin();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const now = Date.now();

  const { data: orders, error } = await supabase
    .from('orders')
    .select(`
      id, order_code, status, customer_name, city, total_amount,
      created_at, last_alert_at, pushed_at,
      order_slices ( id, status, vendors ( id, name, phone ) )
    `)
    .in('status', ['pending', 'processing', 'confirmed', 'ready', 'out_for_delivery'])
    .order('created_at', { ascending: true });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const stale: any[]      = [];
  const vendorSilent: any[] = [];

  for (const order of (orders || [])) {
    const threshold = THRESHOLDS[order.status as keyof typeof THRESHOLDS];
    if (!threshold) continue;

    const age = now - new Date(order.created_at).getTime();
    if (age < threshold) continue;

    if (order.last_alert_at) {
      const sinceLastAlert = now - new Date(order.last_alert_at).getTime();
      if (sinceLastAlert < 15 * 60 * 1000) continue;
    }

    const ageMin = Math.round(age / 60000);
    stale.push({ ...order, ageMin });

    // Check vendor silence: order pushed but no slice is confirmed/ready/seen
    if (order.status === 'processing' && order.pushed_at) {
      const sinceP = now - new Date(order.pushed_at).getTime();
      if (sinceP >= VENDOR_SILENT_MINUTES * 60 * 1000) {
        const slices   = (order as any).order_slices || [];
        const anyReply = slices.some((s: any) => ['seen', 'confirmed', 'ready'].includes(s.status));
        if (!anyReply) {
          const silentVendors = slices.map((s: any) => ({
            name:  s.vendors?.name  || 'Unknown',
            phone: s.vendors?.phone || '',
          }));
          vendorSilent.push({ ...order, ageMin, silentVendors });
        }
      }
    }
  }

  const messages: string[] = [];

  // General stale alert
  if (stale.length > 0) {
    const lines = [
      `⚠️ *Instadal — ${stale.length} Stale Order${stale.length > 1 ? 's' : ''}*`,
      ``,
      ...stale.map(o =>
        `${STATUS_EMOJI[o.status as keyof typeof STATUS_EMOJI] || '•'} *${o.order_code}* — ${o.status.replace(/_/g, ' ')} for ${o.ageMin}min\n  ${o.customer_name} · ₦${Number(o.total_amount).toLocaleString()} · ${o.city}`
      ),
      ``,
      `🔗 ${process.env.NEXT_PUBLIC_APP_URL || 'https://instadal.vercel.app'}/admin/orders`,
    ];
    messages.push(lines.join('\n'));
  }

  // Vendor silent escalation (separate message for clarity)
  if (vendorSilent.length > 0) {
    for (const order of vendorSilent) {
      const vendorLines = order.silentVendors.map((v: any) =>
        `  📞 ${v.name}${v.phone ? ' — ' + v.phone : ' (no phone set)'}`
      );
      const msg = [
        `🚨 *Vendor Not Responding — ${order.order_code}*`,
        ``,
        `Order pushed ${order.ageMin} min ago — no vendor has confirmed yet.`,
        ``,
        `Silent vendor${order.silentVendors.length > 1 ? 's' : ''}:`,
        ...vendorLines,
        ``,
        `👉 Call them now or reassign in the orders panel.`,
        `🔗 ${process.env.NEXT_PUBLIC_APP_URL || 'https://instadal.vercel.app'}/admin/orders`,
      ].join('\n');
      messages.push(msg);
    }
  }

  const results = [];
  for (const msg of messages) {
    const r = await sendCallMeBot(msg);
    results.push(r);
    // Small pause between messages to respect CallMeBot rate limits
    await new Promise(res => setTimeout(res, 1500));
  }

  // Mark last_alert_at
  if (stale.length > 0) {
    await supabase
      .from('orders')
      .update({ last_alert_at: new Date().toISOString() })
      .in('id', stale.map(o => o.id));
  }

  return NextResponse.json({
    ok:            true,
    stale:         stale.length,
    vendorSilent:  vendorSilent.length,
    orders:        stale.map(o => ({ code: o.order_code, status: o.status, ageMin: o.ageMin })),
    wa:            results,
  });
}
