import type { Registry } from "@vedit/engine";
import type { Clip, Keyframe } from "@vedit/schema";
import type { StateCreator } from "zustand";
import type { EditorState } from "../store";
import {
  loadCustomMotions,
  MAX_CUSTOM_MOTIONS,
  type MotionPick,
  type MotionTemplate,
  type MotionTracks,
  makeMotionTemplate,
  persistCustomMotions,
  toAbsoluteTracks,
  trackSpan,
} from "./customMotions";
import {
  compileMotionPlugin,
  loadMotionCodes,
  MAX_MOTION_CODE,
  MOTION_CODE_PREFIX,
  type MotionCodeSnippet,
  makeMotionCode,
  persistMotionCodes,
} from "./motionCode";
import { buildPathKeys, type MotionSlider, makeSlider, type SliderKind } from "./motionSliders";
import { findClip, isTrackLockedForClip } from "./store/helpers";

/**
 * Motion slice: custom-motion templates, user code motions, and stage rails.
 * Templates/snippets persist in localStorage (like custom styles/shapes);
 * rails are session-scoped authoring aids. The registry is injected from
 * main.tsx (attachMotionRegistry) to avoid a store -> render import cycle.
 */
export interface MotionSlice {
  customMotions: MotionTemplate[];
  motionCodes: MotionCodeSnippet[];
  motionSliders: MotionSlider[];
  motionPick: MotionPick | null;
  recordingMotion: boolean;

  /** Raw keyframe writer: never pushes history (callers push once per gesture). */
  setClipKeyframes: (clipId: string, prop: string, keys: Keyframe[] | null) => void;
  shiftClipKeyframes: (clipId: string, deltaSeconds: number) => void;
  saveCustomMotion: (name: string, tracks: MotionTracks) => void;
  applyCustomMotion: (id: string) => void;
  deleteCustomMotion: (id: string) => void;
  saveMotionCode: (name: string, code: string, returnPass: boolean) => boolean;
  applyMotionCode: (id: string, duration: number) => void;
  deleteMotionCode: (id: string) => void;
  addMotionSlider: (
    clipId: string,
    kind: SliderKind,
    origin: { x: number; y: number },
    canvasW: number,
  ) => void;
  updateMotionSlider: (slider: MotionSlider) => void;
  removeMotionSlider: (id: string) => void;
  animateAlongSliders: (
    ids: string[],
    opts: { duration: number; easing: string; returnPass?: boolean },
  ) => void;
  setMotionPick: (pick: MotionPick | null) => void;
  setRecordingMotion: (v: boolean) => void;
}

let motionRegistry: Registry | null = null;

/** Injected at boot (main.tsx) so code-motion save/delete can re-sync plugins. */
export function attachMotionRegistry(registry: Registry): void {
  motionRegistry = registry;
}

function ridLocal(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

function findClipLocal(project: EditorState["project"], clipId: string): Clip | null {
  if (!project) return null;
  return findClip(project, clipId)?.clip ?? null;
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

export const createMotionSlice: StateCreator<EditorState, [], [], MotionSlice> = (set, get) => ({
  customMotions: loadCustomMotions(),
  motionCodes: loadMotionCodes(),
  motionSliders: [],
  motionPick: null,
  recordingMotion: false,

  setClipKeyframes: (clipId, prop, keys) => {
    const project = get().project;
    const clip = findClipLocal(project, clipId);
    if (!clip || (project && isTrackLockedForClip(project, clipId))) return;
    if (!keys || keys.length === 0) {
      delete clip.keyframes[prop];
    } else {
      clip.keyframes[prop] = [...keys].sort((a, b) => a.t - b.t);
    }
    set({ rev: get().rev + 1 });
  },

  shiftClipKeyframes: (clipId, deltaSeconds) => {
    const project = get().project;
    const clip = findClipLocal(project, clipId);
    if (!clip || deltaSeconds === 0 || (project && isTrackLockedForClip(project, clipId))) return;
    get().pushHistory();
    for (const prop of Object.keys(clip.keyframes)) {
      clip.keyframes[prop] = (clip.keyframes[prop] ?? [])
        .map((k) => ({ ...k, t: round3(Math.max(0, k.t + deltaSeconds)) }))
        .sort((a, b) => a.t - b.t);
    }
    set({ rev: get().rev + 1 });
  },

  saveCustomMotion: (name, tracks) => {
    const tpl = makeMotionTemplate(name, tracks, trackSpan(tracks).max);
    const next = [...get().customMotions, tpl].slice(-MAX_CUSTOM_MOTIONS);
    persistCustomMotions(next);
    set({ customMotions: next });
  },

  applyCustomMotion: (id) => {
    const st = get();
    const tpl = st.customMotions.find((m) => m.id === id);
    if (!tpl || !st.project) return;
    const targets =
      st.selectedClipIds.length > 0 ? st.selectedClipIds : st.selectedClipId ? [st.selectedClipId] : [];
    if (targets.length === 0) return;
    const unlocked = targets.filter((t) => !isTrackLockedForClip(st.project!, t));
    if (unlocked.length === 0) return;
    st.pushHistory();
    for (const targetId of unlocked) {
      const clip = findClipLocal(st.project, targetId);
      if (!clip) continue;
      const abs = toAbsoluteTracks(tpl.tracks, clip.transform);
      for (const [prop, keys] of Object.entries(abs)) {
        clip.keyframes[prop] = keys;
      }
    }
    set({ rev: get().rev + 1 });
  },

  deleteCustomMotion: (id) => {
    const next = get().customMotions.filter((m) => m.id !== id);
    persistCustomMotions(next);
    set({ customMotions: next });
  },

  saveMotionCode: (name, code, returnPass) => {
    const snippet = makeMotionCode(name, code, returnPass);
    const plugin = compileMotionPlugin(snippet);
    if (!plugin) return false;
    const prev = get().motionCodes;
    let next = [...prev, snippet];
    if (next.length > MAX_MOTION_CODE) {
      const evicted = next.slice(0, next.length - MAX_MOTION_CODE);
      next = next.slice(-MAX_MOTION_CODE);
      if (motionRegistry) {
        for (const ev of evicted) motionRegistry.unregisterAnimation(`${MOTION_CODE_PREFIX}${ev.id}`);
      }
    }
    persistMotionCodes(next);
    set({ motionCodes: next });
    if (motionRegistry) {
      motionRegistry.unregisterAnimation(plugin.id);
      motionRegistry.registerAnimation(plugin);
    }
    return true;
  },

  applyMotionCode: (id, duration) => {
    const st = get();
    if (!st.project || !st.selectedClipId) return;
    if (!st.motionCodes.some((m) => m.id === id)) return;
    const clip = findClipLocal(st.project, st.selectedClipId);
    if (!clip || isTrackLockedForClip(st.project, st.selectedClipId)) return;
    st.pushHistory();
    clip.animations.push({
      id: ridLocal("anim"),
      plugin: `${MOTION_CODE_PREFIX}${id}`,
      params: {},
      start: 0,
      duration: Math.max(0.05, duration),
      easing: "linear",
    });
    set({ rev: get().rev + 1 });
  },

  deleteMotionCode: (id) => {
    const next = get().motionCodes.filter((m) => m.id !== id);
    persistMotionCodes(next);
    set({ motionCodes: next });
    motionRegistry?.unregisterAnimation(`${MOTION_CODE_PREFIX}${id}`);
  },

  addMotionSlider: (clipId, kind, origin, canvasW) => {
    set({ motionSliders: [...get().motionSliders, makeSlider(clipId, kind, origin, canvasW)] });
  },

  updateMotionSlider: (slider) => {
    set({
      motionSliders: get().motionSliders.map((s) => (s.id === slider.id ? slider : s)),
    });
  },

  removeMotionSlider: (id) => {
    set({ motionSliders: get().motionSliders.filter((s) => s.id !== id) });
  },

  animateAlongSliders: (ids, opts) => {
    const st = get();
    if (!st.project || ids.length === 0) return;
    const byId = new Map(st.motionSliders.map((s) => [s.id, s]));
    const route = ids.flatMap((id) => {
      const s = byId.get(id);
      return s ? [s] : [];
    });
    if (route.length === 0) return;
    const clip = findClipLocal(st.project, route[0]!.clipId);
    if (!clip || isTrackLockedForClip(st.project, route[0]!.clipId)) return;
    st.pushHistory();
    const tracks = buildPathKeys(route, {
      t0: 0,
      duration: opts.duration,
      easing: opts.easing,
      returnPass: opts.returnPass,
    });
    for (const [prop, keys] of Object.entries(tracks)) {
      clip.keyframes[prop] = keys;
    }
    set({ rev: get().rev + 1 });
  },

  setMotionPick: (pick) => set({ motionPick: pick }),
  setRecordingMotion: (v) => set({ recordingMotion: v }),
});
