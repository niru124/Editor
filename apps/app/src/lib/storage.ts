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

const INDEX_KEY = "vedit:projects";
const projectKey = (id: string) => `vedit:project:${id}`;
let quotaWarned = false;

export function listProjects(): StoredProjectMeta[] {
  try {
    const raw = localStorage.getItem(INDEX_KEY);
    const list = raw ? (JSON.parse(raw) as StoredProjectMeta[]) : [];
    return list.sort((a, b) => b.savedAt - a.savedAt);
  } catch {
    return [];
  }
}

function upsertIndex(entry: StoredProjectMeta): void {
  const list = listProjects().filter((p) => p.id !== entry.id);
  list.unshift(entry);
  localStorage.setItem(INDEX_KEY, JSON.stringify(list));
}

export function saveProjectToStorage(project: Project, id: string): boolean {
  try {
    localStorage.setItem(projectKey(id), JSON.stringify({ ...project, storageId: id }));
    upsertIndex({
      id,
      name: project.meta.name,
      width: project.meta.width,
      height: project.meta.height,
      fps: project.meta.fps,
      savedAt: Date.now(),
    });
    return true;
  } catch (e) {
    if (!quotaWarned) {
      quotaWarned = true;
      alert(
        "Browser autosave failed — the project likely exceeds the ~5MB localStorage limit (usually large embedded videos). Use Save to download the .vproj instead."
      );
    }
    console.warn("[vedit] autosave failed:", e);
    return false;
  }
}

export function loadProjectFromStorage(id: string): Project | null {
  try {
    const raw = localStorage.getItem(projectKey(id));
    if (!raw) return null;
    const result = migrate(JSON.parse(raw));
    if (!result.ok) {
      console.warn("[vedit] stored project failed validation:", result.error);
      return null;
    }
    return result.project;
  } catch {
    return null;
  }
}

export function deleteProjectFromStorage(id: string): void {
  localStorage.removeItem(projectKey(id));
  const list = listProjects().filter((p) => p.id !== id);
  localStorage.setItem(INDEX_KEY, JSON.stringify(list));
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
