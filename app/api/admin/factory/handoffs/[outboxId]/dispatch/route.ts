import { NextResponse, type NextRequest } from "next/server";
import { requireMerkoraAdmin } from "@/lib/supabase/admin-guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function sameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  try { return Boolean(origin && host && new URL(origin).host === host); }
  catch { return false; }
}

export async function POST(request: NextRequest, context: { params: Promise<{ outboxId: string }> }) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Requête non autorisée." }, { status: 403 });
  await requireMerkoraAdmin();

  const { outboxId } = await context.params;
  if (!UUID.test(outboxId)) return NextResponse.json({ error: "Identifiant de lancement invalide." }, { status: 400 });

  const supabase = await getSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Connexion à la base indisponible." }, { status: 503 });

  const { data: outbox, error: outboxError } = await supabase.from("gdj_factory_handoff_outbox")
    .select("id,status,launch_mode,dispatch_budget_approved_at,dispatch_budget_limit_xof")
    .eq("id", outboxId).maybeSingle();
  if (outboxError || !outbox) return NextResponse.json({ error: "Dossier de lancement introuvable." }, { status: 404 });
  if (outbox.launch_mode !== "staff_required") {
    return NextResponse.json({ error: "Ce dossier n'attend pas un déclenchement du personnel." }, { status: 409 });
  }
  if (!outbox.dispatch_budget_approved_at || Number(outbox.dispatch_budget_limit_xof) <= 0) {
    return NextResponse.json({ error: "L'autorisation du budget Sandbox doit être enregistrée séparément avant le déclenchement." }, { status: 409 });
  }

  const { data, error } = await supabase.functions.invoke("gdj-factory-handoff-dispatcher", {
    body: { outboxId, staffActionRequested: true },
  });
  if (error) return NextResponse.json({
    status: "pending_dispatcher_activation",
    message: "Le dossier reste en attente. Le dispatcher n'est pas encore disponible.",
  }, { status: 202 });

  return NextResponse.json(data, { status: 202, headers: { "Cache-Control": "no-store" } });
}
