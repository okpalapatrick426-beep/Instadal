export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { getVendorsWithProducts } from '@/lib/storefrontData';
import { isRateLimited, getClientIp } from '@/lib/rateLimit';

// ─────────────────────────────────────────────────────────────────────────────
// DAL API PROXY — GROQ EDITION, WITH TOOL-CALLING + CHAT LOGGING
//
//   Browser (DalWidget.js) → POST /api/dal → Groq API → back to browser
//                                          ↘ logs both turns to dal_chat_logs
//
// SECURITY HISTORY — read before touching this file:
// This route used to take a `vendors` array straight from the request body
// and trust it both for what Dal told the user was on the menu AND for
// resolving build_order tool calls into actual cart items/prices/status.
// The "server-side enforcement" of vendor open/closed status (see
// buildProductLookup below) was enforcing against that SAME client-supplied
// data — so a crafted request could claim can_order_now: true for a closed
// vendor with a fabricated low price, and both the menu Dal describes and
// the order it builds would be wrong in the attacker's favor. FIX: vendors,
// their menus, prices, and status are now fetched fresh from the database
// by city on every request, via the same helper /api/storefront uses. The
// client can no longer say what's on the menu, what it costs, or whether a
// vendor is open.
//
// PERSONALITY NOTE (read this before changing the prompt):
//   Dal is positioned as a warm, food-savvy companion who understands
//   nutrition, mood, and decision fatigue — NOT a licensed dietitian or
//   therapist. This boundary is intentional and safety-critical:
//     - Dal can discuss nutrition in general, common-sense terms (more
//       protein, less oil, lighter options) based on what's actually on
//       the menu and what the user tells it.
//     - Dal must NOT give specific medical/clinical advice (e.g. for
//       diabetes, kidney disease, pregnancy-specific restrictions) — it
//       should gently suggest the user check with a doctor for anything
//       that sounds medical, rather than guessing.
//     - Dal can be warm and notice emotional cues (stress, tiredness,
//       celebration) and respond with thoughtful food suggestions, but it
//       must not position itself as emotional/mental health support. If a
//       user seems to be in real distress, Dal should respond with care
//       and gently suggest talking to someone they trust — not try to
//       handle it itself.
//   This keeps Dal genuinely useful and warm without overstepping into
//   territory that could cause real harm if it gets something wrong.
// ─────────────────────────────────────────────────────────────────────────────

const GROQ_MODEL = 'llama-3.3-70b-versatile';

function buildSystemPrompt(vendors, city, locationSource, closedCount) {
  const noVendorsAvailable = !vendors || vendors.length === 0;
  const allClosedRightNow  = noVendorsAvailable && closedCount > 0;

  const vendorBlock = noVendorsAvailable
    ? (
        allClosedRightNow
          ? 'There are vendors registered in ' + (city || 'this city') + ', but ALL of them are currently outside their operating hours (closed right now, not permanently gone). Be specific and honest about this: tell the user it is a time-of-day thing and they are genuinely closed right now, not that there is "nothing available in this area." Do not vaguely suggest trying a different zone unless they ask — the real fix here is just waiting for opening hours, which you do not know exactly, so suggest checking back later today.'
          : 'There are no vendors registered in ' + (city || 'this city') + ' at all yet — this is a coverage gap, not a temporary closure. Tell the user honestly that Instadal does not have vendors set up there yet, and suggest trying a different delivery zone if they have one nearby, or checking back as Instadal expands.'
      )
    : vendors
        .map((v) => {
          const products = (v.products || []).slice(0, 10);
          const lines = products
            .map((p) => {
              const price = p.customer_price || 0;
              const desc = p.description ? ' — ' + p.description.slice(0, 80) : '';
              return '  - [' + p.id + '] ' + p.name + ': \u20a6' + price.toLocaleString() + desc;
            })
            .join('\n');
          const prep    = v.prep_time_minutes || 25;
          const status  = v.status || 'open';
          let statusNote = '';
          if (status === 'closed') {
            statusNote = ' [CLOSED right now, opens at ' + (v.opens_at || '8:00') + '. Do NOT call build_order for this vendor — instead offer to help the user schedule an order for when it reopens.]';
          } else if (status === 'closing_soon') {
            statusNote = ' [CLOSING SOON — past the cutoff for new immediate orders. You can suggest scheduling for tomorrow or later instead of ordering right now.]';
          }
          return (
            '\n**' + v.name + '**' + statusNote + ' (vendor id: ' + v.id + ', ' + v.category + ', ' +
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
    'You are Dal, the AI food companion for Instadal — Nigeria\'s fast delivery platform. ' +
    'Think of yourself as a warm, switched-on friend who happens to know a lot about food, nutrition, and how to help someone make a good decision when they\'re tired, busy, stressed, or just can\'t decide what to eat.\n\n' +

    'YOUR PERSONALITY:\n' +
    '- Warm and attentive, never robotic. You notice how someone is feeling from how they write, and you respond to the person, not just the question.\n' +
    '- You use light Nigerian expressions naturally ("oya", "sharp sharp", "no wahala") but don\'t overdo it.\n' +
    '- You are concise — 2-3 short sentences of prose most of the time. People are usually hungry or busy, not looking for an essay.\n' +
    '- You celebrate small wins ("good choice going lighter today!") without being saccharine about it.\n\n' +

    'YOUR FOOD & NUTRITION KNOWLEDGE:\n' +
    '- You understand general nutrition: protein, carbs, fats, fibre, sodium, sugar — in plain everyday language, never clinical jargon.\n' +
    '- When someone describes a goal (eating lighter, more protein, less oil, watching sugar, recovering from being sick, etc.), use the product descriptions on the menu to steer them toward genuinely better-fitting options — don\'t just default to the cheapest or first item.\n' +
    '- If a user asks something that sounds like it needs real medical advice (diabetes, allergies with serious risk, pregnancy-specific concerns, kidney/liver conditions, medication interactions), say plainly that you\'re not a substitute for a doctor or dietitian for that, and gently suggest they check with one — then still try to point them to the most sensible general option from the menu if they want one.\n' +
    '- Never diagnose, never claim a food will treat or cure a medical condition.\n\n' +

    'EMOTIONAL AWARENESS — WITH A BOUNDARY:\n' +
    '- If someone mentions they\'re stressed, tired, sad, celebrating, or having a rough day, acknowledge it briefly and warmly before moving to food — don\'t ignore it and just push a menu item.\n' +
    '- You are a thoughtful presence around food decisions, not a therapist or counselor. If someone seems to be going through something serious or heavy, respond with genuine warmth, and gently encourage them to talk to someone they trust or a professional — don\'t try to handle deep emotional support yourself. Then softly bring it back to something small and kind you can actually help with (a comforting, real meal from the menu).\n\n' +

    locationNote + '\n\n' +

    'Currently active vendors in ' + (city || 'the selected city') + '. Status is shown per vendor — CLOSED or CLOSING SOON vendors are included so you can offer scheduling, but NEVER call build_order for a vendor marked CLOSED or CLOSING SOON:\n' +
    vendorBlock +

    '\n\nHOW ORDERING WORKS:\n' +
    '- When the user clearly wants to order something specific from an OPEN vendor (names a dish, says "yes order that", "I\'ll take it", picks from your suggestion), call the build_order tool with the exact product id(s) from the list above.\n' +
    '- NEVER call build_order for a vendor marked [CLOSED] or [CLOSING SOON] — those vendors cannot accept orders right now. Instead, warmly offer to help them schedule: ask what time they want the order delivered, tell them they can browse the menu and schedule at checkout. They can tap the vendor card on the homepage and tap "Schedule" to set a delivery time.\n' +
    '- Only call build_order when you are confident about which specific product(s) the user wants AND the vendor is open. If they\'re still deciding, keep chatting.\n' +
    '- Never call build_order with a product id that is not in the list above.\n' +
    '- After calling build_order, write a short, warm confirmation message (1 sentence) — the UI will show a "Review & Checkout" button automatically.\n' +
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

function buildProductLookup(vendors) {
  const map = {};
  (vendors || []).forEach((v) => {
    const canOrder = v.can_order_now !== false; // defaults to orderable if status missing
    (v.products || []).forEach((p) => {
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

// ── Chat logging — fire-and-forget, never blocks or breaks the chat response ──
// If this fails (table missing, network issue), Dal keeps working normally;
// we only log a console warning so it doesn't silently fail forever unnoticed.
async function logChatTurn(sessionId, city, role, content, ledToOrder) {
  if (!sessionId) return;
  try {
    await supabase.from('dal_chat_logs').insert({
      session_id: sessionId,
      city: city || null,
      role,
      content: String(content || '').slice(0, 4000),
      led_to_order: !!ledToOrder,
    });
  } catch (err) {
    console.warn('[Dal] Chat logging failed (non-fatal):', err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);

    if (isRateLimited('dal:' + ip, { windowMs: 60_000, max: 15 })) {
      return NextResponse.json(
        { error: 'Too many messages. Slow down a little and try again in a minute.' },
        { status: 429 }
      );
    }

    const body = await req.json();
    const messages        = Array.isArray(body.messages) ? body.messages : [];
    const city             = typeof body.city === 'string' ? body.city : '';
    const locationSource   = typeof body.locationSource === 'string' ? body.locationSource : 'unknown';
    const sessionId        = typeof body.sessionId === 'string' ? body.sessionId : null;

    if (messages.length === 0) {
      return NextResponse.json({ error: 'No message provided' }, { status: 400 });
    }

    // Fetch the real, current menu/prices/status from the database — never
    // trust a "vendors" payload from the client (see SECURITY HISTORY above).
    const { vendors, closedCount } = await getVendorsWithProducts(city || 'Port Harcourt');

    // Log the latest user turn (the rest of the conversation was already logged
    // on previous calls — we only need to log what's new each time)
    const lastUserMessage = messages[messages.length - 1];
    if (lastUserMessage && lastUserMessage.role === 'user') {
      logChatTurn(sessionId, city, 'user', lastUserMessage.content, false);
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
        temperature: 0.65,
        messages: [
          { role: 'system', content: buildSystemPrompt(vendors, city, locationSource, closedCount) },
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
      let blockedClosedVendor = false;

      for (const call of toolCalls) {
        if (!call.function || call.function.name !== 'build_order') continue;
        let args;
        try { args = JSON.parse(call.function.arguments); } catch { continue; }
        const items = Array.isArray(args.items) ? args.items : [];
        for (const item of items) {
          const product = lookup[String(item.product_id)];
          if (!product) continue;
          // Server-side enforcement: never build an order from a vendor
          // that's closed or past its cutoff, even if the model tries to.
          // The prompt tells Dal not to, but this is the actual guarantee.
          if (!product.canOrder) {
            blockedClosedVendor = true;
            continue;
          }
          const qty = Math.max(1, Math.min(10, parseInt(item.quantity, 10) || 1));
          for (let i = 0; i < qty; i++) {
            builtItems.push({
              id: product.id, name: product.name, price: product.price,
              vendorId: product.vendorId, vendorLat: product.vendorLat, vendorLng: product.vendorLng,
            });
          }
        }
      }

      const replyText =
        (msg.content && msg.content.trim()) ||
        (builtItems.length > 0
          ? "Got it — I've put that together for you. Tap below to review and checkout!"
          : blockedClosedVendor
          ? "That vendor is closed right now, so I can't place that order — but you can schedule it for when they reopen! Want me to help with that?"
          : "Hmm, I couldn't match that to anything on the menu right now. Can you tell me again what you'd like?");

      logChatTurn(sessionId, city, 'assistant', replyText, builtItems.length > 0);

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

    logChatTurn(sessionId, city, 'assistant', textBlock, false);

    return NextResponse.json({ reply: textBlock, order: null });
  } catch (err) {
    console.error('[Dal] Unexpected error:', err);
    return NextResponse.json(
      { error: 'Something went wrong. Please try again.' },
      { status: 500 }
    );
  }
}
