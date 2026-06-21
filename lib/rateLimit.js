import crypto from 'crypto';

// In-memory, per-process rate limiter. On serverless (Vercel) this resets
// on cold start and isn't shared across concurrent instances — it raises
// the bar against casual brute-forcing from a single warm connection, but
// is not a hard guarantee under distributed load. For that, back this with
// Upstash Redis / Vercel KV instead.

const buckets = new Map();
let lastPrune = Date.now();

export function isRateLimited(key, { windowMs = 60_000, max = 10 } = {}) {
  const now = Date.now();
  if (now - lastPrune > windowMs * 5) {
    lastPrune = now;
    for (const [k, entry] of buckets) {
      if (now - entry.windowStart > windowMs * 2) buckets.delete(k);
    }
  }
  const entry = buckets.get(key);
  if (!entry || now - entry.windowStart > windowMs) {
    buckets.set(key, { count: 1, windowStart: now });
    return false;
  }
  entry.count += 1;
  return entry.count > max;
}

export function getClientIp(req) {
  const xff = req.headers.get('x-forwarded-for');
  if (xff) return xff.split(',')[0].trim();
  return req.headers.get('x-real-ip') || 'unknown';
}

export function safeCompare(a, b) {
  const aBuf = crypto.createHash('sha256').update(String(a ?? '')).digest();
  const bBuf = crypto.createHash('sha256').update(String(b ?? '')).digest();
  return crypto.timingSafeEqual(aBuf, bBuf);
}
