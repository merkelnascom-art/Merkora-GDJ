import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  try { return Boolean(origin && host && new URL(origin).host === host); }
  catch { return false; }
}

export async function GET() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Service de parrainage indisponible." }, { status: 503 });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
  const { data, error } = await supabase.rpc("gdj_get_or_create_referral_code");
  if (error || typeof data !== "string") {
    return NextResponse.json({ error: "Impossible de récupérer le code de parrainage." }, { status: 503 });
  }
  const { data: relationship } = await supabase.from("gdj_referral_relationships")
    .select("referral_code,status")
    .eq("referred_user_id", user.id)
    .maybeSingle();
  let referralStatus = relationship?.status ?? "not_applied";
  let referralMessage = "";
  if (relationship?.status === "pending") {
    const { data: award, error: awardError } = await supabase.rpc("gdj_apply_referral_code", {
      p_referral_code: relationship.referral_code,
    });
    if (!awardError && award && typeof award === "object") {
      const result = award as Record<string, unknown>;
      referralStatus = String(result.status ?? referralStatus);
      referralMessage = referralStatus === "awarded"
        ? "Parrainage confirmé : les deux bonus de 1 000 GDJ ont été crédités sans prélèvement."
        : referralStatus === "pending_email_confirmation"
          ? "Le bonus attend encore la confirmation de l'adresse e-mail."
          : "Le parrainage est enregistré et attend la disponibilité des portefeuilles.";
    }
  }
  return NextResponse.json({
    referralCode: data,
    referredBonusGdj: 1000,
    referrerBonusGdj: 1000,
    debitGdj: 0,
    referralStatus,
    referralMessage,
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Requête non autorisée." }, { status: 403 });
  const supabase = await getSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Service de parrainage indisponible." }, { status: 503 });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Données invalides." }, { status: 400 }); }
  const code = body && typeof body === "object" && !Array.isArray(body)
    ? String((body as Record<string, unknown>).referralCode ?? "").trim().toUpperCase() : "";
  if (!/^[A-Z0-9]{8,16}$/.test(code)) {
    return NextResponse.json({ error: "Le code de parrainage doit contenir entre 8 et 16 caractères." }, { status: 400 });
  }
  const { data, error } = await supabase.rpc("gdj_apply_referral_code", { p_referral_code: code });
  if (error || !data || typeof data !== "object") {
    return NextResponse.json({ error: error?.message ?? "Le parrainage n'a pas pu être appliqué." }, { status: 409 });
  }
  const result = data as Record<string, unknown>;
  const status = String(result.status ?? "pending");
  const messages: Record<string, string> = {
    awarded: "Parrainage validé : 1 000 GDJ ont été crédités au filleul et 1 000 GDJ au parrain. Aucun portefeuille n'a été débité.",
    already_awarded: "Ce parrainage a déjà été récompensé. Aucun nouveau crédit ni débit n'a été effectué.",
    pending_email_confirmation: "Code enregistré. Le bonus sera attribué après confirmation de l'adresse e-mail du filleul.",
    pending_wallet: "Code enregistré. Les deux bonus seront attribués dès que les deux portefeuilles seront disponibles.",
  };
  return NextResponse.json({
    ...result,
    message: messages[status] ?? "Le parrainage a été enregistré.",
    debitGdj: 0,
  }, { headers: { "Cache-Control": "no-store" } });
}
