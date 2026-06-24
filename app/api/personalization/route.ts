export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { getVendorsWithProducts } from '@/lib/storefrontData';

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/personalization?phone=234XXXXXXXXXX&city=Awka
//
// Returns personalized recommendations for a returning customer:
//   - usualOrder:    their most frequently reordered item
//   - recentOrders:  last 3 orders
//   - suggestions:   AI-free recommendation based on order history
//   - savedAddress:  most used delivery address
// ─────────────────────────────────────────────────────────────────────────────

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const phone = searchParams.get('phone');
  const city  = searchParams.get('city') || 'Port Harcourt';

  if (!phone) return NextResponse.json({ error: 'Phone required.' }, { status: 400 });

  const { data: orders } = await supabase
    .from('orders')
    .select('id, items, delivery_address, created_at, status, total_amount, vendor_ids')
    .eq('customer_phone', phone)
    .order('created_at', { ascending: false })
    .limit(20);

  if (!orders || orders.length === 0) {
    return NextResponse.json({ firstTime: true, suggestions: [] });
  }

  // Most frequent item
  const itemFreq: Record<string, { name: string; count: number; price: number; vendorId: string }> = {};
  orders.forEach(o => {
    (o.items || []).forEach((i: any) => {
      const key = i.id || i.name;
      if (!itemFreq[key]) itemFreq[key] = { name: i.name, count: 0, price: i.price || 0, vendorId: i.vendorId || '' };
      itemFreq[key].count++;
    });
  });
  const usualItems = Object.values(itemFreq).sort((a, b) => b.count - a.count).slice(0, 3);

  // Most used delivery address
  const addrFreq: Record<string, number> = {};
  orders.forEach(o => { if (o.delivery_address) addrFreq[o.delivery_address] = (addrFreq[o.delivery_address] || 0) + 1; });
  const savedAddress = Object.entries(addrFreq).sort(([,a],[,b]) => b-a)[0]?.[0] || null;

  // Check if usual items are still available
  const { vendors } = await getVendorsWithProducts(city);
  const liveProductIds = new Set<string>();
  vendors.forEach(v => (v.products || []).forEach((p: any) => liveProductIds.add(p.id)));

  const usualOrder = usualItems.find(i => liveProductIds.has(i.name)); // fallback name match
  const usualMsg = usualOrder ? `Want your usual *${usualOrder.name}* again?` : null;

  // Suggest vendors from past orders that are currently open
  const pastVendorIds = [...new Set(orders.flatMap(o => o.vendor_ids || []))];
  const openPastVendors = vendors
    .filter(v => pastVendorIds.includes(v.id) && v.status === 'open')
    .slice(0, 3);

  return NextResponse.json({
    firstTime:   false,
    totalOrders: orders.length,
    usualOrder,
    usualMsg,
    savedAddress,
    recentOrders: orders.slice(0, 3).map(o => ({
      id:     o.id,
      status: o.status,
      total:  o.total_amount,
      date:   o.created_at,
    })),
    openPastVendors: openPastVendors.map(v => ({
      id: v.id, name: v.name, category: v.category, prep_time_minutes: v.prep_time_minutes,
    })),
  });
}
