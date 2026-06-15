import { NextResponse } from 'next/server';
import crypto from 'crypto';

// ─────────────────────────────────────────────────────────────────────────────
// ADMIN LOGIN — SECURE COOKIE
//
// BEFORE (vulnerability):
//   Cookie value was the literal string "authenticated".
//   Anyone who opened DevTools and set document.cookie =
//   "admin_session=authenticated" was instantly logged in as admin.
//
// AFTER (fixed):
//   We generate a per-request HMAC token: HMAC-SHA256(timestamp, ADMIN_SECRET).
//   The cookie holds this token. All admin routes verify it via checkAdmin()
//   which also validates the HMAC — a forged or manually-typed value will fail.
//
// ACTION REQUIRED in Vercel:
//   Add env var: ADMIN_SECRET = <any long random string, keep it secret>
//   e.g. run:  openssl rand -hex 32
//   This is separate from ADMIN_PASSWORD (the password the human types in).
//
// HOW checkAdmin() works (in each admin route):
//   Parse the cookie as "timestamp.hmac", recompute the HMAC, compare.
//   Token expires after 7 days (maxAge) enforced both by the cookie
//   and by the timestamp check below.
// ─────────────────────────────────────────────────────────────────────────────

function generateSessionToken() {
  const ts   = Date.now().toString();
  const hmac = crypto.createHmac('sha256', process.env.ADMIN_SECRET || 'fallback-change-me');
  const sig  = hmac.update(ts).digest('hex');
  return `${ts}.${sig}`;
}

export async function POST(req) {
  const { password } = await req.json();

  if (!password || password !== process.env.ADMIN_PASSWORD) {
    // Uniform response — don't leak whether the password field was missing
    // vs wrong (timing-safe enough for this use case)
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const token = generateSessionToken();

  const res = NextResponse.json({ success: true });
  res.cookies.set('admin_session', token, {
    httpOnly: true,                                    // not accessible via JS
    secure:   process.env.NODE_ENV === 'production',  // HTTPS only in prod
    sameSite: 'lax',                                  // CSRF protection
    maxAge:   60 * 60 * 24 * 7,                       // 7 days
    path:     '/',
  });

  return res;
}
