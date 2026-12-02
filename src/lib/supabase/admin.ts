import { createClient } from "@supabase/supabase-js";
import { resolveSupabasePrivilegedKey } from "./privileged-key";

/** Server-only elevated client. Never import this module into a browser component. */
export function getSupabaseAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = resolveSupabasePrivilegedKey({
    VERCEL_ENV: process.env.VERCEL_ENV,
    SUPABASE_TEST_SERVICE_ROLE_KEY: process.env.SUPABASE_TEST_SERVICE_ROLE_KEY,
    SUPABASE_PROD_SECRET_KEY: process.env.SUPABASE_PROD_SECRET_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  });
  if (!url || !key) return null;

  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
