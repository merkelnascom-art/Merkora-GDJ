"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireMerkoraAdmin } from "@/lib/supabase/admin-guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";

type BillingMode = "fixed" | "variable" | "included" | "manual_review";
type RuleStatus = "draft" | "active" | "archived";

function textValue(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

function stringList(value: string): string[] | null {
  const values = value.split(",").map((part) => part.trim()).filter(Boolean);
  return values.length ? [...new Set(values)] : null;
}

function parseMultipliers(value: string): Record<string, number> {
  if (!value) return {};
  const parsed: unknown = JSON.parse(value);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Les coefficients doivent être un objet JSON.");
  const result: Record<string, number> = {};
  for (const [key, multiplier] of Object.entries(parsed)) {
    if (!["simple", "standard", "complex", "very_complex"].includes(key) || typeof multiplier !== "number" || !Number.isFinite(multiplier) || multiplier <= 0) {
      throw new Error("Chaque coefficient doit être positif et associé à un niveau de complexité reconnu.");
    }
    result[key] = multiplier;
  }
  return result;
}

function fail(message: string): never {
  redirect("/admin/pctd?error=" + encodeURIComponent(message));
}

export async function saveTariff(formData: FormData) {
  const admin = await requireMerkoraAdmin();
  const supabase = await getSupabaseServerClient();
  if (!supabase) fail("Connexion à la base de données indisponible.");

  const id = textValue(formData, "id");
  const ruleKey = textValue(formData, "rule_key");
  const label = textValue(formData, "label");
  const capabilityId = textValue(formData, "capability_id");
  const unitLabel = textValue(formData, "unit_label");
  const billingMode = textValue(formData, "billing_mode") as BillingMode;
  const status = textValue(formData, "status") as RuleStatus;
  const priceText = textValue(formData, "unit_price_xof");
  const price = Number(priceText);
  const validFrom = textValue(formData, "valid_from");
  const validUntil = textValue(formData, "valid_until");
  const description = textValue(formData, "description");
  let multipliers: Record<string, number>;
  try {
    multipliers = parseMultipliers(textValue(formData, "complexity_multipliers"));
  } catch (error) {
    fail(error instanceof Error ? error.message : "Coefficients invalides.");
  }

  if (!ruleKey || !label || !capabilityId || !unitLabel) fail("Renseignez la clé, le nom, la capacité et l'unité.");
  if (!["fixed", "variable", "included", "manual_review"].includes(billingMode)) fail("Mode de facturation invalide.");
  if (!["draft", "active"].includes(status)) fail("Statut de tarif invalide.");
  if (!Number.isSafeInteger(price) || price < 0) fail("Le prix doit être un montant entier positif ou nul en FCFA.");
  if (billingMode === "included" && price !== 0) fail("Une prestation incluse doit avoir un prix nul.");
  if (validFrom && !/^\d{4}-\d{2}-\d{2}$/.test(validFrom)) fail("Date de début invalide.");
  if (validUntil && !/^\d{4}-\d{2}-\d{2}$/.test(validUntil)) fail("Date de fin invalide.");
  if (validFrom && validUntil && validFrom > validUntil) fail("La date de fin précède la date de début.");

  const payload = {
    rule_key: ruleKey,
    label,
    description: description || null,
    capability_id: capabilityId,
    domain_ids: stringList(textValue(formData, "domain_ids")),
    module_ids: stringList(textValue(formData, "module_ids")),
    billing_mode: billingMode,
    unit_price_xof: price,
    unit_label: unitLabel,
    complexity_multipliers: multipliers,
    status,
    valid_from: validFrom || null,
    valid_until: validUntil || null,
    ...(id ? {} : { created_by: admin.id }),
    updated_by: admin.id,
  };

  const result = id
    ? await supabase.from("pctd_tariff_rules").update(payload).eq("id", id).select("id").single()
    : await supabase.from("pctd_tariff_rules").insert(payload).select("id").single();

  if (result.error) fail(result.error.message);
  revalidatePath("/admin/pctd");
  redirect("/admin/pctd?saved=1");
}

export async function archiveTariff(formData: FormData) {
  const admin = await requireMerkoraAdmin();
  const supabase = await getSupabaseServerClient();
  if (!supabase) fail("Connexion à la base de données indisponible.");
  const id = textValue(formData, "id");
  if (!id) fail("Identifiant de tarif absent.");
  const { error } = await supabase.from("pctd_tariff_rules")
    .update({ status: "archived", updated_by: admin.id })
    .eq("id", id)
    .neq("status", "archived");
  if (error) fail(error.message);
  revalidatePath("/admin/pctd");
  redirect("/admin/pctd?archived=1");
}
