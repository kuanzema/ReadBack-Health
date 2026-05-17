import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let cached: SupabaseClient | null = null;

export function getServerSupabase(): SupabaseClient {
  if (cached) return cached;

  const config = readServerSupabaseConfig();

  if (!config) {
    throw new Error(
      "Supabase server env missing: need SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SECRET_KEY).",
    );
  }

  cached = createClient(config.url, config.key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cached;
}

export function getOptionalServerSupabase(): SupabaseClient | null {
  return readServerSupabaseConfig() ? getServerSupabase() : null;
}

function readServerSupabaseConfig(): { url: string; key: string } | null {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;

  return url && key ? { url, key } : null;
}
