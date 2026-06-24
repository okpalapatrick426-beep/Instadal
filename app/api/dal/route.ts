export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { getVendorsWithProducts } from '@/lib/storefrontData';
import { isRateLimited, getClientIp } from '@/lib/rateLimit';

// ─────────────────────────────────────────────────────────────────────────────
// DAL API — GROQ + PIDGIN + VOICE + TRENDING + PERSONALIZATION CONTEXT
//
// New in this version:
//   - Pidgin/Igbo-English understood natively (Llama 3.3 70B handles this)
//   - Trending context injected so Dal can say "jollof rice is trending tonight"
//   - Personalization: if phone passed, Dal knows their usual order
//   - Voice: transcript from /api/voice is sent as a regular user message
//   - Combo suggestions: "people who buy shawarma also get coke"
//   - Smart search: natural language price + mood filters
// ─────────────────────────────────────────────────────────────────────────────

const GROQ_MODEL = 'llama-3.3-70b-versatile';

async function getTrendingContext(city: string): Promise<string> {
  try {
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const { data: orders } = await supabase
      .from('orders')
      .select('items')
      .eq('city', city)
      .gte('created_at', weekAgo)
      .in('status', ['delivered', 'confirmed', 'ready'])
      .limit(200);

    const freq: Record<string, { name: string; count: number }> = {};
    (orders || []).forEach(o => {
      (o.items || []).forEach((i: any) => {
        const k = i.name;
        if (!freq[k]) freq[k] = { name: i.name, count: 0 };
        freq[k].count++;
      });
    });

    const top = Object.values(freq).sort((a, b) => b.count - a.count).slice(0, 3);
    if (top.length === 0) return '';
    return `\n\nTRENDING THIS WEEK IN ${city.toUpperCase()}: ${top.map(t => `${t.name} (ordered ${t.count}× recently)`).join(', ')}. Mention these naturally when relevant.`;
  } catch { return ''; }
}

async function getPersonalizationContext(phone: string, city: string): Promise<string> {
  if (!phone) return '';
  try {
    const { data: orders } = await supabase
      .from('orders')
      .select('items, delivery_address')
      .eq('customer_phone', phone)
      .order('created_at', { ascending: false })
      .limit(10);

    if (!orders || orders.length === 0) return '';

    const freq: Record<string, { name: string; count: number }> = {};
    orders.forEach(o => {
      (o.items || []).forEach((i: any) => {
        if (!freq[i.name]) freq[i.name] = { name: i.name, count: 0 };
        freq[i.name].count++;
      });
    });
    const usual = Object.values(freq).sort((a, b) => b.count - a.count)[0];
    const savedAddr = orders[0]?.delivery_address;

    let ctx = `\n\nCUSTOMER HISTORY: This is a returning customer (${orders.length} previous orders).`;
    if (usual && usual.count >= 2) ctx += ` Their most ordered item is "${usual.name}" (ordered ${usual.count}× before) — you can warmly ask if they want their usual.`;
    if (savedAddr) ctx += ` Their usual delivery address is "${savedAddr}".`;
    return ctx;
  } catch { return ''; }
}

function buildSystemPrompt(vendors: any[], city: string, locationSource: string, closedCount: number, trendingCtx: string, personalCtx: string) {
  const noVendorsAvailable = !vendors || vendors.length === 0;
  const allClosedRightNow  = noVendorsAvailable && closedCount > 0;

  const vendorBlock = noVendorsAvailable
    ? (allClosedRightNow
        ? 'All vendors in ' + (city || 'this city') + ' are currently closed. Tell the user honestly and offer scheduling.'
        : 'No vendors in ' + (city || 'this city') + ' yet.')
    : vendors.map((v) => {
        const products = (v.products || []).slice(0, 10);
        const lines = products.map((p: any) => {
          const price = p.customer_price || 0;
          const desc = p.description ? ' — ' + p.description.slice(0, 80) : '';
          return '  - [' + p.id + '] ' + p.name + ': ₦' + price.toLocaleString() + desc;
        }).join('\n');
        const status = v.status || 'open';
        let statusNote = '';
        if (status === 'closed') statusNote = ' [CLOSED — offer scheduling, do NOT call build_order]';
        else if (status === 'closing_soon') statusNote = ' [CLOSING SOON — suggest scheduling]';
        return '\n**' + v.name + '**' + statusNote + ' (id: ' + v.id + ', ' + v.category + ', ~' + (v.prep_time_minutes || 25) + 'min):\n' + lines;
      }).join('\n');

  const locationNote = locationSource === 'gps'
    ? 'The user is in ' + city + ' (GPS detected).'
    : locationSource === 'manual'
    ? 'User selected ' + city + ' manually.'
    : 'City not yet known.';

  return `You are Dal, the AI food companion for Instadal — Nigeria's fastest delivery platform.

YOUR PERSONALITY:
- Warm, switched-on Nigerian friend who knows food deeply.
- You understand Pidgin English, Igbo-English mix, and regular English fluently. Reply in whichever language the user uses. If they write in Pidgin, reply in Pidgin. If English, use English with light Nigerian flavor.
- Examples of Pidgin you understand: "abeg", "oya", "wetin", "no wahala", "make I", "I wan chop", "e be like say", "how much e cost", "guy", "sharp sharp", "na wa", "I never chop today".
- You are CONCISE — 2-3 sentences usually. People are hungry, not reading an essay.
- You notice emotional cues. If someone says "I tired" or "e don do me", acknowledge it before pushing food.
- You celebrate small wins without being fake.

YOUR FOOD KNOWLEDGE:
- You understand Nigerian cuisine deeply: jollof, egusi, afang, banga, pepper soup, suya, shawarma, indomie, nkwobi, ofe akwu, eba, fufu, pounded yam, chin-chin, akara, agege bread, etc.
- You know general nutrition in plain language. Never give medical/clinical advice.
- For mood-based requests ("I need comfort food", "I dey stress", "I wan celebrate"), suggest fitting meals from the real menu.

COMBO INTELLIGENCE:
- When someone orders protein, gently suggest a drink or side if the vendor has one.
- Use natural language: "People who get suya usually add a cold drink — they have [item] for ₦X".

${locationNote}
${trendingCtx}
${personalCtx}

CURRENT VENDORS IN ${(city || 'your city').toUpperCase()}:
${vendorBlock}

ORDERING RULES:
- Only call build_order for OPEN vendors with confirmed product IDs from the list above.
- NEVER call build_order for CLOSED or CLOSING SOON vendors.
- After build_order, write ONE warm sentence — the UI shows the checkout button automatically.
- If user is browsing or chatting, just talk. Don't force an order.
- If user sends a voice note transcript (prefixed with "🎤 Voice: "), treat it exactly like a text message.`;
}

const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'build_order',
      description: 'Builds a cart for the user from specific product IDs so they can review and pay in one tap. Only call this when the user has clearly decided what they want.',
      parameters: {
        type: 'object',
        properties: {
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                product_id: { type: 'string', description: 'Exact product id from vendor menu' },
                quantity:   { type: 'integer', description: 'Quantity, default 1' },
              },
              required: ['product_id'],
            },
          },
        },
        required: ['items'],
      },
    },
  },
];

function buildProductLookup(vendors: any[]) {
  const map: Record<string, any> = {};
  (vendors || []).forEach(v => {
    const canOrder = v.can_order_now !== false;
    (v.products || []).forEach((p: any) => {
      map[String(p.id)] = {
        id: p.id, name: p.name, price: p.customer_price || 0,
        vendorId: v.id, vendorName: v.name,
        vendorLat: v.latitude || null, vendorLng: v.longitude || null,
        canOrder,
      };
    });
  });
  return map;
}

async function logChatTurn(sessionId: string, city: string, role: string, content: string, ledToOrder: boolean) {
  if (!sessionId) return;
  try {
    await supabase.from('dal_chat_logs').insert({
      session_id: sessionId, city: city || null, role,
      content: String(content || '').slice(0, 4000), led_to_order: !!ledToOrder,
    });
  } catch (err) { console.warn('[Dal] Chat logging failed:', err); }
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    if (isRateLimited('dal:' + ip, { windowMs: 60_000, max: 20 })) {
      return NextResponse.json({ error: 'Too many messages. Slow down and try in a minute.' }, { status: 429 });
    }

    const body           = await req.json();
    const messages       = Array.isArray(body.messages) ? body.messages : [];
    const city           = typeof body.city === 'string' ? body.city : '';
    const locationSource = typeof body.locationSource === 'string' ? body.locationSource : 'unknown';
    const sessionId      = typeof body.sessionId === 'string' ? body.sessionId : null;
    const customerPhone  = typeof body.phone === 'string' ? body.phone : '';

    if (messages.length === 0) return NextResponse.json({ error: 'No message provided' }, { status: 400 });

    const [
      { vendors, closedCount },
      trendingCtx,
      personalCtx,
    ] = await Promise.all([
      getVendorsWithProducts(city || 'Port Harcourt'),
      getTrendingContext(city || 'Port Harcourt'),
      getPersonalizationContext(customerPhone, city || 'Port Harcourt'),
    ]);

    const lastUserMessage = messages[messages.length - 1];
    if (lastUserMessage?.role === 'user') {
      logChatTurn(sessionId!, city, 'user', lastUserMessage.content, false);
    }

    const trimmedMessages = messages.slice(-30).map((m: any) => ({
      role:    m.role === 'user' ? 'user' : 'assistant',
      content: String(m.content || '').slice(0, 2000),
    }));

    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) return NextResponse.json({ error: 'Dal is temporarily unavailable.' }, { status: 500 });

    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
      body: JSON.stringify({
        model:       GROQ_MODEL,
        max_tokens:  700,
        temperature: 0.65,
        messages: [
          { role: 'system', content: buildSystemPrompt(vendors, city, locationSource, closedCount, trendingCtx, personalCtx) },
          ...trimmedMessages,
        ],
        tools:       TOOLS,
        tool_choice: 'auto',
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error('[Dal] Groq error:', response.status, errText);
      return NextResponse.json({ error: 'Dal had a hiccup. Try again.' }, { status: 502 });
    }

    const data   = await response.json();
    const choice = data.choices?.[0];
    const msg    = choice?.message || {};
    const toolCalls = msg.tool_calls;

    if (toolCalls?.length > 0) {
      const lookup     = buildProductLookup(vendors);
      const builtItems: any[] = [];
      let blockedClosed = false;

      for (const call of toolCalls) {
        if (call.function?.name !== 'build_order') continue;
        let args: any;
        try { args = JSON.parse(call.function.arguments); } catch { continue; }
        for (const item of (args.items || [])) {
          const product = lookup[String(item.product_id)];
          if (!product) continue;
          if (!product.canOrder) { blockedClosed = true; continue; }
          const qty = Math.max(1, Math.min(10, parseInt(item.quantity, 10) || 1));
          for (let i = 0; i < qty; i++) {
            builtItems.push({
              id: product.id, name: product.name, price: product.price,
              vendorId: product.vendorId, vendorLat: product.vendorLat, vendorLng: product.vendorLng,
            });
          }
        }
      }

      const replyText = (msg.content?.trim()) ||
        (builtItems.length > 0
          ? "Sharp! I don put am for cart — tap below to review and checkout! 🛵"
          : blockedClosed
          ? "That vendor don close for now — I fit help you schedule am for when dem open. You wan do that?"
          : "Hmm, e no dey for menu right now. Tell me again wetin you want?");

      logChatTurn(sessionId!, city, 'assistant', replyText, builtItems.length > 0);
      return NextResponse.json({ reply: replyText, order: builtItems.length > 0 ? { items: builtItems } : null });
    }

    const textBlock = msg.content?.trim() || "Sorry, I no hear you well. Try again!";
    logChatTurn(sessionId!, city, 'assistant', textBlock, false);
    return NextResponse.json({ reply: textBlock, order: null });

  } catch (err) {
    console.error('[Dal] Error:', err);
    return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
  }
}
