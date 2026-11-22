/**
 * Deep-clone JSON-shaped project data for undo/redo snapshots.
 *
 * `structuredClone` copies strings, which is catastrophic here: projects embed
 * media as base64 data URLs, so one snapshot of a project with a 100 MB video
 * copies all 100 MB. At the 40-step history limit that is multiple gigabytes —
 * enough to OOM the tab.
 *
 * Primitive values (including strings) are immutable, so snapshots can safely
 * share them by reference. Only arrays and plain objects need to be cloned;
 * that keeps a full history's overhead proportional to the timeline structure
 * (kilobytes) instead of the embedded media (hundreds of megabytes).
 */
export function cloneProject<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((entry) => cloneProject(entry)) as unknown as T;
  }
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>)) {
      out[key] = cloneProject((value as Record<string, unknown>)[key]);
    }
    return out as T;
  }
  return value;
}
