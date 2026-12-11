import type { StateCreator } from "zustand";
import type { Keyframe } from "@vedit/schema";
import type { EditorState } from "../../store";
import {
  deleteTrackKey,
  findClip,
  isTrackLockedForClip,
  mergedPathTimes,
  moveTrackKey,
  PATH_PROPS,
  pathIndexOf,
  setTrackEasingAt,
  setTrackValueAt,
  upsertTrackKey,
} from "./helpers";

export const createPathSlice: StateCreator<EditorState, [], [], Pick<EditorState, "showMotionPath" | "setShowMotionPath" | "pathTool" | "setPathTool" | "togglePathTool" | "moveWholePath" | "setMoveWholePath" | "toggleMoveWholePath" | "translatePathKeys" | "selectedPathKey" | "setSelectedPathKey" | "addPathKey" | "updatePathKey" | "removePathKey" | "setPathKeys" | "clearPathKeys">> = (set, get) => ({
  showMotionPath: true,
  setShowMotionPath: (v) => set({ showMotionPath: v }),
  pathTool: false,
  setPathTool: (v) => set({ pathTool: v }),
  togglePathTool: () => set((s) => ({ pathTool: !s.pathTool })),
  moveWholePath: false,
  setMoveWholePath: (v) => set((s) => ({ moveWholePath: v, ...(v ? { pathTool: false } : {}) })),
  toggleMoveWholePath: () => set((s) => ({ moveWholePath: !s.moveWholePath, ...(!s.moveWholePath ? { pathTool: false } : {}) })),
  selectedPathKey: null,
  setSelectedPathKey: (v) => set({ selectedPathKey: v }),

  addPathKey: (clipId, t, x, y, easing, extra) => {
    const p = get().project;
    if (!p) return;
    const found = findClip(p, clipId);
    if (!found) return;
    if (isTrackLockedForClip(p, clipId)) return;
    get().pushHistory();
    const clip = found.clip;
    const tc = Math.max(0, Math.min(Number(t.toFixed(3)), Math.max(0, clip.duration - 1e-3)));
    upsertTrackKey(clip, "x", tc, Math.round(x * 10) / 10, easing);
    upsertTrackKey(clip, "y", tc, Math.round(y * 10) / 10, easing);
    if (extra?.scale !== undefined) {
      upsertTrackKey(clip, "scale", tc, Math.max(0.01, Math.round(extra.scale * 1000) / 1000), easing);
    }
    if (extra?.rotation !== undefined) {
      upsertTrackKey(clip, "rotation", tc, Math.round(extra.rotation * 10) / 10, easing);
    }
    if (extra?.opacity !== undefined) {
      upsertTrackKey(clip, "opacity", tc, Math.max(0, Math.min(1, Math.round(extra.opacity * 1000) / 1000)), easing);
    }
    set({ selectedPathKey: pathIndexOf(clip, tc), rev: get().rev + 1 });
  },

  updatePathKey: (clipId, index, patch) => {
    const p = get().project;
    if (!p) return;
    const found = findClip(p, clipId);
    if (!found) return;
    if (isTrackLockedForClip(p, clipId)) return;
    const clip = found.clip;
    const cur = mergedPathTimes(clip)[index];
    if (cur === undefined) return;
    if (patch.x !== undefined) setTrackValueAt(clip, "x", cur, Math.round(patch.x * 10) / 10);
    if (patch.y !== undefined) setTrackValueAt(clip, "y", cur, Math.round(patch.y * 10) / 10);
    if (patch.scale !== undefined) {
      setTrackValueAt(clip, "scale", cur, Math.max(0.01, Math.round(patch.scale * 1000) / 1000));
    }
    if (patch.rotation !== undefined) {
      setTrackValueAt(clip, "rotation", cur, Math.round(patch.rotation * 10) / 10);
    }
    if (patch.opacity !== undefined) {
      setTrackValueAt(clip, "opacity", cur, Math.max(0, Math.min(1, Math.round(patch.opacity * 1000) / 1000)));
    }
    if (patch.easing !== undefined) {
      for (const prop of PATH_PROPS) setTrackEasingAt(clip, prop, cur, patch.easing);
    }
    let nextIndex = index;
    if (patch.t !== undefined) {
      const tc = Math.max(0, Math.min(Number(patch.t.toFixed(3)), Math.max(0, clip.duration - 1e-3)));
      for (const prop of PATH_PROPS) moveTrackKey(clip, prop, cur, tc);
      nextIndex = pathIndexOf(clip, tc);
    }
    set({ selectedPathKey: nextIndex, rev: get().rev + 1 });
  },

  translatePathKeys: (clipId, dx, dy) => {
    const p = get().project;
    if (!p || (!dx && !dy)) return;
    const found = findClip(p, clipId);
    if (!found) return;
    if (isTrackLockedForClip(p, clipId)) return;
    const clip = found.clip;
    // Apply the same offset to every x/y key, including the older
    // "transform.x" spelling, so the path keeps its exact shape and timing.
    for (const [prop, delta] of [["x", dx], ["y", dy]] as const) {
      for (const name of [prop, `transform.${prop}`]) {
        for (const k of clip.keyframes[name] ?? []) {
          k.v = Math.round((k.v + delta) * 10) / 10;
        }
      }
    }
    set({ rev: get().rev + 1 });
  },

  removePathKey: (clipId, index) => {
    const p = get().project;
    if (!p) return;
    const found = findClip(p, clipId);
    if (!found) return;
    if (isTrackLockedForClip(p, clipId)) return;
    const t = mergedPathTimes(found.clip)[index];
    if (t === undefined) return;
    get().pushHistory();
    for (const prop of PATH_PROPS) deleteTrackKey(found.clip, prop, t);
    set({ selectedPathKey: null, rev: get().rev + 1 });
  },

  setPathKeys: (clipId, keys) => {
    const p = get().project;
    if (!p) return;
    const found = findClip(p, clipId);
    if (!found) return;
    if (isTrackLockedForClip(p, clipId)) return;
    get().pushHistory();
    const clip = found.clip;
    // The motion path owns all five transform tracks: applying a preset
    // replaces them wholesale (clearing removes them entirely).
    const rest: Record<string, Keyframe[]> = Object.fromEntries(
      Object.entries(clip.keyframes).filter(([k]) => {
        const base = k.replace(/^transform\./, "");
        return !(PATH_PROPS as readonly string[]).includes(base);
      })
    );
    const sorted = [...keys].sort((a, b) => a.t - b.t);
    const easeOf = (k: (typeof sorted)[number]): Record<string, string> =>
      k.easing && k.easing !== "linear" ? { easing: k.easing } : {};
    if (sorted.length > 0) {
      const at = (pick: (k: (typeof sorted)[number]) => number | undefined, round: (v: number) => number) => {
        const list = sorted.filter((k) => pick(k) !== undefined);
        return list.length > 0
          ? list.map((k) => ({ t: Number(k.t.toFixed(3)), v: round(pick(k)!), ...easeOf(k) }))
          : undefined;
      };
      const tracks: Record<string, Keyframe[] | undefined> = {
        x: at((k) => k.x, (v) => Math.round(v * 10) / 10),
        y: at((k) => k.y, (v) => Math.round(v * 10) / 10),
        scale: at((k) => k.scale, (v) => Math.max(0.01, Math.round(v * 1000) / 1000)),
        rotation: at((k) => k.rotation, (v) => Math.round(v * 10) / 10),
        opacity: at((k) => k.opacity, (v) => Math.max(0, Math.min(1, Math.round(v * 1000) / 1000))),
      };
      for (const [prop, list] of Object.entries(tracks)) {
        if (list) rest[prop] = list;
      }
    }
    clip.keyframes = rest;
    set({ selectedPathKey: null, rev: get().rev + 1 });
  },

  clearPathKeys: (clipId) => {
    get().setPathKeys(clipId, []);
  },
});
