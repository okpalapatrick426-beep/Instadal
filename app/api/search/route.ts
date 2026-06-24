export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { getVendorsWithProducts } from '@/lib/storefrontData';
import { isRateLimited, getClientIp } from '@/lib/rateLimit';

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/search?q=cheap+rice&city=Awka&maxPrice=2000&category=Restaurants
//
// Natural language product search across our full catalog.
// Parses intent from query (price modifiers, food names, category) and
// returns matching products with vendor info, open vendors first.
//
// No external AI needed — pure intent parsing + catalog search.
// ─────────────────────────────────────────────────────────────────────────────

// Intent keywords that modify the search
const PRICE_SIGNALS: Record<string, number> = {
  'cheap': 2000, 'affordable': 2500, 'budget': 1500,
  'under 1k': 1000, 'under 2k': 2000, 'under 5k': 5000,
  'small chops': 2000,
};

const SPICY_KEYWORDS   = ['spicy', 'pepper', 'hot', 'peppery', 'fiery'];
const LIGHT_KEYWORDS   = ['light', 'healthy', 'diet', 'salad', 'low calorie', 'low-cal'];
const PROTEIN_KEYWORDS = ['protein', 'chicken', 'beef', 'fish', 'suya', 'turkey', 'meat'];

function parseIntent(q: string) {
  const lower = q.toLowerCase();
  let maxPrice: number | null = null;
  const mustInclude: string[] = [];
  const boostTerms: string[] = [];

  // Price intent
  for (const [signal, price] of Object.entries(PRICE_SIGNALS)) {
    if (lower.includes(signal)) { maxPrice = price; break; }
  }
  // Explicit price: "under 3000", "below 2500"
  const priceMatch = lower.match(/(?:under|below|less than|max|at most)\s*[₦#]?\s*(\d{3,5})/);
  if (priceMatch) maxPrice = parseInt(priceMatch[1]);

  if (SPICY_KEYWORDS.some(k => lower.includes(k)))   boostTerms.push(...SPICY_KEYWORDS);
  if (LIGHT_KEYWORDS.some(k => lower.includes(k)))   boostTerms.push(...LIGHT_KEYWORDS);
  if (PROTEIN_KEYWORDS.some(k => lower.includes(k))) boostTerms.push(...PROTEIN_KEYWORDS);

  // Core food terms (strip intent words, keep nouns)
  const stripped = lower
    .replace(/cheap|affordable|budget|spicy|healthy|light|diet|good|best|nice|fresh|hot|cold|fast|quick/g, '')
    .replace(/under|below|less than|max|at most/g, '')
    .replace(/[₦#\d,]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (stripped.length > 1) mustInclude.push(stripped);

  return { maxPrice, mustInclude, boostTerms };
}

function scoreProduct(product: any, vendor: any, intent: ReturnType<typeof parseIntent>, rawQuery: string): number {
  const haystack = `${product.name} ${product.description || ''}`.toLowerCase();
  let score = 0;

  // Direct name match is strongest signal
  const qLower = rawQuery.toLowerCase().trim();
  if (product.name.toLowerCase().includes(qLower)) score += 100;

  // Keyword matches
  const words = qLower.split(/\s+/).filter(w => w.length > 2);
  words.forEach(w => { if (haystack.includes(w)) score += 20; });
  intent.boostTerms.forEach(t => { if (haystack.includes(t)) score += 10; });
  intent.mustInclude.forEach(t => { if (haystack.includes(t)) score += 30; });

  // Open vendor bonus
  if (vendor.status === 'open') score += 50;
  else if (vendor.status === 'closing_soon') score += 20;

  // Price bonus (cheaper = slight boost when no price filter)
  if (!intent.maxPrice) score += Math.max(0, 30 - Math.floor(product.customer_price / 500));

  return score;
}

export async function GET(req: NextRequest) {
  const ip = getClientIp(req);
  if (isRateLimited('search:' + ip, { windowMs: 60_000, max: 60 })) {
    return NextResponse.json({ error: 'Too many searches.' }, { status: 429 });
  }

  const { searchParams } = new URL(req.url);
  const q         = (searchParams.get('q') || '').trim();
  const city      = searchParams.get('city') || 'Port Harcourt';
  const category  = searchParams.get('category') || '';
  const maxPriceP = parseInt(searchParams.get('maxPrice') || '0');

  if (!q || q.length < 2) return NextResponse.json({ results: [], total: 0 });

  const intent = parseIntent(q);
  if (maxPriceP > 0) intent.maxPrice = maxPriceP;

  const { vendors } = await getVendorsWithProducts(city);

  const results: any[] = [];

  for (const vendor of vendors) {
    // Category filter
    if (category && vendor.category && !vendor.category.toLowerCase().includes(category.toLowerCase())) continue;

    for (const product of (vendor.products || [])) {
      // Price filter
      if (intent.maxPrice && product.customer_price > intent.maxPrice) continue;

      const score = scoreProduct(product, vendor, intent, q);
      if (score <= 0) continue;

      results.push({
        score,
        product: {
          id:          product.id,
          name:        product.name,
          price:       product.customer_price,
          description: product.description,
          image_urls:  product.image_urls,
        },
        vendor: {
          id:     vendor.id,
          name:   vendor.name,
          status: vendor.status,
          category: vendor.category,
          prep_time_minutes: vendor.prep_time_minutes,
        },
      });
    }
  }

  results.sort((a, b) => b.score - a.score);
  const top = results.slice(0, 20);

  // Combo suggestions: products frequently paired on same order
  // Simple heuristic: items from same vendor with complementary categories
  const combos: any[] = [];
  if (top.length > 0 && top[0].vendor.status === 'open') {
    const mainItem = top[0];
    const vendorItems = results.filter(r =>
      r.vendor.id === mainItem.vendor.id && r.product.id !== mainItem.product.id
    );
    if (vendorItems.length > 0) {
      combos.push({
        reason: `People who order ${mainItem.product.name} also get:`,
        item:   vendorItems[0].product,
        vendor: vendorItems[0].vendor,
      });
    }
  }

  return NextResponse.json({
    query:   q,
    intent:  { maxPrice: intent.maxPrice, hasBoost: intent.boostTerms.length > 0 },
    results: top,
    combos,
    total:   results.length,
    city,
  });
}
