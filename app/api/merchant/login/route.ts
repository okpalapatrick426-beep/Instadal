export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import bcrypt from 'bcryptjs';
import { generateMerchantToken } from '@/lib/checkMerchant';
import { isRateLimited, getClientIp } from '@/lib/rateLimit';

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  if (isRateLimited('merchant-login:' + ip, { windowMs: 60_000, max: 8 })) {
    return NextResponse.json({ error: 'Too many login attempts. Please wait a minute and try again.' }, { status: 429 });
  }

  if (!process.env.MERCHANT_SECRET) {
    console.error('[Instadal] MERCHANT_SECRET is not configured.');
    return NextResponse.json({ error: 'Merchant login is not configured.' }, { status: 500 });
  }

  const { email, password } = await req.json();

  const { data: vendor, error } = await supabase
    .from('vendors')
    .select('id, name, email, password_hash, is_active')
    .eq('email', email)
    .single();

  if (error || !vendor) {
    return NextResponse.json({ error: 'Invalid email or password.' }, { status: 401 });
  }

  if (!vendor.is_active) {
    return NextResponse.json({ error: 'Your account has been suspended. Contact admin.' }, { status: 403 });
  }

  const valid = await bcrypt.compare(password, vendor.password_hash);
  if (!valid) {
    return NextResponse.json({ error: 'Invalid email or password.' }, { status: 401 });
  }

  // Fix: cookie now holds a signed token, not the vendor's raw (public) id.
  const token = generateMerchantToken(vendor.id);

  const res = NextResponse.json({ success: true, vendorId: vendor.id });
  res.cookies.set('merchant_session', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 60 * 60 * 24 * 7,
    path: '/',
  });

  return res;
}
