import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { checkAdmin } from '@/lib/checkAdmin';
import { sendWA } from '@/lib/whatsapp';

// Cron job: call GET /api/admin/alerts every 5 minutes
// Via Vercel Cron (vercel.json) or cron-job.org with X-Cron-Secret header

const THRESHOLDS = {
  pending:          5  * 60 * 1000,
  processing:       10 * 60 * 1000,
  confirmed:        30 * 60 * 1000,
  ready:            30 * 60 * 1000,
  out_for_delivery: 60 * 60 * 1000,
};

const VENDOR_SILENT_MINUTES = 10;

const STATUS_EMOJI: Record<string, string> = {
  pending: '🔴', processing: '🟡', confirmed: '🟠',
  ready: '📦', out_for_delivery: '🛵',
};

function fmt(n: number) { return `₦${Number(n).toLocaleString('en-NG')}`; }

export async function GET(req: NextRequest) {
  const cronSecret = req.headers.get('x-cron-secret');
  const isValidCron = cronSecret && cronSecret === process.env.CRON_SECRET;
  if (!isValidCron) {
    const admin = await checkAdmin();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const adminPhone = process.env.WA_ADMIN_PHONE;
  if (!adminPhone) return NextResponse.json({ error: 'WA_ADMIN_PHONE not set' }, { status: 500 });

  const now = Date.now();

  const { data: orders, error } = await supabase
    .from('orders')
    .select(`id, order_code, status, customer_name, city, total_amount,
             created_at, last_alert_at, pushed_at,
             order_slices ( id, status, vendors ( id, name, phone ) )`)
    .in('status', ['pending', 'processing', 'confirmed', 'ready', 'out_for_delivery'])
    .order('created_at', { ascending: true });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const stale:        any[] = [];
  const vendorSilent: any[] = [];

  for (const order of (orders || [])) {
    const threshold = THRESHOLDS[order.status as keyof typeof THRESHOLDS];
    if (!threshold) continue;
    if (now - new Date(order.created_at).getTime() < threshold) continue;
    if (order.last_alert_at && now - new Date(order.last_alert_at).getTime() < 15 * 60 * 1000) continue;

    const ageMin = Math.round((now - new Date(order.created_at).getTime()) / 60000);
    stale.push({ ...order, ageMin });

    if (order.status === 'processing' && order.pushed_at) {
      const sinceP = now - new Date(order.pushed_at).getTime();
      if (sinceP >= VENDOR_SILENT_MINUTES * 60 * 1000) {
        const slices   = (order as any).order_slices || [];
        const anyReply = slices.some((s: any) => ['seen','confirmed','ready'].includes(s.status));
        if (!anyReply) {
          const silentVendors = slices.map((s: any) => ({ name: s.vendors?.name || '?', phone: s.vendors?.phone || '' }));
          vendorSilent.push({ ...order, ageMin, silentVendors });
        }
      }
    }
  }

  const waResults: any[] = [];

  // General stale alert
  if (stale.length > 0) {
    const lines = [
      `⚠️ *Instadal — ${stale.length} Stale Order${stale.length > 1 ? 's' : ''}*`,
      ``,
      ...stale.map(o =>
        `${STATUS_EMOJI[o.status] || '•'} *${o.order_code}* — ${o.status} for ${o.ageMin}min\n  ${o.customer_name} · ${fmt(o.total_amount)} · ${o.city}`
      ),
      ``,
      `Type *a_orders* to manage.`,
    ].join('\n');
    waResults.push(await sendWA(adminPhone, lines));
    await new Promise(r => setTimeout(r, 1500));
  }

  // Vendor silence escalation
  for (const order of vendorSilent) {
    const vendorLines = order.silentVendors.map((v: any) =>
      `  📞 ${v.name}${v.phone ? ' — ' + v.phone : ' (no phone set)'}`
    );
    const msg = [
      `🚨 *Vendor Not Responding — ${order.order_code}*`,
      ``,
      `Pushed ${order.ageMin}min ago — no confirmation yet.`,
      ``,
      `Silent vendor${order.silentVendors.length > 1 ? 's' : ''}:`,
      ...vendorLines,
      ``,
      `Call them directly or reassign. Type *a_orders* to act.`,
    ].join('\n');
    waResults.push(await sendWA(adminPhone, msg));
    await new Promise(r => setTimeout(r, 1500));
  }

  if (stale.length > 0) {
    await supabase.from('orders')
      .update({ last_alert_at: new Date().toISOString() })
      .in('id', stale.map(o => o.id));
  }

  return NextResponse.json({
    ok: true, stale: stale.length, vendorSilent: vendorSilent.length, waResults,
  });
}
