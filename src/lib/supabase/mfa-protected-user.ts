import { getSupabaseServerClient } from "./server";

/**
 * Returns the signed-in user only after any enrolled MFA factor has been
 * completed for the current session. This protects account APIs as well as
 * pages that perform their own authorization checks.
 */
export async function getMfaProtectedServerUser() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return { ok: false as const, status: 503 as const, error: "Service de compte indisponible." };
  }

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return { ok: false as const, status: 401 as const, error: "Authentification requise." };
  }

  const { data: assurance, error: assuranceError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assuranceError) {
    return { ok: false as const, status: 503 as const, error: "Impossible de vérifier le niveau de sécurité de la session." };
  }

  if (assurance.nextLevel === "aal2" && assurance.currentLevel !== "aal2") {
    return {
      ok: false as const,
      status: 403 as const,
      error: "Double authentification requise. Reconnecte-toi et valide le code de ton application.",
      code: "mfa_required" as const,
    };
  }

  return { ok: true as const, supabase, user };
}
