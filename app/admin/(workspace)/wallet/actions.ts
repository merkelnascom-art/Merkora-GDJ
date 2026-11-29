"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireMerkoraAdmin } from "@/lib/supabase/admin-guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";

function value(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function fail(message: string): never {
  redirect("/admin/wallet?error=" + encodeURIComponent(message));
}

export async function creditGdjWallet(formData: FormData) {
  await requireMerkoraAdmin();
  const supabase = await getSupabaseServerClient();
  if (!supabase) fail("Connexion à Supabase indisponible.");

  const walletNumber = value(formData, "wallet_number");
  const amountGdj = Number(value(formData, "amount_gdj"));
  const source = value(formData, "credit_source");
  const idempotencyKey = value(formData, "idempotency_key");
  const reason = value(formData, "reason");
  const externalReference = value(formData, "external_reference");

  if (walletNumber.length < 8 || walletNumber.length > 64) fail("Numéro de portefeuille invalide.");
  if (!Number.isSafeInteger(amountGdj) || amountGdj < 1) fail("Le montant doit être un nombre entier positif de GDJ.");
  if (!["welcome", "purchased", "promotional", "subscription", "admin_adjustment"].includes(source)) fail("Origine du crédit invalide. Le parrainage reste désactivé.");
  if (source === "welcome" && amountGdj !== 2000) fail("Le bonus de bienvenue est fixé à 2 000 GDJ.");
  if (source === "purchased" && (amountGdj < 1000 || amountGdj % 4 !== 0)) fail("Une recharge doit représenter au moins 250 FCFA et respecter 4 GDJ par FCFA.");
  if (source === "subscription" && !externalReference) fail("Une référence d'événement d'abonnement est obligatoire.");
  if (idempotencyKey.length < 8 || idempotencyKey.length > 160) fail("Une référence interne unique de 8 à 160 caractères est obligatoire.");
  if (reason.length < 5 || reason.length > 500) fail("Le motif doit contenir de 5 à 500 caractères.");
  if (externalReference.length > 200) fail("La référence externe est trop longue.");
  if (source === "purchased" && !externalReference) fail("Une référence de paiement vérifié est obligatoire pour une recharge achetée.");

  const { data, error } = await supabase.rpc("gdj_wallet_credit", {
    p_wallet_number: walletNumber,
    p_amount_gdj: amountGdj,
    p_credit_source: source,
    p_idempotency_key: idempotencyKey,
    p_reason: reason,
    p_external_reference: externalReference || null,
  });
  if (error) fail(error.message || "Le crédit GDJ n'a pas pu être enregistré.");
  if (!data) fail("Aucune confirmation de crédit n'a été reçue.");

  revalidatePath("/admin/wallet");
  revalidatePath("/account/wallet");
  redirect("/admin/wallet?credited=1");
}
