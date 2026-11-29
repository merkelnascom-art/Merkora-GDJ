"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireMerkoraAdmin } from "@/lib/supabase/admin-guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";

const statuses = ["submitted", "under_review", "awaiting_client", "accepted", "rejected", "closed"] as const;

function value(data: FormData, key: string) {
  return String(data.get(key) ?? "").trim();
}

export async function updateIdpRequest(formData: FormData) {
  const admin = await requireMerkoraAdmin();
  const supabase = await getSupabaseServerClient();
  if (!supabase) redirect("/admin/requests?error=unconfigured");

  const id = value(formData, "id");
  const status = value(formData, "status");
  const assignToMe = formData.get("assign_to_me") === "on";
  const adminNotes = value(formData, "admin_notes");
  if (!id || !statuses.includes(status as (typeof statuses)[number])) redirect("/admin/requests?error=invalid");
  if (adminNotes.length > 5000) redirect("/admin/requests?error=note-too-long");

  const update = {
    status,
    admin_notes: adminNotes || null,
    ...(assignToMe ? { assigned_admin: admin.id } : {}),
  };
  const { error } = await supabase.from("idp_requests").update(update).eq("id", id);

  if (error) redirect("/admin/requests?error=save");
  revalidatePath("/admin/requests");
  revalidatePath("/admin");
  redirect("/admin/requests?saved=1");
}
