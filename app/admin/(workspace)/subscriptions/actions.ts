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
