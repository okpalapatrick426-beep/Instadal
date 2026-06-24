// lib/waSession.ts — WhatsApp conversation session manager
// In-memory Map with 30-min TTL. No DB needed — fast and simple.

export type WaRole = 'customer' | 'vendor' | 'admin';

export interface WaSession {
  phone:      string;
  role?:      WaRole;
  step:       string;
  data:       Record<string, any>;
  vendorId?:  string;
  isAdmin?:   boolean;
  city?:      string;
  cart?:      Array<{ id: string; name: string; price: number; qty: number; vendorId: string }>;
  lastActive: number;
}

const SESSION_TTL_MS = 30 * 60 * 1000;

// Module-level singleton — persists across requests in the same serverless instance
const sessions = new Map<string, WaSession>();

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
