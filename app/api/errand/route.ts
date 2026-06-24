export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { sendWA } from '@/lib/whatsapp';
import { isRateLimited, getClientIp } from '@/lib/rateLimit';

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/errand   — create an errand request
// GET  /api/errand   — get errand status by id
//
// Errands: package pickup, grocery runs, document delivery, charger pickup etc.
// Same rider network as food delivery — just no vendor involved.
//
// Flow:
//   1. Customer requests errand (phone, description, pickup + dropoff address)
//   2. Admin gets WhatsApp alert with errand details
//   3. Admin assigns a rider from the pool
//   4. Customer gets WhatsApp confirmation with rider name + ETA
// ─────────────────────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  if (isRateLimited('errand:' + ip, { windowMs: 60_000, max: 5 })) {
    return NextResponse.json({ error: 'Too many requests.' }, { status: 429 });
  }

  const { customerPhone, customerName, description, pickupAddress, dropoffAddress, city } = await req.json();

  if (!customerPhone || !description || !pickupAddress || !dropoffAddress) {
    return NextResponse.json({ error: 'Phone, description, pickup and dropoff address required.' }, { status: 400 });
  }

  if (description.length > 500) return NextResponse.json({ error: 'Description too long (max 500 chars).' }, { status: 400 });

  const { data: errand, error } = await supabase.from('errands').insert({
    customer_phone:  customerPhone,
    customer_name:   customerName || null,
    description:     description.trim(),
    pickup_address:  pickupAddress.trim(),
    dropoff_address: dropoffAddress.trim(),
    city:            city || 'Port Harcourt',
    status:          'pending',
  }).select().single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Alert admin
  const adminPhone = process.env.WA_ADMIN_PHONE;
  if (adminPhone) {
    await sendWA(adminPhone, [
      `🏃 *New Errand Request — Instadal*`,
      ``,
      `👤 ${customerName || 'Customer'} — ${customerPhone}`,
      `📋 ${description}`,
      ``,
      `📦 *Pickup:* ${pickupAddress}`,
      `📍 *Dropoff:* ${dropoffAddress}`,
      `🏙 City: ${city || 'Port Harcourt'}`,
      ``,
      `Assign a rider at: ${process.env.NEXT_PUBLIC_APP_URL}/admin/riders`,
    ].join('\n'));
  }

  // Confirm to customer
  await sendWA(customerPhone, [
    `✅ *Errand Received — Instadal*`,
    ``,
    `We got your errand request:`,
    `"${description}"`,
    ``,
    `📦 Pickup: ${pickupAddress}`,
    `📍 Drop-off: ${dropoffAddress}`,
    ``,
    `We'll assign a rider shortly and send you their details. Typically 10–20 minutes to confirm.`,
    ``,
    `Questions? Reply here. — Instadal`,
  ].join('\n'));

  return NextResponse.json({ success: true, errandId: errand.id });
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'Errand ID required.' }, { status: 400 });

  const { data, error } = await supabase
    .from('errands')
    .select('id, status, description, pickup_address, dropoff_address, city, created_at, rider_id, riders(name, phone)')
    .eq('id', id)
    .single();

  if (error || !data) return NextResponse.json({ error: 'Errand not found.' }, { status: 404 });
  return NextResponse.json({ errand: data });
}
