export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { supabase } from '@/lib/supabase';
import { isRateLimited, getClientIp, safeCompare } from '@/lib/rateLimit';

// ─────────────────────────────────────────────────────────────────────────────
// Admin login — handles both super admin and sub-admin (zone admin) login.
//
// Super admin: email matches ADMIN_EMAIL env var (or left blank for legacy),
//              password checked against ADMIN_PASSWORD env var,
//              session = HMAC cookie (no DB).
//
// Sub-admins:  email looked up in admins table,
//              password checked via bcrypt,
//              session stored in admin_sessions table,
//              cookie value = raw random token.
//
// SECURITY: ADMIN_SECRET no longer has a hardcoded fallback (see checkAdmin.js
// history note). If it's missing, super-admin login is refused with a 500
// rather than silently signing tokens with a guessable default. Password
// comparison uses a constant-time compare, and login attempts are rate
// limited per IP to slow down brute-forcing.
// ─────────────────────────────────────────────────────────────────────────────

function generateSuperToken(secret) {
  const ts   = Date.now().toString();
  const hmac = crypto.createHmac('sha256', secret);
  return `${ts}.${hmac.update(ts).digest('hex')}`;
}

function generateSubToken() {
  return crypto.randomBytes(48).toString('hex');
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  if (isRateLimited('admin-login:' + ip, { windowMs: 60_000, max: 8 })) {
    return NextResponse.json({ success: false, error: 'Too many login attempts. Please wait a minute and try again.' }, { status: 429 });
  }

  const { email, password } = await req.json();

  if (!password) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  // ── Super admin path ───────────────────────────────────────────────────────
  const adminSecret   = process.env.ADMIN_SECRET;
  const superEmail    = process.env.ADMIN_EMAIL || '';
  const superPassword = process.env.ADMIN_PASSWORD || '';
  const isSuperLogin  = !!superPassword && (!superEmail || email === superEmail) && safeCompare(password, superPassword);

  if (isSuperLogin) {
    if (!adminSecret) {
      console.error('[Instadal] ADMIN_SECRET is not configured.');
      return NextResponse.json({ success: false, error: 'Admin login is not configured.' }, { status: 500 });
    }
    const token = generateSuperToken(adminSecret);
    const res   = NextResponse.json({ success: true, role: 'super', name: 'Patrick' });
    res.cookies.set('admin_session', token, {
      httpOnly: true,
      secure:   process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge:   60 * 60 * 24 * 7,
      path:     '/',
    });
    return res;
  }

  // ── Sub-admin path ─────────────────────────────────────────────────────────
  if (!email) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const { data: admin } = await supabase
    .from('admins')
    .select('id, name, email, password_hash, role, zone, is_active')
    .eq('email', email.toLowerCase().trim())
    .single();

  if (!admin || !admin.is_active) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const passwordOk = await bcrypt.compare(password, admin.password_hash);
  if (!passwordOk) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  // Create DB session
  const rawToken  = generateSubToken();
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  // Clean up old sessions for this admin
  await supabase
    .from('admin_sessions')
    .delete()
    .eq('admin_id', admin.id)
    .lt('expires_at', new Date().toISOString());

  const { error: sessionError } = await supabase
    .from('admin_sessions')
    .insert({ admin_id: admin.id, token_hash: tokenHash, expires_at: expiresAt });

  if (sessionError) {
    return NextResponse.json({ success: false, error: 'Session error' }, { status: 500 });
  }

  // Update last_login_at
  await supabase.from('admins').update({ last_login_at: new Date().toISOString() }).eq('id', admin.id);

  const res = NextResponse.json({ success: true, role: admin.role, zone: admin.zone, name: admin.name });
  res.cookies.set('admin_session', rawToken, {
    httpOnly: true,
    secure:   process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge:   60 * 60 * 24 * 7,
    path:     '/',
  });
  return res;
}
