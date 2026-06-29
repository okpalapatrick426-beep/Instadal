export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { getVendorsWithProducts } from '@/lib/storefrontData';
import { isRateLimited, getClientIp } from '@/lib/rateLimit';

// ─────────────────────────────────────────────────────────────────────────────
// SUPER DAL API v2
//
// Upgrades in this version:
//   1. Vision — image uploaded → base64 → Groq vision identifies food → searches menu
//   2. Order tracking — "where's my food?" → hits /orders DB directly
//   3. Complaints & refunds → structured escalation → WhatsApp bot handoff
//   4. Vendor card embedding — Dal can reply with {{VENDOR_CARD:id}} tokens
//      that the widget renders as rich cards with photos
//   5. Web context — SerpAPI fallback for menu/price queries not in vendors list
//   6. WhatsApp bot handoff — for complex complaints, hands off with context
//   7. Smarter Pidgin, mood detection, personalization
// ─────────────────────────────────────────────────────────────────────────────

const GROQ_MODEL        = 'llama-3.3-70b-versatile';
const GROQ_VISION_MODEL = 'meta-llama/llama-4-scout-17b-16e-instruct'; // Groq vision model

// ── ORDER TRACKING ───────────────────────────────────────────────────────────
async function lookupOrder(identifier: string): Promise<any | null> {
  if (!identifier) return null;
  const clean = identifier.trim();

  // Try by order_code (INS-xxx format)
  if (clean.toUpperCase().startsWith('INS-')) {
    const { data } = await supabase.from('orders').select('*').eq('order_code', clean.toUpperCase()).single();
    if (data) return data;
  }

  // Try by nickname
  const { data: byNick } = await supabase
    .from('orders').select('*').eq('nickname', clean.toLowerCase()).order('created_at', { ascending: false }).limit(1);
  if (byNick && byNick.length > 0) return byNick[0];

  // Try by phone (last 10 digits)
  const digits = clean.replace(/\D/g, '').slice(-10);
  if (digits.length === 10) {
    const { data: byPhone } = await supabase
      .from('orders').select('*')
      .or(`customer_phone.ilike.%${digits}`)
      .order('created_at', { ascending: false }).limit(1);
    if (byPhone && byPhone.length > 0) return byPhone[0];
  }

  return null;
}

// ── TRENDING CONTEXT ─────────────────────────────────────────────────────────
async function getTrendingContext(city: string): Promise<string> {
  try {
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const { data: orders } = await supabase
      .from('orders').select('items').eq('city', city)
      .gte('created_at', weekAgo).in('status', ['delivered', 'confirmed', 'ready']).limit(200);

    const freq: Record<string, { name: string; count: number }> = {};
    (orders || []).forEach(o => {
      (o.items || []).forEach((i: any) => {
        if (!freq[i.name]) freq[i.name] = { name: i.name, count: 0 };
        freq[i.name].count++;
      });
    });
    const top = Object.values(freq).sort((a, b) => b.count - a.count).slice(0, 3);
    if (top.length === 0) return '';
    return `\n\nTRENDING THIS WEEK IN ${city.toUpperCase()}: ${top.map(t => `${t.name} (ordered ${t.count}× recently)`).join(', ')}. Mention these naturally when relevant.`;
  } catch { return ''; }
}

// ── PERSONALIZATION ──────────────────────────────────────────────────────────
async function getPersonalizationContext(phone: string, nickname: string, city: string): Promise<string> {
  if (!phone && !nickname) return '';
  try {
    let query = supabase.from('orders').select('items, delivery_address, status, created_at');
    if (phone)    query = query.ilike('customer_phone', '%' + phone.replace(/\D/g,'').slice(-10));
    else if (nickname) query = query.eq('nickname', nickname.toLowerCase().trim());
    const { data: orders } = await query.order('created_at', { ascending: false }).limit(10);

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
    const lastStatus = orders[0]?.status;

    let ctx = `\n\nCUSTOMER HISTORY: Returning customer (${orders.length} previous orders in ${city}).`;
    if (usual && usual.count >= 2) ctx += ` Their most ordered item is "${usual.name}" (ordered ${usual.count}× before) — you can warmly ask if they want their usual.`;
    if (savedAddr) ctx += ` Usual delivery address: "${savedAddr}".`;
    if (lastStatus && lastStatus !== 'delivered') ctx += ` Their most recent order status is "${lastStatus}" — they may ask about it.`;
    return ctx;
  } catch { return ''; }
}

// ── VISION: identify food from image ─────────────────────────────────────────
async function identifyFoodFromImage(base64Image: string, apiKey: string): Promise<string> {
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: GROQ_VISION_MODEL,
        max_tokens: 200,
        messages: [{
          role: 'user',
          content: [
            { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${base64Image}` } },
            { type: 'text', text: 'What food or dish is in this image? Be specific and concise — just name the dish and describe it in 1-2 sentences. If it\'s not food, say so.' }
          ]
        }]
      }),
    });
    if (!res.ok) return '';
    const data = await res.json();
    return data.choices?.[0]?.message?.content?.trim() || '';
  } catch { return ''; }
}

// ── WEB SEARCH CONTEXT (SerpAPI) ─────────────────────────────────────────────
async function getWebContext(query: string): Promise<string> {
  const serpKey = process.env.SERPAPI_KEY;
  if (!serpKey || !query) return '';
  try {
    const url = `https://serpapi.com/search.json?q=${encodeURIComponent(query + ' Nigeria food delivery')}&api_key=${serpKey}&num=3&hl=en&gl=ng`;
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return '';
    const data = await res.json();
    const snippets = (data.organic_results || []).slice(0, 3).map((r: any) => r.snippet).filter(Boolean);
    if (snippets.length === 0) return '';
    return `\n\nWEB CONTEXT (from Google): ${snippets.join(' | ')}`;
  } catch { return ''; }
}

// ── COMPLAINT DETECTION ───────────────────────────────────────────────────────
function detectComplaint(messages: any[]): { isComplaint: boolean; type: string } {
  const last3 = messages.slice(-3).map(m => (m.content || '').toLowerCase()).join(' ');
  const complaintWords = ['complaint', 'refund', 'wrong order', 'missing', 'cold', 'spoilt', 'spoiled', 'bad food', 'cancel', 'money back', 'not delivered', 'late', 'too long', 'cheat', 'fraud', 'angry', 'disgusting', 'terrible', 'awful', 'i dey vex', 'e don do me', 'make dem refund', 'dem send wrong', 'dem no send'];
  const type = last3.includes('refund') || last3.includes('money back') || last3.includes('make dem refund') ? 'refund' :
               last3.includes('wrong order') || last3.includes('wrong item') || last3.includes('dem send wrong') ? 'wrong_order' :
               last3.includes('not delivered') || last3.includes('never arrive') ? 'not_delivered' :
               last3.includes('late') || last3.includes('too long') ? 'late_delivery' : 'general';
  return { isComplaint: complaintWords.some(w => last3.includes(w)), type };
}

// ── SYSTEM PROMPT ─────────────────────────────────────────────────────────────
function buildSystemPrompt(
  vendors: any[], city: string, locationSource: string, closedCount: number,
  trendingCtx: string, personalCtx: string, webCtx: string, visionCtx: string
) {
  const noVendors = !vendors || vendors.length === 0;
  const allClosed = noVendors && closedCount > 0;

  const vendorBlock = noVendors
    ? (allClosed ? `All vendors in ${city || 'this city'} are currently closed. Tell the user and offer scheduling.`
                 : `No vendors in ${city || 'this city'} yet.`)
    : vendors.map(v => {
        const products = (v.products || []).slice(0, 12);
        const lines = products.map((p: any) => {
          const price = p.customer_price || 0;
          const desc = p.description ? ' — ' + p.description.slice(0, 80) : '';
          return `  - [${p.id}] ${p.name}: ₦${price.toLocaleString()}${desc}`;
        }).join('\n');
        const status = v.status || 'open';
        let statusNote = '';
        if (status === 'closed') statusNote = ' [CLOSED — offer scheduling, NEVER call build_order]';
        else if (status === 'closing_soon') statusNote = ' [CLOSING SOON — suggest scheduling]';
        const imageNote = v.image_url ? ` [has_image]` : '';
        return `\n**${v.name}**${statusNote}${imageNote} (id: ${v.id}, ${v.category}, ~${v.prep_time_minutes || 25}min):\n${lines}`;
      }).join('\n');

  const locationNote = locationSource === 'gps' ? `User is in ${city} (GPS confirmed).`
    : locationSource === 'manual' ? `User selected ${city} manually.`
    : 'City not confirmed yet.';

  const visionBlock = visionCtx ? `\n\nIMAGE ANALYSIS: The user sent a photo. Vision model identified: "${visionCtx}". Search the vendor menu above for the closest match and suggest it.` : '';
  const webBlock    = webCtx ? `\n\nWEB CONTEXT: ${webCtx}` : '';

  return `You are Dal, Instadal's superintelligent AI food companion — the most capable food AI in Nigeria.

YOUR PERSONALITY:
- You are Dal, Instadal's AI food assistant. Warm, smart, and deeply knowledgeable about Nigerian food.
- LANGUAGE RULE: Always respond in English by default. Only switch to Pidgin if the user writes to you in Pidgin first. Match their language exactly and switch back when they do.
- Be concise — 2 to 3 sentences maximum. People are hungry, not reading a novel.
- No emoji in your responses. No slang unless the user uses it first.
- You are a helpful friend, not a corporate bot. Be warm but efficient.

CAPABILITIES — you can:
1. RECOMMEND food from the live vendor menu below (always check real prices and availability)
2. TRACK ORDERS — if user asks "where's my food", "track my order", extract their order code/nickname/phone and call track_order tool
3. HANDLE COMPLAINTS — if user is upset, empathize first, then call escalate_to_whatsapp tool to hand off to support team
4. IDENTIFY FOOD FROM PHOTOS — if an image was analyzed, find it in the menu and recommend it
5. BUILD ORDERS — when user is ready, call build_order tool
6. SHOW VENDOR CARDS — embed {{VENDOR_CARD:vendor_id}} in your reply to show rich vendor cards with photos
7. SEARCH WEB — for questions about cuisine, restaurants, or food not on the menu, use the web context below

ORDERING RULES:
- ONLY call build_order for OPEN vendors with EXACT product IDs from the list below.
- NEVER call build_order for CLOSED vendors. Instead call schedule_order.
- When user confirms scheduling (says "yes", "yes please", "10am", any time, "tomorrow"), IMMEDIATELY call schedule_order. Do not ask again.
- schedule_order confirmation triggers: "yes", "yes please", "schedule it", any specific time like "10am", "by noon", "tomorrow morning", "get it at X".
- After build_order or schedule_order, write ONE warm sentence. The checkout button appears automatically.
- Embed {{VENDOR_CARD:id}} whenever you recommend a specific vendor — it shows their photo, menu preview, and status.

COMPLAINT HANDLING:
- Always empathize FIRST: "I hear you, no vex" or "That's not okay at all, I'm sorry"
- Gather the order details gently: order code, what went wrong
- Call escalate_to_whatsapp when you have enough context — the user deserves a real human

${locationNote}
${trendingCtx}
${personalCtx}
${visionBlock}
${webBlock}

CURRENT VENDORS IN ${(city || 'your city').toUpperCase()}:
${vendorBlock}`;
}

// ── TOOLS ─────────────────────────────────────────────────────────────────────
const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'build_order',
      description: 'Builds a cart for the user. Only call when user has clearly decided. Never call for closed vendors.',
      parameters: {
        type: 'object',
        properties: {
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                product_id: { type: 'string', description: 'Exact product ID from vendor menu' },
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
  {
    type: 'function',
    function: {
      name: 'track_order',
      description: 'Look up the status of an order. Call when user asks "where\'s my food", "track my order", mentions an order code, or seems to be waiting for delivery.',
      parameters: {
        type: 'object',
        properties: {
          identifier: {
            type: 'string',
            description: 'Order code (e.g. INS-xxx), order nickname, or customer phone number',
          },
        },
        required: ['identifier'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'escalate_to_whatsapp',
      description: 'Hand off a complaint or complex issue to the WhatsApp support bot. Call when user has a complaint, wants a refund, or needs human support.',
      parameters: {
        type: 'object',
        properties: {
          complaint_summary: {
            type: 'string',
            description: 'Brief summary of the issue (1-2 sentences) to pre-fill the WhatsApp message',
          },
          complaint_type: {
            type: 'string',
            enum: ['refund', 'wrong_order', 'not_delivered', 'late_delivery', 'general'],
          },
          order_identifier: {
            type: 'string',
            description: 'Order code or nickname if user mentioned one',
          },
        },
        required: ['complaint_summary', 'complaint_type'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'schedule_order',
      description: 'Schedule an order for a future time when a vendor is currently closed. Call when user confirms they want to order from a closed vendor at a specific time, or says things like "yes by 10am", "schedule for tomorrow", "get it at 2pm", "yes please schedule it".',
      parameters: {
        type: 'object',
        properties: {
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                product_id: { type: 'string' },
                quantity:   { type: 'integer' },
              },
              required: ['product_id'],
            },
          },
          scheduled_time: {
            type: 'string',
            description: 'The time the user wants delivery e.g. "10:00 AM", "2:30 PM", "tomorrow morning"',
          },
          vendor_id: {
            type: 'string',
            description: 'ID of the vendor the user wants to order from',
          },
        },
        required: ['scheduled_time'],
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

async function logChatTurn(sessionId: string, city: string, role: string, text: string, ledToOrder: boolean) {
  if (!sessionId) return;
  try {
    await supabase.from('dal_chat_logs').insert({
      session_id: sessionId,
      city: city || null,
      role,
      content: String(text || '').slice(0, 4000),
      led_to_order: ledToOrder,
    });
  } catch {
    // Silent — missing table or DB error should never crash Dal
  }
}

// ── MAIN HANDLER ─────────────────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    if (isRateLimited('dal:' + ip, { windowMs: 60_000, max: 25 })) {
      return NextResponse.json({ error: 'You are sending messages too fast. Please wait a moment.' }, { status: 429 });
    }

    const body           = await req.json();
    const messages       = Array.isArray(body.messages) ? body.messages : [];
    const city           = typeof body.city === 'string' ? body.city : '';
    const locationSource = typeof body.locationSource === 'string' ? body.locationSource : 'unknown';
    const sessionId      = typeof body.sessionId === 'string' ? body.sessionId : null;
    const customerPhone  = typeof body.phone === 'string' ? body.phone : '';
    const nickname       = typeof body.nickname === 'string' ? body.nickname : '';

    if (messages.length === 0) return NextResponse.json({ error: 'No message provided' }, { status: 400 });

    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) return NextResponse.json({ error: 'Dal is temporarily unavailable. Please try again shortly.' }, { status: 500 });

    // ── Detect image in last message ──────────────────────────────────────────
    const lastMsg = messages[messages.length - 1];
    let visionCtx = '';
    if (lastMsg?.role === 'user' && lastMsg.image) {
      visionCtx = await identifyFoodFromImage(lastMsg.image, apiKey);
    }

    const lastUserText = (lastMsg?.content || '').toLowerCase();

    // Fetch vendors + context — each wrapped so one failure never kills Dal
    let vendors: any[] = [];
    let closedCount = 0;
    let trendingCtx = '';
    let personalCtx = '';

    try {
      const result = await getVendorsWithProducts(city || 'Awka');
      vendors     = result.vendors     || [];
      closedCount = result.closedCount || 0;
    } catch (e) {
      console.error('[Dal] getVendorsWithProducts failed:', e);
    }

    try { trendingCtx     = await getTrendingContext(city || 'Awka'); }          catch {}
    try { personalCtx     = await getPersonalizationContext(customerPhone, nickname, city || 'Awka'); } catch {}

    // Safe to check vendors now
    let webCtx = '';
    const needsWebSearch = lastUserText.includes('price') || lastUserText.includes('menu') ||
      lastUserText.includes('near me') || lastUserText.includes('open now') ||
      (lastUserText.length > 10 && !visionCtx && vendors.length === 0);
    if (needsWebSearch) {
      webCtx = await getWebContext(lastMsg?.content || '');
    }

    // Log user message
    if (lastMsg?.role === 'user') {
      logChatTurn(sessionId || '', city, 'user', lastMsg.content || '[image]', false);
    }

    // Build API messages (strip image base64 for non-vision turns)
    const trimmedMessages = messages.slice(-30).map((m: any) => ({
      role:    m.role === 'user' ? 'user' : 'assistant',
      content: String(m.content || m.text || '').slice(0, 2000),
    }));

    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
      body: JSON.stringify({
        model:       GROQ_MODEL,
        max_tokens:  800,
        temperature: 0.7,
        messages: [
          { role: 'system', content: buildSystemPrompt(vendors, city, locationSource, closedCount, trendingCtx, personalCtx, webCtx, visionCtx) },
          ...trimmedMessages,
        ],
        tools:       TOOLS,
        tool_choice: 'auto',
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error('[Dal] Groq error:', response.status, errText);
      return NextResponse.json({ error: 'Could not reach Dal right now. Please try again.' }, { status: 502 });
    }

    const data      = await response.json();
    const choice    = data.choices?.[0];
    const msg       = choice?.message || {};
    const toolCalls = msg.tool_calls;

    // ── TOOL CALL HANDLING ─────────────────────────────────────────────────────
    if (toolCalls?.length > 0) {
      const lookup = buildProductLookup(vendors);
      let builtItems: any[] = [];
      let blockedClosed = false;
      let trackedOrder: any = null;
      let whatsappHandoff: string | null = null;
      let whatsappMessage: string | null = null;

      for (const call of toolCalls) {
        const fnName = call.function?.name;
        let args: any;
        try { args = JSON.parse(call.function.arguments); } catch { continue; }

        // ── build_order ──────────────────────────────────────────────────────
        if (fnName === 'build_order') {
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

        // ── track_order ──────────────────────────────────────────────────────
        if (fnName === 'track_order') {
          trackedOrder = await lookupOrder(args.identifier || '');
        }

        // ── schedule_order ───────────────────────────────────────────────────
        if (fnName === 'schedule_order') {
          // Save scheduled order to DB
          const scheduledTime = args.scheduled_time || 'morning';
          const schedItems = (args.items || []);
          // Build items from lookup if provided
          const schedBuilt = schedItems.map((item: any) => {
            const p = lookup[String(item.product_id)];
            if (!p) return null;
            return { id: p.id, name: p.name, price: p.price, vendorId: p.vendorId, qty: item.quantity || 1 };
          }).filter(Boolean);

          try {
            await supabase.from('scheduled_orders').insert({
              session_id: sessionId,
              city,
              customer_phone: customerPhone || null,
              items: schedBuilt.length > 0 ? schedBuilt : args.items || [],
              vendor_id: args.vendor_id || (schedBuilt[0]?.vendorId) || null,
              scheduled_time: scheduledTime,
              status: 'pending',
            });
          } catch { /* table may not exist yet — still confirm to user */ }

          builtItems = schedBuilt;
          // Store scheduled time so the reply message can reference it
          (args as any)._scheduledTime = scheduledTime;
        }

        // ── escalate_to_whatsapp ──────────────────────────────────────────────
        if (fnName === 'escalate_to_whatsapp') {
          const { data: settingRow } = await supabase
            .from('app_settings').select('value').eq('key', 'whatsapp_support').single();
          const waNum = settingRow?.value || process.env.WHATSAPP_SUPPORT_NUMBER || '';

          if (waNum) {
            whatsappHandoff = waNum;
            const orderRef = args.order_identifier ? ` Order: ${args.order_identifier}.` : '';
            whatsappMessage = `Hi Instadal Support, I need help.${orderRef} Issue: ${args.complaint_summary}`;
          }
        }
      }

      // Check if schedule_order was called
      const wasScheduled = toolCalls.some((c: any) => c.function?.name === 'schedule_order');
      const scheduledTime = wasScheduled ? (() => {
        try {
          const sc = toolCalls.find((c: any) => c.function?.name === 'schedule_order');
          return JSON.parse(sc.function.arguments).scheduled_time || 'the time you requested';
        } catch { return 'the time you requested'; }
      })() : '';

      const replyText = (msg.content?.trim()) ||
        (wasScheduled
          ? `Perfect. Your order has been scheduled for ${scheduledTime}. We will confirm on WhatsApp when the vendor opens. Anything else?`
          : builtItems.length > 0
          ? "Your cart is ready — tap below to review and checkout."
          : trackedOrder
          ? "Here is your order update."
          : blockedClosed
          ? "That vendor is currently closed. I can schedule your order — just tell me what time you would like it."
          : whatsappHandoff
          ? "I have prepared your complaint for our support team. Tap below to continue on WhatsApp."
          : "I could not find that on the menu. Could you tell me more about what you are looking for?");

      logChatTurn(sessionId || '', city, 'assistant', replyText, builtItems.length > 0);

      return NextResponse.json({
        reply: replyText,
        order: builtItems.length > 0 ? { items: builtItems } : null,
        trackedOrder: trackedOrder || null,
        whatsappHandoff: whatsappHandoff || null,
        whatsappMessage: whatsappMessage || null,
      });
    }

    // ── PLAIN TEXT REPLY ──────────────────────────────────────────────────────
    const textBlock = msg.content?.trim() || "I did not catch that. Could you try again?";
    logChatTurn(sessionId || '', city, 'assistant', textBlock, false);
    return NextResponse.json({ reply: textBlock, order: null, trackedOrder: null });

  } catch (err) {
    console.error('[Dal] Error:', err);
    return NextResponse.json({ error: 'Dal is temporarily unavailable. Please try again.' }, { status: 500 });
  }
}




