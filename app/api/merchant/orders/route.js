import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { supabase } from '@/lib/supabase';

async function getVendorId() {
  const cookieStore = await cookies();
  return cookieStore.get('merchant_session')?.value || null;
}

// GET — fetch all order slices for this vendor, mark unseen as seen
export async function GET() {
  const vendorId = await getVendorId();
  if (!vendorId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: slices, error } = await supabase
    .from('order_slices')
    .select('*, orders(customer_name, customer_phone, delivery_address, city, created_at)')
    .eq('vendor_id', vendorId)
    .order('created_at', { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Mark all 'sent' slices as 'seen'
  const unseenIds = (slices || []).filter(s => s.status === 'sent').map(s => s.id);
  if (unseenIds.length > 0) {
    await supabase
      .from('order_slices')
      .update({ status: 'seen', seen_at: new Date().toISOString() })
      .in('id', unseenIds);

    slices.forEach(s => {
      if (unseenIds.includes(s.id)) {
        s.status = 'seen';
        s.seen_at = new Date().toISOString();
      }
    });
  }

  return NextResponse.json({ slices: slices || [] });
}

// PATCH — vendor actions: confirm / ready / issue
export async function PATCH(req) {
  const vendorId = await getVendorId();
  if (!vendorId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { sliceId, action, note } = await req.json();

  const statusMap = {
    confirm: 'confirmed',
    ready:   'ready',      // "Ready for Pickup" — tells admin to come collect
    issue:   'issue',
  };

  const newStatus = statusMap[action];
  if (!newStatus) return NextResponse.json({ error: 'Invalid action' }, { status: 400 });

  // Verify this slice belongs to this vendor
  const { data: slice } = await supabase
    .from('order_slices')
    .select('id, vendor_id, order_id')
    .eq('id', sliceId)
    .single();

  if (!slice || slice.vendor_id !== vendorId) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const updates = { status: newStatus };
  if (action === 'confirm') updates.confirmed_at = new Date().toISOString();
  if (action === 'ready')   updates.ready_at     = new Date().toISOString();
  if (action === 'issue' && note) updates.issue_note = note;

  const { error } = await supabase
    .from('order_slices')
    .update(updates)
    .eq('id', sliceId);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // When vendor confirms → if ALL slices confirmed, set order to 'confirmed'
  if (action === 'confirm') {
    const { data: allSlices } = await supabase
      .from('order_slices')
      .select('status')
      .eq('order_id', slice.order_id);

    const allConfirmed = allSlices && allSlices.every(s =>
      s.status === 'confirmed' || s.status === 'ready'
    );
    if (allConfirmed) {
      await supabase.from('orders').update({ status: 'confirmed' }).eq('id', slice.order_id);
    }
  }

  // When vendor marks ready → if ALL slices ready, set order to 'ready' (admin pickup signal)
  if (action === 'ready') {
    const { data: allSlices } = await supabase
      .from('order_slices')
      .select('status')
      .eq('order_id', slice.order_id);

    const allReady = allSlices && allSlices.every(s => s.status === 'ready');
    if (allReady) {
      await supabase.from('orders').update({ status: 'ready' }).eq('id', slice.order_id);
    }
  }

  return NextResponse.json({ success: true });
}
