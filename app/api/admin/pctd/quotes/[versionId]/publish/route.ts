import { NextResponse, type NextRequest } from "next/server";
import { requireMerkoraAdmin } from "@/lib/supabase/admin-guard";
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

  await requireMerkoraAdmin();
  const { versionId } = await context.params;
  if (!uuid(versionId)) return NextResponse.json({ error: "Version de devis invalide." }, { status: 400 });

  const supabase = await getSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Connexion à la base indisponible." }, { status: 503 });
  const { data, error } = await supabase.rpc("pctd_publish_quote_draft", { p_quote_version_id: versionId });
  if (error) {
    const schemaMissing = ["42883", "42P01", "PGRST202", "PGRST205"].includes(error.code ?? "");
    return NextResponse.json({ error: schemaMissing ? "La publication PCTD attend sa migration." : error.message }, { status: schemaMissing ? 503 : 409 });
  }
  return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
}
