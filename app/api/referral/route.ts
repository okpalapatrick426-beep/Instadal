export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { sendWA } from '@/lib/whatsapp';

// ─────────────────────────────────────────────────────────────────────────────
// GET  /api/referral?phone=234XXXXXXXXXX   — get/create referral code
// POST /api/referral                       — apply referral code at checkout
//
// Referral rewards:
//   - Referrer gets ₦200 discount on next order when referee places first order
//   - Referee gets ₦200 discount on their first order
//   - Both notified via WhatsApp
// ─────────────────────────────────────────────────────────────────────────────

function genCode(phone: string): string {
  // Deterministic short code from phone: last 4 digits + 3 random chars
  const suffix = phone.replace(/\D/g, '').slice(-4);
  const rand   = Math.random().toString(36).slice(2, 5).toUpperCase();
  return `INS${suffix}${rand}`;
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const phone = searchParams.get('phone');
  if (!phone) return NextResponse.json({ error: 'Phone required.' }, { status: 400 });

  // Find or create referral record
  let { data: ref } = await supabase
    .from('referrals')
    .select('code, uses, earnings')
    .eq('phone', phone)
    .single();

  if (!ref) {
    const code = genCode(phone);
    const { data: newRef } = await supabase
      .from('referrals')
      .insert({ phone, code, uses: 0, earnings: 0 })
      .select()
      .single();
    ref = newRef;
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://instadal.vercel.app';
  return NextResponse.json({
    code:     ref?.code,
    uses:     ref?.uses   || 0,
    earnings: ref?.earnings || 0,
    shareLink: `${appUrl}/?ref=${ref?.code}`,
    shareMsg:  `Order food fast with Instadal! Use my code *${ref?.code}* at checkout for ₦200 off your first order. 🛵 ${appUrl}/?ref=${ref?.code}`,
  });
}

export async function POST(req: NextRequest) {
  const { referralCode, refereePhone, orderId } = await req.json();
  if (!referralCode || !refereePhone) return NextResponse.json({ error: 'Code and phone required.' }, { status: 400 });

  const code = referralCode.toUpperCase().trim();

  // Find referrer
  const { data: referrer } = await supabase
    .from('referrals')
    .select('phone, code, uses, earnings')
    .eq('code', code)
    .single();

  if (!referrer) return NextResponse.json({ error: 'Invalid referral code.' }, { status: 404 });
  if (referrer.phone === refereePhone) return NextResponse.json({ error: 'Cannot use your own referral code.' }, { status: 400 });

  // Check referee hasn't used a referral before
  const { data: prevUse } = await supabase
    .from('referral_uses')
    .select('id')
    .eq('referee_phone', refereePhone)
    .single();
  if (prevUse) return NextResponse.json({ error: 'Referral already used.' }, { status: 409 });

  // Record use
  await supabase.from('referral_uses').insert({
    referrer_phone: referrer.phone,
    referee_phone:  refereePhone,
    order_id:       orderId || null,
    discount_ngn:   200,
  });

  // Update referrer stats
  await supabase.from('referrals')
    .update({ uses: (referrer.uses || 0) + 1, earnings: (referrer.earnings || 0) + 200 })
    .eq('code', code);

  // Notify both via WhatsApp
  await sendWA(referrer.phone,
    `🎉 Your referral code *${code}* was just used!\n\nYou've earned *₦200 off* your next Instadal order.\nTotal referral earnings: ₦${(referrer.earnings || 0) + 200}\n\nKeep sharing your code!`
  );

  return NextResponse.json({ success: true, discount: 200 });
}
