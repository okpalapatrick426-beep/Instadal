export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { checkAdmin } from '@/lib/checkAdmin';

export async function GET() {
  if (!await checkAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: banners, error } = await supabase
    .from('banners')
    .select('*')
    .order('display_order');

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ banners: banners || [] });
}

export async function POST(req: NextRequest) {
  if (!await checkAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { title, subtitle, bg_class, display_order, image_url, image_position, link_type, link_target } = await req.json();
  if (!title && !image_url) {
    return NextResponse.json({ error: 'Provide a title or an image' }, { status: 400 });
  }

  const safeLinkType = ['vendor', 'url'].includes(link_type) ? link_type : 'none';
  if (safeLinkType === 'vendor' && link_target) {
    const { data: vendor } = await supabase.from('vendors').select('id').eq('id', link_target).single();
    if (!vendor) return NextResponse.json({ error: 'Selected store was not found' }, { status: 400 });
  }

  const { data, error } = await supabase
    .from('banners')
    .insert({
      title: title || '',
      subtitle: subtitle || '',
      bg_class: bg_class || 'bg-gradient-to-r from-orange-500 to-amber-600',
      display_order: display_order || 0,
      is_active: true,
      image_url: image_url || null,
      image_position: image_position || '50% 50%',
      link_type: safeLinkType,
      link_target: safeLinkType === 'none' ? null : (link_target || null),
    })
    .select().single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ banner: data });
}

export async function PUT(req: NextRequest) {
  if (!await checkAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id, title, subtitle, bg_class, display_order, image_url, image_position, link_type, link_target } = await req.json();

  const safeLinkType = ['vendor', 'url'].includes(link_type) ? link_type : 'none';
  if (safeLinkType === 'vendor' && link_target) {
    const { data: vendor } = await supabase.from('vendors').select('id').eq('id', link_target).single();
    if (!vendor) return NextResponse.json({ error: 'Selected store was not found' }, { status: 400 });
  }

  const { error } = await supabase
    .from('banners')
    .update({
      title: title || '',
      subtitle,
      bg_class,
      display_order,
      image_url: image_url || null,
      image_position: image_position || '50% 50%',
      link_type: safeLinkType,
      link_target: safeLinkType === 'none' ? null : (link_target || null),
    })
    .eq('id', id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}

export async function PATCH(req: NextRequest) {
  if (!await checkAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id, is_active } = await req.json();

  const { error } = await supabase
    .from('banners')
    .update({ is_active })
    .eq('id', id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}

export async function DELETE(req: NextRequest) {
  if (!await checkAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await req.json();

  const { error } = await supabase.from('banners').delete().eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}
