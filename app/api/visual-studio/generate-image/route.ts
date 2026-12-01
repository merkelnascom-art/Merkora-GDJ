import { generateText } from "ai";

export const runtime = "nodejs";
export const maxDuration = 60;

type RequestBody = {
  projectName?: unknown;
  productType?: unknown;
  projectContext?: unknown;
  visualPrompt?: unknown;
  visualMood?: unknown;
  palette?: unknown;
  device?: unknown;
};

const clean = (value: unknown, max = 1800) =>
  typeof value === "string" ? value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, " ").trim().slice(0, max) : "";

export async function POST(request: Request) {
  let body: RequestBody;
  try {
    body = await request.json() as RequestBody;
  } catch {
    return Response.json({ error: "La demande de génération est invalide." }, { status: 400 });
  }

  const projectName = clean(body.projectName, 120);
  const productType = clean(body.productType, 120);
  const projectContext = clean(body.projectContext, 2600);
  const visualPrompt = clean(body.visualPrompt, 1800);
  const visualMood = clean(body.visualMood, 900);
  const palette = clean(body.palette, 30);
  const device = clean(body.device, 20);

  if (!projectName || (!projectContext && !visualPrompt)) {
    return Response.json({ error: "Le dossier du projet est insuffisant pour créer un visuel fidèle." }, { status: 422 });
  }

  try {
    const result = await generateText({
      model: "google/gemini-3.1-flash-image-preview",
      prompt: [
        "Create one polished, original, high-fidelity visual asset for a real product mockup.",
        "This is an image asset, not a screenshot of a website and not a collage of UI screens.",
        "Represent the client's actual project, not a generic ecommerce template or generic admin dashboard.",
        "Do not invent logos, readable text, metrics, prices, testimonials, brands, people identities, or claims.",
        "Use a professional art direction suitable for a premium product presentation. Keep composition clear and usable as a wide hero visual.",
        `Project name: ${projectName}`,
        `Product type: ${productType || "To infer from the project dossier"}`,
        `Client dossier: ${projectContext}`,
        `Visual direction: ${visualPrompt}`,
        `Mood: ${visualMood}`,
        `Palette: ${palette || "Choose the most coherent palette from the brief"}`,
        `Target preview: ${device || "responsive web and mobile"}`,
        "Prioritize objects, environments, people at a non-identifiable illustrative level, and visual metaphors explicitly relevant to this project. Avoid unrelated stock-photo clichés.",
      ].join("\n\n"),
    });

    const generated = result.files.find((file) => file.mediaType?.startsWith("image/"));
    if (!generated) {
      return Response.json({ error: "Le modèle n'a pas retourné d'image. Réessaie avec un brief plus précis." }, { status: 502 });
    }

    return Response.json({
      image: `data:${generated.mediaType};base64,${generated.base64}`,
      mediaType: generated.mediaType,
      model: result.response.modelId,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erreur inconnue";
    console.error("MerKora visual generation failed:", message);
    return Response.json({
      error: "Le service de génération visuelle n'est pas disponible pour le moment. Vérifie la connexion Vercel AI Gateway de cette Preview.",
    }, { status: 503 });
  }
}
