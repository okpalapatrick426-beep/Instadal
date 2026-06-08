import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import bcrypt from 'bcryptjs';

export async function POST(req) {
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

  const res = NextResponse.json({ success: true, vendorId: vendor.id });
  res.cookies.set('merchant_session', vendor.id, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    maxAge: 60 * 60 * 24 * 7,
    path: '/',
  });

  return res;
}