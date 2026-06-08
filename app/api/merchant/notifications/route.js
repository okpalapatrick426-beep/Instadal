import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { supabase } from '@/lib/supabase';

async function getVendorId() {
  const cookieStore = await cookies();
  return cookieStore.get('merchant_session')?.value || null;
}

// GET — fetch notifications, auto-delete those older than 30 days (Fix N)
export async function GET() {
  const vendorId = await getVendorId();
  if (!vendorId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // Fix N: silently delete notifications older than 30 days on each fetch
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  await supabase
    .from('notifications')
    .delete()
    .eq('vendor_id', vendorId)
    .lt('created_at', thirtyDaysAgo);

  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('vendor_id', vendorId)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) return NextResponse.json({ notifications: [] });
  return NextResponse.json({ notifications: data || [] });
}

// PATCH — mark notification(s) as read
export async function PATCH(req) {
  const vendorId = await getVendorId();
  if (!vendorId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id, markAllRead } = await req.json();

  if (markAllRead) {
    await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('vendor_id', vendorId);
  } else if (id) {
    await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('id', id)
      .eq('vendor_id', vendorId);
  }

  return NextResponse.json({ success: true });
}

// DELETE — manual clear all (bonus: let vendor wipe their own notifications)
export async function DELETE() {
  const vendorId = await getVendorId();
  if (!vendorId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  await supabase.from('notifications').delete().eq('vendor_id', vendorId);
  return NextResponse.json({ success: true });
}
