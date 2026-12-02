export interface SupabasePrivilegedKeyEnvironment {
  VERCEL_ENV?: string;
  SUPABASE_TEST_SERVICE_ROLE_KEY?: string;
  SUPABASE_PROD_SECRET_KEY?: string;
  /** Temporary backwards-compatible fallback for existing Test Preview settings only. */
  SUPABASE_SERVICE_ROLE_KEY?: string;
}

/**
 * Selects a server-only Supabase credential by deployment environment.
 * Production never falls back to the Test/legacy service-role key.
 */
export function resolveSupabasePrivilegedKey(env: SupabasePrivilegedKeyEnvironment): string | null {
  const candidate = env.VERCEL_ENV === "production"
    ? env.SUPABASE_PROD_SECRET_KEY
    : (env.SUPABASE_TEST_SERVICE_ROLE_KEY?.trim() || env.SUPABASE_SERVICE_ROLE_KEY);
  const key = candidate?.trim();
  return key ? key : null;
}
