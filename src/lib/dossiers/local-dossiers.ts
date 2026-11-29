export type LocalDossier<T = unknown> = {
  id: string;
  title: string;
  journey?: "catalogue" | "idp" | "drt";
  payload: T;
  version: number;
  /** Last cloud version successfully observed for this local dossier. */
  syncedVersion?: number;
  updatedAt: string;
};

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const STORAGE_KEY = "merkora:dossiers:v1";

/** Local-first storage: a dossier is persisted before any network request is attempted. */
export function readLocalDossiers<T = unknown>(storage: StorageLike): LocalDossier<T>[] {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(STORAGE_KEY) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is LocalDossier<T> =>
      Boolean(item && typeof item === "object" &&
        typeof item.id === "string" &&
        typeof item.title === "string" &&
        typeof item.version === "number" &&
        typeof item.updatedAt === "string" &&
        "payload" in item),
    );
  } catch {
    return [];
  }
}

export function saveLocalDossier<T>(storage: StorageLike, dossier: LocalDossier<T>): LocalDossier<T>[] {
  const existing = readLocalDossiers<T>(storage);
  const next = [dossier, ...existing.filter(item => item.id !== dossier.id)]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  storage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
}

/** Adds a cloud sync marker without replacing the current local payload or version. */
export function markDossierSyncedIfNotOlder<T>(
  dossier: LocalDossier<T>,
  syncedVersion: number,
): LocalDossier<T> | null {
  const previousSyncedVersion = dossier.syncedVersion ?? 0;
  if (
    !Number.isSafeInteger(dossier.version) || dossier.version < 1 ||
    !Number.isSafeInteger(previousSyncedVersion) || previousSyncedVersion < 0 ||
    !Number.isSafeInteger(syncedVersion) || syncedVersion < 1
  ) {
    return null;
  }
  const highestSyncedVersion = Math.max(previousSyncedVersion, syncedVersion);
  if (dossier.version < highestSyncedVersion) return null;
  return { ...dossier, syncedVersion: highestSyncedVersion };
}

/** A cloud restore is safe only when it cannot replace an unsynced or divergent local copy. */
export function canRestoreCloudDossier<T>(
  local: LocalDossier<T> | undefined,
  cloudVersion: number,
): boolean {
  if (!Number.isSafeInteger(cloudVersion) || cloudVersion < 1) return false;
  if (!local) return true;
  return local.version === cloudVersion && local.syncedVersion === cloudVersion;
}

export function getLatestLocalDossier<T = unknown>(
  storage: StorageLike,
  matches?: (dossier: LocalDossier<T>) => boolean,
): LocalDossier<T> | null {
  const dossiers = readLocalDossiers<T>(storage);
  return (matches ? dossiers.find(matches) : dossiers[0]) ?? null;
}

export function browserDossierStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try { return window.localStorage; } catch { return null; }
}
