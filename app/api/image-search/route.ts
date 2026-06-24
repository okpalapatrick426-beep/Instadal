export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { isRateLimited, getClientIp } from '@/lib/rateLimit';
import { getVendorsWithProducts } from '@/lib/storefrontData';

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/image-search
//
// User uploads a food/product image.
// Step 1: Send to Gemini Vision (free tier) → get food description + keywords
// Step 2: Search our product catalog for those keywords
// Step 3: Return matching products with vendor info
//
// Uses: Google Gemini 1.5 Flash (free, 15 requests/min)
// Env: GEMINI_API_KEY
// ─────────────────────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  if (isRateLimited('imgsearch:' + ip, { windowMs: 60_000, max: 5 })) {
    return NextResponse.json({ error: 'Too many image searches. Wait a moment.' }, { status: 429 });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return NextResponse.json({ error: 'Image search unavailable.' }, { status: 500 });

  let formData: FormData;
  try { formData = await req.formData(); }
  catch { return NextResponse.json({ error: 'Invalid image upload.' }, { status: 400 }); }

  const file = formData.get('image') as File | null;
  const city = (formData.get('city') as string) || 'Port Harcourt';

  if (!file) return NextResponse.json({ error: 'No image received.' }, { status: 400 });
  if (file.size > 5 * 1024 * 1024) return NextResponse.json({ error: 'Image too large (max 5MB).' }, { status: 413 });

  // Convert to base64 for Gemini
  const bytes = await file.arrayBuffer();
  const b64   = Buffer.from(bytes).toString('base64');
  const mime  = file.type || 'image/jpeg';

  // Ask Gemini to identify the food and give searchable keywords
  const geminiPrompt = `This is a food delivery app in Nigeria. Look at this image and:
1. Identify what food or product this is
2. List 3-5 search keywords that would help find this on a Nigerian food menu (e.g. "jollof rice", "suya", "shawarma", "chicken")
3. Give a one-sentence description

Respond ONLY in JSON: { "name": "...", "keywords": ["...", "..."], "description": "..." }`;

  try {
    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{
            parts: [
              { text: geminiPrompt },
              { inline_data: { mime_type: mime, data: b64 } },
            ],
          }],
          generationConfig: { maxOutputTokens: 200, temperature: 0.2 },
        }),
      }
    );

    if (!geminiRes.ok) {
      return NextResponse.json({ error: 'Could not identify image. Try a clearer photo.' }, { status: 502 });
    }

    const geminiData = await geminiRes.json();
    const rawText = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    
    let identified: { name: string; keywords: string[]; description: string };
    try {
      const clean = rawText.replace(/```json|```/g, '').trim();
      identified  = JSON.parse(clean);
    } catch {
      // Fallback: use raw text as keyword
      identified = { name: rawText.slice(0, 50), keywords: [rawText.slice(0, 30)], description: rawText.slice(0, 100) };
    }

    // Search our product catalog for matches
    const { vendors } = await getVendorsWithProducts(city);
    const matches: any[] = [];

    for (const vendor of vendors) {
      for (const product of (vendor.products || [])) {
        const haystack = `${product.name} ${product.description || ''}`.toLowerCase();
        const hit = identified.keywords.some((kw: string) =>
          haystack.includes(kw.toLowerCase().trim())
        );
        if (hit) {
          matches.push({
            id:          product.id,
            name:        product.name,
            price:       product.customer_price,
            description: product.description,
            image_urls:  product.image_urls,
            vendor: {
              id:     vendor.id,
              name:   vendor.name,
              status: vendor.status,
              prep_time_minutes: vendor.prep_time_minutes,
            },
          });
        }
      }
    }

    // Sort open vendors first
    matches.sort((a, b) => {
      const score = (s: string) => s === 'open' ? 2 : s === 'closing_soon' ? 1 : 0;
      return score(b.vendor.status) - score(a.vendor.status);
    });

    return NextResponse.json({
      identified,
      matches: matches.slice(0, 10),
      total: matches.length,
    });

  } catch (err: any) {
    console.error('[ImageSearch] Error:', err.message);
    return NextResponse.json({ error: 'Image search failed. Please try again.' }, { status: 500 });
  }
}
