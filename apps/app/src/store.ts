import { create } from "zustand";
import type { Asset, Clip, Crop, CustomAnim, Keyframe, Project, Transform } from "@vedit/schema";
import { DEFAULT_CROP } from "@vedit/schema";
import { projectDuration } from "@vedit/engine";
import { cloneProject } from "./lib/cloneProject";
import { getTextPreset } from "./lib/textStyles";
import type { TextPreset } from "./lib/textStyles";
import {
  loadCustomStyles,
  makeCustomPreset,
  persistCustomStyles,
  stylePropsFromClip,
  MAX_CUSTOM_STYLES,
} from "./lib/customStyles";
import {
  loadCustomShapes,
  makeCustomShape,
  persistCustomShapes,
  svgAspect,
  type CustomShape,
} from "./lib/customShapes";
import { placeBackground, resolveBackgroundRange, type BgScope } from "./lib/backgrounds";
import { createMotionSlice, type MotionSlice } from "./lib/motionStoreSlice";
import {
  buildTemplateApply,
  isPlaceholderClip,
  mediaClipForPlaceholder,
  type TemplateDef,
} from "./lib/templates";
import type { PanelId } from "./components/IconRail";

const MIN_DUR = 0.1;

export interface EditorState extends MotionSlice {
  project: Project | null;
  rev: number;
  duration: number;
  time: number;
  playing: boolean;
  /** True while a video export is running; suppresses heavy autosave churn. */
  exporting: boolean;
  selectedClipId: string | null;
  selectedClipIds: string[];
  toggleClipSelect: (id: string) => void;
  selectTrackClips: (trackId: string) => void;
  pxPerSec: number;
  thumbs: Map<string, string>;
  importing: boolean;
  past: Project[];
  future: Project[];
  activePanel: PanelId;
  setActivePanel: (id: PanelId) => void;
  leftPanelOpen: boolean;
  setLeftPanelOpen: (v: boolean) => void;
  rightDockOpen: boolean;
  setRightDockOpen: (v: boolean) => void;
  rightDockWidth: number;
  setRightDockWidth: (v: number) => void;
  screen: "home" | "editor";
  storageId: string | null;
  setScreen: (s: "home" | "editor") => void;
  markStored: (id: string) => void;

  setTime: (t: number) => void;
  setPlaying: (v: boolean) => void;
  setExporting: (v: boolean) => void;
  togglePlay: () => void;
  select: (id: string | null) => void;
  setZoom: (px: number) => void;
  setImporting: (v: boolean) => void;
  bump: () => void;

  loadProject: (
    p: Project,
    opts?: { storageId?: string | null }
  ) => void;
  updateClipTimes: (clipId: string, times: { start?: number; duration?: number }) => void;
  moveClip: (
    clipId: string,
    opts: { start?: number; trackId?: string }
  ) => void;
  deleteSelected: () => void;
  addAssetToTimeline: (
    asset: Asset,
    opts?: { trackId?: string; start?: number }
  ) => void;
  removeAsset: (assetId: string) => number;
  createGroup: (name: string) => boolean;
  removeGroup: (name: string) => void;
  reorderTracks: (from: number, to: number) => void;
  renameTrack: (index: number, name: string) => void;
  updateTransform: (clipId: string, patch: Partial<Transform>) => void;
  updateClipProps: (clipId: string, patch: Record<string, unknown>) => void;
  updateCrop: (clipId: string, patch: Partial<Crop>) => void;
  gizmoCropMode: boolean;
  toggleCropMode: () => void;
  addCustomAnim: (def: CustomAnim) => void;
  updateCustomAnim: (def: CustomAnim) => void;
  removeCustomAnim: (id: string) => void;
  addAnimationToClip: (clipId: string, entry: Clip["animations"][number]) => void;
  updateClipAnimParam: (clipId: string, animId: string, key: string, value: number) => void;
  updateClipAnimDuration: (clipId: string, animId: string, duration: number) => void;
  removeAnimationFromClip: (clipId: string, animId: string) => void;
  /** Motion-path waypoints live in the clip's x/y/scale/rotation/opacity keyframes. */
  showMotionPath: boolean;
  setShowMotionPath: (v: boolean) => void;
  /** When armed, clicking the stage drops a waypoint instead of selecting. */
  pathTool: boolean;
  setPathTool: (v: boolean) => void;
  togglePathTool: () => void;
  /** When on, dragging the stage moves every waypoint together (shape intact). */
  moveWholePath: boolean;
  setMoveWholePath: (v: boolean) => void;
  toggleMoveWholePath: () => void;
  /** Offsets all x/y waypoints equally; caller pushes history once per gesture. */
  translatePathKeys: (clipId: string, dx: number, dy: number) => void;
  /** Index into the merged waypoint list, or null. */
  selectedPathKey: number | null;
  setSelectedPathKey: (v: number | null) => void;
  addPathKey: (
    clipId: string,
    t: number,
    x: number,
    y: number,
    easing?: string,
    extra?: { scale?: number; rotation?: number; opacity?: number }
  ) => void;
  /** Hot-path friendly: does NOT push history (caller pushes once per gesture). */
  updatePathKey: (
    clipId: string,
    index: number,
    patch: { t?: number; x?: number; y?: number; scale?: number; rotation?: number; opacity?: number; easing?: string }
  ) => void;
  removePathKey: (clipId: string, index: number) => void;
  setPathKeys: (
    clipId: string,
    keys: { t: number; x: number; y: number; scale?: number; rotation?: number; opacity?: number; easing?: string }[]
  ) => void;
  clearPathKeys: (clipId: string) => void;
  splitSelected: () => void;
  duplicateSelected: () => void;
  fitClipToCanvas: (
    clipId: string,
    mode: "contain" | "cover" | "stretch" | "actual"
  ) => void;
  makeBackground: (clipId: string) => void;
  addAssetAsBackground: (asset: Asset) => void;
  toggleFlip: (clipId: string, axis: "x" | "y") => void;
  rotateClip90: (clipId: string, dir: 1 | -1) => void;
  addStyledText: (presetId: string) => void;
  customStyles: TextPreset[];
  saveCustomStyle: (clipId: string) => void;
  addCustomStyle: (name: string, styleProps: Record<string, unknown>) => void;
  deleteCustomStyle: (id: string) => void;
  textBuilderOpen: boolean;
  setTextBuilderOpen: (v: boolean) => void;
  pluginsOpen: boolean;
  setPluginsOpen: (v: boolean) => void;
  /** Clip currently being edited in-place on the stage (text only). */
  textEditClipId: string | null;
  setTextEditClipId: (v: string | null) => void;
  customShapes: CustomShape[];
  addCustomShape: (name: string, svg: string) => boolean;
  deleteCustomShape: (id: string) => void;
  addShapeClip: (input: { name: string; props: Record<string, unknown> }) => void;
  addAssetClip: (assetId: string) => void;
  applyBackground: (input: {
    name: string;
    plugin: string;
    props: Record<string, unknown>;
    scope: BgScope;
    range?: { start: number; end: number };
    duration?: number;
  }) => void;
  applyTemplate: (def: TemplateDef) => void;
  fillPlaceholder: (clipId: string, assetId: string) => void;
  applyTransitionIn: (
    clipId: string,
    presentation: string,
    opts?: { duration?: number; direction?: string; params?: Record<string, unknown> }
  ) => void;
  updateTransitionIn: (
    clipId: string,
    patch: Partial<{ duration: number; direction: string | undefined; easing: string }>
  ) => void;
  removeTransitionIn: (clipId: string) => void;
  groupSelected: () => boolean;
  ungroupSelected: () => void;
  selectClipOrGroup: (clipId: string) => void;
  applyTransformToSelection: (clipId: string, patch: Partial<Transform>) => void;
  undo: () => void;
  redo: () => void;
  pushHistory: () => void;
}

const HISTORY_LIMIT = 40;
const SPLIT_EPS = 0.05;

export function findClip(
  project: Project,
  clipId: string
): { trackIndex: number; clipIndex: number; clip: Clip } | null {
  for (let ti = 0; ti < project.tracks.length; ti++) {
    const track = project.tracks[ti]!;
    for (let ci = 0; ci < track.clips.length; ci++) {
      const clip = track.clips[ci]!;
      if (clip.id === clipId) return { trackIndex: ti, clipIndex: ci, clip };
    }
  }
  return null;
}

function rid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

const PATH_T_EPS = 1e-6;

type PathProp = "x" | "y" | "scale" | "rotation" | "opacity";
const PATH_PROPS: PathProp[] = ["x", "y", "scale", "rotation", "opacity"];

function trackOf(clip: Clip, prop: PathProp): Keyframe[] {
  if (!clip.keyframes[prop]) clip.keyframes[prop] = [];
  return clip.keyframes[prop]!;
}

function trackKeysOf(clip: Clip, prop: PathProp): Keyframe[] {
  return clip.keyframes[prop] ?? clip.keyframes[`transform.${prop}`] ?? [];
}

/** Ordered union of path-track keyframe times (the waypoint timeline). */
function mergedPathTimes(clip: Clip): number[] {
  const times: number[] = [];
  for (const prop of PATH_PROPS) {
    for (const k of trackKeysOf(clip, prop)) {
      if (!times.some((t) => Math.abs(t - k.t) < PATH_T_EPS)) times.push(k.t);
    }
  }
  return times.sort((a, b) => a - b);
}

function pathIndexOf(clip: Clip, t: number): number {
  return mergedPathTimes(clip).findIndex((v) => Math.abs(v - t) < 1e-4);
}

function upsertTrackKey(clip: Clip, prop: PathProp, t: number, v: number, easing?: string): void {
  const track = trackOf(clip, prop);
  const existing = track.find((k) => Math.abs(k.t - t) < 1e-4);
  if (existing) {
    existing.v = v;
    if (easing !== undefined) {
      if (easing === "linear") delete existing.easing;
      else existing.easing = easing;
    }
  } else {
    track.push({
      t,
      v,
      ...(easing && easing !== "linear" ? { easing } : {}),
    });
    track.sort((a, b) => a.t - b.t);
  }
}

function setTrackValueAt(clip: Clip, prop: PathProp, t: number, v: number): void {
  const track = trackOf(clip, prop);
  const existing = track.find((k) => Math.abs(k.t - t) < PATH_T_EPS);
  if (existing) existing.v = v;
  else {
    track.push({ t, v });
    track.sort((a, b) => a.t - b.t);
  }
}

function setTrackEasingAt(clip: Clip, prop: PathProp, t: number, easing: string): void {
  const track = trackOf(clip, prop);
  const existing = track.find((k) => Math.abs(k.t - t) < PATH_T_EPS);
  if (!existing) return;
  if (easing === "linear") delete existing.easing;
  else existing.easing = easing;
}

function moveTrackKey(clip: Clip, prop: PathProp, from: number, to: number): void {
  if (Math.abs(from - to) < PATH_T_EPS) return;
  const track = trackOf(clip, prop);
  const idx = track.findIndex((k) => Math.abs(k.t - from) < PATH_T_EPS);
  if (idx < 0) return;
  const [moved] = track.splice(idx, 1);
  if (!moved) return;
  moved.t = to;
  const clash = track.find((k) => Math.abs(k.t - to) < 1e-4);
  if (clash) {
    clash.v = moved.v;
    if (moved.easing !== undefined) clash.easing = moved.easing;
  } else {
    track.push(moved);
  }
  track.sort((a, b) => a.t - b.t);
}

function deleteTrackKey(clip: Clip, prop: PathProp, t: number): void {
  const track = clip.keyframes[prop];
  if (!track) return;
  clip.keyframes[prop] = track.filter((k) => Math.abs(k.t - t) >= PATH_T_EPS);
  if (clip.keyframes[prop]!.length === 0) delete clip.keyframes[prop];
}

function buildClip(
  project: Project,
  asset: Asset,
  start: number
): Clip {
  const cx = project.meta.width / 2;
  const cy = project.meta.height / 2;
  const anchor = { scale: 1, rotation: 0, opacity: 1, anchor: "center" as const };

  if (asset.type === "video") {
    const maxW = project.meta.width * 0.8;
    const maxH = project.meta.height * 0.8;
    const w = asset.width ?? 640;
    const h = asset.height ?? 360;
    const s = Math.min(1, maxW / w, maxH / h);
    return {
      id: rid("clip"),
      name: asset.name ?? "video",
      plugin: "video.basic",
      start,
      duration: asset.duration ?? 5,
      props: { assetId: asset.id, width: Math.round(w * s), height: Math.round(h * s) },
      transform: { x: cx, y: cy, ...anchor },
      animations: [],
      keyframes: {},
      crop: { ...DEFAULT_CROP },
    };
  }

  const maxW = project.meta.width * 0.8;
  const maxH = project.meta.height * 0.8;
  const w = asset.width ?? 400;
  const h = asset.height ?? 300;
  const s = Math.min(1, maxW / w, maxH / h);
  if (asset.type === "audio") {
    return {
      id: rid("clip"),
      name: asset.name ?? "audio",
      plugin: "audio.basic",
      start,
      duration: asset.duration ?? 5,
      props: { assetId: asset.id },
      transform: { x: cx, y: cy, ...anchor },
      animations: [],
      keyframes: {},
      crop: { ...DEFAULT_CROP },
    };
  }
  return {
    id: rid("clip"),
    name: asset.name ?? "image",
    plugin: "image.basic",
    start,
    duration: 4,
    props: { assetId: asset.id, width: Math.round(w * s), height: Math.round(h * s) },
    transform: { x: cx, y: cy, ...anchor },
    animations: [],
    keyframes: {},
    crop: { ...DEFAULT_CROP },
  };
}

export const useEditor = create<EditorState>()((set, get, api) => ({
  project: null,
  rev: 0,
  duration: 0,
  time: 0,
  playing: false,
  exporting: false,
  selectedClipId: null,
  selectedClipIds: [],
  pxPerSec: 60,
  thumbs: new Map<string, string>(),
  importing: false,
  past: [],
  future: [],
  activePanel: "media",
  leftPanelOpen: true,
  rightDockOpen: true,
  rightDockWidth: 320,
  screen: "home",
  storageId: null,
  gizmoCropMode: false,
  customStyles: loadCustomStyles(),
  customShapes: loadCustomShapes(),
  textBuilderOpen: false,
  pluginsOpen: false,
  textEditClipId: null,

  setActivePanel: (id) => set({ activePanel: id }),
  setTextBuilderOpen: (v) => set({ textBuilderOpen: v }),
  setPluginsOpen: (v) => set({ pluginsOpen: v }),
  setTextEditClipId: (v) => set({ textEditClipId: v }),
  setLeftPanelOpen: (v) => set({ leftPanelOpen: v }),
  setRightDockOpen: (v) => set({ rightDockOpen: v }),
  setRightDockWidth: (v) => set({ rightDockWidth: Math.round(Math.min(520, Math.max(240, v))) }),
  setScreen: (s) => set({ screen: s, playing: false }),
  markStored: (id) => set({ storageId: id }),
  toggleCropMode: () => set((s) => ({ gizmoCropMode: !s.gizmoCropMode })),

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
    found.clip.animations = [...found.clip.animations, entry];
    set({ rev: get().rev + 1 });
  },

  updateClipAnimParam: (clipId, animId, key, value) => {
    const p = get().project;
    if (!p) return;
    const found = findClip(p, clipId);
    if (!found) return;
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
    found.clip.animations = found.clip.animations.filter((a) => a.id !== animId);
    set({ rev: get().rev + 1 });
  },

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
    get().pushHistory();
    const clip = found.clip;
    // The motion path owns all five transform tracks: applying a preset
    // replaces them wholesale (clearing removes them entirely).
    const rest = Object.fromEntries(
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

  pushHistory(): void {
    const p = get().project;
    if (!p) return;
    const past = [...get().past, cloneProject(p)].slice(-HISTORY_LIMIT);
    set({ past, future: [] });
  },

  setTime: (t) => set({ time: t }),
  setPlaying: (v) => set({ playing: v }),
  setExporting: (v) => set({ exporting: v }),
  togglePlay: () => set((s) => ({ playing: !s.playing })),
  select: (id) => {
    set({ selectedClipId: id, selectedClipIds: id ? [id] : [], selectedPathKey: null });
  },

  toggleClipSelect: (id) => {
    const cur = get().selectedClipIds;
    const has = cur.includes(id);
    const next = has ? cur.filter((c) => c !== id) : [...cur, id];
    set({
      selectedClipIds: next,
      selectedClipId: has ? (next[next.length - 1] ?? null) : id,
    });
  },

  selectTrackClips: (trackId) => {
    const p = get().project;
    const track = p?.tracks.find((t) => t.id === trackId);
    if (!track) return;
    const ids = track.clips.map((c) => c.id);
    set({ selectedClipIds: ids, selectedClipId: ids[ids.length - 1] ?? null });
  },
  setZoom: (px) => set({ pxPerSec: Math.min(400, Math.max(6, px)) }),
  setImporting: (v) => set({ importing: v }),
  bump: () => set((s) => ({ rev: s.rev + 1 })),

  loadProject: (p, opts) =>
    set({
      project: p,
      duration: projectDuration(p),
      time: 0,
      playing: false,
      selectedClipId: null,
      selectedClipIds: [],
      selectedPathKey: null,
      past: [],
      future: [],
      storageId: opts?.storageId ?? null,
      rev: get().rev + 1,
    }),

  updateClipTimes: (clipId, times) => {
    const p = get().project;
    if (!p) return;
    get().pushHistory();
    const found = findClip(p, clipId);
    if (!found) return;
    const c = found.clip;
    if (times.start !== undefined) {
      const maxStart = c.start + c.duration - MIN_DUR;
      const nextStart = Math.max(0, Math.min(times.start, maxStart));
      // Trimming the head of a video/audio clip removes that portion of the
      // source: advance the in-point by however much source time the start
      // moved (scaled by playback speed).
      if (c.plugin === "video.basic" || c.plugin === "audio.basic") {
        const delta = nextStart - c.start;
        if (delta !== 0) {
          const cur = typeof c.props.sourceIn === "number" ? c.props.sourceIn : 0;
          const speed = typeof c.props.speed === "number" && c.props.speed > 0 ? c.props.speed : 1;
          c.props.sourceIn = Math.max(0, cur + delta * speed);
        }
      }
      c.start = nextStart;
    }
    if (times.duration !== undefined) {
      c.duration = Math.max(MIN_DUR, times.duration);
    }
    set({ duration: projectDuration(p), rev: get().rev + 1 });
  },

  moveClip: (clipId, opts) => {
    const p = get().project;
    if (!p) return;
    get().pushHistory();
    const found = findClip(p, clipId);
    if (!found) return;
    const track = p.tracks[found.trackIndex]!;
    if (opts.trackId && opts.trackId !== track.id) {
      const targetIndex = p.tracks.findIndex((t) => t.id === opts.trackId);
      if (targetIndex >= 0) {
        track.clips.splice(found.clipIndex, 1);
        const target = p.tracks[targetIndex]!;
        target.clips.push(found.clip);
      }
    }
    if (opts.start !== undefined) {
      found.clip.start = Math.max(0, opts.start);
    }
    set({ duration: projectDuration(p), rev: get().rev + 1 });
  },

  deleteSelected: () => {
    const p = get().project;
    const ids = get().selectedClipIds.length > 0 ? get().selectedClipIds : get().selectedClipId ? [get().selectedClipId] : [];
    if (!p || ids.length === 0) return;
    get().pushHistory();
    const idSet = new Set(ids);
    for (const track of p.tracks) {
      track.clips = track.clips.filter((c) => !idSet.has(c.id));
    }
    set({ selectedClipId: null, selectedClipIds: [], duration: projectDuration(p), rev: get().rev + 1 });
  },

  addAssetToTimeline: (asset, opts) => {
    const p = get().project;
    if (!p) return;
    get().pushHistory();
    const start = Math.max(0, opts?.start ?? get().time);
    const clip = buildClip(p, asset, start);

    let track = opts?.trackId ? p.tracks.find((t) => t.id === opts.trackId) : undefined;
    if (!track) {
      track = { id: rid("track"), name: asset.name ?? asset.type, clips: [] };
      p.tracks.push(track);
    }
    track.clips.push(clip);
    track.clips.sort((a, b) => a.start - b.start);
    set({ duration: projectDuration(p), rev: get().rev + 1 });
  },

  removeAsset: (assetId) => {
    const p = get().project;
    if (!p) return 0;
    get().pushHistory();
    let removedClips = 0;
    for (const track of p.tracks) {
      const before = track.clips.length;
      track.clips = track.clips.filter((c) => c.props.assetId !== assetId);
      removedClips += before - track.clips.length;
    }
    p.assets = p.assets.filter((a) => a.id !== assetId);
    get().thumbs.delete(assetId);
    set({ duration: projectDuration(p), rev: get().rev + 1 });
    return removedClips;
  },

  createGroup: (name) => {
    const p = get().project;
    if (!p) return false;
    const trimmed = name.trim();
    if (!trimmed) return false;
    if (!p.mediaGroups.includes(trimmed)) {
      p.mediaGroups.push(trimmed);
      set({ rev: get().rev + 1 });
    }
    return true;
  },

  removeGroup: (name) => {
    const p = get().project;
    if (!p) return;
    p.mediaGroups = p.mediaGroups.filter((g) => g !== name);
    for (const asset of p.assets) {
      if (asset.group === name) asset.group = undefined;
    }
    set({ rev: get().rev + 1 });
  },

  reorderTracks: (from, to) => {
    const p = get().project;
    if (!p) return;
    get().pushHistory();
    if (from === to || from < 0 || to < 0 || from >= p.tracks.length || to >= p.tracks.length) {
      return;
    }
    const [moved] = p.tracks.splice(from, 1);
    if (!moved) return;
    p.tracks.splice(to, 0, moved);
    set({ rev: get().rev + 1 });
  },

  renameTrack: (index, name) => {
    const p = get().project;
    if (!p) return;
    const track = p.tracks[index];
    if (!track) return;
    get().pushHistory();
    track.name = name.trim() || track.id;
    set({ rev: get().rev + 1 });
  },

  updateTransform: (clipId, patch) => {
    const p = get().project;
    if (!p) return;
    const found = findClip(p, clipId);
    if (!found) return;
    Object.assign(found.clip.transform, patch);
    set({ rev: get().rev + 1 });
  },

  updateClipProps: (clipId, patch) => {
    const p = get().project;
    if (!p) return;
    const found = findClip(p, clipId);
    if (!found) return;
    Object.assign(found.clip.props, patch);
    set({ rev: get().rev + 1 });
  },

  updateCrop: (clipId, patch) => {
    const p = get().project;
    if (!p) return;
    const found = findClip(p, clipId);
    if (!found) return;
    const crop = { ...found.clip.crop, ...patch };
    for (const key of ["left", "right", "top", "bottom"] as const) {
      crop[key] = Math.max(0, crop[key]);
    }
    found.clip.crop = crop;
    set({ rev: get().rev + 1 });
  },

  splitSelected: () => {
    const p = get().project;
    const id = get().selectedClipId;
    if (!p || !id) return;
    const found = findClip(p, id);
    if (!found) return;
    const clip = found.clip;
    const cut = get().time;
    if (cut <= clip.start + SPLIT_EPS || cut >= clip.start + clip.duration - SPLIT_EPS) return;

    get().pushHistory();
    const leftDur = cut - clip.start;
    const rightDur = clip.duration - leftDur;

    const rightKeyframes: Clip["keyframes"] = {};
    for (const [key, kfs] of Object.entries(clip.keyframes)) {
      rightKeyframes[key] = kfs
        .filter((k) => k.t >= leftDur)
        .map((k) => ({ ...k, t: Number((k.t - leftDur).toFixed(6)) }));
    }

    const right: Clip = {
      ...structuredClone(clip),
      id: rid("clip"),
      name: clip.name ? `${clip.name} (2)` : undefined,
      start: cut,
      duration: rightDur,
      keyframes: rightKeyframes,
      animations: clip.animations.map((a) => ({
        ...a,
        start: Math.max(0, a.start - leftDur),
      })),
    };
    // The right half continues mid-source for video/audio clips.
    if (clip.plugin === "video.basic" || clip.plugin === "audio.basic") {
      const cur = typeof clip.props.sourceIn === "number" ? clip.props.sourceIn : 0;
      const speed = typeof clip.props.speed === "number" && clip.props.speed > 0 ? clip.props.speed : 1;
      right.props.sourceIn = cur + leftDur * speed;
    }
    clip.duration = leftDur;

    const track = p.tracks[found.trackIndex]!;
    track.clips.push(right);
    track.clips.sort((a, b) => a.start - b.start);
    set({ selectedClipId: right.id, duration: projectDuration(p), rev: get().rev + 1 });
  },

  duplicateSelected: () => {
    const p = get().project;
    const id = get().selectedClipId;
    if (!p || !id) return;
    const found = findClip(p, id);
    if (!found) return;
    get().pushHistory();
    const copy: Clip = { ...structuredClone(found.clip), id: rid("clip") };
    copy.start = found.clip.start + found.clip.duration;
    const track = p.tracks[found.trackIndex]!;
    track.clips.push(copy);
    track.clips.sort((a, b) => a.start - b.start);
    set({
      selectedClipId: copy.id,
      duration: projectDuration(p),
      time: copy.start,
      rev: get().rev + 1,
    });
  },

  fitClipToCanvas: (clipId, mode) => {
    const p = get().project;
    if (!p) return;
    const found = findClip(p, clipId);
    if (!found) return;
    const clip = found.clip;
    const assetId = typeof clip.props.assetId === "string" ? clip.props.assetId : "";
    const asset = p.assets.find((a) => a.id === assetId);
    const natW = Number(clip.props.width) || asset?.width || 640;
    const natH = Number(clip.props.height) || asset?.height || 360;
    const W = p.meta.width;
    const H = p.meta.height;
    get().pushHistory();
    if (mode === "stretch") {
      clip.props.width = W;
      clip.props.height = H;
    } else {
      const scale =
        mode === "actual" ? 1 : mode === "cover" ? Math.max(W / natW, H / natH) : Math.min(W / natW, H / natH);
      clip.props.width = Math.round(natW * scale);
      clip.props.height = Math.round(natH * scale);
    }
    clip.transform.x = W / 2;
    clip.transform.y = H / 2;
    set({ rev: get().rev + 1 });
  },

  makeBackground: (clipId) => {
    const p = get().project;
    if (!p) return;
    const found = findClip(p, clipId);
    if (!found) return;
    get().pushHistory();
    // Move the hosting track to the bottom of the layer stack, then fill the frame.
    if (found.trackIndex !== 0) {
      const [track] = p.tracks.splice(found.trackIndex, 1);
      if (track) p.tracks.unshift(track);
    }
    const clip = found.clip;
    const assetId = typeof clip.props.assetId === "string" ? clip.props.assetId : "";
    const asset = p.assets.find((a) => a.id === assetId);
    const natW = Number(clip.props.width) || asset?.width || 640;
    const natH = Number(clip.props.height) || asset?.height || 360;
    const W = p.meta.width;
    const H = p.meta.height;
    const cover = Math.max(W / natW, H / natH);
    clip.props.width = Math.round(natW * cover);
    clip.props.height = Math.round(natH * cover);
    clip.transform.x = W / 2;
    clip.transform.y = H / 2;
    set({ rev: get().rev + 1 });
  },

  addAssetAsBackground: (asset) => {
    const p = get().project;
    if (!p) return;
    get().pushHistory();
    const start = Math.max(0, get().time);
    const clip = buildClip(p, asset, start);
    const natW = asset.width || Number(clip.props.width) || 640;
    const natH = asset.height || Number(clip.props.height) || 360;
    const cover = Math.max(p.meta.width / natW, p.meta.height / natH);
    clip.props.width = Math.round(natW * cover);
    clip.props.height = Math.round(natH * cover);
    clip.name = `${asset.name ?? "background"} (bg)`;
    const bottom = p.tracks[0];
    if (bottom) {
      bottom.clips.push(clip);
      bottom.clips.sort((a, b) => a.start - b.start);
    } else {
      p.tracks.push({ id: rid("track"), name: "Track 1", clips: [clip] });
    }
    set({
      selectedClipId: clip.id,
      selectedClipIds: [clip.id],
      duration: projectDuration(p),
      rev: get().rev + 1,
    });
  },

  toggleFlip: (clipId, axis) => {
    const p = get().project;
    if (!p) return;
    const found = findClip(p, clipId);
    if (!found) return;
    get().pushHistory();
    const key = axis === "x" ? "flipX" : "flipY";
    found.clip.transform[key] = !found.clip.transform[key];
    set({ rev: get().rev + 1 });
  },

  rotateClip90: (clipId, dir) => {
    const p = get().project;
    if (!p) return;
    const found = findClip(p, clipId);
    if (!found) return;
    get().pushHistory();
    const t = found.clip.transform;
    t.rotation = Math.round(t.rotation / 90) * 90 + dir * 90;
    set({ rev: get().rev + 1 });
  },

  addStyledText: (presetId) => {
    const p = get().project;
    const preset = getTextPreset(presetId);
    if (!p || !preset) return;
    get().pushHistory();
    const start = Math.max(0, get().time);
    // Photo-fill presets knock the glyphs out with an image: prefer the
    // selected image clip's asset, else the most recently imported image.
    let fillImageAssetId: string | undefined;
    if (preset.imageFill) {
      const images = p.assets.filter((a) => a.type === "image");
      const selId = get().selectedClipId;
      const sel = selId ? findClip(p, selId) : undefined;
      const selAssetId =
        sel && sel.clip.plugin === "image.basic" && typeof sel.clip.props.assetId === "string"
          ? (sel.clip.props.assetId as string)
          : undefined;
      fillImageAssetId = (images.find((a) => a.id === selAssetId) ?? images[images.length - 1])?.id;
    }
    const clip: Clip = {
      id: rid("clip"),
      name: preset.name,
      plugin: "text.basic",
      start,
      duration: 4,
      props: {
        text: "Your text",
        ...preset.props,
        ...(fillImageAssetId ? { fillImageAssetId } : {}),
        styleId: preset.id,
      },
      transform: {
        x: p.meta.width / 2,
        y: p.meta.height / 2,
        scale: 1,
        rotation: preset.rotation ?? 0,
        opacity: 1,
        anchor: "center" as const,
      },
      animations: [],
      keyframes: {},
      crop: { ...DEFAULT_CROP },
    };
    // Custom ("My Styles") presets may reference a fill image that isn't in
    // this project — drop the reference so the flat fill takes over.
    if (
      typeof clip.props.fillImageAssetId === "string" &&
      !p.assets.some((a) => a.id === clip.props.fillImageAssetId)
    ) {
      delete clip.props.fillImageAssetId;
    }
    // Land on the last track when it's free at [start, start+4s], else a new one.
    const last = p.tracks[p.tracks.length - 1];
    const overlaps = (c: Clip): boolean =>
      c.start < start + clip.duration && c.start + c.duration > start;
    if (last && !last.clips.some(overlaps)) {
      last.clips.push(clip);
      last.clips.sort((a, b) => a.start - b.start);
    } else {
      p.tracks.push({
        id: rid("track"),
        name: `Text ${p.tracks.length + 1}`,
        clips: [clip],
      });
    }
    set({
      selectedClipId: clip.id,
      selectedClipIds: [clip.id],
      duration: projectDuration(p),
      rev: get().rev + 1,
    });
  },

  saveCustomStyle: (clipId) => {
    const p = get().project;
    if (!p) return;
    const found = findClip(p, clipId);
    if (!found || found.clip.plugin !== "text.basic") return;
    const suggested =
      found.clip.name && !/^(text|your text)/i.test(found.clip.name) ? found.clip.name : "My style";
    const name = window.prompt("Style name", suggested)?.trim();
    if (!name) return;
    const preset = makeCustomPreset(name, stylePropsFromClip(found.clip.props));
    const list = [preset, ...get().customStyles].slice(0, MAX_CUSTOM_STYLES);
    persistCustomStyles(list);
    set({ customStyles: list, rev: get().rev + 1 });
  },

  addCustomStyle: (name, styleProps) => {
    const preset = makeCustomPreset(name.trim(), structuredClone(styleProps));
    const list = [preset, ...get().customStyles].slice(0, MAX_CUSTOM_STYLES);
    persistCustomStyles(list);
    set({ customStyles: list, rev: get().rev + 1 });
  },

  deleteCustomStyle: (id) => {
    const list = get().customStyles.filter((s) => s.id !== id);
    persistCustomStyles(list);
    set({ customStyles: list, rev: get().rev + 1 });
  },

  addCustomShape: (name, svg) => {
    const shape = makeCustomShape(name, svg);
    if (!shape) return false;
    const list = [shape, ...get().customShapes].slice(0, 40);
    persistCustomShapes(list);
    set({ customShapes: list, rev: get().rev + 1 });
    return true;
  },

  deleteCustomShape: (id) => {
    const list = get().customShapes.filter((s) => s.id !== id);
    persistCustomShapes(list);
    set({ customShapes: list, rev: get().rev + 1 });
  },

  addShapeClip: (input) => {
    const p = get().project;
    if (!p) return;
    get().pushHistory();
    const start = Math.max(0, get().time);
    const clip: Clip = {
      id: rid("clip"),
      name: input.name,
      plugin: "shape.svg",
      start,
      duration: 4,
      props: { ...input.props },
      transform: {
        x: p.meta.width / 2,
        y: p.meta.height / 2,
        scale: 1,
        rotation: 0,
        opacity: 1,
        anchor: "center" as const,
      },
      animations: [],
      keyframes: {},
      crop: { ...DEFAULT_CROP },
    };
    // Same placement rule as styled text: last track when free, else a new one.
    const last = p.tracks[p.tracks.length - 1];
    const overlaps = (c: Clip): boolean =>
      c.start < start + clip.duration && c.start + c.duration > start;
    if (last && !last.clips.some(overlaps)) {
      last.clips.push(clip);
      last.clips.sort((a, b) => a.start - b.start);
    } else {
      p.tracks.push({
        id: rid("track"),
        name: `Shapes ${p.tracks.length + 1}`,
        clips: [clip],
      });
    }
    set({
      selectedClipId: clip.id,
      selectedClipIds: [clip.id],
      duration: projectDuration(p),
      rev: get().rev + 1,
    });
  },

  addAssetClip: (assetId) => {
    const p = get().project;
    if (!p) return;
    const asset = p.assets.find((a) => a.id === assetId);
    if (!asset) return;
    get().pushHistory();
    const start = Math.max(0, get().time);
    const clip = buildClip(p, asset, start);
    // Same placement rule as shapes/text: last track when free, else a new one.
    const last = p.tracks[p.tracks.length - 1];
    const overlaps = (c: Clip): boolean =>
      c.start < start + clip.duration && c.start + c.duration > start;
    if (last && !last.clips.some(overlaps)) {
      last.clips.push(clip);
      last.clips.sort((a, b) => a.start - b.start);
    } else {
      p.tracks.push({
        id: rid("track"),
        name: `${asset.type === "video" ? "Video" : "Images"} ${p.tracks.length + 1}`,
        clips: [clip],
      });
    }
    set({
      selectedClipId: clip.id,
      selectedClipIds: [clip.id],
      duration: projectDuration(p),
      rev: get().rev + 1,
    });
  },

  applyBackground: (input) => {
    const p = get().project;
    if (!p) return;
    const range = resolveBackgroundRange(
      p,
      input.scope,
      get().selectedClipIds,
      input.range ?? { start: Math.max(0, get().time), end: Math.max(0, get().time) + 4 }
    );
    if (!range || range.end <= range.start) return;
    get().pushHistory();
    const duration = input.duration ?? range.end - range.start;
    const clip: Clip = {
      id: rid("bg"),
      name: input.name,
      plugin: input.plugin,
      start: range.start,
      duration: Math.min(duration, range.end - range.start),
      props: { ...input.props },
      transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1, anchor: "topLeft" },
      animations: [],
      keyframes: {},
      crop: { ...DEFAULT_CROP },
    };
    p.tracks = placeBackground(p.tracks, clip);
    set({ duration: projectDuration(p), rev: get().rev + 1 });
  },

  applyTemplate: (def) => {
    const p = get().project;
    if (!p) return;
    get().pushHistory();
    const start = Math.max(0, get().time);
    const result = buildTemplateApply(def, p, start);
    if (result.background) {
      p.tracks = placeBackground(p.tracks, result.background);
    }
    // One track per slot keeps stacking order predictable.
    for (const entry of result.entries) {
      p.tracks.push({
        id: rid("track"),
        name: entry.slot.name,
        clips: [entry.clip],
      });
    }
    const last = result.entries[result.entries.length - 1]?.clip;
    set({
      selectedClipId: last?.id ?? null,
      selectedClipIds: last ? [last.id] : [],
      duration: projectDuration(p),
      time: start,
      rev: get().rev + 1,
    });
  },

  fillPlaceholder: (clipId, assetId) => {
    const p = get().project;
    if (!p) return;
    const found = findClip(p, clipId);
    if (!found || !isPlaceholderClip(found.clip)) return;
    const asset = p.assets.find((a) => a.id === assetId);
    if (!asset) return;
    get().pushHistory();
    const next = mediaClipForPlaceholder(found.clip, asset);
    const track = p.tracks[found.trackIndex]!;
    track.clips.splice(found.clipIndex, 1, next);
    set({
      selectedClipId: next.id,
      selectedClipIds: [next.id],
      duration: projectDuration(p),
      rev: get().rev + 1,
    });
  },

  applyTransitionIn: (clipId, presentation, opts) => {
    const p = get().project;
    if (!p) return;
    const found = findClip(p, clipId);
    if (!found) return;
    get().pushHistory();
    found.clip.transitionIn = {
      presentation,
      duration: Math.max(0.1, opts?.duration ?? 0.6),
      ...(opts?.direction ? { direction: opts.direction } : {}),
      easing: "easeInOut",
      params: { ...(opts?.params ?? {}) },
    };
    set({ rev: get().rev + 1 });
  },

  updateTransitionIn: (clipId, patch) => {
    const p = get().project;
    if (!p) return;
    const found = findClip(p, clipId);
    if (!found || !found.clip.transitionIn) return;
    const spec = { ...found.clip.transitionIn };
    if (patch.duration !== undefined) spec.duration = Math.max(0.1, patch.duration);
    if (patch.easing !== undefined) spec.easing = patch.easing;
    if (patch.direction !== undefined) {
      if (patch.direction) spec.direction = patch.direction;
      else delete spec.direction;
    }
    found.clip.transitionIn = spec;
    set({ rev: get().rev + 1 });
  },

  removeTransitionIn: (clipId) => {
    const p = get().project;
    if (!p) return;
    const found = findClip(p, clipId);
    if (!found || !found.clip.transitionIn) return;
    get().pushHistory();
    delete found.clip.transitionIn;
    set({ rev: get().rev + 1 });
  },

  groupSelected: () => {
    const p = get().project;
    const ids = get().selectedClipIds;
    if (!p || ids.length < 2) return false;
    get().pushHistory();
    const gid = `grp_${Math.random().toString(36).slice(2, 9)}`;
    for (const track of p.tracks) {
      for (const clip of track.clips) {
        if (ids.includes(clip.id)) clip.groupId = gid;
      }
    }
    set({ rev: get().rev + 1 });
    return true;
  },

  ungroupSelected: () => {
    const p = get().project;
    const ids = new Set(get().selectedClipIds);
    if (!p || ids.size === 0) return;
    get().pushHistory();
    for (const track of p.tracks) {
      for (const clip of track.clips) {
        if (ids.has(clip.id) && clip.groupId) delete clip.groupId;
      }
    }
    set({ rev: get().rev + 1 });
  },

  /** Plain click on a clip selects its whole group (when grouped). */
  selectClipOrGroup: (clipId) => {
    const p = get().project;
    if (!p) return;
    const found = findClip(p, clipId);
    if (!found) return;
    const gid = found.clip.groupId;
    if (!gid) {
      get().select(clipId);
      return;
    }
    const members: string[] = [];
    for (const track of p.tracks) {
      for (const clip of track.clips) {
        if (clip.groupId === gid) members.push(clip.id);
      }
    }
    set({
      selectedClipIds: members.includes(clipId) ? members : [clipId],
      selectedClipId: clipId,
    });
  },

  /**
   * Transform commit that treats a group as one element: translations move
   * every member; scale/rotate pivot on the primary clip and carry all
   * members along (positions orbit/scale about the pivot, per-clip scale
   * and rotation accumulate the delta).
   */
  applyTransformToSelection: (clipId, patch) => {
    const p = get().project;
    if (!p) return;
    const found = findClip(p, clipId);
    if (!found) return;
    const primary = found.clip;
    const gid = primary.groupId;
    if (!gid) {
      get().updateTransform(clipId, patch);
      return;
    }
    const members: Clip[] = [];
    for (const track of p.tracks) {
      for (const clip of track.clips) {
        if (clip.groupId === gid) members.push(clip);
      }
    }
    if (members.length <= 1) {
      get().updateTransform(clipId, patch);
      return;
    }

    // Snapshot pre-values, then mutate.
    const before = members.map((m) => ({
      id: m.id,
      x: m.transform.x,
      y: m.transform.y,
      scale: m.transform.scale,
      rotation: m.transform.rotation,
    }));
    const base = before.find((b) => b.id === clipId)!;

    get().pushHistory();

    let dx = 0;
    let dy = 0;
    if (patch.x !== undefined) dx = patch.x - base.x;
    if (patch.y !== undefined) dy = patch.y - base.y;
    const scaleFactor =
      patch.scale !== undefined && base.scale > 0 ? patch.scale / base.scale : 1;
    const rotDelta =
      patch.rotation !== undefined ? patch.rotation - base.rotation : 0;

    for (const b of before) {
      const member = members.find((m) => m.id === b.id)!;
      // Orbit + scale member positions about the primary's pivot.
      const px = b.x - base.x;
      const py = b.y - base.y;
      let nx = px * scaleFactor;
      let ny = py * scaleFactor;
      if (rotDelta !== 0) {
        const rad = (rotDelta * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        nx = px * cos - py * sin;
        ny = px * sin + py * cos;
      }
      member.transform.x = base.x + nx + dx;
      member.transform.y = base.y + ny + dy;
      if (scaleFactor !== 1) {
        member.transform.scale = Math.max(0.01, b.scale * scaleFactor);
      }
      if (rotDelta !== 0) {
        member.transform.rotation = b.rotation + rotDelta;
      }
    }
    // Non-spatial keys land on the primary only.
    const extra: Partial<Transform> = { ...patch };
    delete extra.x;
    delete extra.y;
    delete extra.scale;
    delete extra.rotation;
    if (Object.keys(extra).length > 0) Object.assign(primary.transform, extra);

    set({ rev: get().rev + 1 });
  },

  undo: () => {
    const { past, future, project, rev } = get();
    if (!project || past.length === 0) return;
    const previous = past[past.length - 1]!;
    set({
      project: previous,
      past: past.slice(0, -1),
      future: [...future, cloneProject(project)].slice(-HISTORY_LIMIT),
      duration: projectDuration(previous),
      selectedClipId: null,
      selectedClipIds: [],
      rev: rev + 1,
    });
  },

  redo: () => {
    const { past, future, project, rev } = get();
    if (!project || future.length === 0) return;
    const next = future[future.length - 1]!;
    set({
      project: next,
      past: [...past, cloneProject(project)].slice(-HISTORY_LIMIT),
      future: future.slice(0, -1),
      duration: projectDuration(next),
      selectedClipId: null,
      selectedClipIds: [],
      rev: rev + 1,
    });
  },

  ...createMotionSlice(set, get, api),
}));
