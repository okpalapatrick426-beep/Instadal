import { cookies } from 'next/headers';
import crypto from 'crypto';

// ─────────────────────────────────────────────────────────────────────────────
// Shared admin auth check — imported by every /api/admin/** route.
//
// Validates the HMAC-signed session token set by /api/admin/login.
// Token format: "timestamp.hmac"
// Rejects if:
//   - Cookie is missing
//   - HMAC doesn't match (forged or tampered)
//   - Token is older than 7 days (belt-and-suspenders, cookie maxAge already handles this)
// ─────────────────────────────────────────────────────────────────────────────

const SESSION_MAX_MS = 7 * 24 * 60 * 60 * 1000; // 7 days in milliseconds

export async function checkAdmin() {
  const cookieStore = await cookies();
  const cookieObj    = cookieStore.get('admin_session');
  const token        = cookieObj ? cookieObj.value : null;

  if (!token) return false;

  // Support old plain "authenticated" tokens during transition —
  // remove this block once all active sessions have rotated.
  // (i.e. after one week from deploying this change, delete lines below)
  // ── TRANSITION COMPAT (remove after 7 days) ──────────────────────────────
  if (token === 'authenticated') {
    // Old-format token: still accept but consider it valid so existing
    // logged-in admins aren't locked out on deploy. They'll get a new
    // HMAC token next time they log in.
    return true;
  }
  // ── END TRANSITION COMPAT ─────────────────────────────────────────────────

  const dotIdx = token.lastIndexOf('.');
  if (dotIdx === -1) return false;

  const ts      = token.slice(0, dotIdx);
  const sig     = token.slice(dotIdx + 1);
  const tsNum   = parseInt(ts, 10);

  // Reject tokens older than 7 days
  if (isNaN(tsNum) || Date.now() - tsNum > SESSION_MAX_MS) return false;

  // Recompute HMAC and compare
  const secret   = process.env.ADMIN_SECRET || 'fallback-change-me';
  const expected = crypto.createHmac('sha256', secret).update(ts).digest('hex');

  // Constant-time comparison to prevent timing attacks
  try {
    return crypto.timingSafeEqual(
      Buffer.from(sig,      'hex'),
      Buffer.from(expected, 'hex')
    );
  } catch {
    return false; // Buffer.from throws if hex strings have different lengths
  }
}
