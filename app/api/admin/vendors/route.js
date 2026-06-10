import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { supabase } from '@/lib/supabase';
import bcrypt from 'bcryptjs';

// Fix 4: auth guard on every method — was missing entirely
async function checkAdmin() {
  const cookieStore = await cookies();
  return cookieStore.get('admin_session')?.value === 'authenticated';
}

// GET — list all vendors
export async function GET() {
  if (!await checkAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: vendors, error } = await supabase
    .from('vendors')
    .select('id, name, email, phone, category, city, zone, prep_time_minutes, payout_percentage, is_active, bank_name, account_number, account_name, delivery_mode, latitude, longitude, created_at')
    .order('created_at', { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ vendors });
}

// POST — create vendor
export async function POST(req) {
  if (!await checkAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json();
  const { name, email, phone, password, category, city, zone, prep_time_minutes, payout_percentage, bank_name, account_number, account_name, delivery_mode, latitude, longitude } = body;

  if (!name || !email || !password) {
    return NextResponse.json({ error: 'Name, email and password are required' }, { status: 400 });
  }

  const password_hash = await bcrypt.hash(password, 10);

  const { error } = await supabase.from('vendors').insert({
    name, email, phone, password_hash, category, city,
    zone: zone || city, prep_time_minutes, payout_percentage,
    bank_name, account_number, account_name,
    delivery_mode: delivery_mode || 'instadal_delivers',
    latitude: latitude || null,
    longitude: longitude || null,
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}

// PUT — update vendor
export async function PUT(req) {
  if (!await checkAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json();
  const { id, name, email, phone, password, category, city, zone, prep_time_minutes, payout_percentage, bank_name, account_number, account_name, delivery_mode, latitude, longitude } = body;

  const updates = {
    name, email, phone, category, city,
    zone: zone || city, prep_time_minutes, payout_percentage,
    bank_name, account_number, account_name,
    delivery_mode: delivery_mode || 'instadal_delivers',
    latitude: latitude || null,
    longitude: longitude || null,
  };

  if (password && password.trim() !== '') {
    updates.password_hash = await bcrypt.hash(password, 10);
  }

  const { error } = await supabase.from('vendors').update(updates).eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}

// PATCH — toggle active status
export async function PATCH(req) {
  if (!await checkAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id, is_active } = await req.json();
  const { error } = await supabase.from('vendors').update({ is_active }).eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}
