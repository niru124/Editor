import type { Clip, Project } from "@vedit/schema";
import { registry } from "./render";
import { isTrackLockedForClip } from "./store/helpers";
import { useEditor } from "../store";

export type BatchScope = "selected" | "track" | "media" | "all";

export const BATCH_SCOPES: { id: BatchScope; label: string }[] = [
  { id: "selected", label: "Selected" },
  { id: "track", label: "Track" },
  { id: "media", label: "Videos & images" },
  { id: "all", label: "All clips" },
];

export function resolveBatchScope(
  project: Project,
  scope: BatchScope,
  opts: { trackId?: string; selectedIds: string[] }
): Clip[] {
  const all = project.tracks.flatMap((t) => t.clips);
  switch (scope) {
    case "selected": {
      const ids = new Set(opts.selectedIds);
      return all.filter((c) => ids.has(c.id));
    }
    case "track": {
      const track = project.tracks.find((t) => t.id === opts.trackId);
      return track ? [...track.clips] : [];
    }
    case "media":
      return all.filter((c) => c.plugin === "image.basic" || c.plugin === "video.basic");
    case "all":
    default:
      return all;
  }
}

export function rid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

/** Adds a preset animation to one clip, sized to the clip (shared by single + batch apply). */
export function addPresetToClip(clipId: string, pluginId: string, group: string): boolean {
  const st = useEditor.getState();
  const clip = st.project?.tracks.flatMap((t) => t.clips).find((c) => c.id === clipId);
  const plugin = registry.getAnimation(pluginId);
  if (!clip || !plugin) return false;
  if (st.project && isTrackLockedForClip(st.project, clipId)) return false;
  const isLoop = group === "loop" || plugin.loop === true;
  const duration = isLoop
    ? Math.min(1.6, Math.max(0.6, clip.duration))
    : Math.min(0.7, clip.duration);
  const start = group === "out" ? Math.max(0, clip.duration - duration) : 0;
  st.addAnimationToClip(clipId, {
    id: rid("a"),
    plugin: pluginId,
    params: { ...plugin.defaults },
    start,
    duration,
    easing: "linear",
  });
  return true;
}
