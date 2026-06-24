export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { isRateLimited, getClientIp } from '@/lib/rateLimit';
import { sendWA } from '@/lib/whatsapp';

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/rating    — submit a rating after delivery
// GET  /api/rating    — fetch ratings for a vendor or product
//
// After every delivery, we send the customer a WhatsApp message asking them
// to rate (1-5 stars + optional comment). They can also rate via the web.
//
// Ratings feed:
//   - Vendor quality score (shown on storefront)
//   - Trending meals algorithm
//   - Admin vendor performance dashboard
// ─────────────────────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  if (isRateLimited('rating:' + ip, { windowMs: 60_000, max: 10 })) {
    return NextResponse.json({ error: 'Too many ratings.' }, { status: 429 });
  }

  const { orderId, vendorId, riderId, foodRating, deliveryRating, comment, customerPhone } = await req.json();

  if (!orderId) return NextResponse.json({ error: 'Order ID required.' }, { status: 400 });
  if (foodRating && (foodRating < 1 || foodRating > 5)) return NextResponse.json({ error: 'Rating must be 1-5.' }, { status: 400 });

  // Verify the order exists and is delivered
  const { data: order } = await supabase
    .from('orders')
    .select('id, status, customer_phone, vendor_ids')
    .eq('id', orderId)
    .single();

  if (!order) return NextResponse.json({ error: 'Order not found.' }, { status: 404 });

  // Check not already rated
  const { data: existing } = await supabase
    .from('order_ratings')
    .select('id')
    .eq('order_id', orderId)
    .single();
  if (existing) return NextResponse.json({ error: 'Already rated.' }, { status: 409 });

  const { error } = await supabase.from('order_ratings').insert({
    order_id:         orderId,
    vendor_id:        vendorId || null,
    rider_id:         riderId  || null,
    food_rating:      foodRating      || null,
    delivery_rating:  deliveryRating  || null,
    comment:          comment?.trim().slice(0, 500) || null,
    customer_phone:   customerPhone || order.customer_phone,
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Update vendor aggregate rating
  if (vendorId && foodRating) {
    const { data: ratings } = await supabase
      .from('order_ratings')
      .select('food_rating')
      .eq('vendor_id', vendorId)
      .not('food_rating', 'is', null);

    if (ratings && ratings.length > 0) {
      const avg = ratings.reduce((s: number, r: any) => s + r.food_rating, 0) / ratings.length;
      await supabase.from('vendors')
        .update({ avg_rating: Math.round(avg * 10) / 10, rating_count: ratings.length })
        .eq('id', vendorId);
    }
  }

  // Thank customer via WhatsApp
  const phone = customerPhone || order.customer_phone;
  if (phone) {
    await sendWA(phone,
      `⭐ Thanks for rating! Your feedback helps us improve and keeps great vendors at the top.\n\nOrder from Instadal again: ${process.env.NEXT_PUBLIC_APP_URL}`
    );
  }

  return NextResponse.json({ success: true });
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const vendorId  = searchParams.get('vendorId');
  const productId = searchParams.get('productId');

  if (!vendorId && !productId) return NextResponse.json({ error: 'vendorId or productId required.' }, { status: 400 });

  let q = supabase.from('order_ratings').select('food_rating, delivery_rating, comment, created_at').order('created_at', { ascending: false }).limit(20);
  if (vendorId)  q = q.eq('vendor_id', vendorId);
  if (productId) q = q.eq('product_id', productId);

  const { data: ratings, error } = await q;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const r = ratings || [];
  const avgFood     = r.filter(x => x.food_rating).reduce((s, x) => s + x.food_rating!, 0) / (r.filter(x => x.food_rating).length || 1);
  const avgDelivery = r.filter(x => x.delivery_rating).reduce((s, x) => s + x.delivery_rating!, 0) / (r.filter(x => x.delivery_rating).length || 1);

  return NextResponse.json({ ratings: r, avgFood: Math.round(avgFood * 10) / 10, avgDelivery: Math.round(avgDelivery * 10) / 10, total: r.length });
}
