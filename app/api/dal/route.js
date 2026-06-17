import { NextResponse } from 'next/server';

// ─────────────────────────────────────────────────────────────────────────────
// DAL API PROXY — GROQ EDITION (FREE)
//
// Dal's chat widget runs in the browser, but it must never hold the
// GROQ_API_KEY client-side — that would expose your key to anyone who opens
// DevTools. This route is the safe middle layer:
//
//   Browser (DalWidget.js) → POST /api/dal → Groq API → back to browser
//
// WHY GROQ:
//   - Free tier, no card required to start
//   - Runs Llama 3.3 70B — strong enough to follow strict grounding rules
//   - Extremely fast inference (built on custom hardware, not GPUs)
//   - OpenAI-compatible API shape, so swapping providers later is a 5-line change
//
// The key lives only in this server-side file, read from process.env.
// The browser never sees it.
//
// We also rebuild the system prompt here (not trust one sent from the
// client) so a malicious user can't override Dal's vendor-grounding rules
// by tampering with the request body.
// ─────────────────────────────────────────────────────────────────────────────

const GROQ_MODEL = 'llama-3.3-70b-versatile';

function buildSystemPrompt(vendors, city) {
  const vendorBlock =
    !vendors || vendors.length === 0
      ? 'No vendors are currently active in this city. Tell the user kindly and suggest they try a different delivery zone.'
      : vendors
          .map((v) => {
            const products = (v.products || []).slice(0, 8);
            const lines = products
              .map((p) => {
                const price = p.customer_price || 0;
                const desc = p.description ? ' — ' + p.description.slice(0, 60) : '';
                return '  - ' + p.name + ': \u20a6' + price.toLocaleString() + desc;
              })
              .join('\n');
            const prep = v.prep_time_minutes || 25;
            return (
              '\n**' + v.name + '** (' + v.category + ', ' + prep + '-' + (prep + 15) + ' min):\n' + lines
            );
          })
          .join('\n');

  return (
    'You are Dal, the friendly AI food assistant for Instadal — Nigeria\'s fast delivery platform. ' +
    'You are warm, enthusiastic, and deeply knowledgeable about Nigerian food and the vendors on the platform.\n\n' +
    'Your personality:\n' +
    '- You speak like a knowledgeable friend who loves food, not a robot\n' +
    '- You use light Nigerian expressions naturally ("oya", "sharp sharp", "no wahala") but don\'t overdo it\n' +
    '- You are concise — never more than 3 short paragraphs per response\n' +
    '- You always end with a specific recommendation or a question that moves things forward\n' +
    '- You NEVER make up vendors or dishes that aren\'t in the list below. If asked about something not listed, say it\'s not available right now.\n\n' +
    'Currently active vendors and their menus in ' + (city || 'the selected city') + ':\n' +
    vendorBlock +
    '\n\nWhen recommending dishes:\n' +
    '- Always mention the price\n' +
    '- Always mention the vendor name\n' +
    '- If you recommend something, tell them to tap the vendor card on the homepage to order\n' +
    '- If they describe a mood or craving, match it to something real from the list above\n' +
    '- If they have a budget, only recommend things within it\n\n' +
    'Keep responses short, specific, and actionable. You\'re here to help them eat, not to chat endlessly.'
  );
}

// Basic in-memory rate limiting per IP — resets on server restart.
// Prevents one user from hammering your Groq free-tier quota via this endpoint.
const requestLog = new Map();
const RATE_LIMIT_WINDOW_MS = 60 * 1000; // 1 minute
const RATE_LIMIT_MAX       = 15;        // 15 messages per minute per IP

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
  if (entry.count > RATE_LIMIT_MAX) return true;
  return false;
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
    const messages = Array.isArray(body.messages) ? body.messages : [];
    const vendors   = Array.isArray(body.vendors) ? body.vendors : [];
    const city      = typeof body.city === 'string' ? body.city : '';

    if (messages.length === 0) {
      return NextResponse.json({ error: 'No message provided' }, { status: 400 });
    }

    // Cap message count and content length to keep token usage predictable
    const trimmedMessages = messages.slice(-20).map((m) => ({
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

    // Groq uses the OpenAI-compatible chat completions format:
    // system prompt goes in the messages array with role "system",
    // not as a separate top-level field like Anthropic.
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + apiKey,
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
        max_tokens: 600,
        temperature: 0.7,
        messages: [
          { role: 'system', content: buildSystemPrompt(vendors, city) },
          ...trimmedMessages,
        ],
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
    const textBlock =
      data.choices &&
      data.choices[0] &&
      data.choices[0].message &&
      data.choices[0].message.content
        ? data.choices[0].message.content
        : "Sorry, I couldn't think of anything just now. Try asking again!";

    return NextResponse.json({ reply: textBlock });
  } catch (err) {
    console.error('[Dal] Unexpected error:', err);
    return NextResponse.json(
      { error: 'Something went wrong. Please try again.' },
      { status: 500 }
    );
  }
}
