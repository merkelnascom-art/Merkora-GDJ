"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { canTransitionIdpStatus, type IdpRequestStatus } from "@/lib/merkora-core/idp-workflow";
import { requireMerkoraStaff } from "@/lib/supabase/staff-guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";

function value(formData: FormData, key: string): string {
  const raw = formData.get(key);
  return typeof raw === "string" ? raw.trim() : "";
}

function redirectWithError(requestId: string, code: string): never {
  redirect(`/staff/idp/${requestId}?error=${encodeURIComponent(code)}`);
}

export async function sendIdpStaffMessage(formData: FormData): Promise<void> {
  await requireMerkoraStaff();
  const supabase = await getSupabaseServerClient();
  if (!supabase) redirect("/staff/idp?error=unconfigured");

  const requestId = value(formData, "requestId");
  const body = value(formData, "body");
  const visibility = value(formData, "visibility");
  const messageKey = value(formData, "messageKey");
  if (!requestId || !body || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(messageKey) || !["client", "internal"].includes(visibility)) {
    redirectWithError(requestId || "unknown", "missing-fields");
  }

  const { error } = await supabase.rpc("idp_send_message", {
    p_request_id: requestId,
    p_body: body,
    p_visibility: visibility,
    p_message_key: messageKey,
  });
  if (error) redirect(`/staff/idp/${requestId}?error=message-failed&messageKey=${encodeURIComponent(messageKey)}`);

  revalidatePath(`/staff/idp/${requestId}`);
  revalidatePath(`/idp/${requestId}`);
  redirect(`/staff/idp/${requestId}`);
}

export async function setIdpRequestStatus(formData: FormData): Promise<void> {
  const actor = await requireMerkoraStaff();
  const supabase = await getSupabaseServerClient();
  if (!supabase) redirect("/staff/idp?error=unconfigured");

  const requestId = value(formData, "requestId");
  const nextStatus = value(formData, "status") as IdpRequestStatus;
  const reason = value(formData, "reason");
  if (!requestId || !nextStatus || !reason) redirectWithError(requestId || "unknown", "missing-fields");

  const { data: request, error: requestError } = await supabase
    .from("idp_requests")
    .select("client_user_id,assigned_to,status")
    .eq("id", requestId)
    .maybeSingle();
  if (requestError || !request) redirectWithError(requestId, "request-not-found");

  const allowed = canTransitionIdpStatus(
    { userId: actor.userId, role: actor.role },
    { clientUserId: request.client_user_id, assignedTo: request.assigned_to },
    request.status as IdpRequestStatus,
    nextStatus,
  );
  if (!allowed) redirectWithError(requestId, "transition-not-allowed");

  const { error } = await supabase.rpc("idp_set_request_status", {
    p_request_id: requestId,
    p_status: nextStatus,
    p_reason: reason,
  });
  if (error) redirectWithError(requestId, "status-failed");

  revalidatePath("/staff/idp");
  revalidatePath(`/staff/idp/${requestId}`);
  revalidatePath("/admin/idp");
  revalidatePath(`/idp/${requestId}`);
  redirect(`/staff/idp/${requestId}`);
}

export async function publishIdpDossierVersion(formData: FormData): Promise<void> {
  await requireMerkoraStaff();
  const supabase = await getSupabaseServerClient();
  if (!supabase) redirect("/staff/idp?error=unconfigured");

  const requestId = value(formData, "requestId");
  const changeSummary = value(formData, "changeSummary");
  const versionKey = value(formData, "versionKey");
  if (!requestId || !changeSummary || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(versionKey)) {
    redirectWithError(requestId || "unknown", "missing-fields");
  }

  const payload = {
    project_summary: value(formData, "projectSummary"),
    objectives: value(formData, "objectives"),
    workflows: value(formData, "workflows"),
    features: value(formData, "features"),
    roles_and_permissions: value(formData, "rolesAndPermissions"),
    data_and_integrations: value(formData, "dataAndIntegrations"),
    constraints_and_security: value(formData, "constraintsAndSecurity"),
    open_questions: value(formData, "openQuestions"),
  };
  if (!payload.project_summary) redirectWithError(requestId, "summary-required");

  const { error } = await supabase.rpc("idp_create_dossier_version", {
    p_request_id: requestId,
    p_payload: payload,
    p_change_summary: changeSummary,
    p_version_key: versionKey,
  });
  if (error) redirect(`/staff/idp/${requestId}?error=version-failed&versionKey=${encodeURIComponent(versionKey)}`);

  revalidatePath(`/staff/idp/${requestId}`);
  revalidatePath(`/idp/${requestId}`);
  redirect(`/staff/idp/${requestId}`);
}
