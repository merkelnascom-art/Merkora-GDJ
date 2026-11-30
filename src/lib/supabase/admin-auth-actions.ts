"use server";
import { redirect } from "next/navigation";
import { getSupabaseServerClient } from "./server";
import { isMerkoraAdminEmail, MERKORA_ADMIN_EMAIL } from "./admin-constants";
export type AdminAuthResult = { ok: true; message?: string; requiresMfa?: boolean } | { ok: false; error: string };
export async function requestAdminOtp(emailValue: string): Promise<AdminAuthResult> {
  const email = emailValue.trim().toLowerCase();
  if (!isMerkoraAdminEmail(email)) return { ok: false, error: "Cette adresse n'est pas autorisée pour l'administration MerKora." };
  const supabase = await getSupabaseServerClient();
  if (!supabase) return { ok: false, error: "Le service de connexion sécurisée n'est pas configuré." };
  const { error } = await supabase.auth.signInWithOtp({ email: MERKORA_ADMIN_EMAIL, options: { shouldCreateUser: false } });
  if (error) return { ok: false, error: "Impossible d'envoyer le code. Vérifie la configuration e-mail de MerKora ou réessaie plus tard." };
  return { ok: true, message: "Un code de connexion a été envoyé dans la boîte e-mail administrateur." };
}
export async function verifyAdminOtp(emailValue: string, tokenValue: string): Promise<AdminAuthResult> {
  const email = emailValue.trim().toLowerCase();
  const token = tokenValue.replace(/\s/g, "");
  if (email !== MERKORA_ADMIN_EMAIL) return { ok: false, error: "Adresse administrateur non autorisée." };
  if (!/^\d{6}$/.test(token)) return { ok: false, error: "Saisis le code à six chiffres reçu par e-mail." };
  const supabase = await getSupabaseServerClient();
  if (!supabase) return { ok: false, error: "Le service de connexion sécurisée n'est pas configuré." };
  const { error } = await supabase.auth.verifyOtp({ email: MERKORA_ADMIN_EMAIL, token, type: "email" });
  if (error) return { ok: false, error: "Code invalide ou expiré. Demande un nouveau code puis réessaie." };
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user || user.email?.trim().toLowerCase() !== MERKORA_ADMIN_EMAIL) {
    await supabase.auth.signOut();
    return { ok: false, error: "Cette session ne possède pas l'identité administrateur autorisée." };
  }
  const { data: assurance, error: assuranceError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assuranceError) {
    await supabase.auth.signOut();
    return { ok: false, error: "Impossible de vérifier le second facteur de l'administrateur." };
  }
  if (assurance.nextLevel === "aal2" && assurance.currentLevel !== "aal2") {
    return { ok: true, requiresMfa: true, message: "Saisis le code de ton application d'authentification." };
  }
  return { ok: true, message: "Identité administrateur vérifiée." };
}
export async function adminSignOut(): Promise<void> {
  const supabase = await getSupabaseServerClient();
  if (supabase) await supabase.auth.signOut();
  redirect("/admin/login");
}


export async function verifyAdminMfa(codeValue: string): Promise<AdminAuthResult> {
  const code = codeValue.replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return { ok: false, error: "Saisis le code à six chiffres de ton application." };
  const supabase = await getSupabaseServerClient();
  if (!supabase) return { ok: false, error: "Le service de connexion sécurisée n'est pas configuré." };
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user || user.email?.trim().toLowerCase() !== MERKORA_ADMIN_EMAIL) {
    await supabase.auth.signOut();
    return { ok: false, error: "Session administrateur non autorisée." };
  }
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
  return { ok: true, message: "Double authentification administrateur vérifiée." };
}
