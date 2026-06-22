import { createClient } from '@supabase/supabase-js';

// ─────────────────────────────────────────────────────────────────────────────
// Browser-side Supabase client — used ONLY for Realtime subscriptions.
//
// Uses the ANON key (NEXT_PUBLIC_) which is safe to expose in the browser.
// RLS on the `orders` and `order_slices` tables ensures anon users can only
// subscribe to the broadcast channel — they cannot read/write data directly.
//
// All data reads/writes still go through /api/admin/** routes which use the
// server-only service role client in lib/supabase.js.
//
// REQUIRED ENV VARS (add to Vercel):
//   NEXT_PUBLIC_SUPABASE_URL  — same URL as SUPABASE_URL, just made public
//   NEXT_PUBLIC_SUPABASE_ANON_KEY — from Supabase dashboard → Settings → API
// ─────────────────────────────────────────────────────────────────────────────

const url     = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const supabaseBrowser = createClient(url, anonKey, {
  realtime: {
    params: {
      eventsPerSecond: 10,
    },
  },
});
