import { createClient } from '@supabase/supabase-js';

// ─────────────────────────────────────────────────────────────────────────────
// SECURITY NOTE:
//
// Previously: NEXT_PUBLIC_SUPABASE_URL
// Now:        SUPABASE_URL  (no NEXT_PUBLIC_ prefix)
//
// NEXT_PUBLIC_ variables are embedded into the client-side JavaScript bundle
// at build time by Next.js. Since ALL our Supabase calls happen exclusively
// in server-side API routes (never in client components), the URL does not
// need to be public. Removing NEXT_PUBLIC_ keeps the URL server-only.
//
// ACTION REQUIRED in Vercel:
//   1. Add env var:  SUPABASE_URL = <your supabase project URL>
//   2. You can keep NEXT_PUBLIC_SUPABASE_URL too during transition — or rename.
//   3. The SUPABASE_SERVICE_ROLE_KEY is already correctly non-public.
//
// This client is ONLY imported in /app/api/** routes, never in client
// components, so this change is safe and correct.
// ─────────────────────────────────────────────────────────────────────────────

const supabaseUrl     = process.env.SUPABASE_URL;
const supabaseService = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseService) {
  // Loud error at startup so misconfiguration is caught immediately,
  // rather than producing mysterious 500s at runtime.
  console.error(
    '[Instadal] Missing Supabase env vars. ' +
    'Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in your environment.'
  );
}

export const supabase = createClient(supabaseUrl, supabaseService);
