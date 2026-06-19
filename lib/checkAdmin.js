import { cookies } from 'next/headers';
import crypto from 'crypto';
import { supabase } from '@/lib/supabase';

// ─────────────────────────────────────────────────────────────────────────────
// checkAdmin(options?)
//
// Returns null if unauthenticated.
// Returns an admin session object if authenticated:
//   { adminId, role, zone, name, email, isSuperAdmin }
//
// Usage:
//   const admin = await checkAdmin();
//   if (!admin) return 401;
//
//   const admin = await checkAdmin({ requireRole: 'super' });
//   if (!admin) return 403;
//
//   const admin = await checkAdmin({ requireZone: true });
//   // Use admin.zone to scope your Supabase query
//
// Auth strategy:
//   - Super admin (Patrick) continues using the original HMAC cookie
//     (admin_session = "timestamp.hmac"). No DB lookup needed.
//   - Zone/sub admins use DB-backed sessions stored in admin_sessions table.
//     Cookie value = raw token; we hash it to look up the session.
// ─────────────────────────────────────────────────────────────────────────────

const SESSION_MAX_MS = 7 * 24 * 60 * 60 * 1000;

function verifySuperHmac(token) {
  const dotIdx = token.lastIndexOf('.');
  if (dotIdx === -1) return false;

  const ts    = token.slice(0, dotIdx);
  const sig   = token.slice(dotIdx + 1);
  const tsNum = parseInt(ts, 10);

  if (isNaN(tsNum) || Date.now() - tsNum > SESSION_MAX_MS) return false;

  const secret   = process.env.ADMIN_SECRET || 'fallback-change-me';
  const expected = crypto.createHmac('sha256', secret).update(ts).digest('hex');

  try {
    return crypto.timingSafeEqual(
      Buffer.from(sig,      'hex'),
      Buffer.from(expected, 'hex')
    );
  } catch {
    return false;
  }
}

export async function checkAdmin({ requireRole, requireZone } = {}) {
  const cookieStore = await cookies();
  const token       = cookieStore.get('admin_session')?.value || null;

  if (!token) return null;

  // ── Legacy plain token (remove after old sessions expire) ─────────────────
  if (token === 'authenticated') {
    const admin = { adminId: 'legacy', role: 'super', zone: null, name: 'Admin', email: '', isSuperAdmin: true };
    if (requireRole === 'super') return admin;
    if (requireRole === 'zone') return null; // legacy = super, not zone
    return admin;
  }

  // ── Super admin HMAC path ─────────────────────────────────────────────────
  if (verifySuperHmac(token)) {
    const admin = { adminId: 'super', role: 'super', zone: null, name: 'Patrick', email: '', isSuperAdmin: true };
    if (requireRole === 'zone') return null; // super can't be restricted to zone-only routes
    return admin;
  }

  // ── Sub-admin DB session path ─────────────────────────────────────────────
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

  const { data: session } = await supabase
    .from('admin_sessions')
    .select('admin_id, expires_at, admins(id, name, email, role, zone, permissions, is_active)')
    .eq('token_hash', tokenHash)
    .single();

  if (!session) return null;
  if (new Date(session.expires_at) < new Date()) return null;

  const adminRecord = session.admins;
  if (!adminRecord || !adminRecord.is_active) return null;

  const admin = {
    adminId:      adminRecord.id,
    role:         adminRecord.role,
    zone:         adminRecord.zone,
    name:         adminRecord.name,
    email:        adminRecord.email,
    permissions:  adminRecord.permissions || {},
    isSuperAdmin: adminRecord.role === 'super',
  };

  if (requireRole && admin.role !== requireRole && !(requireRole === 'zone' && admin.isSuperAdmin)) {
    return null;
  }

  return admin;
}

// Helper: build a Supabase query scoped to admin's zone
// Usage: let q = scopeToZone(supabase.from('orders').select('*'), admin);
export function scopeToZone(query, admin) {
  if (admin.isSuperAdmin || !admin.zone) return query;
  return query.eq('city', admin.zone);
}
