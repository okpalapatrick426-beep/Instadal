import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { supabase } from '@/lib/supabase';

// Rider login — phone number + 4-digit PIN
// Simple enough for non-technical delivery riders

export async function POST(req: NextRequest) {
  const { phone, pin } = await req.json();

  if (!phone || !pin) {
    return NextResponse.json({ error: 'Phone and PIN required' }, { status: 400 });
  }

  const clean = phone.replace(/\D/g, '');

  const { data: rider } = await supabase
    .from('riders')
    .select('id, name, phone, pin, zone, is_active')
    .or(`phone.eq.${clean},phone.eq.0${clean.slice(-10)},phone.eq.234${clean.slice(-10)}`)
    .single();

  if (!rider || !rider.is_active) {
    return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
  }

  const ok = await bcrypt.compare(String(pin), rider.pin);
  if (!ok) {
    return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
  }

  const res = NextResponse.json({ success: true, name: rider.name, zone: rider.zone });
  res.cookies.set('rider_session', rider.id, {
    httpOnly: true,
    secure:   process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge:   60 * 60 * 24 * 30, // 30 days — riders stay logged in
    path:     '/',
  });
  return res;
}
