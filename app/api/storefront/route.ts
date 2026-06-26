export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { getVendorsWithProducts } from '@/lib/storefrontData';

const FALLBACK_CITIES = [
  'Port Harcourt', 'Choba', 'Awka', 'Onitsha', 'Nnewi',
  'Enugu', 'Owerri', 'Asaba', 'Warri', 'Benin City',
  'Lagos', 'Ikeja', 'Lekki', 'Yaba', 'Abuja', 'Kano', 'Ibadan',
];

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const city = searchParams.get('city') || '';

  const [
    { vendors: vendorsWithProducts, nationwide, openCount, closingSoonCount, closedCount },
    { data: banners },
    { data: settings },
  ] = await Promise.all([
    getVendorsWithProducts(city),
    supabase.from('banners').select('id, title, subtitle, bg_class, image_url').eq('is_active', true).order('display_order'),
    supabase.from('app_settings').select('key, value').in('key', ['categories', 'cities', 'city_configs', 'active_cities']),
  ]);

  const settingsMap: Record<string, string> = {};
  (settings || []).forEach(s => { settingsMap[s.key] = s.value; });

  let categories: string[] = [];
  let cities: string[]     = [];

  try { categories = JSON.parse(settingsMap.categories || '[]'); } catch {}

  // Try city_configs first (new format with status), then cities, then fallback
  try {
    const raw = JSON.parse(settingsMap.city_configs || settingsMap.cities || '[]');
    if (raw.length > 0 && typeof raw[0] === 'object') {
      // New format: [{name, status}] — only return cities that are active OR coming_soon
      cities = raw.map((c: any) => c.name);
    } else if (raw.length > 0 && typeof raw[0] === 'string') {
      cities = raw;
    }
  } catch {}

  // Always fall back to full default list — never return empty or single-city list
  if (cities.length === 0) cities = FALLBACK_CITIES;

  return NextResponse.json({
    vendors:    vendorsWithProducts,
    banners:    banners || [],
    categories: categories.length > 0 ? categories : ['Restaurants', 'Supermarkets', 'Malls & Retail', 'Pharmacy'],
    cities,
    nationwide,
    openCount,
    closingSoonCount,
    closedCount,
  });
}
