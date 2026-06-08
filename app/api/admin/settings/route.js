import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { supabase } from '@/lib/supabase';

async function checkAdmin() {
  const cookieStore = await cookies();
  return cookieStore.get('admin_session')?.value === 'authenticated';
}

const DEFAULTS = {
  cities: JSON.stringify(['Port Harcourt', 'Choba', 'GRA Phase 2', 'Awka', 'Onitsha', 'Nnewi', 'Lagos', 'Ikeja', 'Lekki', 'Yaba', 'Abuja']),
  categories: JSON.stringify(['Restaurants', 'Fast Food', 'Supermarkets', 'Malls & Retail', 'Pharmacy', 'Bakery', 'Beverages', 'General']),
  // Legacy flat fee (kept for backward compat)
  delivery_fee: '700',
  // Fix 6: distance-based pricing fields
  delivery_fee_base: '700',       // base fee in naira
  delivery_fee_base_km: '3',     // how many km base fee covers
  delivery_fee_per_km: '100',    // naira per km after base km
  platform_name: 'Instadal',
  maintenance_mode: 'false',
  whatsapp_support: '',
  // Fix 13: nationwide delivery toggle
  nationwide_delivery: 'false',
};

export async function GET() {
  if (!await checkAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data, error } = await supabase.from('app_settings').select('key, value');

  if (error) return NextResponse.json({ settings: DEFAULTS });

  const settings = { ...DEFAULTS };
  (data || []).forEach(row => { settings[row.key] = row.value; });

  return NextResponse.json({ settings });
}

export async function POST(req) {
  if (!await checkAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json();
  const { key, value } = body;
  if (!key) return NextResponse.json({ error: 'Key required' }, { status: 400 });

  const { error } = await supabase
    .from('app_settings')
    .upsert({ key, value }, { onConflict: 'key' });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}
