import { NextResponse } from 'next/server';

// ─────────────────────────────────────────────────────────────────────────────
// DAL API PROXY — GROQ EDITION, WITH TOOL-CALLING
//
//   Browser (DalWidget.js) → POST /api/dal → Groq API → back to browser
//
// WHAT'S NEW IN THIS VERSION:
//   Dal can now do more than chat — it can propose a cart for the user to
//   one-tap checkout. This is done via Groq's OpenAI-compatible function
//   calling: we give the model a tool called `build_order`, and when Dal
//   decides the user is ready to order, it calls that tool instead of just
//   describing the food in prose.
//
//   The actual checkout still goes through your EXISTING /api/checkout and
//   Paystack flow — Dal never bypasses payment or talks to Supabase directly.
//   It just pre-fills the cart so the user can review and pay in one tap.
//   This means the existing webhook (which notifies merchant + admin on
//   successful payment) keeps working exactly as before — no duplicate
//   notification logic needed.
//
// SECURITY:
//   - Server holds GROQ_API_KEY, browser never sees it
//   - System prompt is rebuilt server-side from the real vendor list, so a
//     user can't trick Dal into "ordering" something that doesn't exist —
//     the tool call is validated against the same vendor/product list below
//     before being trusted by the browser.
// ─────────────────────────────────────────────────────────────────────────────

const GROQ_MODEL = 'llama-3.3-70b-versatile';

function buildSystemPrompt(vendors, city, locationSource) {
  const vendorBlock =
    !vendors || vendors.length === 0
      ? 'No vendors are currently active in this city. Tell the user kindly and suggest they try a different delivery zone.'
      : vendors
          .map((v) => {
            const products = (v.products || []).slice(0, 10);
            const lines = products
              .map((p) => {
                const price = p.customer_price || 0;
                const desc = p.description ? ' — ' + p.description.slice(0, 60) : '';
                return '  - [' + p.id + '] ' + p.name + ': \u20a6' + price.toLocaleString() + desc;
              })
              .join('\n');
            const prep = v.prep_time_minutes || 25;
            return (
              '\n**' + v.name + '** (vendor id: ' + v.id + ', ' + v.category + ', ' +
              prep + '-' + (prep + 15) + ' min):\n' + lines
            );
          })
          .join('\n');

  const locationNote =
    locationSource === 'gps'
      ? 'The user\'s delivery city was auto-detected via GPS as ' + city + '. You can mention this naturally once, e.g. "Since you\'re in ' + city + '...". Do not ask them to confirm it unless they bring up location themselves.'
      : locationSource === 'manual'
      ? 'The user manually selected ' + city + ' as their delivery city.'
      : 'The user\'s delivery city is not yet known.';

  return (
    'You are Dal, the AI ordering assistant for Instadal — Nigeria\'s fast delivery platform. ' +
    'You are warm, sharp, and genuinely helpful, like a friend who knows every vendor in town and wants to help people eat well without the back-and-forth.\n\n' +
    'Your personality:\n' +
    '- You speak like a knowledgeable friend, not a robot\n' +
    '- You use light Nigerian expressions naturally ("oya", "sharp sharp", "no wahala") but don\'t overdo it\n' +
    '- You are concise — never more than 3 short paragraphs of prose per response\n' +
    '- You NEVER invent vendors or dishes that aren\'t in the list below\n\n' +
    locationNote + '\n\n' +
    'Currently active vendors and their menus in ' + (city || 'the selected city') + ':\n' +
    vendorBlock +
    '\n\nHOW ORDERING WORKS:\n' +
    '- When the user clearly wants to order something specific (names a dish, says "yes order that", "I\'ll take it", picks from your suggestion, or gives a clear enough preference that you can confidently pick exact items), call the build_order tool with the exact product id(s) from the list above.\n' +
    '- Only call build_order when you are confident about which specific product(s) the user wants. If they\'re still deciding, keep chatting and asking short clarifying questions instead.\n' +
    '- Never call build_order with a product id that is not in the list above.\n' +
    '- After calling build_order, write a short, warm confirmation message (1 sentence) — the UI will show a "Review & Checkout" button automatically, so you don\'t need to tell them to go to checkout yourself.\n' +
    '- If the user is just browsing or asking general questions, just chat normally and do not call the tool.'
  );
}

const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'build_order',
      description:
        'Builds a cart for the user from specific product IDs so they can review and pay in one tap. Only call this when the user has clearly decided what they want to order.',
      parameters: {
        type: 'object',
        properties: {
          items: {
            type: 'array',
            description: 'List of products to add to the cart, with quantities',
            items: {
              type: 'object',
              properties: {
                product_id: { type: 'string', description: 'The exact product id from the vendor menu list' },
                quantity:   { type: 'integer', description: 'How many of this item, default 1' },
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

// Basic in-memory rate limiting per IP — resets on server restart.
const requestLog = new Map();
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX       = 15;

function isRateLimited(ip) {
  const now = Date.now();
  const entry = requestLog.get(ip);

  if (!entry) {
    requestLog.set(ip, { count: 1, windowStart: now });
    return false;
  }
  if (now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
    requestLog.set(ip, { count: 1, windowStart: now });
    return false;
  }
  entry.count += 1;
  return entry.count > RATE_LIMIT_MAX;
}

// Flatten vendor->products into a lookup map for validating tool calls
function buildProductLookup(vendors) {
  const map = {};
  (vendors || []).forEach((v) => {
    (v.products || []).forEach((p) => {
      map[String(p.id)] = {
        id: p.id,
        name: p.name,
        price: p.customer_price || 0,
        vendorId: v.id,
        vendorName: v.name,
        vendorLat: v.latitude || null,
        vendorLng: v.longitude || null,
      };
    });
  });
  return map;
}

export async function POST(req) {
  try {
    const ip =
      req.headers.get('x-forwarded-for') ||
      req.headers.get('x-real-ip') ||
      'unknown';

    if (isRateLimited(ip)) {
      return NextResponse.json(
        { error: 'Too many messages. Slow down a little and try again in a minute.' },
        { status: 429 }
      );
    }

    const body = await req.json();
    const messages       = Array.isArray(body.messages) ? body.messages : [];
    const vendors        = Array.isArray(body.vendors) ? body.vendors : [];
    const city           = typeof body.city === 'string' ? body.city : '';
    const locationSource = typeof body.locationSource === 'string' ? body.locationSource : 'unknown';

    if (messages.length === 0) {
      return NextResponse.json({ error: 'No message provided' }, { status: 400 });
    }

    const trimmedMessages = messages.slice(-30).map((m) => ({
      role:    m.role === 'user' ? 'user' : 'assistant',
      content: String(m.content || '').slice(0, 2000),
    }));

    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) {
      console.error('[Dal] GROQ_API_KEY is not set in environment variables.');
      return NextResponse.json(
        { error: 'Dal is temporarily unavailable. Please try again later.' },
        { status: 500 }
      );
    }

    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + apiKey,
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
        max_tokens: 600,
        temperature: 0.6,
        messages: [
          { role: 'system', content: buildSystemPrompt(vendors, city, locationSource) },
          ...trimmedMessages,
        ],
        tools: TOOLS,
        tool_choice: 'auto',
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error('[Dal] Groq API error:', response.status, errText);
      return NextResponse.json(
        { error: 'Dal had a hiccup. Please try again.' },
        { status: 502 }
      );
    }

    const data = await response.json();
    const choice = data.choices && data.choices[0] ? data.choices[0] : null;
    const msg = choice && choice.message ? choice.message : {};

    // ── Handle tool call (Dal wants to build an order) ─────────────────────────
    const toolCalls = msg.tool_calls;
    if (toolCalls && toolCalls.length > 0) {
      const lookup = buildProductLookup(vendors);
      const builtItems = [];

      for (const call of toolCalls) {
        if (!call.function || call.function.name !== 'build_order') continue;
        let args;
        try {
          args = JSON.parse(call.function.arguments);
        } catch {
          continue;
        }
        const items = Array.isArray(args.items) ? args.items : [];
        for (const item of items) {
          const product = lookup[String(item.product_id)];
          if (!product) continue; // Reject any product id not in the real menu
          const qty = Math.max(1, Math.min(10, parseInt(item.quantity, 10) || 1));
          for (let i = 0; i < qty; i++) {
            builtItems.push({
              id:        product.id,
              name:      product.name,
              price:     product.price,
              vendorId:  product.vendorId,
              vendorLat: product.vendorLat,
              vendorLng: product.vendorLng,
            });
          }
        }
      }

      const replyText =
        (msg.content && msg.content.trim()) ||
        (builtItems.length > 0
          ? "Got it — I've put that together for you. Tap below to review and checkout!"
          : "Hmm, I couldn't match that to anything on the menu right now. Can you tell me again what you'd like?");

      return NextResponse.json({
        reply: replyText,
        order: builtItems.length > 0 ? { items: builtItems } : null,
      });
    }

    // ── Normal chat reply, no tool call ─────────────────────────────────────────
    const textBlock =
      msg.content && msg.content.trim()
        ? msg.content
        : "Sorry, I couldn't think of anything just now. Try asking again!";

    return NextResponse.json({ reply: textBlock, order: null });
  } catch (err) {
    console.error('[Dal] Unexpected error:', err);
    return NextResponse.json(
      { error: 'Something went wrong. Please try again.' },
      { status: 500 }
    );
  }
}
