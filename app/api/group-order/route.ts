export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { sendWA } from '@/lib/whatsapp';

function genGroupCode(): string {
  return 'GRP-' + Math.random().toString(36).slice(2, 6).toUpperCase();
}

// POST — create group order (host)
export async function POST(req: NextRequest) {
  const { hostPhone, city } = await req.json();
  if (!hostPhone) return NextResponse.json({ error: 'Host phone required.' }, { status: 400 });

  const code      = genGroupCode();
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();

  const { data: group, error } = await supabase.from('group_orders').insert({
    code,
    host_phone: hostPhone,
    city:       city || 'Port Harcourt',
    status:     'open',
    expires_at: expiresAt,
  }).select().single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://instadal.vercel.app';
  await sendWA(hostPhone, [
    `🍽 *Group Order Created — Instadal*`,
    ``,
    `Share this code with your people: *${code}*`,
    `Link: ${appUrl}/?group=${code}`,
    ``,
    `Everyone adds their food, then you pay once. Expires in 1 hour.`,
  ].join('\n'));

  return NextResponse.json({ success: true, code, groupId: group.id, expiresAt });
}

// GET — fetch group order state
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

  const members   = (group as any).group_order_items || [];
  const total     = members.reduce((s: number, m: any) => s + (m.subtotal || 0), 0);
  const allItems  = members.flatMap((m: any) => m.items || []);

  return NextResponse.json({ group, members, totalItems: allItems, total, closed: group.status !== 'open' });
}

// PATCH — member adds items
export async function PATCH(req: NextRequest) {
  const { code, memberPhone, memberName, items } = await req.json();
  if (!code || !memberPhone || !items?.length) {
    return NextResponse.json({ error: 'Code, phone and items required.' }, { status: 400 });
  }

  const { data: group } = await supabase
    .from('group_orders')
    .select('id, status')
    .eq('code', code.toUpperCase())
    .single();

  if (!group || group.status !== 'open') {
    return NextResponse.json({ error: 'Group order not found or already closed.' }, { status: 404 });
  }

  const subtotal = (items as any[]).reduce((s: number, i: any) => s + (i.price || 0) * (i.quantity || 1), 0);

  // Delete existing entry for this member then re-insert (safe upsert)
  await supabase.from('group_order_items')
    .delete()
    .eq('group_order_id', group.id)
    .eq('member_phone', memberPhone);

  const { error } = await supabase.from('group_order_items').insert({
    group_order_id: group.id,
    member_phone:   memberPhone,
    member_name:    memberName || memberPhone,
    items,
    subtotal,
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true, subtotal });
}

// PUT — host locks group order
export async function PUT(req: NextRequest) {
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

  const members  = (group as any).group_order_items || [];
  const total    = members.reduce((s: number, m: any) => s + (m.subtotal || 0), 0);
  const allItems = members.flatMap((m: any) => m.items || []);

  for (const member of members) {
    if (member.member_phone && member.member_phone !== hostPhone) {
      await sendWA(member.member_phone, [
        `✅ *Group Order Locked — Instadal*`,
        ``,
        `The host locked group order *${code}*. Your items are confirmed!`,
        `Your subtotal: ₦${Number(member.subtotal).toLocaleString()}`,
      ].join('\n'));
    }
  }

  return NextResponse.json({ success: true, allItems, total, members: members.length });
}
