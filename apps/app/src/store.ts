import { create } from "zustand";
import type { Asset, Clip, Project } from "@vedit/schema";
import { projectDuration } from "@vedit/engine";

const MIN_DUR = 0.1;

export interface EditorState {
  project: Project | null;
  rev: number;
  duration: number;
  time: number;
  playing: boolean;
  selectedClipId: string | null;
  pxPerSec: number;
  thumbs: Map<string, string>;
  importing: boolean;

  setTime: (t: number) => void;
  setPlaying: (v: boolean) => void;
  togglePlay: () => void;
  select: (id: string | null) => void;
  setZoom: (px: number) => void;
  setImporting: (v: boolean) => void;
  bump: () => void;

  loadProject: (p: Project) => void;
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
}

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
    };
  }

  const maxW = project.meta.width * 0.8;
  const maxH = project.meta.height * 0.8;
  const w = asset.width ?? 400;
  const h = asset.height ?? 300;
  const s = Math.min(1, maxW / w, maxH / h);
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
  };
}

export const useEditor = create<EditorState>()((set, get) => ({
  project: null,
  rev: 0,
  duration: 0,
  time: 0,
  playing: false,
  selectedClipId: null,
  pxPerSec: 60,
  thumbs: new Map<string, string>(),
  importing: false,

  setTime: (t) => set({ time: t }),
  setPlaying: (v) => set({ playing: v }),
  togglePlay: () => set((s) => ({ playing: !s.playing })),
  select: (id) => set({ selectedClipId: id }),
  setZoom: (px) => set({ pxPerSec: Math.min(400, Math.max(6, px)) }),
  setImporting: (v) => set({ importing: v }),
  bump: () => set((s) => ({ rev: s.rev + 1 })),

  loadProject: (p) =>
    set({
      project: p,
      duration: projectDuration(p),
      time: 0,
      playing: false,
      selectedClipId: null,
      rev: get().rev + 1,
    }),

  updateClipTimes: (clipId, times) => {
    const p = get().project;
    if (!p) return;
    const found = findClip(p, clipId);
    if (!found) return;
    const c = found.clip;
    if (times.start !== undefined) {
      const maxStart = c.start + c.duration - MIN_DUR;
      c.start = Math.max(0, Math.min(times.start, maxStart));
    }
    if (times.duration !== undefined) {
      c.duration = Math.max(MIN_DUR, times.duration);
    }
    set({ duration: projectDuration(p), rev: get().rev + 1 });
  },

  moveClip: (clipId, opts) => {
    const p = get().project;
    if (!p) return;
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
    const id = get().selectedClipId;
    if (!p || !id) return;
    const found = findClip(p, id);
    if (!found) return;
    p.tracks[found.trackIndex]!.clips.splice(found.clipIndex, 1);
    set({ selectedClipId: null, duration: projectDuration(p), rev: get().rev + 1 });
  },

  addAssetToTimeline: (asset, opts) => {
    const p = get().project;
    if (!p) return;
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
    if (from === to || from < 0 || to < 0 || from >= p.tracks.length || to >= p.tracks.length) {
      return;
    }
    const [moved] = p.tracks.splice(from, 1);
    if (!moved) return;
    p.tracks.splice(to, 0, moved);
    set({ rev: get().rev + 1 });
  },
}));
