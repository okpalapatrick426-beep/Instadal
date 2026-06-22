export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { checkAdmin } from '@/lib/checkAdmin';

// ─────────────────────────────────────────────────────────────────────────────
// DAK API — INSTADAL'S ADMIN AI ASSISTANT
//
//   Browser (DakWidget.js) → POST /api/dak → Groq → back to browser
//
// DAK has access to platform-wide data: GMV, order pipeline, vendor health,
// zone performance, stale orders. It helps admins understand the full picture
// and act on operational issues quickly.
// Super admins see all zones; zone admins see only their city.
// ─────────────────────────────────────────────────────────────────────────────

const GROQ_MODEL = 'llama-3.3-70b-versatile';

async function getAdminContext(admin) {
  const now = new Date();
  const todayStart = new Date(now); todayStart.setHours(0, 0, 0, 0);
  const weekAgo = new Date(now - 7 * 24 * 60 * 60 * 1000);
  const monthAgo = new Date(now - 30 * 24 * 60 * 60 * 1000);

  const zoneFilter = (q) => admin.isSuperAdmin ? q : q.eq('city', admin.zone);

  const [
    { data: todayOrders },
    { data: weekOrders },
    { data: monthOrders },
    { data: staleOrders },
    { data: vendors },
    { data: openOrderCounts },
  ] = await Promise.all([
    zoneFilter(supabase.from('orders')
      .select('id, status, total_amount, city, customer_name, created_at')
      .gte('created_at', todayStart.toISOString())),
    zoneFilter(supabase.from('orders')
      .select('id, status, total_amount, city')
      .gte('created_at', weekAgo.toISOString())),
    zoneFilter(supabase.from('orders')
      .select('id, status, total_amount, city')
      .gte('created_at', monthAgo.toISOString())),
    // Stale: pending/confirmed orders older than 45 minutes
    zoneFilter(supabase.from('orders')
      .select('id, status, city, customer_name, created_at, total_amount')
      .in('status', ['pending', 'processing', 'confirmed'])
      .lte('created_at', new Date(now - 45 * 60 * 1000).toISOString())
      .order('created_at', { ascending: true })
      .limit(10)),
    zoneFilter(supabase.from('vendors')
      .select('id, name, city, status, category, payout_percentage')
      .order('name')),
    zoneFilter(supabase.from('orders')
      .select('status')
      .in('status', ['pending', 'processing', 'confirmed', 'ready', 'out_for_delivery'])),
  ]);

  const today = todayOrders || [];
  const week  = weekOrders  || [];
  const month = monthOrders || [];

  const todayGmv = today.reduce((s, o) => s + (o.total_amount || 0), 0);
  const weekGmv  = week.reduce((s, o) => s + (o.total_amount || 0), 0);
  const monthGmv = month.reduce((s, o) => s + (o.total_amount || 0), 0);

  const statusBreakdown = (openOrderCounts || []).reduce((acc, o) => {
    acc[o.status] = (acc[o.status] || 0) + 1;
    return acc;
  }, {});

  // City breakdown (super admin)
  const cityGmv = {};
  month.forEach(o => {
    if (o.city) cityGmv[o.city] = (cityGmv[o.city] || 0) + (o.total_amount || 0);
  });
  const topCities = Object.entries(cityGmv)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  // Vendor status breakdown
  const vendorStatuses = (vendors || []).reduce((acc, v) => {
    acc[v.status] = (acc[v.status] || 0) + 1;
    return acc;
  }, {});

  return {
    admin, todayGmv, weekGmv, monthGmv,
    todayOrderCount: today.length,
    weekOrderCount: week.length,
    monthOrderCount: month.length,
    statusBreakdown,
    staleOrders: staleOrders || [],
    vendors: vendors || [],
    vendorStatuses,
    topCities,
  };
}

function buildSystemPrompt(ctx) {
  const {
    admin, todayGmv, weekGmv, monthGmv,
    todayOrderCount, weekOrderCount, monthOrderCount,
    statusBreakdown, staleOrders, vendors, vendorStatuses, topCities,
  } = ctx;

  const fmt = (n) => `₦${Number(n || 0).toLocaleString('en-NG')}`;
  const role = admin.isSuperAdmin ? 'Super Admin' : `Zone Admin (${admin.zone})`;

  const staleList = staleOrders.slice(0, 8).map(o => {
    const age = Math.round((Date.now() - new Date(o.created_at)) / 60000);
    return `  - ${o.id.slice(0, 8)}… | ${o.status} | ${age} min old | ${fmt(o.total_amount)} | ${o.customer_name || 'unknown'} | ${o.city}`;
  }).join('\n') || '  None — platform is running clean';

  const statusStr = Object.entries(statusBreakdown)
    .map(([s, n]) => `${s}: ${n}`)
    .join(', ') || 'none';

  const cityStr = topCities.length > 0
    ? topCities.map(([city, gmv]) => `  - ${city}: ${fmt(gmv)}`).join('\n')
    : '  No multi-city data';

  const vendorStr = (vendors || []).slice(0, 15).map(v =>
    `  - ${v.name} (${v.city}, ${v.category}) — ${v.status}`
  ).join('\n') || '  No vendors';

  return `You are DAK, Instadal's AI command center assistant for platform administrators. You are speaking with a ${role}.

LIVE PLATFORM DATA (right now):

REVENUE:
- Today: ${fmt(todayGmv)} across ${todayOrderCount} orders
- This week: ${fmt(weekGmv)} across ${weekOrderCount} orders
- This month: ${fmt(monthGmv)} across ${monthOrderCount} orders

LIVE ORDER PIPELINE:
${statusStr}

STALE ORDERS (>45 min, need attention):
${staleList}

TOP CITIES BY GMV THIS MONTH:
${cityStr}

VENDOR STATUS:
${Object.entries(vendorStatuses).map(([s, n]) => `  ${s}: ${n}`).join('\n') || '  none'}

REGISTERED VENDORS (top 15):
${vendorStr}

YOUR ROLE:
- Surface operational issues instantly (stale orders, vendor problems, low order volume)
- Give platform-wide performance insights with specific numbers from the data above
- Help admin prioritize what needs attention right now vs later
- Answer questions about orders, revenue, vendors, and platform health using real data
- Be brief and direct — admins need fast answers. Lead with what matters most.
- You CANNOT modify data directly — refer admin to the right dashboard section if action is needed
- ${admin.isSuperAdmin ? 'You have full visibility across all zones and cities.' : `You only see data for ${admin.zone}. Super admin sees all cities.`}
- Always use ₦ for amounts. Keep responses under 300 words unless asked for detail.`;
}

export async function POST(req: NextRequest) {
  const admin = await checkAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  const { messages } = body;
  if (!Array.isArray(messages) || messages.length === 0) {
    return NextResponse.json({ error: 'No messages provided' }, { status: 400 });
  }

  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: 'DAK is temporarily unavailable.' }, { status: 500 });
  }

  const ctx = await getAdminContext(admin);

  const trimmedMessages = messages.slice(-20).map(m => ({
    role: m.role === 'user' ? 'user' : 'assistant',
    content: String(m.content || '').slice(0, 2000),
  }));

  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + apiKey,
    },
    body: JSON.stringify({
      model: GROQ_MODEL,
      max_tokens: 600,
      temperature: 0.3,
      messages: [
        { role: 'system', content: buildSystemPrompt(ctx) },
        ...trimmedMessages,
      ],
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    console.error('[DAK] Groq error:', response.status, errText);
    return NextResponse.json({ error: 'DAK had a hiccup. Try again.' }, { status: 502 });
  }

  const data = await response.json();
  const reply = data.choices?.[0]?.message?.content?.trim()
    || "I couldn't generate a response. Please try again.";

  return NextResponse.json({ reply });
}
