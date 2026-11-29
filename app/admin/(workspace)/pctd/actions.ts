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
  const changeReason = textValue(formData, "change_reason");
  let multipliers: Record<string, number>;
  try {
    multipliers = parseMultipliers(textValue(formData, "complexity_multipliers"));
  } catch (error) {
    fail(error instanceof Error ? error.message : "Coefficients invalides.");
  }

  if (!ruleKey || !label || !capabilityId || !unitLabel) fail("Renseignez la clé, le nom, la capacité et l'unité.");
  if (id && !changeReason) fail("Indiquez le motif de cette modification tarifaire.");
  if (changeReason.length > 500) fail("Le motif ne peut pas dépasser 500 caractères.");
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

  if (id) {
    const { error } = await supabase.rpc("pctd_update_tariff_rule", {
      p_rule_id: id,
      p_change_reason: changeReason,
      p_label: label,
      p_description: description || null,
      p_capability_id: capabilityId,
      p_domain_ids: stringList(textValue(formData, "domain_ids")),
      p_module_ids: stringList(textValue(formData, "module_ids")),
      p_billing_mode: billingMode,
      p_unit_price_xof: price,
      p_unit_label: unitLabel,
      p_complexity_multipliers: multipliers,
      p_status: status,
      p_valid_from: validFrom || null,
      p_valid_until: validUntil || null,
    });
    if (error) fail(error.message);
  } else {
    const { error } = await supabase.from("pctd_tariff_rules").insert(payload);
    if (error) fail(error.message);
  }
  revalidatePath("/admin/pctd");
  redirect("/admin/pctd?saved=1");
}

export async function archiveTariff(formData: FormData) {
  const admin = await requireMerkoraAdmin();
  const supabase = await getSupabaseServerClient();
  if (!supabase) fail("Connexion à la base de données indisponible.");
  const id = textValue(formData, "id");
  const changeReason = textValue(formData, "change_reason");
  if (!id) fail("Identifiant de tarif absent.");
  if (!changeReason) fail("Indiquez le motif de cet archivage.");
  if (changeReason.length > 500) fail("Le motif ne peut pas dépasser 500 caractères.");
  const { error } = await supabase.rpc("pctd_archive_tariff_rule", {
    p_rule_id: id,
    p_change_reason: changeReason,
  });
  if (error) fail(error.message);
  revalidatePath("/admin/pctd");
  redirect("/admin/pctd?archived=1");
}
