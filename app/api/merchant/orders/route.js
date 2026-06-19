import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { supabase } from '@/lib/supabase';

async function getVendorId() {
  const cookieStore = await cookies();
  return cookieStore.get('merchant_session')?.value || null;
}

// GET — fetch order slices for this vendor
// ?markSeen=1  → mark sent→seen (only on first load, not on every Realtime-triggered refetch)
export async function GET(req) {
  const vendorId = await getVendorId();
  if (!vendorId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const markSeen = searchParams.get('markSeen') === '1';

  const { data: slices, error } = await supabase
    .from('order_slices')
    .select('*, orders(customer_name, customer_phone, delivery_address, city, created_at, order_code)')
    .eq('vendor_id', vendorId)
    .order('created_at', { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Mark sent → seen only when explicitly requested (initial page load)
  // Realtime handles subsequent updates — no DB write on every request
  if (markSeen) {
    const unseenIds = (slices || []).filter(s => s.status === 'sent').map(s => s.id);
    if (unseenIds.length > 0) {
      await supabase
        .from('order_slices')
        .update({ status: 'seen', seen_at: new Date().toISOString() })
        .in('id', unseenIds);

      slices.forEach(s => {
        if (unseenIds.includes(s.id)) {
          s.status  = 'seen';
          s.seen_at = new Date().toISOString();
        }
      });
    }
  }

  return NextResponse.json({ slices: slices || [] });
}

// PATCH — vendor actions: confirm / ready / issue
export async function PATCH(req) {
  const vendorId = await getVendorId();
  if (!vendorId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { sliceId, action, note } = await req.json();

  const statusMap = { confirm: 'confirmed', ready: 'ready', issue: 'issue' };
  const newStatus = statusMap[action];
  if (!newStatus) return NextResponse.json({ error: 'Invalid action' }, { status: 400 });

  // Verify slice belongs to this vendor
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

  // If all slices confirmed → order = confirmed
  if (action === 'confirm') {
    const { data: allSlices } = await supabase
      .from('order_slices').select('status').eq('order_id', slice.order_id);
    if (allSlices?.every(s => s.status === 'confirmed' || s.status === 'ready')) {
      await supabase.from('orders').update({ status: 'confirmed' }).eq('id', slice.order_id);
    }
  }

  // If all slices ready → order = ready (admin pickup signal)
  if (action === 'ready') {
    const { data: allSlices } = await supabase
      .from('order_slices').select('status').eq('order_id', slice.order_id);
    if (allSlices?.every(s => s.status === 'ready')) {
      await supabase.from('orders').update({ status: 'ready' }).eq('id', slice.order_id);
    }
  }

  return NextResponse.json({ success: true });
}
