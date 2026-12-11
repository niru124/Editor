import type { Asset, Clip, Keyframe, Project } from "@vedit/schema";
import { DEFAULT_CROP } from "@vedit/schema";

export const MIN_DUR = 0.1;

export const HISTORY_LIMIT = 40;
export const SPLIT_EPS = 0.05;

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

/** True when the clip sits on a locked track (locked = selectable, not editable). */
export function isTrackLockedForClip(project: Project, clipId: string): boolean {
  const found = findClip(project, clipId);
  return !!found && !!project.tracks[found.trackIndex]!.locked;
}

export function rid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

export const PATH_T_EPS = 1e-6;

export type PathProp = "x" | "y" | "scale" | "rotation" | "opacity";
export const PATH_PROPS: PathProp[] = ["x", "y", "scale", "rotation", "opacity"];

export function trackOf(clip: Clip, prop: PathProp): Keyframe[] {
  if (!clip.keyframes[prop]) clip.keyframes[prop] = [];
  return clip.keyframes[prop]!;
}

export function trackKeysOf(clip: Clip, prop: PathProp): Keyframe[] {
  return clip.keyframes[prop] ?? clip.keyframes[`transform.${prop}`] ?? [];
}

/** Ordered union of path-track keyframe times (the waypoint timeline). */
export function mergedPathTimes(clip: Clip): number[] {
  const times: number[] = [];
  for (const prop of PATH_PROPS) {
    for (const k of trackKeysOf(clip, prop)) {
      if (!times.some((t) => Math.abs(t - k.t) < PATH_T_EPS)) times.push(k.t);
    }
  }
  return times.sort((a, b) => a - b);
}

export function pathIndexOf(clip: Clip, t: number): number {
  return mergedPathTimes(clip).findIndex((v) => Math.abs(v - t) < 1e-4);
}

export function upsertTrackKey(clip: Clip, prop: PathProp, t: number, v: number, easing?: string): void {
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

export function setTrackValueAt(clip: Clip, prop: PathProp, t: number, v: number): void {
  const track = trackOf(clip, prop);
  const existing = track.find((k) => Math.abs(k.t - t) < PATH_T_EPS);
  if (existing) existing.v = v;
  else {
    track.push({ t, v });
    track.sort((a, b) => a.t - b.t);
  }
}

export function setTrackEasingAt(clip: Clip, prop: PathProp, t: number, easing: string): void {
  const track = trackOf(clip, prop);
  const existing = track.find((k) => Math.abs(k.t - t) < PATH_T_EPS);
  if (!existing) return;
  if (easing === "linear") delete existing.easing;
  else existing.easing = easing;
}

export function moveTrackKey(clip: Clip, prop: PathProp, from: number, to: number): void {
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

export function deleteTrackKey(clip: Clip, prop: PathProp, t: number): void {
  const track = clip.keyframes[prop];
  if (!track) return;
  clip.keyframes[prop] = track.filter((k) => Math.abs(k.t - t) >= PATH_T_EPS);
  if (clip.keyframes[prop]!.length === 0) delete clip.keyframes[prop];
}

export function buildClip(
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
