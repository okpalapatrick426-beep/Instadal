export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { isRateLimited, getClientIp } from '@/lib/rateLimit';

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/track — public, fire-and-forget event ingestion.
//
// This is intentionally lightweight: it never throws back at the client in
// a way that would break the UI (callers should not await this in a
// blocking way, and lib/trackEvent.js never lets a tracking failure surface
// to the user). Rate-limited per IP to stop it being used as a junk-data
// firehose; one real user firing search/click events while browsing will
// never come close to the limit.
// ─────────────────────────────────────────────────────────────────────────────

const ALLOWED_EVENT_TYPES = new Set([
  'session_start', 'page_view', 'search', 'click',
  'add_to_cart', 'begin_checkout', 'purchase',
  'dal_message', 'pwa_install_prompted', 'pwa_install_accepted',
]);

function clip(str, max) {
  if (typeof str !== 'string') return null;
  return str.slice(0, max);
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  if (isRateLimited('track:' + ip, { windowMs: 60_000, max: 120 })) {
    // Silently drop — analytics is best-effort, never worth a noisy error.
    return NextResponse.json({ ok: false }, { status: 429 });
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const eventType = body.eventType;
  if (!ALLOWED_EVENT_TYPES.has(eventType)) {
    return NextResponse.json({ ok: false, error: 'Unknown event type' }, { status: 400 });
  }
  if (!body.sessionId || typeof body.sessionId !== 'string') {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  try {
    await supabase.from('analytics_events').insert({
      event_type:   eventType,
      session_id:   clip(body.sessionId, 100),
      path:         clip(body.path, 300),
      referrer:     clip(body.referrer, 500),
      utm_source:   clip(body.utmSource, 100),
      utm_medium:   clip(body.utmMedium, 100),
      utm_campaign: clip(body.utmCampaign, 100),
      city:         clip(body.city, 100),
      search_query: clip(body.searchQuery, 200),
      target_type:  clip(body.targetType, 50),
      target_id:    clip(body.targetId, 100),
      target_name:  clip(body.targetName, 200),
      value_ngn:    typeof body.valueNgn === 'number' ? body.valueNgn : null,
      device_type:  clip(body.deviceType, 20),
      meta:         (body.meta && typeof body.meta === 'object') ? body.meta : null,
    });
  } catch (err) {
    // Never let analytics failures matter to the caller.
    console.warn('[Analytics] insert failed (non-fatal):', err);
  }

  return NextResponse.json({ ok: true });
}
