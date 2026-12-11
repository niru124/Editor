import type { StateCreator } from "zustand";
import type { EditorState } from "../../store";
import { findClip, isTrackLockedForClip } from "./helpers";

export const createAnimsSlice: StateCreator<EditorState, [], [], Pick<EditorState, "addCustomAnim" | "updateCustomAnim" | "removeCustomAnim" | "addAnimationToClip" | "updateClipAnimParam" | "updateClipAnimDuration" | "removeAnimationFromClip">> = (set, get) => ({
  addCustomAnim: (def) => {
    const p = get().project;
    if (!p) return;
    p.customAnims = [...p.customAnims.filter((a) => a.id !== def.id), def];
    set({ rev: get().rev + 1 });
  },

  updateCustomAnim: (def) => {
    const p = get().project;
    if (!p) return;
    p.customAnims = p.customAnims.map((a) => (a.id === def.id ? def : a));
    set({ rev: get().rev + 1 });
  },

  removeCustomAnim: (id) => {
    const p = get().project;
    if (!p) return;
    p.customAnims = p.customAnims.filter((a) => a.id !== id);
    set({ rev: get().rev + 1 });
  },

  addAnimationToClip: (clipId, entry) => {
    const p = get().project;
    if (!p) return;
    const found = findClip(p, clipId);
    if (!found) return;
    if (isTrackLockedForClip(p, clipId)) return;
    found.clip.animations = [...found.clip.animations, entry];
    set({ rev: get().rev + 1 });
  },

  updateClipAnimParam: (clipId, animId, key, value) => {
    const p = get().project;
    if (!p) return;
    const found = findClip(p, clipId);
    if (!found) return;
    if (isTrackLockedForClip(p, clipId)) return;
    found.clip.animations = found.clip.animations.map((a) =>
      a.id === animId ? { ...a, params: { ...a.params, [key]: value } } : a
    );
    set({ rev: get().rev + 1 });
  },

  updateClipAnimDuration: (clipId, animId, duration) => {
    const p = get().project;
    if (!p) return;
    const found = findClip(p, clipId);
    if (!found) return;
    if (isTrackLockedForClip(p, clipId)) return;
    const dur = Math.max(0.05, duration);
    found.clip.animations = found.clip.animations.map((a) =>
      a.id === animId ? { ...a, duration: dur } : a
    );
    set({ rev: get().rev + 1 });
  },

  removeAnimationFromClip: (clipId, animId) => {
    const p = get().project;
    if (!p) return;
    const found = findClip(p, clipId);
    if (!found) return;
    if (isTrackLockedForClip(p, clipId)) return;
    found.clip.animations = found.clip.animations.filter((a) => a.id !== animId);
    set({ rev: get().rev + 1 });
  },
});
