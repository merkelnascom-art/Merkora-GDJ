"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSupabaseServerClient } from "@/lib/supabase/server";

function safeText(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value.trim() : "";
}

export async function createIdpRequest(formData: FormData): Promise<void> {
  const submissionKey = safeText(formData.get("submissionKey"));
  const keyQuery = submissionKey ? `&submissionKey=${encodeURIComponent(submissionKey)}` : "";
  const supabase = await getSupabaseServerClient();
  if (!supabase) redirect(`/idp?error=unconfigured${keyQuery}`);
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/auth?next=%2Fidp");

  const title = safeText(formData.get("title"));
  const initialMessage = safeText(formData.get("initialMessage"));
  if (!title || !initialMessage || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(submissionKey)) {
    redirect(`/idp?error=missing-fields${keyQuery}`);
  }

  const { data: requestId, error } = await supabase.rpc("idp_create_request", {
    p_title: title,
    p_initial_message: initialMessage,
    p_submission_key: submissionKey,
  });
  if (error || typeof requestId !== "string") redirect(`/idp?error=create-failed${keyQuery}`);

  revalidatePath("/idp");
  redirect(`/idp/${requestId}`);
}

export async function sendIdpClientMessage(formData: FormData): Promise<void> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) redirect("/idp?error=unconfigured");
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/auth?next=%2Fidp");

  const requestId = safeText(formData.get("requestId"));
  const body = safeText(formData.get("body"));
  const messageKey = safeText(formData.get("messageKey"));
  if (!requestId || !body || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(messageKey)) {
    redirect(`/idp/${requestId || "unknown"}?error=message-failed&messageKey=${encodeURIComponent(messageKey)}`);
  }

  const { error } = await supabase.rpc("idp_send_message", {
    p_request_id: requestId,
    p_body: body,
    p_visibility: "client",
    p_message_key: messageKey,
  });
  if (error) redirect(`/idp/${requestId}?error=message-failed&messageKey=${encodeURIComponent(messageKey)}`);

  revalidatePath(`/idp/${requestId}`);
  redirect(`/idp/${requestId}`);
}

export async function validateIdpDossier(formData: FormData): Promise<void> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) redirect("/idp?error=unconfigured");
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/auth?next=%2Fidp");

  const requestId = safeText(formData.get("requestId"));
  const versionId = safeText(formData.get("versionId"));
  const decision = safeText(formData.get("decision"));
  const comment = safeText(formData.get("comment"));
  if (!requestId || !versionId || !["approved", "changes_requested", "deferred"].includes(decision)) {
    redirect("/idp?error=invalid-decision");
  }

  const { error } = await supabase.rpc("idp_validate_dossier", {
    p_request_id: requestId,
    p_version_id: versionId,
    p_decision: decision,
    p_comment: comment || null,
  });
  if (error) redirect(`/idp/${requestId}?error=validation-failed`);

  revalidatePath(`/idp/${requestId}`);
  redirect(`/idp/${requestId}`);
}
