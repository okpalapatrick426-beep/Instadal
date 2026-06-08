import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import bcrypt from 'bcryptjs';

export async function GET() {
  const { data: vendors, error } = await supabase
    .from('vendors')
    .select('id, name, email, phone, category, city, zone, prep_time_minutes, payout_percentage, is_active, bank_name, account_number, account_name, delivery_mode, created_at')
    .order('created_at', { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ vendors });
}

export async function POST(req) {
  const body = await req.json();
  const { name, email, phone, password, category, city, zone, prep_time_minutes, payout_percentage, bank_name, account_number, account_name, delivery_mode } = body;

  if (!name || !email || !password) {
    return NextResponse.json({ error: 'Name, email and password are required' }, { status: 400 });
  }

  const password_hash = await bcrypt.hash(password, 10);

  const { error } = await supabase.from('vendors').insert({
    name, email, phone, password_hash, category, city,
    zone: zone || city, prep_time_minutes, payout_percentage,
    bank_name, account_number, account_name,
    delivery_mode: delivery_mode || 'instadal_delivers',
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}

export async function PUT(req) {
  const body = await req.json();
  const { id, name, email, phone, password, category, city, zone, prep_time_minutes, payout_percentage, bank_name, account_number, account_name, delivery_mode } = body;

  const updates = { name, email, phone, category, city, zone: zone || city, prep_time_minutes, payout_percentage, bank_name, account_number, account_name, delivery_mode: delivery_mode || 'instadal_delivers' };

  if (password && password.trim() !== '') {
    updates.password_hash = await bcrypt.hash(password, 10);
  }

  const { error } = await supabase.from('vendors').update(updates).eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}

export async function PATCH(req) {
  const { id, is_active } = await req.json();
  const { error } = await supabase.from('vendors').update({ is_active }).eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}