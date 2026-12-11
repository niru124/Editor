import type { Keyframe, Transform } from "@vedit/schema";
import { evalNumericTrack } from "@vedit/engine";

/**
 * User-defined motion templates ("My Motions").
 *
 * A template captures keyframed transform tracks (x, y, scale, rotation,
 * opacity) as DELTAS relative to whatever clip it is applied to:
 *  - x / y / rotation / opacity: additive offsets from the base value
 *  - scale: a multiplier of the base value (1 = no zoom change)
 *
 * That makes "slide in from the left" or "zoom in 1.5×" reusable across
 * items of any size/position. Templates persist in localStorage exactly
 * like custom text styles and custom shapes.
 */

const STORAGE_KEY = "vedit.motions.custom";

export const MAX_CUSTOM_MOTIONS = 40;

export type MotionKey = Keyframe;
export type MotionTracks = Record<string, MotionKey[]>;

export interface MotionTemplate {
  id: string;
  name: string;
  /** Time span of the captured keys in seconds (max key t). */
  duration: number;
  tracks: MotionTracks;
  createdAt: number;
}

export const MOTION_PROPS = ["x", "y", "scale", "rotation", "opacity"] as const;
export type MotionProp = (typeof MOTION_PROPS)[number];

export const MOTION_PROP_LABELS: Record<MotionProp, string> = {
  x: "Position X",
  y: "Position Y",
  scale: "Zoom (scale)",
  rotation: "Rotation",
  opacity: "Opacity",
};

/** Short unit suffix shown next to values. */
export const MOTION_PROP_UNITS: Record<MotionProp, string> = {
  x: "px",
  y: "px",
  scale: "×",
  rotation: "°",
  opacity: "",
};

/**
 * Curated easing catalog for keyframe segments. Values are resolved by the
 * engine's `getEasing` — builtin names plus parametric `curve:` strings.
 */
export const EASING_OPTIONS: { value: string; label: string }[] = [
  { value: "linear", label: "Linear" },
  { value: "easeIn", label: "Ease In" },
  { value: "easeOut", label: "Ease Out" },
  { value: "easeInOut", label: "Ease In-Out" },
  { value: "hold", label: "Hold (step)" },
  { value: "easeOutCubic", label: "Cubic Out" },
  { value: "easeOutQuart", label: "Quart Out" },
  { value: "curve:quint:out", label: "Quint Out" },
  { value: "curve:expo:out", label: "Expo Out" },
  { value: "curve:sine:inout", label: "Sine In-Out" },
  { value: "easeOutBack", label: "Back Out (overshoot)" },
  { value: "easeOutElastic", label: "Elastic Out" },
  { value: "curve:bounce:out", label: "Bounce Out" },
  { value: "curve:expo:in", label: "Expo In" },
  { value: "curve:back:in", label: "Back In" },
];

export function easingLabel(value: string | undefined): string {
  return EASING_OPTIONS.find((o) => o.value === value)?.label ?? (value ?? "linear");
}

export function loadCustomMotions(): MotionTemplate[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (m): m is MotionTemplate =>
        !!m &&
        typeof m === "object" &&
        typeof (m as MotionTemplate).id === "string" &&
        typeof (m as MotionTemplate).name === "string" &&
        typeof (m as MotionTemplate).duration === "number" &&
        !!(m as MotionTemplate).tracks &&
        typeof (m as MotionTemplate).tracks === "object"
    );
  } catch {
    return [];
  }
}

export function persistCustomMotions(list: MotionTemplate[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, MAX_CUSTOM_MOTIONS)));
  } catch {
    // Quota / private mode: keep templates in memory for this session only.
  }
}

export function makeMotionTemplate(
  name: string,
  tracks: MotionTracks,
  duration: number
): MotionTemplate {
  return {
    id: `mot_${Math.random().toString(36).slice(2, 9)}`,
    name,
    duration,
    tracks: structuredClone(tracks),
    createdAt: Date.now(),
  };
}

function round(v: number, digits = 2): number {
  const f = Math.pow(10, digits);
  return Math.round(v * f) / f;
}

/**
 * Absolute clip-space tracks -> reusable relative deltas.
 * Scale becomes a ratio of the base; everything else an offset.
 */
export function toRelativeTracks(
  tracks: MotionTracks,
  base: Transform
): MotionTracks {
  const out: MotionTracks = {};
  for (const prop of Object.keys(tracks)) {
    const keys = tracks[prop];
    if (!keys || keys.length === 0) continue;
    const b = base[clampProp(prop)];
    out[prop] = keys.map((k) => ({
      t: round(k.t, 3),
      v: round(prop === "scale" ? k.v / b : k.v - b, 3),
      ...(k.easing ? { easing: k.easing } : {}),
    }));
  }
  return out;
}

/**
 * Relative deltas -> absolute keys for a specific clip.
 * Opacity clamps to [0,1], scale stays positive.
 */
export function toAbsoluteTracks(
  tracks: MotionTracks,
  base: Transform
): Record<string, MotionKey[]> {
  const out: Record<string, MotionKey[]> = {};
  for (const prop of Object.keys(tracks)) {
    const keys = tracks[prop];
    if (!keys || keys.length === 0) continue;
    const b = base[clampProp(prop)];
    out[prop] = keys.map((k) => {
      let v = prop === "scale" ? b * k.v : b + k.v;
      if (prop === "opacity") v = Math.min(1, Math.max(0, v));
      if (prop === "scale") v = Math.max(0.01, v);
      return { t: round(k.t, 3), v: round(v, 3), ...(k.easing ? { easing: k.easing } : {}) };
    });
  }
  return out;
}

function clampProp(prop: string): MotionProp {
  return (MOTION_PROPS as readonly string[]).includes(prop)
    ? (prop as MotionProp)
    : "x";
}

export function sortKeys(keys: MotionKey[]): MotionKey[] {
  return [...keys].sort((a, b) => a.t - b.t);
}

/**
 * Resolve a retimed key's target time so it never stacks onto a neighbour:
 * nudges away from conflicting keys (minimum one snap step) without ever
 * dropping or merging keys. Returns the safe time.
 */
export function resolveKeyTiming(
  keys: MotionKey[],
  excludeIdx: number,
  wantT: number,
  snap = 0.05
): number {
  const others = keys.filter((_, i) => i !== excludeIdx).map((k) => k.t);
  let t = Math.max(0, wantT);
  for (let pass = 0; pass < 4; pass++) {
    let conflict = false;
    for (const o of others) {
      if (Math.abs(o - t) < snap) {
        const pushed = o + (t >= o ? snap : -snap);
        t = pushed < 0 ? Math.max(0, o - snap) : pushed;
        conflict = true;
      }
    }
    if (!conflict) break;
  }
  return Math.round(Math.max(0, t) * 1000) / 1000;
}

/** Earliest/latest key time across all tracks. */
export function trackSpan(tracks: MotionTracks): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (const keys of Object.values(tracks)) {
    for (const k of keys) {
      if (k.t < min) min = k.t;
      if (k.t > max) max = k.t;
    }
  }
  if (!Number.isFinite(min)) return { min: 0, max: 0 };
  return { min, max };
}

/** Evaluate one track at local time (mirrors the renderer's interpolation). */
export function evalMotionTrack(keys: MotionKey[] | undefined, t: number, fallback: number): number {
  return evalNumericTrack(keys, t, fallback);
}

export type RecAxis = "x" | "y" | "xy";

/** One captured pointer sample: milliseconds since record start + project-px offset from the start pose. */
export interface MotionSample {
  t: number;
  x: number;
  y: number;
}

/** A keyframe targeted by canvas-drag picking (see MotionPanel "Set by moving clip"). */
export interface MotionPickPair {
  prop: MotionProp;
  idx: number;
}

export interface MotionPick {
  clipId: string;
  pairs: MotionPickPair[];
}

/**
 * Route a stage gesture patch into keyframe values while pick-mode is armed.
 *
 * Returns the (prop, idx, value) triples to write, or null when the gesture
 * doesn't match what the picked keys need (e.g. a rotate handle while a
 * position key is picked) — callers should then swallow the gesture rather
 * than disturb the base transform.
 *
 * Axis rule: a lone x/y pair receives only its own component, so the other
 * axis can never drift; an x+y pair takes the complete 2D move.
 */
export function routeMotionPick(
  pick: MotionPick,
  gestureMode: string,
  patch: { transform?: Partial<Transform> }
): { prop: MotionProp; idx: number; v: number }[] | null {
  const tr = patch.transform;
  if (!tr) return null;
  const out: { prop: MotionProp; idx: number; v: number }[] = [];
  for (const pair of pick.pairs) {
    switch (pair.prop) {
      case "x":
        if (gestureMode !== "move" || tr.x === undefined) return null;
        out.push({ prop: "x", idx: pair.idx, v: tr.x });
        break;
      case "y":
        if (gestureMode !== "move" || tr.y === undefined) return null;
        out.push({ prop: "y", idx: pair.idx, v: tr.y });
        break;
      case "scale":
        if (gestureMode !== "scale" || tr.scale === undefined) return null;
        out.push({ prop: "scale", idx: pair.idx, v: tr.scale });
        break;
      case "rotation":
        if (gestureMode !== "rotate" || tr.rotation === undefined) return null;
        out.push({ prop: "rotation", idx: pair.idx, v: tr.rotation });
        break;
      default:
        return null;
    }
  }
  return out.length > 0 ? out : null;
}

/**
 * Turn raw pointer samples into relative keyframe tracks.
 * Axis-constrained: "x" keeps only horizontal motion, "y" only vertical,
 * "xy" the full 2D path. Samples are downsampled (~24 points), jitter below
 * ~1px is dropped, and the result is compressed to fit `maxDuration` when
 * the capture ran longer than the clip.
 */
export function buildMotionTracks(
  samples: MotionSample[],
  opts: { axis: RecAxis; maxDuration?: number }
): { tracks: MotionTracks; duration: number } | null {
  if (samples.length < 4) return null;
  const totalMs = samples[samples.length - 1]!.t;
  if (totalMs < 150) return null;
  let duration = Math.max(0.3, totalMs / 1000);
  let fit = 1;
  const maxDur = opts.maxDuration ?? 0;
  if (maxDur > 0 && duration > maxDur) {
    fit = maxDur / duration;
    duration = maxDur;
  }

  const step = Math.max(1, Math.floor(samples.length / 24));
  const picked = samples.filter((_, i) => i % step === 0);
  const last = samples[samples.length - 1]!;
  if (picked[picked.length - 1] !== last) picked.push(last);

  const wantX = opts.axis !== "y";
  const wantY = opts.axis !== "x";
  const kept: MotionSample[] = [];
  for (const s of picked) {
    const prev = kept[kept.length - 1];
    const flat =
      (!wantX || Math.abs(s.x - (prev?.x ?? 0)) < 1) && (!wantY || Math.abs(s.y - (prev?.y ?? 0)) < 1);
    if (prev && flat) continue;
    kept.push({ t: s.t, x: wantX ? s.x : 0, y: wantY ? s.y : 0 });
  }
  if (kept[kept.length - 1] !== last) {
    kept.push({ t: last.t, x: wantX ? last.x : 0, y: wantY ? last.y : 0 });
  }

  const toKeys = (pick: (s: MotionSample) => number): MotionKey[] =>
    kept.map((s) => ({
      t: Math.round(((s.t / 1000) * fit) * 1000) / 1000,
      v: Math.round(pick(s) * 10) / 10,
      easing: "linear",
    }));

  const tracks: MotionTracks = {};
  if (wantX) tracks.x = toKeys((s) => s.x);
  if (wantY) tracks.y = toKeys((s) => s.y);
  if (Object.keys(tracks).length === 0) return null;
  return { tracks, duration };
}
