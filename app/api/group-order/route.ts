export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { sendWA } from '@/lib/whatsapp';

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/group-order        — create a group order session
// GET  /api/group-order?code=  — get current group order state
// PATCH /api/group-order       — add items as a member
// PUT  /api/group-order        — lock and checkout (host only)
//
// Group ordering: hostel/office friends combine orders → one delivery fee
//
// Flow:
//   1. Host creates group order → gets a short code (e.g. GRP-A3F2)
//   2. Host shares code with friends via WhatsApp
//   3. Friends join by entering code + their name
//   4. Each person adds their items
//   5. Host locks the order → everyone gets WhatsApp confirmation
//   6. Host pays for all (combined cart) at checkout
// ─────────────────────────────────────────────────────────────────────────────

function genGroupCode(): string {
  return 'GRP-' + Math.random().toString(36).slice(2, 6).toUpperCase();
}

export async function POST(req: NextRequest) {
  const { hostPhone, hostName, city } = await req.json();
  if (!hostPhone) return NextResponse.json({ error: 'Host phone required.' }, { status: 400 });

  const code = genGroupCode();
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour to collect orders

  const { data: group, error } = await supabase.from('group_orders').insert({
    code, host_phone: hostPhone, city: city || 'Port Harcourt',
    status: 'open', expires_at: expiresAt.toISOString(),
  }).select().single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://instadal.vercel.app';
  await sendWA(hostPhone, [
    `🍽 *Group Order Created — Instadal*`,
    ``,
    `Share this code with your people:`,
    `*${code}*`,
    ``,
    `Link: ${appUrl}/?group=${code}`,
    ``,
    `Everyone adds their food, then you pay once for all.\nExpires in 1 hour.`,
  ].join('\n'));

  return NextResponse.json({ success: true, code, groupId: group.id, expiresAt });
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const code = searchParams.get('code');
  if (!code) return NextResponse.json({ error: 'Group code required.' }, { status: 400 });

  const { data: group, error } = await supabase
    .from('group_orders')
    .select('*, group_order_items(*)')
    .eq('code', code.toUpperCase())
    .single();

  if (error || !group) return NextResponse.json({ error: 'Group order not found.' }, { status: 404 });
  if (group.status !== 'open') return NextResponse.json({ group, closed: true });

  const totalItems = (group.group_order_items || []).flatMap((m: any) => m.items || []);
  const total = (group.group_order_items || []).reduce((s: number, m: any) => s + (m.subtotal || 0), 0);

  return NextResponse.json({ group, members: group.group_order_items, totalItems, total });
}

export async function PATCH(req: NextRequest) {
  // Member adds items to group order
  const { code, memberPhone, memberName, items } = await req.json();
  if (!code || !memberPhone || !items?.length) return NextResponse.json({ error: 'Code, phone and items required.' }, { status: 400 });

  const { data: group } = await supabase
    .from('group_orders').select('id, status').eq('code', code.toUpperCase()).single();
  if (!group || group.status !== 'open') return NextResponse.json({ error: 'Group order not found or closed.' }, { status: 404 });

  const subtotal = items.reduce((s: number, i: any) => s + (i.price || 0) * (i.quantity || 1), 0);

  // Upsert member's items (replace if already added)
  const { error } = await supabase.from('group_order_items').upsert({
    group_order_id: group.id,
    member_phone:   memberPhone,
    member_name:    memberName || memberPhone,
    items,
    subtotal,
  }, { onConflict: 'group_order_id,member_phone' });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true, subtotal });
}

export async function PUT(req: NextRequest) {
  // Host locks the group order and sends WhatsApp to all members
  const { code, hostPhone } = await req.json();
  if (!code || !hostPhone) return NextResponse.json({ error: 'Code and host phone required.' }, { status: 400 });

  const { data: group } = await supabase
    .from('group_orders')
    .select('*, group_order_items(*)')
    .eq('code', code.toUpperCase())
    .eq('host_phone', hostPhone)
    .single();

  if (!group) return NextResponse.json({ error: 'Group order not found or not yours.' }, { status: 404 });

  await supabase.from('group_orders').update({ status: 'locked' }).eq('id', group.id);

  const members  = group.group_order_items || [];
  const total    = members.reduce((s: number, m: any) => s + (m.subtotal || 0), 0);
  const appUrl   = process.env.NEXT_PUBLIC_APP_URL || 'https://instadal.vercel.app';

  // Notify all members
  for (const member of members) {
    if (member.member_phone && member.member_phone !== hostPhone) {
      await sendWA(member.member_phone, [
        `✅ *Group Order Locked — Instadal*`,
        ``,
        `${hostPhone} has locked the group order *${code}*.`,
        `Your items are confirmed! The host will pay and place the order now.`,
        ``,
        `Your subtotal: ₦${Number(member.subtotal).toLocaleString()}`,
      ].join('\n'));
    }
  }

  // Combined items for checkout
  const allItems = members.flatMap((m: any) => m.items || []);
  return NextResponse.json({ success: true, allItems, total, members: members.length });
}
