"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireMerkoraAdmin } from "@/lib/supabase/admin-guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";

function textValue(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

export async function reviewWalletTopUp(formData: FormData) {
  await requireMerkoraAdmin();
  const supabase = await getSupabaseServerClient();
  if (!supabase) redirect("/admin/wallet/recharges?error=Connexion%20indisponible");

  const requestId = textValue(formData, "request_id");
  const decision = textValue(formData, "decision");
  const reviewNote = textValue(formData, "review_note");
  if (!/^[0-9a-f-]{36}$/i.test(requestId)) {
    redirect("/admin/wallet/recharges?error=Identifiant%20de%20demande%20invalide");
  }
  if (decision !== "approve" && decision !== "reject") {
    redirect("/admin/wallet/recharges?error=Décision%20invalide");
  }
  if (decision === "reject" && reviewNote.length < 5) {
    redirect("/admin/wallet/recharges?error=Un%20motif%20de%20refus%20est%20obligatoire");
  }

  const { data, error } = await supabase.rpc("gdj_admin_review_wallet_topup", {
    p_request_id: requestId,
    p_decision: decision,
    p_review_note: reviewNote || null,
  });
  if (error || !data) {
    redirect("/admin/wallet/recharges?error=" + encodeURIComponent(
      error?.message ?? "La demande n'a pas pu être traitée."
    ));
  }

  revalidatePath("/admin/wallet/recharges");
  revalidatePath("/admin/wallet");
  revalidatePath("/account/wallet");
  redirect("/admin/wallet/recharges?reviewed=" + decision);
}


export async function reviewMonnizPayment(formData: FormData) {
  await requireMerkoraAdmin();
  const supabase = await getSupabaseServerClient();
  if (!supabase) redirect("/admin/wallet/recharges?error=Connexion%20indisponible");
  const requestId = textValue(formData, "request_id");
  const decision = textValue(formData, "decision");
  const reviewNote = textValue(formData, "review_note");
  if (!/^[0-9a-f-]{36}$/i.test(requestId)) redirect("/admin/wallet/recharges?error=Identifiant%20Monniz%20invalide");
  if (decision !== "approve" && decision !== "reject") redirect("/admin/wallet/recharges?error=Décision%20Monniz%20invalide");
  if (decision === "reject" && reviewNote.length < 5) redirect("/admin/wallet/recharges?error=Un%20motif%20de%20refus%20est%20obligatoire");
  const { data, error } = await supabase.rpc("gdj_admin_review_monniz_payment", {
    p_request_id: requestId, p_decision: decision, p_review_note: reviewNote || null,
  });
  if (error || !data) redirect("/admin/wallet/recharges?error=" + encodeURIComponent(error?.message ?? "La demande Monniz n'a pas pu être traitée."));
  if (decision === "approve" && data && typeof data === "object" &&
      "invoice_id" in data && typeof data.invoice_id === "string") {
    // The receipt is already committed. Handoff failures must not reverse the
    // verified payment; the durable outbox can be resumed from the admin page.
    await supabase.functions.invoke("gdj-factory-handoff-dispatcher", {
      body: { invoiceId: data.invoice_id },
    });
  }
  revalidatePath("/admin/wallet/recharges");
  revalidatePath("/admin/wallet");
  revalidatePath("/admin/factory-launch");
  revalidatePath("/account/wallet");
  revalidatePath("/account/invoices");
  redirect("/admin/wallet/recharges?monnizReviewed=" + decision);
}
