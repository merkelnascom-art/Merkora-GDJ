import type { LocalDossier } from "./local-dossiers";

export type DossierSyncResult =
  | { status: "synced"; syncedVersion: number }
  | { status: "unchanged"; syncedVersion: number }
  | { status: "conflict"; message: string }
  | { status: "unauthenticated" }
  | { status: "unavailable"; message: string }
  | { status: "error"; message: string };

export type DossierFetch = (input: string, init?: RequestInit) => Promise<Response>;

type DossierApiResponse = {
  dossier?: {
    id?: unknown;
    version?: unknown;
  };
  error?: unknown;
};

/**
 * Synchronizes one local dossier without ever replacing a newer cloud version.
 * The caller must persist the returned syncedVersion locally; the local payload
 * remains the source of truth until the cloud confirms the exact version.
 */
export async function syncDossierToCloud(
  dossier: LocalDossier,
  fetcher: DossierFetch = fetch,
): Promise<DossierSyncResult> {
  if (!dossier.id.trim() || !dossier.title.trim() || !Number.isSafeInteger(dossier.version) || dossier.version < 1) {
    return { status: "error", message: "Le dossier local est incomplet ou sa version est invalide." };
  }

  if (dossier.syncedVersion !== undefined) {
    if (!Number.isSafeInteger(dossier.syncedVersion) || dossier.syncedVersion < 1) {
      return { status: "error", message: "La version cloud mémorisée est invalide." };
    }
    if (dossier.version < dossier.syncedVersion) {
      return { status: "conflict", message: "La copie locale est plus ancienne que la version cloud connue." };
    }
    if (dossier.version === dossier.syncedVersion) {
      return { status: "unchanged", syncedVersion: dossier.syncedVersion };
    }
  }

  const isNew = dossier.syncedVersion === undefined;
  const body = isNew
    ? {
        id: dossier.id,
        title: dossier.title,
        journey: dossier.journey ?? "drt",
        payload: dossier.payload,
        version: dossier.version,
      }
    : {
        id: dossier.id,
        title: dossier.title,
        journey: dossier.journey ?? "drt",
        payload: dossier.payload,
        expectedVersion: dossier.syncedVersion,
        version: dossier.version,
      };

  try {
    const response = await fetcher("/api/dossiers", {
      method: isNew ? "POST" : "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    if (response.status === 401) return { status: "unauthenticated" };
    if (response.status === 503) {
      return { status: "unavailable", message: "La synchronisation cloud n'est pas configurée." };
    }
    if (response.status === 409) {
      return { status: "conflict", message: "Une autre version de ce dossier existe dans le cloud. La copie locale est conservée." };
    }

    const result = await response.json().catch(() => null) as DossierApiResponse | null;
    if (!response.ok) {
      return {
        status: "error",
        message: typeof result?.error === "string" ? result.error : "La synchronisation du dossier a échoué.",
      };
    }

    const cloudId = result?.dossier?.id;
    const cloudVersion = result?.dossier?.version;
    if (cloudId !== dossier.id || !Number.isSafeInteger(cloudVersion) || cloudVersion !== dossier.version) {
      return { status: "error", message: "La confirmation cloud ne correspond pas à la version locale envoyée." };
    }

    return { status: "synced", syncedVersion: cloudVersion as number };
  } catch {
    return { status: "error", message: "Le réseau est indisponible. Le dossier local est conservé." };
  }
}
