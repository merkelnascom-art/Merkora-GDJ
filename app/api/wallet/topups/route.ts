import { NextResponse, type NextRequest } from "next/server";
import { buildWalletTopUpRequest } from "@/lib/merkora-core/wallet-top-up";
import { getSupabaseServerClient } from "@/lib/supabase/server";

const PROOF_BUCKET = "gdj-wallet-topup-proofs";
const MAX_PROOF_BYTES = 5 * 1024 * 1024;
const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function POST(request: NextRequest) {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "Le portefeuille cloud attend la configuration de Supabase." }, { status: 503 });
  }

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
  }

  let form: FormData;
  try { form = await request.formData(); }
  catch { return NextResponse.json({ error: "Formulaire de recharge invalide." }, { status: 400 }); }

  const paymentMethod = form.get("paymentMethod");
  const amountXof = Number(form.get("amountXof"));
  const idempotencyKey = String(form.get("idempotencyKey") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(idempotencyKey)) {
    return NextResponse.json({ error: "Clé de demande invalide. Actualise le formulaire et réessaie." }, { status: 400 });
  }
  const externalReference = String(form.get("externalReference") ?? "").trim() || null;
  const proof = form.get("proof");
  if (paymentMethod !== "celtiis" && paymentMethod !== "mtn") {
    return NextResponse.json({ error: "Choisis Celtiis ou MTN." }, { status: 400 });
  }

  const requestId = idempotencyKey;
  let proofObjectPath: string | null = null;
  if (proof instanceof File && proof.size > 0) {
    if (!allowedTypes.has(proof.type) || proof.size > MAX_PROOF_BYTES) {
      return NextResponse.json({ error: "La preuve doit être une image JPG, PNG ou WebP de 5 Mo maximum." }, { status: 400 });
    }
    const extension = proof.type === "image/jpeg" ? "jpg" : proof.type === "image/png" ? "png" : "webp";
    proofObjectPath = `${user.id}/${requestId}/recu.${extension}`;
  } else if (proof !== null && !(proof instanceof File)) {
    return NextResponse.json({ error: "Fichier de preuve invalide." }, { status: 400 });
  }

  let validated;
  try {
    validated = buildWalletTopUpRequest({
      requestId,
      walletNumber: "GDJ-REQUEST",
      paymentMethod,
      amountXof,
      externalReference,
      proofObjectPath,
      createdAt: new Date().toISOString(),
    });
  } catch (cause) {
    return NextResponse.json({
      error: cause instanceof Error ? cause.message : "Les informations de recharge sont invalides.",
    }, { status: 400 });
  }

  if (proof instanceof File && proofObjectPath) {
    const folder = `${user.id}/${requestId}`;
    const { data: existingFiles, error: listError } = await supabase.storage
      .from(PROOF_BUCKET)
      .list(folder, { limit: 10 });
    if (listError) {
      return NextResponse.json({ error: "Impossible de vérifier une éventuelle tentative précédente. Réessaie sans modifier ta demande." }, { status: 503 });
    }
    const fileName = proofObjectPath.split("/").pop();
    const alreadyUploaded = (existingFiles ?? []).some(file => file.name === fileName);
    if (!alreadyUploaded) {
      const { error: uploadError } = await supabase.storage.from(PROOF_BUCKET).upload(
        proofObjectPath,
        await proof.arrayBuffer(),
        { contentType: proof.type, upsert: false },
      );
      if (uploadError) {
        return NextResponse.json({ error: "La preuve n'a pas pu être envoyée. Réessaie la même demande sans changer le reçu." }, { status: 503 });
      }
    }
  }

  const { data, error } = await supabase.rpc("gdj_submit_wallet_topup", {
    p_payment_method: validated.paymentMethod,
    p_amount_xof: validated.amountXof,
    p_idempotency_key: idempotencyKey,
    p_external_reference: validated.externalReference,
    p_proof_object_path: validated.proofObjectPath,
  });

  if (error || !data) {
    // Keep an uploaded receipt after an uncertain database response. The same
    // idempotency key and object path are reused safely on retry.
    const code = error?.code ?? "";
    const unavailable = ["42883", "42P01", "PGRST202", "PGRST205"].includes(code);
    return NextResponse.json({
      error: unavailable
        ? "Le service de recharge manuelle n'est pas encore activé sur cet environnement."
        : "La demande de recharge n'a pas pu être enregistrée. Vérifie la référence ou réessaie.",
    }, { status: unavailable ? 503 : 400 });
  }

  return NextResponse.json({ request: data }, { status: 201, headers: { "Cache-Control": "no-store" } });
}


export async function GET() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "Le portefeuille cloud attend la configuration de Supabase." }, { status: 503 });
  }
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
  }
  const [legacy, monniz] = await Promise.all([
    supabase.from("gdj_wallet_topup_requests")
      .select("id,payment_method,amount_xof,amount_gdj,status,review_note,created_at")
      .eq("requested_by", user.id).order("created_at", { ascending: false }).limit(20),
    supabase.from("gdj_monniz_payment_requests")
      .select("id,purpose,amount_xof,amount_gdj,status,review_note,external_reference,payer_name,created_at")
      .eq("user_id", user.id).eq("purpose", "wallet_topup").order("created_at", { ascending: false }).limit(20),
  ]);
  if (legacy.error || monniz.error) {
    return NextResponse.json({ error: "L'historique des demandes de recharge n'est pas encore disponible." }, { status: 503 });
  }
  const requests = [
    ...(legacy.data ?? []),
    ...(monniz.data ?? []).map(row => ({ ...row, payment_method: "monniz" })),
  ].sort((a,b) => Date.parse(b.created_at)-Date.parse(a.created_at)).slice(0,20);
  return NextResponse.json({ requests }, { headers: { "Cache-Control": "no-store" } });
}
