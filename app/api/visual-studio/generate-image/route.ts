import { randomUUID } from "node:crypto";
import { generateText } from "ai";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

type RequestBody = {
  projectId?: unknown; operationId?: unknown; walletPin?: unknown;
  projectName?: unknown; productType?: unknown; projectContext?: unknown;
  visualPrompt?: unknown; visualMood?: unknown; palette?: unknown; device?: unknown;
};
const clean = (value: unknown, max = 1800) =>
  typeof value === "string" ? value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, " ").trim().slice(0, max) : "";
const uuid = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  try { return Boolean(origin && host && new URL(origin).host === host); }
  catch { return false; }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Requête non autorisée." }, { status: 403 });
  const supabase = await getSupabaseServerClient();
  if (!supabase) return Response.json({ error: "Service de génération indisponible." }, { status: 503 });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return Response.json({ error: "Connecte-toi pour générer une maquette." }, { status: 401 });

  let body: RequestBody;
  try { body = await request.json() as RequestBody; }
  catch { return Response.json({ error: "La demande de génération est invalide." }, { status: 400 }); }
  const projectId = clean(body.projectId, 160);
  const operationId = uuid(body.operationId) ? body.operationId : randomUUID();
  const walletPin = typeof body.walletPin === "string" && body.walletPin.length > 0 ? body.walletPin : null;
  const projectName = clean(body.projectName, 120);
  const productType = clean(body.productType, 120);
  const projectContext = clean(body.projectContext, 2600);
  const visualPrompt = clean(body.visualPrompt, 1800);
  const visualMood = clean(body.visualMood, 900);
  const palette = clean(body.palette, 30);
  const device = clean(body.device, 20);

  if (!projectId || !projectName || (!projectContext && !visualPrompt)) {
    return Response.json({ error: "Le dossier du projet est insuffisant pour créer un visuel fidèle." }, { status: 422 });
  }
  if (walletPin !== null && !/^[0-9]{6}$/.test(walletPin)) {
    return Response.json({ error: "Le code portefeuille doit contenir six chiffres." }, { status: 400 });
  }

  const { data: reservation, error: reservationError } = await supabase.rpc("gdj_reserve_mockup_generation", {
    p_operation_id: operationId, p_project_id: projectId, p_pin: walletPin,
  });
  if (reservationError || !reservation || typeof reservation !== "object") {
    return Response.json({ error: "Impossible de vérifier le quota et le portefeuille GDJ." }, { status: 503 });
  }
  const reserved = reservation as Record<string, unknown>;
  if (reserved.status === "payment_required") {
    return Response.json({
      paymentRequired: true,
      priceXof: Number(reserved.price_xof ?? 500),
      amountGdj: Number(reserved.amount_gdj ?? 2000),
      message: "Ton quota de maquettes est épuisé. Confirme le débit GDJ pour continuer.",
    }, { status: 402 });
  }
  if (reserved.status === "subscription_required") {
    return Response.json({ error: "Un abonnement actif est nécessaire pour générer une maquette." }, { status: 403 });
  }
  if (reserved.status === "pin_invalid") {
    return Response.json({ error: "Code portefeuille incorrect ou temporairement verrouillé." }, { status: 403 });
  }
  if (reserved.status !== "reserved") {
    return Response.json({ error: "Le quota de génération n’a pas pu être réservé." }, { status: 409 });
  }

  try {
    const result = await generateText({
      model: "google/gemini-3.1-flash-image-preview",
      prompt: [
        "Create one polished, original, high-fidelity visual asset for a real product mockup.",
        "This is an image asset, not a screenshot of a website and not a collage of UI screens.",
        "Represent the client project, not a generic ecommerce template or generic admin dashboard.",
        "Do not invent logos, readable text, metrics, prices, testimonials, brands, people identities, or claims.",
        "Use a professional art direction suitable for a premium product presentation. Keep composition clear and usable as a wide hero visual.",
        "Project name: " + projectName,
        "Product type: " + (productType || "To infer from the project dossier"),
        "Client dossier: " + projectContext,
        "Visual direction: " + visualPrompt,
        "Mood: " + visualMood,
        "Palette: " + (palette || "Choose the most coherent palette from the brief"),
        "Target preview: " + (device || "responsive web and mobile"),
        "Prioritize objects, environments, people at a non-identifiable illustrative level, and visual metaphors explicitly relevant to this project. Avoid unrelated stock-photo clichés.",
      ].join("\n\n"),
    });
    const generated = result.files.find((file) => file.mediaType?.startsWith("image/"));
    if (!generated) throw new Error("Le modèle n’a pas retourné d’image.");

    const { data: completion, error: completionError } = await supabase.rpc("gdj_complete_mockup_generation", {
      p_operation_id: operationId,
    });
    if (completionError || !completion || (completion as Record<string, unknown>).status !== "completed") {
      throw new Error("Le règlement de la génération n’a pas pu être confirmé. Le visuel n’a pas été livré.");
    }

    return Response.json({
      image: "data:" + generated.mediaType + ";base64," + generated.base64,
      mediaType: generated.mediaType,
      model: result.response.modelId,
      billing: {
        included: Boolean(reserved.included),
        priceXof: Number(reserved.price_xof ?? 0),
        amountGdj: Number(reserved.amount_gdj ?? 0),
        tier: reserved.tier,
      },
    });
  } catch (error) {
    const cancellation = await supabase.rpc("gdj_cancel_mockup_generation", { p_operation_id: operationId });
    const cancellationPayload = cancellation.data && typeof cancellation.data === "object"
      ? cancellation.data as Record<string, unknown>
      : null;
    const billingRecovered = !cancellation.error && Boolean(cancellationPayload) &&
      ["cancelled", "canceled", "released", "already_cancelled", "not_charged"].includes(
        String(cancellationPayload?.status ?? "").toLowerCase(),
      );
    const rawMessage = error instanceof Error ? error.message : "Erreur inconnue";
    const safeMessage = rawMessage
      .replace(/Bearer\\s+[A-Za-z0-9._~+/-]+=*/gi, "[secret masqué]")
      .replace(/\\bsk-[A-Za-z0-9_-]{8,}\\b/g, "[secret masqué]")
      .replace(/(?:api[_ -]?key|secret|token)\\s*[:=]\\s*[^\\s,;]+/gi, "[secret masqué]")
      .slice(0, 320);
    console.error("MerKora visual generation failed:", {
      model: "google/gemini-3.1-flash-image-preview",
      error: safeMessage,
      billingRecovered,
      cancellationError: cancellation.error?.message,
    });
    return Response.json({
      error: billingRecovered
        ? "Le fournisseur IA n’a pas pu créer le visuel. La réservation GDJ a été annulée ; aucun débit n’est conservé."
        : "La génération a échoué et le remboursement automatique de la réservation n’a pas pu être confirmé. N’effectue pas un second paiement ; contacte l’assistance avec la référence ci-dessous.",
      diagnostic: safeMessage,
      billingRecoveryRequired: !billingRecovered,
      operationId,
    }, { status: 503 });
  }
}
