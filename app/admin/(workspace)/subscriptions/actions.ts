"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireMerkoraAdmin } from "@/lib/supabase/admin-guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { isAdminSubscriptionStatus } from "@/lib/subscriptions/entitlements";

export async function updateSubscriptionStatus(formData: FormData) {
  await requireMerkoraAdmin();
  const subscriptionId = String(formData.get("subscriptionId") ?? "");
  const status = String(formData.get("status") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!subscriptionId || !isAdminSubscriptionStatus(status) || reason.length < 8) {
    redirect("/admin/subscriptions?error=invalid");
  }
  const supabase = await getSupabaseServerClient();
  if (!supabase) redirect("/admin/subscriptions?error=unavailable");
  const { error } = await supabase.rpc("gdj_admin_set_subscription_status", {
    p_subscription_id: subscriptionId,
    p_status: status,
    p_reason: reason,
  });
  revalidatePath("/admin/subscriptions");
  revalidatePath("/admin/organizations");
  if (error) redirect("/admin/subscriptions?error=update");
  redirect("/admin/subscriptions?updated=1");
}

export async function updateSubscriptionPlanRules(formData: FormData) {
  const admin = await requireMerkoraAdmin();
  const planId = String(formData.get("planId") ?? "");
  const projectOrders = Number(formData.get("projectOrders"));
  const mockupsPerProject = Number(formData.get("mockupsPerProject"));
  const modificationsPerProject = Number(formData.get("modificationsPerProject"));
  const isActive = formData.get("isActive") === "on";
  if (!["decouverte", "essentiel", "createur", "organisation"].includes(planId) ||
      !Number.isSafeInteger(projectOrders) || projectOrders < 0 || projectOrders > 100 ||
      !Number.isSafeInteger(mockupsPerProject) || mockupsPerProject < 0 || mockupsPerProject > 100 ||
      !Number.isSafeInteger(modificationsPerProject) || modificationsPerProject < 0 || modificationsPerProject > 100) {
    redirect("/admin/subscriptions?error=rules");
  }
  const supabase = await getSupabaseServerClient();
  if (!supabase) redirect("/admin/subscriptions?error=unavailable");
  const { error } = await supabase.from("pctd_subscription_plan_rules").update({
    project_order_quota: projectOrders,
    mockups_per_project: mockupsPerProject,
    modifications_per_project: modificationsPerProject,
    is_active: isActive,
    updated_by: admin.id,
    updated_at: new Date().toISOString(),
  }).eq("plan_id", planId);
  if (error) redirect("/admin/subscriptions?error=rules");
  const { error: syncError } = await supabase.from("client_subscriptions")
    .update({ prototypes_per_project: mockupsPerProject })
    .eq("plan_id", planId);
  if (syncError) redirect("/admin/subscriptions?error=rules-sync");
  revalidatePath("/admin/subscriptions");
  revalidatePath("/subscriptions");
  redirect("/admin/subscriptions?rulesUpdated=1");
}
