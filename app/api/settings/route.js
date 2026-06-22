export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

// ─────────────────────────────────────────────────────────────────────────────
// PUBLIC SETTINGS ENDPOINT
// This is intentionally separate from /api/admin/settings (which is auth-gated).
// It exposes only the subset of settings that the customer-facing UI needs:
//   - delivery fee structure (for checkout)
//   - cities list (for city picker on homepage)
//   - categories list (for category filter on homepage)
//
// WHY THIS EXISTS:
// The checkout page was calling /api/admin/settings to load delivery fee config.
// That endpoint requires an admin session cookie, which customers never have,
// so the fee always silently fell back to the hardcoded default of ₦700.
// This endpoint is safe to call without auth because it exposes no write
// capability and no sensitive data.
// ─────────────────────────────────────────────────────────────────────────────

const PUBLIC_KEYS = [
  'delivery_fee',
  'delivery_fee_base',
  'delivery_fee_base_km',
  'delivery_fee_per_km',
  'cities',
  'categories',
  'platform_name',
];

const DEFAULTS = {
  delivery_fee:        '700',
  delivery_fee_base:   '700',
  delivery_fee_base_km: '3',
  delivery_fee_per_km: '100',
  cities:     JSON.stringify(['Port Harcourt', 'Awka', 'Onitsha', 'Nnewi', 'Lagos', 'Abuja']),
  categories: JSON.stringify(['Restaurants', 'Fast Food', 'Supermarkets', 'Malls & Retail', 'Pharmacy']),
  platform_name: 'Instadal',
};

export async function GET() {
  const { data, error } = await supabase
    .from('app_settings')
    .select('key, value')
    .in('key', PUBLIC_KEYS);

  const settings = { ...DEFAULTS };
  if (!error && data) {
    data.forEach(row => { settings[row.key] = row.value; });
  }

  return NextResponse.json({ settings });
}
