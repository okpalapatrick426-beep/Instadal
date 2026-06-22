export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { supabase } from '@/lib/supabase';
import { checkAdmin } from '@/lib/checkAdmin';

// Super admin only — manage zone admins

export async function GET() {
  const admin = await checkAdmin({ requireRole: 'super' });
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: admins, error } = await supabase
    .from('admins')
    .select('id, name, email, role, zone, permissions, is_active, last_login_at, created_at')
    .order('created_at', { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ admins });
}

export async function POST(req: NextRequest) {
  const admin = await checkAdmin({ requireRole: 'super' });
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { name, email, password, role, zone } = await req.json();

  if (!name || !email || !password) {
    return NextResponse.json({ error: 'name, email, password required' }, { status: 400 });
  }
  if (role === 'zone' && !zone) {
    return NextResponse.json({ error: 'zone required for zone admin' }, { status: 400 });
  }

  const password_hash = await bcrypt.hash(password, 12);

  const { error } = await supabase.from('admins').insert({
    name,
    email: email.toLowerCase().trim(),
    password_hash,
    role:  role || 'zone',
    zone:  role === 'super' ? null : zone,
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}

export async function PATCH(req: NextRequest) {
  const admin = await checkAdmin({ requireRole: 'super' });
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id, is_active, password, zone } = await req.json();
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });

  const updates = {};
  if (typeof is_active === 'boolean') updates.is_active = is_active;
  if (zone !== undefined)             updates.zone      = zone;
  if (password && password.trim())    updates.password_hash = await bcrypt.hash(password, 12);

  updates.updated_at = new Date().toISOString();

  const { error } = await supabase.from('admins').update(updates).eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // If deactivating, kill all sessions
  if (is_active === false) {
    await supabase.from('admin_sessions').delete().eq('admin_id', id);
  }

  return NextResponse.json({ success: true });
}

export async function DELETE(req: NextRequest) {
  const admin = await checkAdmin({ requireRole: 'super' });
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await req.json();
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });

  await supabase.from('admin_sessions').delete().eq('admin_id', id);
  const { error } = await supabase.from('admins').delete().eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ success: true });
}
