"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Lightweight, fire-and-forget behavioral event tracker.
//
// Usage anywhere in client components:
//   import { track } from '@/lib/trackEvent';
//   track('search', { searchQuery: 'jollof rice', city });
//   track('click', { targetType: 'vendor', targetId: v.id, targetName: v.name });
//
// Never throws, never blocks the UI, never awaited by callers — a tracking
// failure (offline, ad-blocker, etc) must never affect the product.
// ─────────────────────────────────────────────────────────────────────────────

const SESSION_KEY     = 'instadal_session_id';
const FIRST_TOUCH_KEY = 'instadal_first_touch'; // captured once per session: referrer + UTM

function getSessionId() {
  if (typeof window === 'undefined') return 'server';
  try {
    let id = localStorage.getItem(SESSION_KEY);
    if (!id) {
      id = (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
      localStorage.setItem(SESSION_KEY, id);
    }
    return id;
  } catch {
    return 'unknown';
  }
}

function getFirstTouch() {
  if (typeof window === 'undefined') return {};
  try {
    const cached = sessionStorage.getItem(FIRST_TOUCH_KEY);
    if (cached) return JSON.parse(cached);

    const params = new URLSearchParams(window.location.search);
    const touch = {
      referrer:    document.referrer || null,
      utmSource:   params.get('utm_source')   || null,
      utmMedium:   params.get('utm_medium')   || null,
      utmCampaign: params.get('utm_campaign') || null,
    };
    sessionStorage.setItem(FIRST_TOUCH_KEY, JSON.stringify(touch));
    return touch;
  } catch {
    return {};
  }
}

function getDeviceType() {
  if (typeof window === 'undefined') return null;
  const w = window.innerWidth;
  if (w < 640) return 'mobile';
  if (w < 1024) return 'tablet';
  return 'desktop';
}

export function track(eventType, extra = {}) {
  if (typeof window === 'undefined') return;

  try {
    const payload = {
      eventType,
      sessionId:  getSessionId(),
      path:       window.location.pathname,
      deviceType: getDeviceType(),
      ...getFirstTouch(),
      ...extra,
    };

    const body = JSON.stringify(payload);

    // sendBeacon survives page unloads (e.g. tracking a click right before
    // navigation) and doesn't block — preferred when available.
    if (navigator.sendBeacon) {
      const blob = new Blob([body], { type: 'application/json' });
      navigator.sendBeacon('/api/track', blob);
    } else {
      fetch('/api/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
      }).catch(() => {});
    }
  } catch {
    // Tracking must never throw into the caller.
  }
}

export function getOrCreateSessionId() {
  return getSessionId();
}
