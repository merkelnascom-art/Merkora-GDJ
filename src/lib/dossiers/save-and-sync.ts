import {
  markDossierSyncedIfNotOlder,
  readLocalDossiers,
  saveLocalDossier,
  type LocalDossier,
  type StorageLike,
} from "./local-dossiers";
import { syncDossierToCloud, type DossierFetch, type DossierSyncResult } from "./cloud-sync";

export type PersistDossierResult<T> = {
  dossier: LocalDossier<T>;
  sync: DossierSyncResult;
};

/**
 * Persist a journey dossier locally first, then synchronize its exact version.
 * A cloud outage or conflict never removes or replaces the local copy.
 */
export async function persistDossierAndSync<T>(
  storage: StorageLike,
  input: LocalDossier<T>,
  fetcher?: DossierFetch,
): Promise<PersistDossierResult<T>> {
  const existing = readLocalDossiers<T>(storage).find((item) => item.id === input.id);
  const unchanged = Boolean(
    existing &&
    existing.title === input.title &&
    (existing.journey ?? "drt") === (input.journey ?? "drt") &&
    JSON.stringify(existing.payload) === JSON.stringify(input.payload),
  );

  const dossier: LocalDossier<T> = {
    ...input,
    version: existing ? existing.version + (unchanged ? 0 : 1) : Math.max(1, input.version),
    syncedVersion: existing?.syncedVersion,
    updatedAt: unchanged && existing ? existing.updatedAt : input.updatedAt,
  };

  saveLocalDossier(storage, dossier);
  const sync = await syncDossierToCloud(dossier, fetcher);
  if (sync.status === "synced" || sync.status === "unchanged") {
    const latest = readLocalDossiers<T>(storage).find((item) => item.id === dossier.id);
    if (latest) {
      const marked = markDossierSyncedIfNotOlder(latest, sync.syncedVersion);
      if (marked) saveLocalDossier(storage, marked);
    }
  }

  return { dossier, sync };
}
