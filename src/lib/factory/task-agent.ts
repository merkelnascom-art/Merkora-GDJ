export type FactoryTaskArtifact = { path: string; content: string };

export type FactoryTaskAgentResult = {
  ok: boolean;
  summary: string;
  files: FactoryTaskArtifact[];
  evidence: Array<{ type: string; name: string; content: string }>;
};
