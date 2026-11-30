import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  try {
    if (!origin || !host || new URL(origin).host !== host) return NextResponse.json({ error: "Requête non autorisée." }, { status: 403 });
  } catch { return NextResponse.json({ error: "Requête non autorisée." }, { status: 403 }); }

  const supabase = await getSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Service de compte indisponible." }, { status: 503 });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentification requise." }, { status: 401 });

  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Données invalides." }, { status: 400 }); }
  const reason = body && typeof body === "object" && "reason" in body && typeof (body as { reason: unknown }).reason === "string"
    ? (body as { reason: string }).reason.trim() : "";
  if (reason.length > 1200) return NextResponse.json({ error: "Le motif ne doit pas dépasser 1 200 caractères." }, { status: 400 });

  const { data: openRequest } = await supabase.from("merkora_account_closure_requests")
    .select("id,status").eq("user_id", user.id).in("status", ["requested", "reviewing"])
    .order("requested_at", { ascending: false }).limit(1).maybeSingle();
  if (openRequest) return NextResponse.json({ error: "Une demande de fermeture est déjà en cours de traitement." }, { status: 409 });

  const { data, error } = await supabase.from("merkora_account_closure_requests")
    .insert({ user_id: user.id, user_email: user.email ?? null, reason, status: "requested" })
    .select("id,status,reason,requested_at").single();
  if (error) {
    if (error.code === "23505") return NextResponse.json({ error: "Une demande de fermeture est déjà en cours de traitement." }, { status: 409 });
    return NextResponse.json({ error: "La demande n'a pas pu être enregistrée." }, { status: 502 });
  }
  return NextResponse.json({ request: data, message: "Demande transmise. Aucun compte ni historique financier n'a été supprimé." }, { status: 201 });
}
