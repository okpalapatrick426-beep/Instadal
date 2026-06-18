import { NextResponse } from 'next/server';

export async function POST(req) {
  try {
    const { email, amount, customerName, customerPhone, deliveryAddress, city, cartItems, nickname, vendorIds } = await req.json();

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';

    const response = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + process.env.PAYSTACK_SECRET_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email,
        amount,
        callback_url: appUrl + '/orders',
        metadata: {
          customer_name: customerName,
          customer_email: email,
          customer_phone: customerPhone,
          delivery_address: deliveryAddress,
          city: city || 'Port Harcourt',
          cart_items: cartItems,
          nickname: nickname || null,
          vendor_ids: vendorIds || [],
        },
      }),
    });

    const data = await response.json();
    return NextResponse.json(data);
  } catch (error) {
    return NextResponse.json({ error: 'Payment initialization failed' }, { status: 500 });
  }
}
