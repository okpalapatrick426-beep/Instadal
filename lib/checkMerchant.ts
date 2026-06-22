import { cookies } from 'next/headers';
import crypto from 'crypto';

// ─────────────────────────────────────────────────────────────────────────────
// SECURITY HISTORY: merchant_session used to just BE the vendor's plain id,
// set with no signature. Vendor ids are not secret — /api/storefront and
// /api/storefront/vendor return them publicly for every active vendor — so
// anyone could impersonate any vendor by reading their id off the public
// storefront and setting merchant_session to it directly, no password
// needed. That allowed reading another vendor's orders/customers and
// rewriting their payout bank details to redirect future payouts.
//
// FIX: the cookie now holds a signed token, "vendorId.timestamp.hmac".
// A vendor id alone is no longer enough — you also need MERCHANT_SECRET,
// which only the server has.
//
// ACTION REQUIRED in Vercel: add env var MERCHANT_SECRET (different string
// than ADMIN_SECRET). Generate with: openssl rand -hex 32
// ─────────────────────────────────────────────────────────────────────────────

const SESSION_MAX_MS = 7 * 24 * 60 * 60 * 1000;

export function generateMerchantToken(vendorId) {
  const secret = process.env.MERCHANT_SECRET;
  if (!secret) throw new Error('MERCHANT_SECRET is not configured');

  const ts      = Date.now().toString();
  const payload = vendorId + '.' + ts;
  const sig     = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  return payload + '.' + sig;
}

export async function getVendorId() {
  const secret = process.env.MERCHANT_SECRET;
  if (!secret) {
    console.error('[Instadal] MERCHANT_SECRET is not set — denying all merchant sessions.');
    return null;
  }

  const cookieStore = await cookies();
  const token = cookieStore.get('merchant_session')?.value;
  if (!token) return null;

  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [vendorId, ts, sig] = parts;
  const tsNum = parseInt(ts, 10);
  if (!vendorId || isNaN(tsNum) || Date.now() - tsNum > SESSION_MAX_MS) return null;

  const expected = crypto.createHmac('sha256', secret).update(vendorId + '.' + ts).digest('hex');

  try {
    const valid = crypto.timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expected, 'hex'));
    return valid ? vendorId : null;
  } catch {
    return null;
  }
}
