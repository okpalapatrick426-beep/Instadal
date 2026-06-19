import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { supabase } from '@/lib/supabase';
import bcrypt from 'bcryptjs';

async function getVendorId() {
  const cookieStore = await cookies();
  const cookieObj = cookieStore.get('merchant_session');
  return cookieObj ? cookieObj.value : null;
}

// GET — return vendor profile (city shown read-only, not editable)
export async function GET() {
  const vendorId = await getVendorId();
  if (!vendorId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: vendor, error } = await supabase
    .from('vendors')
    .select(
      'id, name, email, phone, category, city, zone, prep_time_minutes, bank_name, ' +
      'account_number, account_name, description, payout_percentage, ' +
      'opens_at, closes_at, manual_override, last_order_minutes_before_close'
    )
    .eq('id', vendorId)
    .single();

  if (error || !vendor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  return NextResponse.json({ vendor });
}

// PUT — update store profile
// Fix I: city is intentionally NOT in the allowed update fields.
// Only admin can change a vendor's city (via admin vendors page).
export async function PUT(req) {
  const vendorId = await getVendorId();
  if (!vendorId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json();

  // Explicitly list allowed fields — city is excluded on purpose
  const {
    name, phone, category, prep_time_minutes, bank_name, account_number, account_name,
    description, logo_url, opens_at, closes_at, manual_override, last_order_minutes_before_close,
  } = body;

  // Block city change attempt even if someone sends it directly
  if (body.city !== undefined) {
    return NextResponse.json(
      { error: 'City can only be changed by an admin. Contact support if you need to update your location.' },
      { status: 403 }
    );
  }

  // Validate manual_override value if provided
  if (manual_override !== undefined && manual_override !== null && manual_override !== 'open' && manual_override !== 'closed') {
    return NextResponse.json({ error: 'Invalid override value' }, { status: 400 });
  }

  // Validate time format (HH:MM) if provided
  const timePattern = /^([01]\d|2[0-3]):([0-5]\d)$/;
  if (opens_at !== undefined && opens_at !== null && !timePattern.test(opens_at)) {
    return NextResponse.json({ error: 'Invalid opening time format' }, { status: 400 });
  }
  if (closes_at !== undefined && closes_at !== null && !timePattern.test(closes_at)) {
    return NextResponse.json({ error: 'Invalid closing time format' }, { status: 400 });
  }

  // Validate cutoff window if provided — must be a sane non-negative number
  if (last_order_minutes_before_close !== undefined && last_order_minutes_before_close !== null) {
    const cutoffNum = Number(last_order_minutes_before_close);
    if (!Number.isFinite(cutoffNum) || cutoffNum < 0 || cutoffNum > 180) {
      return NextResponse.json({ error: 'Cutoff window must be between 0 and 180 minutes' }, { status: 400 });
    }
  }

  const updates = {
    name,
    phone,
    category,
    // city is NOT here — Fix I
    prep_time_minutes: parseInt(prep_time_minutes) || 30,
    bank_name,
    account_number,
    account_name,
    description: description || null,
  };
  if (logo_url !== undefined)        updates.logo_url        = logo_url;
  if (opens_at !== undefined)        updates.opens_at        = opens_at;
  if (closes_at !== undefined)       updates.closes_at       = closes_at;
  if (manual_override !== undefined) updates.manual_override = manual_override;
  if (last_order_minutes_before_close !== undefined) updates.last_order_minutes_before_close = parseInt(last_order_minutes_before_close, 10) || 0;

  const { error } = await supabase
    .from('vendors')
    .update(updates)
    .eq('id', vendorId);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}

// POST — change password
// Fix L: min 8 chars + must contain at least one number
export async function POST(req) {
  const vendorId = await getVendorId();
  if (!vendorId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { currentPassword, newPassword } = await req.json();

  if (!currentPassword || !newPassword) {
    return NextResponse.json({ error: 'Both current and new password are required' }, { status: 400 });
  }

  // Fix L: stronger password rules
  if (newPassword.length < 8) {
    return NextResponse.json({ error: 'New password must be at least 8 characters' }, { status: 400 });
  }
  if (!/\d/.test(newPassword)) {
    return NextResponse.json({ error: 'New password must contain at least one number' }, { status: 400 });
  }

  const { data: vendor } = await supabase
    .from('vendors')
    .select('password_hash')
    .eq('id', vendorId)
    .single();

  if (!vendor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const valid = await bcrypt.compare(currentPassword, vendor.password_hash);
  if (!valid) {
    return NextResponse.json({ error: 'Current password is incorrect' }, { status: 400 });
  }

  const newHash = await bcrypt.hash(newPassword, 10);
  const { error } = await supabase
    .from('vendors')
    .update({ password_hash: newHash })
    .eq('id', vendorId);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}
