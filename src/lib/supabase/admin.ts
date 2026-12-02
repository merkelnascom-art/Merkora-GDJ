import { createClient } from "@supabase/supabase-js";
import { resolveSupabasePrivilegedKey } from "./privileged-key";

/** Server-only elevated client. Never import this module into a browser component. */
export function getSupabaseAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = resolveSupabasePrivilegedKey(process.env);
  if (!url || !key) return null;

  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
