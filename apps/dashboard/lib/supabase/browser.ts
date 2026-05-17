"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let cached: SupabaseClient | null = null;

export function getBrowserSupabase(): SupabaseClient {
  if (cached) return cached;

  const config = readBrowserSupabaseConfig();

  if (!config) {
    throw new Error(
      "Supabase browser env missing: need NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.",
    );
  }

  cached = createClient(config.url, config.key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cached;
}

export function getOptionalBrowserSupabase(): SupabaseClient | null {
  return readBrowserSupabaseConfig() ? getBrowserSupabase() : null;
}

function readBrowserSupabaseConfig(): { url: string; key: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  return url && key ? { url, key } : null;
}
