export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { checkAdmin } from '@/lib/checkAdmin';

// Fix A: this endpoint was completely unprotected before
export async function GET() {
  const admin = await checkAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const [
    { count: orders },
    { count: pending },
    { count: vendors },
    { count: pendingProducts },
  ] = await Promise.all([
    supabase.from('orders').select('*', { count: 'exact', head: true }),
    supabase.from('orders').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
    supabase.from('vendors').select('*', { count: 'exact', head: true }).eq('is_active', true),
    supabase.from('products').select('*', { count: 'exact', head: true }).eq('status', 'pending_review'),
  ]);

  return NextResponse.json({
    orders,
    pending,
    vendors,
    pendingProducts,
    admin: { name: admin.name || 'Admin', role: admin.role || 'super', zone: admin.zone || null },
  });
}
