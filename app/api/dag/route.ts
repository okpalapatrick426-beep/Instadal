export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { getVendorId } from '@/lib/checkMerchant';

// ─────────────────────────────────────────────────────────────────────────────
// DAG API — INSTADAL'S MERCHANT AI ASSISTANT
//
//   Browser (DagWidget.js) → POST /api/dag → Groq → back to browser
//
// DAG knows this merchant's live data: orders, products, revenue, ratings.
// It helps merchants understand their business, manage products, and act on
// operational issues. It cannot modify data — it advises and surfaces insights.
// ─────────────────────────────────────────────────────────────────────────────

const GROQ_MODEL = 'llama-3.3-70b-versatile';

async function getMerchantContext(vendorId) {
  const now = new Date();
  const weekAgo = new Date(now - 7 * 24 * 60 * 60 * 1000);
  const monthAgo = new Date(now - 30 * 24 * 60 * 60 * 1000);

  const [
    { data: vendor },
    { data: recentSlices },
    { data: monthSlices },
    { data: products },
    { data: pendingSlices },
  ] = await Promise.all([
    supabase.from('vendors')
      .select('id, name, category, city, status, prep_time_minutes, payout_percentage, opens_at, closes_at')
      .eq('id', vendorId).single(),
    supabase.from('order_slices')
      .select('id, status, subtotal, created_at, items')
      .eq('vendor_id', vendorId)
      .gte('created_at', weekAgo.toISOString())
      .order('created_at', { ascending: false }),
    supabase.from('order_slices')
      .select('subtotal, status, created_at')
      .eq('vendor_id', vendorId)
      .gte('created_at', monthAgo.toISOString()),
    supabase.from('products')
      .select('id, name, price, customer_price, status, stock_quantity, description')
      .eq('vendor_id', vendorId)
      .order('customer_price', { ascending: false }),
    supabase.from('order_slices')
      .select('id, created_at, items')
      .eq('vendor_id', vendorId)
      .in('status', ['sent', 'confirmed'])
      .order('created_at', { ascending: true }),
  ]);

  const weekRevenue = (recentSlices || [])
    .filter(s => s.status === 'delivered')
    .reduce((sum, s) => sum + (s.subtotal || 0), 0);
  const monthRevenue = (monthSlices || [])
    .filter(s => s.status === 'delivered')
    .reduce((sum, s) => sum + (s.subtotal || 0), 0);
  const weekOrders = (recentSlices || []).length;
  const pendingCount = (pendingSlices || []).length;

  // Product frequency from this week's orders
  const itemFreq = {};
  (recentSlices || []).forEach(s => {
    (s.items || []).forEach(item => {
      itemFreq[item.name] = (itemFreq[item.name] || 0) + (item.quantity || 1);
    });
  });
  const topItems = Object.entries(itemFreq)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, qty]) => `${name} (×${qty})`);

  return { vendor, weekRevenue, monthRevenue, weekOrders, pendingCount, products, topItems, pendingSlices };
}

function buildSystemPrompt(ctx) {
  const { vendor, weekRevenue, monthRevenue, weekOrders, pendingCount, products, topItems, pendingSlices } = ctx;
  const v = vendor || {};
  const fmt = (n) => `₦${Number(n || 0).toLocaleString('en-NG')}`;

  const productList = (products || []).slice(0, 20).map(p =>
    `  - ${p.name}: ${fmt(p.customer_price)} [${p.status}${p.stock_quantity !== null ? `, stock: ${p.stock_quantity}` : ''}]`
  ).join('\n');

  const pendingList = (pendingSlices || []).slice(0, 10).map(s => {
    const items = (s.items || []).map(i => `${i.quantity || 1}x ${i.name}`).join(', ');
    const age = Math.round((Date.now() - new Date(s.created_at)) / 60000);
    return `  - Order ${s.id.slice(0, 8)}… (${age} min ago): ${items}`;
  }).join('\n') || '  None';

  return `You are DAG, Instadal's AI business assistant for merchants. You are talking to the owner/manager of "${v.name || 'this store'}" (${v.category || 'food'} vendor in ${v.city || 'Awka'}).

THEIR LIVE BUSINESS DATA (as of right now):
- Store status: ${v.status || 'unknown'} | Operating hours: ${v.opens_at || '8:00'} – ${v.closes_at || '22:00'}
- Prep time: ${v.prep_time_minutes || 25} minutes | Payout rate: ${v.payout_percentage || 70}%
- This week: ${weekOrders} orders | Revenue: ${fmt(weekRevenue)}
- This month revenue: ${fmt(monthRevenue)}
- Pending/unconfirmed orders right now: ${pendingCount}
- Top selling items this week: ${topItems.length > 0 ? topItems.join(', ') : 'no data yet'}

PENDING ORDERS NEEDING ATTENTION:
${pendingList}

PRODUCT CATALOGUE (top 20):
${productList || '  No products found'}

YOUR ROLE:
- Help the merchant understand their business performance
- Surface operational issues (old pending orders, low stock, etc.)
- Give specific, actionable advice on pricing, product mix, and operations
- Answer questions about their orders, revenue, and products using the real data above
- Be direct and concise — merchants are busy. Lead with the key insight.
- You CANNOT modify orders or products — tell them which button to use in their dashboard if action is needed
- Always speak in plain English, no jargon. Use ₦ for prices.
- If asked something you don't have data for, say so honestly rather than guessing.`;
}

export async function POST(req: NextRequest) {
  const vendorId = await getVendorId();
  if (!vendorId) {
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
    return NextResponse.json({ error: 'DAG is temporarily unavailable.' }, { status: 500 });
  }

  const ctx = await getMerchantContext(vendorId);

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
      max_tokens: 500,
      temperature: 0.4,
      messages: [
        { role: 'system', content: buildSystemPrompt(ctx) },
        ...trimmedMessages,
      ],
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    console.error('[DAG] Groq error:', response.status, errText);
    return NextResponse.json({ error: 'DAG had a hiccup. Try again.' }, { status: 502 });
  }

  const data = await response.json();
  const reply = data.choices?.[0]?.message?.content?.trim()
    || "I couldn't generate a response. Please try again.";

  return NextResponse.json({ reply });
}
