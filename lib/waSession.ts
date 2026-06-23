// ─────────────────────────────────────────────────────────────────────────────
// lib/waSession.ts — WhatsApp conversation state manager
//
// Keeps track of where each user (by phone) is in the conversation flow.
// Uses an in-memory Map with TTL — simple, fast, no extra DB table needed.
// Sessions expire after 30 minutes of inactivity (WhatsApp standard).
// ─────────────────────────────────────────────────────────────────────────────

export type WaRole = 'customer' | 'vendor' | 'admin';

export interface WaSession {
  phone:       string;
  role?:       WaRole;
  step:        string;           // current conversation step
  data:        Record<string, any>; // arbitrary state bag
  vendorId?:   string;
  isAdmin?:    boolean;
  city?:       string;
  cart?:       Array<{ id: string; name: string; price: number; qty: number; vendorId: string }>;
  lastActive:  number;
}

const SESSION_TTL_MS = 30 * 60 * 1000; // 30 minutes

// Global singleton — survives across requests in the same serverless instance
declare global { var __waSessions: Map<string, WaSession> | undefined; }
const sessions: Map<string, WaSession> = global.__waSessions ?? (global.__waSessions = new Map());

// Prune stale sessions periodically
function prune() {
  const now = Date.now();
  sessions.forEach((s, k) => { if (now - s.lastActive > SESSION_TTL_MS) sessions.delete(k); });
}

export function getSession(phone: string): WaSession {
  prune();
  let s = sessions.get(phone);
  if (!s) {
    s = { phone, step: 'start', data: {}, lastActive: Date.now() };
    sessions.set(phone, s);
  }
  return s;
}

export function updateSession(phone: string, updates: Partial<WaSession>) {
  const s = getSession(phone);
  Object.assign(s, updates, { lastActive: Date.now() });
  sessions.set(phone, s);
}

export function resetSession(phone: string) {
  sessions.delete(phone);
}
