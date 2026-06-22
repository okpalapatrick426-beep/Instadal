import { supabase } from '@/lib/supabase';

// Mirrors the distance-based formula used for display in
// app/(customer)/checkout/page.js, computed here server-side so it can't be
// tampered with — the number shown and the number charged are the same math.

function haversineKm(lat1, lon1, lat2, lon2) {
  const R    = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function calcFeeForDistance(distanceKm, base, baseKm, perKm) {
  const b   = Number(base)   || 700;
  const bKm = Number(baseKm) || 3;
  const pKm = Number(perKm)  || 100;
  if (distanceKm <= bKm) return b;
  return b + Math.ceil(distanceKm - bKm) * pKm;
}

const AWKA_LAT = 6.2104;
const AWKA_LNG = 7.0699;

/**
 * @param customerCoords {lat, lng} | null
 * @param vendorCoordsList array of {lat, lng} for the DB-verified vendors in
 *   the cart — fee is based on the furthest one, matching the frontend's
 *   "worst-case leg" logic.
 */
export async function calcServerDeliveryFee(customerCoords, vendorCoordsList) {
  const { data: rows } = await supabase
    .from('app_settings')
    .select('key, value')
    .in('key', ['delivery_fee_base', 'delivery_fee_base_km', 'delivery_fee_per_km', 'delivery_fee']);

  const settings = {};
  (rows || []).forEach(r => { settings[r.key] = r.value; });

  const base   = settings.delivery_fee_base    || settings.delivery_fee || '700';
  const baseKm = settings.delivery_fee_base_km || '3';
  const perKm  = settings.delivery_fee_per_km  || '100';

  if (!customerCoords) {
    return Math.round(Number(base) || 700);
  }

  const coordsWithValues = (vendorCoordsList || []).filter(v => v && v.lat && v.lng);
  const distanceKm = coordsWithValues.length > 0
    ? Math.max(...coordsWithValues.map(v => haversineKm(customerCoords.lat, customerCoords.lng, v.lat, v.lng)))
    : haversineKm(customerCoords.lat, customerCoords.lng, AWKA_LAT, AWKA_LNG);

  return Math.round(calcFeeForDistance(distanceKm, base, baseKm, perKm));
}
