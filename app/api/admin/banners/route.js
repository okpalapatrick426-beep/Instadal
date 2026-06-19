import { NextResponse } from 'next/server';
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

export async function POST(req) {
  if (!await checkAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { title, subtitle, bg_class, display_order, image_url, image_position } = await req.json();
  if (!title && !image_url) {
    return NextResponse.json({ error: 'Provide a title or an image' }, { status: 400 });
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
    })
    .select().single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ banner: data });
}

export async function PUT(req) {
  if (!await checkAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id, title, subtitle, bg_class, display_order, image_url, image_position } = await req.json();

  const { error } = await supabase
    .from('banners')
    .update({
      title: title || '',
      subtitle,
      bg_class,
      display_order,
      image_url: image_url || null,
      image_position: image_position || '50% 50%',
    })
    .eq('id', id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}

export async function PATCH(req) {
  if (!await checkAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id, is_active } = await req.json();

  const { error } = await supabase
    .from('banners')
    .update({ is_active })
    .eq('id', id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}

export async function DELETE(req) {
  if (!await checkAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await req.json();

  const { error } = await supabase.from('banners').delete().eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}
