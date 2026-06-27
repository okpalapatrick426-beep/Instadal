export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

const ROLE_PERMISSIONS: Record<string, string[]> = {
  owner:        ['orders', 'products', 'payouts', 'stats', 'staff'],
  manager:      ['orders', 'products', 'stats'],
  receptionist: ['orders'],
  finance:      ['payouts', 'stats'],
};

// POST /api/vendor/staff/login — staff enters their access code
export async function POST(req: NextRequest) {
  const { code } = await req.json();
  if (!code) return NextResponse.json({ error: 'Access code required' }, { status: 400 });

  const { data: staff, error } = await supabase
    .from('vendor_staff')
    .select('*, vendors(id, name, city, category, logo_url)')
    .eq('access_code', code.toUpperCase().trim())
    .eq('is_active', true)
    .single();

  if (error || !staff) return NextResponse.json({ error: 'Invalid or inactive access code' }, { status: 401 });

  const permissions = ROLE_PERMISSIONS[staff.role] || [];
  const payload = Buffer.from(JSON.stringify({
    vendorId: staff.vendor_id,
    staffId: staff.id,
    name: staff.name,
    role: staff.role,
    permissions,
    vendor: staff.vendors,
  })).toString('base64');

  const { createHmac } = await import('crypto');
  const sig = createHmac('sha256', process.env.MERCHANT_SECRET || '').update(payload).digest('hex');

  const res = NextResponse.json({
    success: true,
    role: staff.role,
    name: staff.name,
    permissions,
    vendor: staff.vendors,
    redirect: permissions.includes('orders') ? '/merchant/orders' : '/merchant/analytics',
  });

  res.cookies.set('merchant_session', `${payload}.${sig}`, {
    httpOnly: true, secure: true, sameSite: 'lax', maxAge: 60 * 60 * 12, path: '/',
  });

  return res;
}
