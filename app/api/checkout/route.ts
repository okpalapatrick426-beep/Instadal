export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { getVerifiedProduct } from '@/lib/storefrontData';
import { calcServerDeliveryFee } from '@/lib/deliveryFee';

// ─────────────────────────────────────────────────────────────────────────────
// SECURITY HISTORY — read before touching this file:
//
// This route used to take `amount` and `cartItems` straight from the
// request body and hand them to Paystack untouched. Since the cart lives in
// the browser (and every price in it is also client-supplied — see
// store_id_page.js's addToCart), the entire checkout price was attacker-
// controlled end to end: edit the cart to claim a ₦1 price on an expensive
// item, pay ₦1, and the order still gets created with the real items and
// pushed to a vendor for fulfillment.
//
// FIX: every item is re-looked-up by id against the `products` table (via
// getVerifiedProduct, shared with /api/dal and /api/storefront) and priced
// using the DB's customer_price, never whatever the client claims. The
// delivery fee is recomputed the same way the UI shows it, but server-side
// from DB vendor coordinates. Only the resulting server-computed `amount`
// — and the verified `cart_items` — are written into Paystack metadata,
// which is what /api/orders and /api/webhook build the actual order from.
//
// This also now enforces vendor status server-side: an item from a vendor
// that's closed or closing-soon can only go through as a SCHEDULED order
// (matching what Dal is told to do), never as an immediate one — even if
// the client claims otherwise.
// ─────────────────────────────────────────────────────────────────────────────

const MAX_SCHEDULE_DAYS = 14;

export async function POST(req: NextRequest) {
  try {
    const {
      email, customerName, customerPhone, deliveryAddress, city,
      cartItems, customerLat, customerLng, scheduledFor, nickname,
    } = await req.json();

    if (!email || !customerName || !customerPhone || !deliveryAddress) {
      return NextResponse.json({ error: 'Missing required customer details' }, { status: 400 });
    }
    if (!Array.isArray(cartItems) || cartItems.length === 0) {
      return NextResponse.json({ error: 'Cart is empty' }, { status: 400 });
    }
    if (cartItems.length > 100) {
      return NextResponse.json({ error: 'Too many distinct items in cart' }, { status: 400 });
    }

    // Validate scheduledFor, if provided — must be a real timestamp,
    // strictly in the future, and within a sane horizon.
    let scheduledForDate = null;
    if (scheduledFor) {
      const d = new Date(scheduledFor);
      const maxMs = Date.now() + MAX_SCHEDULE_DAYS * 24 * 60 * 60 * 1000;
      if (isNaN(d.getTime()) || d.getTime() <= Date.now() || d.getTime() > maxMs) {
        return NextResponse.json({ error: 'Invalid scheduled delivery time' }, { status: 400 });
      }
      scheduledForDate = d;
    }

    // ── Re-verify every cart line against the database. Client-supplied
    //    name/price/vendorId/status are discarded; only `id` and `quantity`
    //    are used, and id has to resolve to a real, approved, available
    //    product belonging to an active vendor. ──────────────────────────────
    const verifiedItems = [];
    let anyVendorUnavailableNow = false;

    for (const line of cartItems) {
      const qty = Math.max(1, Math.min(50, parseInt(line && line.quantity, 10) || 1));
      const product = await getVerifiedProduct(line && line.id);
      if (!product) {
        return NextResponse.json(
          { error: 'One or more items in your cart are no longer available. Please refresh and try again.' },
          { status: 409 }
        );
      }
      if (!product.canOrderNow) anyVendorUnavailableNow = true;

      verifiedItems.push({
        id: product.id,
        name: product.name,
        price: product.price,
        quantity: qty,
        vendorId: product.vendorId,
        vendorLat: product.vendorLat,
        vendorLng: product.vendorLng,
        vendorStatus: product.vendorStatus,
      });
    }

    // A vendor that's closed or closing-soon can only be ordered from as a
    // SCHEDULED order — never immediately, regardless of what the client
    // claims. This is the actual guarantee; Dal's prompt just mirrors it.
    if (anyVendorUnavailableNow && !scheduledForDate) {
      return NextResponse.json(
        { error: 'One or more vendors in your cart are closed right now. Please schedule this order for when they reopen.' },
        { status: 409 }
      );
    }

    const subtotal = verifiedItems.reduce((sum, i) => sum + i.price * i.quantity, 0);

    const customerCoords =
      (typeof customerLat === 'number' && typeof customerLng === 'number')
        ? { lat: customerLat, lng: customerLng }
        : null;

    const vendorCoords = verifiedItems.map(i => ({ lat: i.vendorLat, lng: i.vendorLng }));
    const deliveryFee  = await calcServerDeliveryFee(customerCoords, vendorCoords);

    const total = subtotal + deliveryFee;
    const vendorIds = [...new Set(verifiedItems.map(i => i.vendorId))];

    // FIX: Use the actual city sent by the customer — never hardcode a default.
    // Previously this was `city || 'Port Harcourt'` which caused all orders
    // without an explicit city to be recorded as Port Harcourt in the DB,
    // breaking city-scoped analytics and zone admin views.
    const orderCity = (typeof city === 'string' && city.trim()) ? city.trim() : '';

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';

    const response = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + process.env.PAYSTACK_SECRET_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email,
        amount: Math.round(total * 100), // kobo — server-computed, not client-supplied
        callback_url: appUrl + '/orders',
        metadata: {
          customer_name: customerName,
          customer_email: email,
          customer_phone: customerPhone,
          delivery_address: deliveryAddress,
          city: orderCity,
          cart_items: verifiedItems,
          subtotal,
          delivery_fee: deliveryFee,
          vendor_ids: vendorIds,
          scheduled_for: scheduledForDate ? scheduledForDate.toISOString() : null,
          nickname: (typeof nickname === 'string' && nickname.trim()) ? nickname.trim().toLowerCase() : null,
        },
      }),
    });

    const data = await response.json();
    if (!data.status) {
      return NextResponse.json(data, { status: 502 });
    }

    return NextResponse.json({ ...data, server_subtotal: subtotal, server_delivery_fee: deliveryFee, server_total: total });
  } catch (error) {
    console.error('[Instadal] Checkout error:', error);
    return NextResponse.json({ error: 'Payment initialization failed' }, { status: 500 });
  }
}
