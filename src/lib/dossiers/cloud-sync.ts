import type { LocalDossier } from "./local-dossiers";

export type DossierSyncResult =
  | { status: "synced"; syncedVersion: number }
  | { status: "unchanged"; syncedVersion: number }
  | { status: "conflict"; message: string }
  | { status: "unauthenticated" }
  | { status: "unavailable"; message: string }
  | { status: "error"; message: string };

export type DossierFetch = (input: string, init?: RequestInit) => Promise<Response>;

export async function syncDossierToCloud(
  dossier: LocalDossier,
  fetcher: DossierFetch = fetch,
): Promise<DossierSyncResult> {
  throw new Error("Not implemented");
}
