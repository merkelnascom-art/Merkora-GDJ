import { createHash, timingSafeEqual, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { MERKORA_ADMIN_EMAIL } from "@/lib/supabase/admin-constants";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const STATUS_TO_DB = {
  nouveau: "to_review",
  devis_envoye: "negotiation",
  en_fabrication: "in_progress",
  verification: "verified",
  livre: "delivered",
} as const;

const DB_TO_STATUS = Object.fromEntries(
  Object.entries(STATUS_TO_DB).map(([api, db]) => [db, api]),
) as Record<string, string>;

type ApiStatus = keyof typeof STATUS_TO_DB;

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

function authorized(request: Request) {
  const expected = process.env.MERKORA_CHATGPT_ACTIONS_KEY || process.env.MERKORA_API_KEY;
  const supplied = request.headers.get("x-api-key");
  if (!expected || !supplied || expected.length < 30) return false;
  const expectedDigest = createHash("sha256").update(expected).digest();
  const suppliedDigest = createHash("sha256").update(supplied).digest();
  return timingSafeEqual(expectedDigest, suppliedDigest);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function text(value: unknown, max = 160) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

async function findAuthUserIdByEmail(
  supabase: NonNullable<ReturnType<typeof getSupabaseAdminClient>>,
  email: string,
) {
  const normalized = email.trim().toLowerCase();
  if (!normalized || !normalized.includes("@")) return null;

  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const match = data.users.find((user) => user.email?.toLowerCase() === normalized);
    if (match) return match.id;
    if (data.users.length < 1000) break;
  }
  return null;
}

async function loadProject(supabase: NonNullable<ReturnType<typeof getSupabaseAdminClient>>, id: string) {
  const selection = "id,user_id,user_email,project_id,project_title,payload,admin_status,admin_note,created_at,updated_at";
  const query = supabase.from("client_requests").select(selection);
  const { data, error } = await ( /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)
    ? query.eq("id", id)
    : query.eq("project_id", id)
  ).maybeSingle();
  if (error) throw error;
  return data;
}

export async function GET(request: Request, context: { params: Promise<{ segments: string[] }> }) {
  if (!authorized(request)) return jsonError("Clé API invalide ou absente.", 401);
  const supabase = getSupabaseAdminClient();
  if (!supabase) return jsonError("Connexion Supabase indisponible pour cet environnement.", 503);

  try {
    const { segments = [] } = await context.params;
    if (segments[0] !== "projects") return jsonError("Ressource introuvable.", 404);

    if (segments.length === 1) {
      const url = new URL(request.url);
      const apiStatus = url.searchParams.get("status");
      const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") || 50)));
      let query = supabase
        .from("client_requests")
        .select("id,user_id,user_email,project_id,project_title,payload,admin_status,admin_note,created_at,updated_at")
        .order("created_at", { ascending: false })
        .limit(Number.isFinite(limit) ? limit : 50);
      if (apiStatus) {
        if (!(apiStatus in STATUS_TO_DB)) return jsonError("Statut non reconnu.", 400);
        query = query.eq("admin_status", STATUS_TO_DB[apiStatus as ApiStatus]);
      }
      const { data, error } = await query;
      if (error) throw error;
      return NextResponse.json({
        projects: (data || []).map((item) => ({ ...item, status: DB_TO_STATUS[item.admin_status] || item.admin_status })),
      }, { headers: { "Cache-Control": "no-store" } });
    }

    if (segments.length === 2) {
      const project = await loadProject(supabase, segments[1]);
      if (!project) return jsonError("Projet introuvable.", 404);
      const { data: quote } = await supabase
        .from("client_quotes")
        .select("id,request_id,created_at,client_quote_versions(id,version_number,snapshot,currency,total_amount,valid_until,published_at,created_at)")
        .eq("request_id", project.id)
        .maybeSingle();
      return NextResponse.json({
        project: { ...project, status: DB_TO_STATUS[project.admin_status] || project.admin_status },
        quote,
      }, { headers: { "Cache-Control": "no-store" } });
    }
    return jsonError("Chemin d'accès invalide.", 404);
  } catch {
    return jsonError("Erreur lors de la lecture des données MerKora.", 500);
  }
}

export async function POST(request: Request, context: { params: Promise<{ segments: string[] }> }) {
  if (!authorized(request)) return jsonError("Clé API invalide ou absente.", 401);
  const supabase = getSupabaseAdminClient();
  if (!supabase) return jsonError("Connexion Supabase indisponible pour cet environnement.", 503);

  try {
    const { segments = [] } = await context.params;
    const body: unknown = await request.json();
    if (!isObject(body)) return jsonError("Corps de requête invalide.", 400);

    if (segments.length === 1 && segments[0] === "projects") {
      const title = text(body.title, 160);
      const clientEmail = text(body.clientEmail, 254).toLowerCase();
      if (!title || !clientEmail) return jsonError("Les champs title et clientEmail sont obligatoires.", 400);
      const userId = await findAuthUserIdByEmail(supabase, clientEmail);
      if (!userId) return jsonError("Aucun compte MerKora existant ne correspond à clientEmail. Aucun compte n'a été créé.", 404);

      const projectId = `chatgpt-${randomUUID()}`;
      const payload = isObject(body.payload) ? body.payload : {};
      const { data, error } = await supabase
        .from("client_requests")
        .insert({
          user_id: userId,
          user_email: clientEmail,
          project_id: projectId,
          project_title: title,
          payload,
          admin_status: "to_review",
          admin_note: "",
        })
        .select("id,user_id,user_email,project_id,project_title,payload,admin_status,created_at")
        .single();
      if (error) throw error;
      return NextResponse.json({ project: { ...data, status: "nouveau" } }, { status: 201 });
    }

    if (segments.length === 3 && segments[0] === "projects" && segments[2] === "quote") {
      const project = await loadProject(supabase, segments[1]);
      if (!project) return jsonError("Projet introuvable.", 404);
      const snapshot = isObject(body.snapshot) ? body.snapshot : null;
      const totalAmount = Number(body.totalAmount);
      const currency = text(body.currency, 3).toUpperCase() || "XOF";
      const validUntil = text(body.validUntil, 10);
      if (!snapshot || !Number.isSafeInteger(totalAmount) || totalAmount < 0 || !/^[A-Z]{3}$/.test(currency) || !/^\d{4}-\d{2}-\d{2}$/.test(validUntil)) {
        return jsonError("Devis invalide : snapshot, totalAmount, currency et validUntil sont requis.", 400);
      }

      const adminUserId = await findAuthUserIdByEmail(supabase, MERKORA_ADMIN_EMAIL);
      if (!adminUserId) return jsonError("Compte administrateur MerKora introuvable dans Supabase Auth.", 503);
      const { data: quote, error: quoteError } = await supabase
        .from("client_quotes")
        .upsert({
          request_id: project.id,
          client_user_id: project.user_id,
          created_by: adminUserId,
        }, { onConflict: "request_id" })
        .select("id")
        .single();
      if (quoteError) throw quoteError;

      const { data: previous } = await supabase
        .from("client_quote_versions")
        .select("version_number")
        .eq("quote_id", quote.id)
        .order("version_number", { ascending: false })
        .limit(1)
        .maybeSingle();
      const { data: version, error: versionError } = await supabase
        .from("client_quote_versions")
        .insert({
          quote_id: quote.id,
          client_user_id: project.user_id,
          version_number: (previous?.version_number || 0) + 1,
          snapshot,
          currency,
          total_amount: totalAmount,
          valid_until: validUntil,
          published_at: null,
          created_by: adminUserId,
        })
        .select("id,quote_id,version_number,currency,total_amount,valid_until,published_at,created_at")
        .single();
      if (versionError) throw versionError;
      return NextResponse.json({ quote: version, publication: "draft_only" }, { status: 201 });
    }

    return jsonError("Chemin d'accès invalide.", 404);
  } catch {
    return jsonError("Erreur lors de l'enregistrement dans MerKora.", 500);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ segments: string[] }> }) {
  if (!authorized(request)) return jsonError("Clé API invalide ou absente.", 401);
  const supabase = getSupabaseAdminClient();
  if (!supabase) return jsonError("Connexion Supabase indisponible pour cet environnement.", 503);

  try {
    const { segments = [] } = await context.params;
    if (segments.length !== 3 || segments[0] !== "projects" || segments[2] !== "status") {
      return jsonError("Chemin d'accès invalide.", 404);
    }
    const body: unknown = await request.json();
    if (!isObject(body) || typeof body.status !== "string" || !(body.status in STATUS_TO_DB)) {
      return jsonError("Statut non reconnu. La validation de paiement est exclue.", 400);
    }
    const project = await loadProject(supabase, segments[1]);
    if (!project) return jsonError("Projet introuvable.", 404);

    const { data, error } = await supabase
      .from("client_requests")
      .update({ admin_status: STATUS_TO_DB[body.status as ApiStatus] })
      .eq("id", project.id)
      .select("id,project_id,project_title,admin_status,updated_at")
      .single();
    if (error) throw error;
    return NextResponse.json({ project: { ...data, status: DB_TO_STATUS[data.admin_status] } });
  } catch {
    return jsonError("Erreur lors de la mise à jour du statut MerKora.", 500);
  }
}
