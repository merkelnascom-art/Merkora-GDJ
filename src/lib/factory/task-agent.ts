export type FactoryTaskArtifact = { path: string; content: string };

export type FactoryTaskAgentResult = {
  ok: boolean;
  summary: string;
  files: FactoryTaskArtifact[];
  evidence: Array<{ type: string; name: string; content: string }>;
};

/** Shared path policy for AI-produced project artifacts. */
export function safeArtifactPath(path: string): boolean {
  if (!path || path.length > 180 || path.startsWith("/") || path.includes("\\") ||
      path.split("/").some((part) => !part || part === "." || part === "..")) return false;
  return /^(src|docs)\/[a-zA-Z0-9._/-]+$/.test(path) &&
    !/(^|\/)\.env([^/]*)(\/|$)|(^|\/)(package\.json|.*lock|next\.config\.|middleware\.|instrumentation\.)/i.test(path);
}
