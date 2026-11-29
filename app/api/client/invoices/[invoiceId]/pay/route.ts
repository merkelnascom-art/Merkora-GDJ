import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ invoiceId: string }> };
const uuid = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

export async function POST(request: NextRequest, context: RouteContext) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  let originHost = "";
  try { originHost = origin ? new URL(origin).host : ""; } catch { originHost = ""; }
  if (!originHost || !host || originHost !== host) {
    return NextResponse.json({ error: "Requête non autorisée." }, { status: 403 });
  }

  const { invoiceId } = await context.params;
  if (!uuid(invoiceId)) {
    return NextResponse.json({ error: "Identifiant de facture invalide." }, { status: 400 });
  }

  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "Le service de paiement GDJ n'est pas configuré." }, { status: 503 });
  }

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
  }

  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Données de paiement invalides." }, { status: 400 }); }
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      !uuid((body as Record<string, unknown>).idempotencyKey)) {
    return NextResponse.json({ error: "Une clé de transaction unique est obligatoire." }, { status: 400 });
  }

  const { data, error } = await supabase.rpc("gdj_pay_client_invoice", {
    p_invoice_id: invoiceId,
    p_operation_id: (body as Record<string, unknown>).idempotencyKey,
  });

  if (error || !data || typeof data !== "object") {
    const code = error?.code ?? "";
    const schemaMissing = ["42883", "42P01", "PGRST202", "PGRST205"].includes(code);
    return NextResponse.json({
      error: schemaMissing
        ? "Le paiement GDJ des factures n'est pas encore activé sur cette base."
        : "Le paiement de cette facture n'a pas pu être confirmé. Aucun reçu acquitté n'a été émis.",
    }, { status: schemaMissing ? 503 : 409 });
  }

  const result = data as Record<string, unknown>;
  if (result.status === "insufficient_balance") {
    return NextResponse.json({
      ...result,
      message: "Solde GDJ insuffisant. Recharge uniquement le complément indiqué, puis règle la facture en GDJ.",
    }, { status: 409 });
  }
  if (result.status === "already_paid") {
    return NextResponse.json({ ...result, message: "Cette facture est déjà acquittée. Son reçu existant est conservé." });
  }
  if (result.status !== "paid") {
    return NextResponse.json({
      ...result,
      error: "La facture n'est pas encore payable. Vérifie son acceptation et son statut.",
    }, { status: 409 });
  }

  return NextResponse.json({
    ...result,
    message: "Paiement GDJ confirmé et facture acquittée. Le suivi de transmission à la Fabrique est enregistré ; le lancement attend la vérification des prérequis du projet.",
  }, { headers: { "Cache-Control": "no-store" } });
}
