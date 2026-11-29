"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireMerkoraAdmin } from "@/lib/supabase/admin-guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";

function value(formData: FormData, key: string): string {
  const raw = formData.get(key);
  return typeof raw === "string" ? raw.trim() : "";
}

export async function assignIdpRequest(formData: FormData): Promise<void> {
  await requireMerkoraAdmin();
  const supabase = await getSupabaseServerClient();
  if (!supabase) redirect("/admin/idp?error=unconfigured");

  const requestId = value(formData, "requestId");
  const assignedTo = value(formData, "assignedTo");
  const reason = value(formData, "reason");
  if (!requestId || !assignedTo || !reason) redirect("/admin/idp?error=missing-fields");

  const { error } = await supabase.rpc("idp_assign_request", {
    p_request_id: requestId,
    p_assigned_to: assignedTo,
    p_reason: reason,
  });
  if (error) redirect("/admin/idp?error=assignment-failed");

  revalidatePath("/admin/idp");
  revalidatePath("/staff/idp");
  revalidatePath(`/staff/idp/${requestId}`);
  revalidatePath(`/idp/${requestId}`);
  redirect("/admin/idp?status=assigned");
}
