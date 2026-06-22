import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { supabase } from '@/lib/supabase';
import { checkAdmin } from '@/lib/checkAdmin';

// GET — list all riders
export async function GET() {
  const admin = await checkAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: riders, error } = await supabase
    .from('riders')
    .select('id, name, phone, zone, is_active, created_at')
    .order('created_at', { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ riders });
}

// POST — create rider OR assign rider to order
export async function POST(req: NextRequest) {
  const admin = await checkAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json();

  // Assign rider to order
  if (body.action === 'assign') {
    const { orderId, riderId } = body;
    if (!orderId || !riderId) return NextResponse.json({ error: 'orderId and riderId required' }, { status: 400 });

    const { error } = await supabase
      .from('orders')
      .update({ rider_id: riderId })
      .eq('id', orderId);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  }

  // Create new rider
  const { name, phone, pin, zone } = body;
  if (!name || !phone || !pin) {
    return NextResponse.json({ error: 'name, phone, pin required' }, { status: 400 });
  }
  if (String(pin).length !== 4 || isNaN(Number(pin))) {
    return NextResponse.json({ error: 'PIN must be exactly 4 digits' }, { status: 400 });
  }

  const pin_hash = await bcrypt.hash(String(pin), 10);
  const clean    = phone.replace(/\D/g, '');

  const { error } = await supabase.from('riders').insert({
    name,
    phone: clean,
    pin:   pin_hash,
    zone:  zone || null,
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}

// PATCH — toggle active / reset PIN
export async function PATCH(req: NextRequest) {
  const admin = await checkAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id, is_active, pin } = await req.json();
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });

  const updates = {};
  if (typeof is_active === 'boolean') updates.is_active = is_active;
  if (pin && String(pin).length === 4)  updates.pin = await bcrypt.hash(String(pin), 10);

  const { error } = await supabase.from('riders').update(updates).eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}
