import { NextResponse, type NextRequest } from "next/server";
import { MERKORA_INTEGRATIONS } from "@/lib/integrations/catalog";
import { isMerkoraAdminEmail } from "@/lib/supabase/admin-constants";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

async function adminClient() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return { response: NextResponse.json({ error: "Service d'administration indisponible." }, { status: 503 }) };
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { response: NextResponse.json({ error: "Authentification requise." }, { status: 401 }) };
  if (!isMerkoraAdminEmail(user.email)) return { response: NextResponse.json({ error: "Accès administrateur refusé." }, { status: 403 }) };
  return { supabase };
}

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  try { return Boolean(origin && host && new URL(origin).host === host); }
  catch { return false; }
}

export async function GET() {
  const auth = await adminClient();
  if ("response" in auth) return auth.response;

  const { data, error } = await auth.supabase.rpc("gdj_get_factory_ai_status");
  if (error || !data || typeof data !== "object") {
    // Fail closed until the runtime-control migration is installed.
    return NextResponse.json({
      integrations: MERKORA_INTEGRATIONS,
      factoryAiEnabled: false,
      factoryAiControlReady: false,
      factoryAiReason: "Contrôle IA non installé. La Fabrique reste désactivée.",
    }, { headers: { "Cache-Control": "no-store" } });
  }

  const state = data as Record<string, unknown>;
  return NextResponse.json({
    integrations: MERKORA_INTEGRATIONS,
    factoryAiEnabled: state.enabled === true,
    factoryAiControlReady: true,
    factoryAiReason: typeof state.reason === "string" ? state.reason : "",
    factoryAiUpdatedAt: typeof state.updatedAt === "string" ? state.updatedAt : null,
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: NextRequest) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Requête non autorisée." }, { status: 403 });
  const auth = await adminClient();
  if ("response" in auth) return auth.response;

  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Données invalides." }, { status: 400 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Données invalides." }, { status: 400 });
  }

  const input = body as Record<string, unknown>;
  const enabled = input.enabled;
  const reason = typeof input.reason === "string" ? input.reason.trim() : "";
  if (typeof enabled !== "boolean" || reason.length < 8 || reason.length > 500) {
    return NextResponse.json({ error: "Un état IA et un motif de 8 à 500 caractères sont obligatoires." }, { status: 400 });
  }

  const { data, error } = await auth.supabase.rpc("gdj_admin_set_factory_ai_enabled", {
    p_enabled: enabled,
    p_reason: reason,
  });
  if (error || !data || typeof data !== "object") {
    return NextResponse.json({ error: "Le contrôle IA n'est pas disponible. Vérifie la migration de contrôle runtime." }, { status: 503 });
  }

  const state = data as Record<string, unknown>;
  return NextResponse.json({
    factoryAiEnabled: state.enabled === true,
    factoryAiControlReady: true,
    factoryAiReason: typeof state.reason === "string" ? state.reason : reason,
    factoryAiUpdatedAt: typeof state.updatedAt === "string" ? state.updatedAt : null,
    message: enabled
      ? "L'IA de la Fabrique est activée. Aucun lancement ni dépense n'a été déclenché."
      : "L'IA de la Fabrique est désactivée. Les nouvelles exécutions automatiques sont bloquées.",
  }, { headers: { "Cache-Control": "no-store" } });
}
