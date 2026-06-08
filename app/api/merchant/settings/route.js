import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { supabase } from '@/lib/supabase';
import bcrypt from 'bcryptjs';

async function getVendorId() {
  const cookieStore = await cookies();
  return cookieStore.get('merchant_session')?.value || null;
}

// GET — return full vendor profile for settings form
export async function GET() {
  const vendorId = await getVendorId();
  if (!vendorId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: vendor, error } = await supabase
    .from('vendors')
    .select('id, name, email, phone, category, city, zone, prep_time_minutes, bank_name, account_number, account_name, description')
    .eq('id', vendorId)
    .single();

  if (error || !vendor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  return NextResponse.json({ vendor });
}

// PUT — update store profile and/or bank details
export async function PUT(req) {
  const vendorId = await getVendorId();
  if (!vendorId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json();
  const { name, phone, category, city, prep_time_minutes, bank_name, account_number, account_name, description, logo_url } = body;

  const updates = {
    name,
    phone,
    category,
    city,
    prep_time_minutes: parseInt(prep_time_minutes) || 30,
    bank_name,
    account_number,
    account_name,
    description: description || null,
  };
  if (logo_url !== undefined) updates.logo_url = logo_url;

  const { error } = await supabase
    .from('vendors')
    .update(updates)
    .eq('id', vendorId);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ success: true });
}

// POST — change password (requires current password verification)
export async function POST(req) {
  const vendorId = await getVendorId();
  if (!vendorId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { currentPassword, newPassword } = await req.json();

  if (!currentPassword || !newPassword) {
    return NextResponse.json({ error: 'Both current and new password are required' }, { status: 400 });
  }

  if (newPassword.length < 6) {
    return NextResponse.json({ error: 'New password must be at least 6 characters' }, { status: 400 });
  }

  const { data: vendor } = await supabase
    .from('vendors')
    .select('password_hash')
    .eq('id', vendorId)
    .single();

  if (!vendor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const valid = await bcrypt.compare(currentPassword, vendor.password_hash);
  if (!valid) {
    return NextResponse.json({ error: 'Current password is incorrect' }, { status: 400 });
  }

  const newHash = await bcrypt.hash(newPassword, 10);

  const { error } = await supabase
    .from('vendors')
    .update({ password_hash: newHash })
    .eq('id', vendorId);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ success: true });
}