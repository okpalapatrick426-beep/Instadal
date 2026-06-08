import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { supabase } from '@/lib/supabase';

export async function POST(req) {
  const signature = req.headers.get('x-paystack-signature');
  const body = await req.text();

  const hmac = crypto.createHmac('sha512', process.env.PAYSTACK_SECRET_KEY);
  const hash = hmac.update(body).digest('hex');

  if (hash !== signature) {
    return NextResponse.json({ message: 'Invalid signature' }, { status: 400 });
  }

  const event = JSON.parse(body);

  if (event.event === 'charge.success') {
    const { reference, metadata } = event.data;

    // Prevent duplicate saves
    const { data: existing } = await supabase
      .from('orders')
      .select('id')
      .eq('paystack_reference', reference)
      .single();

    if (!existing && metadata) {
      await supabase.from('orders').insert({
        customer_name: metadata.customer_name || '',
        customer_email: metadata.customer_email || '',
        customer_phone: metadata.customer_phone || '',
        delivery_address: metadata.delivery_address || '',
        city: metadata.city || 'Port Harcourt',
        total_amount: (event.data.amount || 0) / 100,
        paystack_reference: reference,
        status: 'pending',
        items: metadata.cart_items || [],
      });
    }
  }

  return NextResponse.json({ received: true }, { status: 200 });
}