"use server";

import { getSupabaseServerClient } from "./server";

export type AuthActionResult = { ok: true; message?: string; requiresMfa?: boolean } | { ok: false; error: string };

export async function signInWithPassword(form: { email: string; password: string }): Promise<AuthActionResult> {
  const email = form.email.trim();
  if (!email || !form.password) return { ok: false, error: "Renseigne ton adresse e-mail et ton mot de passe." };
  const supabase = await getSupabaseServerClient();
  if (!supabase) return { ok: false, error: "La connexion sécurisée n'est pas encore configurée. Le mode local reste disponible." };
  const { error } = await supabase.auth.signInWithPassword({ email, password: form.password });
  if (error) return { ok: false, error: "Connexion impossible. Vérifie tes identifiants ou confirme ton adresse e-mail." };
  const { data: assurance, error: assuranceError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assuranceError) return { ok: false, error: "Impossible de vérifier le niveau de sécurité de cette connexion." };
  if (assurance.nextLevel === "aal2" && assurance.currentLevel !== "aal2") {
    return { ok: true, requiresMfa: true, message: "Saisis le code de ton application d'authentification." };
  }
  return { ok: true, message: "Connexion réussie." };
}

export async function signUpWithPassword(form: { email: string; password: string; displayName: string; acceptedTerms: boolean }): Promise<AuthActionResult> {
  const email = form.email.trim();
  const displayName = form.displayName.trim();
  if (!email || !form.password) return { ok: false, error: "Renseigne ton adresse e-mail et un mot de passe." };
  if (form.password.length < 8) return { ok: false, error: "Choisis un mot de passe d'au moins 8 caractères." };
  if (form.acceptedTerms !== true) return { ok: false, error: "Tu dois lire et accepter les conditions et la politique de confidentialité." };
  const supabase = await getSupabaseServerClient();
  if (!supabase) return { ok: false, error: "La création de compte n'est pas encore configurée. Le mode local reste disponible." };
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  const { error } = await supabase.auth.signUp({
    email,
    password: form.password,
    options: {
      data: {
        display_name: displayName,
        merkora_terms_accepted: true,
        merkora_terms_version: "1.0",
        merkora_privacy_version: "1.0",
        merkora_terms_accepted_at: new Date().toISOString(),
      },
      emailRedirectTo: new URL("/auth/callback", baseUrl).toString(),
    },
  });
  if (error) return { ok: false, error: "Création du compte impossible. Vérifie l'adresse saisie et réessaie." };
  return { ok: true, message: "Compte créé. Consulte ta boîte e-mail pour confirmer ton adresse avant de te connecter." };
}

export async function requestPasswordReset(emailValue: string): Promise<AuthActionResult> {
  const email = emailValue.trim();
  if (!email) return { ok: false, error: "Renseigne ton adresse e-mail." };
  const supabase = await getSupabaseServerClient();
  if (!supabase) return { ok: false, error: "La connexion sécurisée n'est pas encore configurée." };
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: new URL("/auth/callback?next=/auth/reset-password", baseUrl).toString(),
  });
  if (error) return { ok: false, error: "Impossible d'envoyer le lien. Vérifie l'adresse e-mail et réessaie." };
  return { ok: true, message: "Si cette adresse correspond à un compte, un lien de réinitialisation sera envoyé." };
}

export async function updatePassword(password: string): Promise<AuthActionResult> {
  if (password.length < 8) return { ok: false, error: "Choisis un mot de passe d'au moins 8 caractères." };
  const supabase = await getSupabaseServerClient();
  if (!supabase) return { ok: false, error: "La connexion sécurisée n'est pas configurée." };
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { ok: false, error: "Le mot de passe n'a pas pu être modifié. Ouvre un nouveau lien de réinitialisation." };
  return { ok: true, message: "Ton mot de passe a été mis à jour." };
}

export async function signOut(_formData?: FormData): Promise<AuthActionResult> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return { ok: false, error: "La connexion sécurisée n'est pas configurée." };
  const { error } = await supabase.auth.signOut();
  if (error) return { ok: false, error: "La déconnexion n'a pas abouti. Réessaie." };
  return { ok: true };
}


export async function verifyMfaSignIn(codeValue: string): Promise<AuthActionResult> {
  const code = codeValue.replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return { ok: false, error: "Saisis le code à six chiffres de ton application." };
  const supabase = await getSupabaseServerClient();
  if (!supabase) return { ok: false, error: "La connexion sécurisée n'est pas configurée." };
  const { data: factors, error: factorsError } = await supabase.auth.mfa.listFactors();
  if (factorsError) return { ok: false, error: "Impossible de vérifier le second facteur." };
  const factor = factors.totp.find(item => item.status === "verified");
  if (!factor) return { ok: false, error: "Aucun facteur TOTP vérifié n'est associé à ce compte." };
  const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({ factorId: factor.id });
  if (challengeError || !challenge) return { ok: false, error: "Impossible de préparer la vérification. Réessaie." };
  const { error: verifyError } = await supabase.auth.mfa.verify({
    factorId: factor.id,
    challengeId: challenge.id,
    code,
  });
  if (verifyError) return { ok: false, error: "Code incorrect ou expiré. Vérifie ton application et réessaie." };
  return { ok: true, message: "Double authentification vérifiée." };
}
