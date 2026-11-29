import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";

const allowedSupport = new Set([
  "Clarifier mon besoin", "Étudier la faisabilité", "Concevoir la solution",
  "Préparer un devis", "Suivre la réalisation", "Échanger avec un conseiller",
]);

function text(value: unknown, max: number): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= max;
}

export async function POST(request: NextRequest) {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Le service de demandes IDP n'est pas encore configuré." }, { status: 503 });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Connecte-toi pour transmettre une demande à l'équipe MerKora." }, { status: 401 });

  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; }
  catch { return NextResponse.json({ error: "Corps de requête JSON invalide." }, { status: 400 }); }

  const support = body.support === undefined ? [] : body.support;
  if (
    !text(body.dossierId, 160) ||
    !text(body.projectName, 160) ||
    !text(body.activity, 10000) ||
    !text(body.difficulty, 10000) ||
    (body.objective !== undefined && body.objective !== "" && !text(body.objective, 10000)) ||
    (body.additionalNotes !== undefined && body.additionalNotes !== "" && !text(body.additionalNotes, 10000)) ||
    !Array.isArray(support) ||
    support.length > allowedSupport.size ||
    support.some((item) => typeof item !== "string" || !allowedSupport.has(item))
  ) {
    return NextResponse.json({ error: "Les informations de la demande sont incomplètes ou invalides." }, { status: 400 });
  }

  const { data, error } = await supabase.from("idp_requests").insert({
    client_user_id: user.id,
    dossier_id: body.dossierId,
    project_name: body.projectName.trim(),
    activity: body.activity.trim(),
    difficulty: body.difficulty.trim(),
    objective: typeof body.objective === "string" ? body.objective.trim() || null : null,
    support,
    additional_notes: typeof body.additionalNotes === "string" ? body.additionalNotes.trim() || null : null,
    status: "submitted",
  }).select("id,project_name,status,submitted_at").single();

  if (error?.code === "23505") return NextResponse.json({ error: "Une demande existe déjà pour ce dossier. Consulte son suivi avant de la renvoyer." }, { status: 409 });
  if (error) {
    const missingSchema = error.code === "42P01" || error.code === "PGRST205";
    return NextResponse.json({
      error: missingSchema
        ? "Le module de demandes IDP attend encore l'activation de son schéma sur cet environnement. Ton brouillon local reste disponible."
        : "La demande n'a pas pu être transmise. Ton brouillon local reste disponible.",
    }, { status: missingSchema ? 503 : 500 });
  }

  return NextResponse.json({ request: data }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
