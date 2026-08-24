import type { Project } from "@vedit/schema";
import { migrate } from "@vedit/schema";

export interface StoredProjectMeta {
  id: string;
  name: string;
  width: number;
  height: number;
  fps: number;
  savedAt: number;
}

/**
 * Recent projects live in IndexedDB (freecut-style): one atomic record per
 * project plus an optional thumbnail Blob — no ~5MB localStorage ceiling for
 * embedded media. The full project JSON rides in the same record under
 * `data`; the list view reads metas from the same store and sorts by
 * savedAt, so there is no second index to keep in sync.
 */

const DB_NAME = "vedit-db";
const DB_VERSION = 1;
const STORE = "projects";

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
    });
  }
  return dbPromise;
}

function tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDB().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(STORE, mode);
        const request = run(transaction.objectStore(STORE));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
      })
  );
}

let migrated = false;

/** One-time carry-over of the legacy localStorage projects into IndexedDB. */
async function migrateLegacyLocalStorage(): Promise<void> {
  if (migrated) return;
  migrated = true;
  try {
    const raw = localStorage.getItem("vedit:projects");
    if (!raw) return;
    const metas = JSON.parse(raw) as StoredProjectMeta[];
    for (const meta of metas) {
      const payload = localStorage.getItem(`vedit:project:${meta.id}`);
      if (!payload) continue;
      await tx("readwrite", (store) =>
        store.put({ ...meta, data: payload })
      );
      localStorage.removeItem(`vedit:project:${meta.id}`);
    }
    localStorage.removeItem("vedit:projects");
  } catch (e) {
    console.warn("[vedit] legacy localStorage migration failed:", e);
  }
}

export async function listProjects(): Promise<StoredProjectMeta[]> {
  try {
    await migrateLegacyLocalStorage();
    const records = await tx<StoredProjectMeta[]>("readonly", (store) => store.getAll());
    return records
      .map(({ id, name, width, height, fps, savedAt }) => ({ id, name, width, height, fps, savedAt }))
      .sort((a, b) => b.savedAt - a.savedAt);
  } catch (e) {
    console.warn("[vedit] listProjects failed:", e);
    return [];
  }
}

export async function saveProjectToStorage(
  project: Project,
  id: string,
  thumbnail?: Blob
): Promise<boolean> {
  try {
    await migrateLegacyLocalStorage();
    const existing = await tx<{ thumbnail?: Blob } | undefined>("readonly", (store) => store.get(id));
    const record = {
      id,
      name: project.meta.name,
      width: project.meta.width,
      height: project.meta.height,
      fps: project.meta.fps,
      savedAt: Date.now(),
      data: JSON.stringify({ ...project, storageId: id }),
      ...(thumbnail ? { thumbnail } : existing?.thumbnail ? { thumbnail: existing.thumbnail } : {}),
    };
    await tx("readwrite", (store) => store.put(record));
    return true;
  } catch (e) {
    console.warn("[vedit] project save failed:", e);
    return false;
  }
}

export async function loadProjectFromStorage(id: string): Promise<Project | null> {
  try {
    await migrateLegacyLocalStorage();
    const record = await tx<{ data: string } | undefined>("readonly", (store) => store.get(id));
    if (!record) return null;
    const result = migrate(JSON.parse(record.data));
    if (!result.ok) {
      console.warn("[vedit] stored project failed validation:", result.error);
      return null;
    }
    return result.project;
  } catch {
    return null;
  }
}

export async function getProjectThumbnail(id: string): Promise<Blob | null> {
  try {
    const record = await tx<{ thumbnail?: Blob } | undefined>("readonly", (store) => store.get(id));
    return record?.thumbnail ?? null;
  } catch {
    return null;
  }
}

export async function deleteProjectFromStorage(id: string): Promise<void> {
  try {
    await tx("readwrite", (store) => store.delete(id));
  } catch (e) {
    console.warn("[vedit] project delete failed:", e);
  }
}

export function formatRelative(ts: number): string {
  const diff = Date.now() - ts;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(ts).toLocaleDateString();
}
