export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { cookies } from 'next/headers';

// Permissions map
const ROLE_PERMISSIONS: Record<string, string[]> = {
  owner:        ['orders', 'products', 'payouts', 'stats', 'staff'],
  manager:      ['orders', 'products', 'stats'],
  receptionist: ['orders'],
  finance:      ['payouts', 'stats'],
};

async function getVendorSession(req: NextRequest) {
  const jar = await cookies();
  const sessionCookie = jar.get('merchant_session')?.value;
  if (!sessionCookie) return null;
  try {
    const { createHmac } = await import('crypto');
    const [payload, sig] = sessionCookie.split('.');
    const expected = createHmac('sha256', process.env.MERCHANT_SECRET || '').update(payload).digest('hex');
    if (sig !== expected) return null;
    return JSON.parse(Buffer.from(payload, 'base64').toString());
  } catch { return null; }
}

// POST /api/vendor/staff — create a staff access code (owner only)
export async function POST(req: NextRequest) {
  const session = await getVendorSession(req);
  if (!session?.vendorId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { name, role } = await req.json();
  if (!name || !role) return NextResponse.json({ error: 'name and role required' }, { status: 400 });
  if (!['manager', 'receptionist', 'finance'].includes(role))
    return NextResponse.json({ error: 'Invalid role' }, { status: 400 });

  // Generate a readable 6-char access code
  const code = Math.random().toString(36).slice(2, 5).toUpperCase() +
               Math.random().toString(36).slice(2, 5).toUpperCase();

  const { data, error } = await supabase.from('vendor_staff').insert({
    vendor_id: session.vendorId,
    name,
    role,
    access_code: code,
  }).select().single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ staff: data, code });
}

// GET /api/vendor/staff — list staff (owner only)
export async function GET(req: NextRequest) {
  const session = await getVendorSession(req);
  if (!session?.vendorId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data } = await supabase.from('vendor_staff')
    .select('*')
    .eq('vendor_id', session.vendorId)
    .order('created_at');

  return NextResponse.json({ staff: data || [], permissions: ROLE_PERMISSIONS });
}

// DELETE /api/vendor/staff?id=xxx — remove staff member
export async function DELETE(req: NextRequest) {
  const session = await getVendorSession(req);
  if (!session?.vendorId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const id = new URL(req.url).searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });

  await supabase.from('vendor_staff').delete()
    .eq('id', id).eq('vendor_id', session.vendorId);

  return NextResponse.json({ success: true });
}
