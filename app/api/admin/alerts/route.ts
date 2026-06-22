import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { checkAdmin } from '@/lib/checkAdmin';

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/admin/alerts
//
// Scans for stale orders and sends WhatsApp alerts via CallMeBot.
// Call this route every 5 minutes via:
//   - A Vercel Cron Job (vercel.json)  ← recommended
//   - An external cron service (cron-job.org — free)
//   - Manually from the admin dashboard
//
// Stale thresholds:
//   pending         > 5 min  → you forgot to push it
//   processing      > 20 min → vendor not confirming
//   confirmed/ready > 30 min → no rider assigned / not picked up
//   out_for_delivery > 60 min → rider taking too long
// ─────────────────────────────────────────────────────────────────────────────

const THRESHOLDS = {
  pending:          5  * 60 * 1000,
  processing:       20 * 60 * 1000,
  confirmed:        30 * 60 * 1000,
  ready:            30 * 60 * 1000,
  out_for_delivery: 60 * 60 * 1000,
};

const STATUS_EMOJI = {
  pending:          '🔴',
  processing:       '🟡',
  confirmed:        '🟠',
  ready:            '📦',
  out_for_delivery: '🛵',
};

async function sendCallMeBot(message) {
  const phone  = process.env.CALLMEBOT_PHONE;
  const apiKey = process.env.CALLMEBOT_APIKEY;
  if (!phone || !apiKey) return { skipped: true };

  const url = `https://api.callmebot.com/whatsapp.php?phone=${phone}&text=${encodeURIComponent(message)}&apikey=${apiKey}`;
  try {
    const r = await fetch(url);
    return { sent: true, status: r.status };
  } catch (e) {
    return { error: e.message };
  }
}

export async function GET(req: NextRequest) {
  // Allow both cron (no auth cookie) via secret header and admin browser
  const cronSecret = req.headers.get('x-cron-secret');
  const isValidCron = cronSecret && cronSecret === process.env.CRON_SECRET;

  if (!isValidCron) {
    const admin = await checkAdmin();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const now = Date.now();

  // Fetch all active orders
  const { data: orders, error } = await supabase
    .from('orders')
    .select('id, order_code, status, customer_name, city, total_amount, created_at, last_alert_at')
    .in('status', ['pending', 'processing', 'confirmed', 'ready', 'out_for_delivery'])
    .order('created_at', { ascending: true });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const stale = [];

  for (const order of (orders || [])) {
    const threshold  = THRESHOLDS[order.status];
    if (!threshold) continue;

    const age = now - new Date(order.created_at).getTime();
    if (age < threshold) continue;

    // Don't re-alert within 15 minutes of last alert
    if (order.last_alert_at) {
      const sinceLastAlert = now - new Date(order.last_alert_at).getTime();
      if (sinceLastAlert < 15 * 60 * 1000) continue;
    }

    const ageMin = Math.round(age / 60000);
    stale.push({ ...order, ageMin });
  }

  if (stale.length === 0) {
    return NextResponse.json({ ok: true, stale: 0, message: 'No stale orders.' });
  }

  // Build one consolidated WhatsApp message (CallMeBot rate limits — batch it)
  const lines = [
    `⚠️ *Instadal — ${stale.length} Stale Order${stale.length > 1 ? 's' : ''}*`,
    ``,
    ...stale.map(o =>
      `${STATUS_EMOJI[o.status] || '•'} *${o.order_code}* — ${o.status.replace(/_/g,' ')} for ${o.ageMin}min\n  ${o.customer_name} · ₦${Number(o.total_amount).toLocaleString()} · ${o.city}`
    ),
    ``,
    `🔗 instadal.vercel.app/admin/orders`,
  ];

  const message = lines.join('\n');
  const result  = await sendCallMeBot(message);

  // Mark last_alert_at on all stale orders
  const staleIds = stale.map(o => o.id);
  await supabase
    .from('orders')
    .update({ last_alert_at: new Date().toISOString() })
    .in('id', staleIds);

  return NextResponse.json({
    ok:      true,
    stale:   stale.length,
    orders:  stale.map(o => ({ code: o.order_code, status: o.status, ageMin: o.ageMin })),
    wa:      result,
  });
}
