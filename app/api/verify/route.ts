export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';

// Fix 2: This endpoint was a public proxy to Paystack using our secret key.
// Anyone could call /api/verify?reference=anything and use our API key.
// Payment verification is now done server-side in /api/orders (POST) only.
// This route is intentionally disabled.
export async function GET() {
  return NextResponse.json({ error: 'Not found' }, { status: 404 });
}
