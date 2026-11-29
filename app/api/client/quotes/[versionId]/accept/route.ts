import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
type RouteContext = { params: Promise<{ versionId: string }> };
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

  const { versionId } = await context.params;
  if (!uuid(versionId)) return NextResponse.json({ error: "Version de devis invalide." }, { status: 400 });

  let body: unknown = {};
  try { body = await request.json(); } catch { /* an empty optional message is valid */ }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Données invalides." }, { status: 400 });
  }
  const message = (body as Record<string, unknown>).message ?? "";
  if (typeof message !== "string" || message.length > 2000) {
    return NextResponse.json({ error: "Le commentaire ne peut pas dépasser 2 000 caractères." }, { status: 400 });
  }

  const supabase = await getSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Le service de devis n'est pas configuré." }, { status: 503 });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentification requise." }, { status: 401 });

  const { data, error } = await supabase.rpc("pctd_accept_quote_and_create_invoice", {
    p_quote_version_id: versionId,
    p_message: message.trim(),
  });
  if (error || !data || typeof data !== "object") {
    const code = error?.code ?? "";
    const schemaMissing = ["42883", "42P01", "PGRST202", "PGRST205"].includes(code);
    return NextResponse.json({
      error: schemaMissing
        ? "L'acceptation automatique et la génération de facture attendent la migration PCTD/GDJ."
        : error?.message ?? "Le devis n'a pas pu être accepté.",
    }, { status: schemaMissing ? 503 : 409 });
  }

  return NextResponse.json({
    ...(data as Record<string, unknown>),
    message: "Ton acceptation est enregistrée. La facture GDJ correspondante est créée ; tu peux la régler depuis Mes factures.",
  }, { headers: { "Cache-Control": "no-store" } });
}
