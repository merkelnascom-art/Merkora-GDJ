import { NextResponse, type NextRequest } from "next/server";
import { requireMerkoraAdmin } from "@/lib/supabase/admin-guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  try { return Boolean(origin && host && new URL(origin).host === host); }
  catch { return false; }
}

export async function GET() {
  await requireMerkoraAdmin();
  const supabase = await getSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Connexion à la base indisponible." }, { status: 503 });
  const { data, error } = await supabase.from("merkora_account_closure_requests")
    .select("id,user_id,user_email,reason,status,requested_at,resolved_at,resolved_by,admin_note")
    .order("requested_at", { ascending: false }).limit(100);
  if (error) return NextResponse.json({ error: "Impossible de charger les demandes." }, { status: 502 });
  return NextResponse.json({ requests: data ?? [] }, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: NextRequest) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Requête non autorisée." }, { status: 403 });
  const admin = await requireMerkoraAdmin();
  const supabase = await getSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Connexion à la base indisponible." }, { status: 503 });

  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Données invalides." }, { status: 400 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Données invalides." }, { status: 400 });
  const input = body as Record<string, unknown>;
  const id = typeof input.id === "string" ? input.id : "";
  const status = input.status;
  const adminNote = typeof input.adminNote === "string" ? input.adminNote.trim() : "";
  if (!UUID.test(id) || !["reviewing", "approved", "rejected"].includes(String(status)) || adminNote.length > 1200) {
    return NextResponse.json({ error: "Mise à jour invalide." }, { status: 400 });
  }

  const nextStatus = status as "reviewing" | "approved" | "rejected";
  const finalStatus = nextStatus === "approved" || nextStatus === "rejected";
  const { data, error } = await supabase.from("merkora_account_closure_requests")
    .update({
      status: nextStatus,
      admin_note: adminNote,
      resolved_at: finalStatus ? new Date().toISOString() : null,
      resolved_by: finalStatus ? admin.id : null,
    })
    .eq("id", id).in("status", ["requested", "reviewing"])
    .select("id,user_id,user_email,reason,status,requested_at,resolved_at,resolved_by,admin_note")
    .single();
  if (error) return NextResponse.json({ error: "La demande n'a pas pu être mise à jour." }, { status: 502 });
  return NextResponse.json({ request: data }, { headers: { "Cache-Control": "no-store" } });
}
