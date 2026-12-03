import type { UnderstandingSession } from "@/lib/merkora-core/situation-intake-engine";
import { isDrtUnderstandingSessionPayload } from "@/lib/merkora-core/journey-boundaries";
import type { ProjectUnderstanding } from "@/lib/merkora-core/project-diagnostic";
import type { ProductDefinitionSession } from "@/lib/merkora-core/product-definition";
import type { SolutionProposal } from "@/lib/merkora-core/solution-proposal";
import type { SolutionProductProfile } from "@/lib/merkora-core/solution-catalog";
import type { WorkspacePlan } from "@/lib/merkora-core/screen-seven";
import type { ScreenSevenVisualModel, ScreenSevenPalette } from "@/lib/merkora-core/screen-seven-visual";
import type { CatalogOrderSnapshot } from "@/lib/merkora-core/catalog-order";
import {
  browserDossierStorage,
  readLocalDossiers,
  type LocalDossier,
  type StorageLike,
} from "./local-dossiers";
import {
  persistDossierAndSync,
  type PersistDossierResult,
} from "./save-and-sync";
import type { DossierFetch } from "./cloud-sync";

export interface MerkoraProjectArtifacts {
  understanding?: ProjectUnderstanding;
  productDefinition?: ProductDefinitionSession;
  solutionProposal?: SolutionProposal;
  productProfile?: SolutionProductProfile;
  workspacePlan?: WorkspacePlan;
  visualModel?: ScreenSevenVisualModel;
  visualSettings?: { palette?: ScreenSevenPalette; device?: "desktop" | "tablet" | "mobile" };
  quotePreview?: unknown;
  factoryPlan?: unknown;
  deliveryReview?: unknown;
  aiInsights?: unknown;
  validations?: Record<string, { status: "proposed" | "confirmed" | "rejected" | "superseded"; version: number }>;
  catalogOrderSnapshot?: CatalogOrderSnapshot;
}

export interface MerkoraProjectBundle {
  schemaVersion: 1;
  artifacts: MerkoraProjectArtifacts;
  updatedAt: string;
}

/**
 * The top-level UnderstandingSession fields remain intact for compatibility
 * with existing DRT restore code. New engines share their versioned artifacts
 * under merkoraProjectBundle instead of creating parallel project records.
 */
export type MerkoraProjectBundlePayload = UnderstandingSession & {
  merkoraProjectBundle: MerkoraProjectBundle;
};

export type MerkoraProjectBundlePatch = Partial<MerkoraProjectArtifacts>;

function previousBundle(value: unknown): MerkoraProjectBundle | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const bundle = (value as Record<string, unknown>).merkoraProjectBundle;
  if (!bundle || typeof bundle !== "object" || Array.isArray(bundle)) return undefined;
  const candidate = bundle as Record<string, unknown>;
  if (candidate.schemaVersion !== 1 || !candidate.artifacts || typeof candidate.artifacts !== "object" || Array.isArray(candidate.artifacts)) {
    return undefined;
  }
  return candidate as unknown as MerkoraProjectBundle;
}

export function mergeMerkoraProjectBundle(
  session: UnderstandingSession,
  previousPayload: unknown,
  patch: MerkoraProjectBundlePatch,
  updatedAt = new Date().toISOString(),
): MerkoraProjectBundlePayload {
  const existing = previousBundle(previousPayload);
  return {
    ...session,
    merkoraProjectBundle: {
      schemaVersion: 1,
      artifacts: {
        ...(existing?.artifacts ?? {}),
        ...patch,
      },
      updatedAt,
    },
  };
}

/**
 * Saves the latest project bundle locally before attempting optimistic cloud
 * synchronization. A network/auth failure never discards the local dossier.
 */
export async function persistMerkoraProjectBundle(
  storage: StorageLike,
  session: UnderstandingSession,
  patch: MerkoraProjectBundlePatch,
  fetcher?: DossierFetch,
): Promise<PersistDossierResult<MerkoraProjectBundlePayload>> {
  const existing = readLocalDossiers<unknown>(storage).find((item) => item.id === session.id);
  const payload = mergeMerkoraProjectBundle(session, existing?.payload, patch);
  const dossier: LocalDossier<MerkoraProjectBundlePayload> = {
    id: session.id,
    title: session.originalDescription.slice(0, 120) || "Nouveau projet",
    journey: "drt",
    payload,
    version: existing?.version ?? Math.max(1, session.version),
    syncedVersion: existing?.syncedVersion,
    updatedAt: new Date().toISOString(),
  };
  return persistDossierAndSync(storage, dossier, fetcher);
}

let projectBundleSyncQueue: Promise<unknown> = Promise.resolve();

/** Client helper used by DRT screens to update the same cloud dossier in order. */
export async function persistCurrentProjectArtifacts(
  patch: MerkoraProjectBundlePatch,
): Promise<PersistDossierResult<MerkoraProjectBundlePayload> | null> {
  const task = projectBundleSyncQueue.then(async () => {
    if (typeof window === "undefined") return null;
    let source: unknown;
    try {
      const raw = window.sessionStorage.getItem("merkora-v2-understanding-session");
      source = raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
    if (!isDrtUnderstandingSessionPayload(source)) return null;
    const storage = browserDossierStorage();
    if (!storage) return null;
    return persistMerkoraProjectBundle(storage, source as UnderstandingSession, patch);
  });
  projectBundleSyncQueue = task.then(() => undefined, () => undefined);
  return task;
}
