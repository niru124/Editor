/**
 * Motion sliders — draggable rails drawn on the stage that constrain the
 * element to slide along a path (straight or arc, at any rotation). Several
 * rails marked "linked" chain into one continuous route for auto-animation.
 *
 * Rails are session-scoped authoring aids: their output is the keyframes
 * written by "Animate along".
 */

import type { MotionTracks } from "./customMotions";

export type SliderKind = "line" | "arc";

export interface MotionSlider {
  id: string;
  clipId: string;
  kind: SliderKind;
  /** line: start point + extent. */
  x: number;
  y: number;
  length: number;
  /** Degrees, clockwise (canvas y is down). */
  rotation: number;
  /** arc: center/radius/angles (degrees). */
  cx: number;
  cy: number;
  radius: number;
  startAngle: number;
  sweep: number;
  linked: boolean;
}

export function makeSlider(
  clipId: string,
  kind: SliderKind,
  origin: { x: number; y: number },
  canvasW: number,
): MotionSlider {
  const base: MotionSlider = {
    id: `rail_${Math.random().toString(36).slice(2, 9)}`,
    clipId,
    kind,
    x: origin.x,
    y: origin.y,
    length: Math.round(canvasW * 0.35),
    rotation: 0,
    cx: origin.x,
    cy: origin.y,
    radius: Math.round(canvasW * 0.16),
    startAngle: -90,
    sweep: 180,
    linked: false,
  };
  return base;
}

const rad = (deg: number): number => (deg * Math.PI) / 180;

/** Point at parameter u ∈ [0,1] along the rail. */
export function sliderPoint(s: MotionSlider, u: number): { x: number; y: number } {
  const t = Math.min(1, Math.max(0, u));
  if (s.kind === "arc") {
    const a = rad(s.startAngle + s.sweep * t);
    return { x: s.cx + s.radius * Math.cos(a), y: s.cy + s.radius * Math.sin(a) };
  }
  return {
    x: s.x + Math.cos(rad(s.rotation)) * s.length * t,
    y: s.y + Math.sin(rad(s.rotation)) * s.length * t,
  };
}

/** Total arclength in project units. */
export function sliderArcLength(s: MotionSlider): number {
  return s.kind === "arc" ? Math.abs(rad(s.sweep)) * s.radius : Math.abs(s.length);
}

/** Nearest point on the rail to p — coarse scan then local refinement. */
export function projectToSlider(
  s: MotionSlider,
  p: { x: number; y: number },
): { u: number; pt: { x: number; y: number }; dist: number } {
  let bestU = 0;
  let bestD = Infinity;
  const STEPS = 96;
  for (let i = 0; i <= STEPS; i++) {
    const u = i / STEPS;
    const pt = sliderPoint(s, u);
    const d = (pt.x - p.x) ** 2 + (pt.y - p.y) ** 2;
    if (d < bestD) {
      bestD = d;
      bestU = u;
    }
  }
  const step = 1 / STEPS;
  for (let k = 1; k <= 8; k++) {
    const lo = Math.max(0, bestU - step);
    const hi = Math.min(1, bestU + step);
    for (let j = 0; j <= 4; j++) {
      const u = lo + ((hi - lo) * j) / 4;
      const pt = sliderPoint(s, u);
      const d = (pt.x - p.x) ** 2 + (pt.y - p.y) ** 2;
      if (d < bestD) {
        bestD = d;
        bestU = u;
      }
    }
  }
  const pt = sliderPoint(s, bestU);
  return { u: bestU, pt, dist: Math.sqrt(bestD) };
}

/** Distance from p to the rail (project units). */
export function distToSlider(s: MotionSlider, p: { x: number; y: number }): number {
  return projectToSlider(s, p).dist;
}

/** Reshape handles in world space. */
export function sliderHandles(s: MotionSlider): {
  start: { x: number; y: number };
  end: { x: number; y: number };
  center: { x: number; y: number } | null;
} {
  const start = sliderPoint(s, 0);
  const end = sliderPoint(s, 1);
  return {
    start,
    end,
    center: s.kind === "arc" ? { x: s.cx, y: s.cy } : null,
  };
}

/** Apply a handle drag (world delta) to the rail geometry. */
export function reshapeSlider(
  s: MotionSlider,
  handle: "start" | "end" | "center",
  to: { x: number; y: number },
  delta: { dx: number; dy: number },
): MotionSlider {
  const next = { ...s };
  if (handle === "center") {
    next.cx += delta.dx;
    next.cy += delta.dy;
    return next;
  }
  if (s.kind === "arc") {
    const ang = (Math.atan2(to.y - s.cy, to.x - s.cx) * 180) / Math.PI;
    if (handle === "start") {
      next.startAngle = Math.round(ang);
    } else {
      let rel = ang - s.startAngle;
      while (rel <= 0) rel += 360;
      while (rel > 360) rel -= 360;
      next.sweep = Math.round(rel);
      next.radius = Math.max(8, Math.round(Math.hypot(to.x - s.cx, to.y - s.cy)));
    }
    return next;
  }
  if (handle === "start") {
    // Translate the whole rail so its start follows the pointer.
    next.x += delta.dx;
    next.y += delta.dy;
    return next;
  }
  next.length = Math.max(8, Math.round(Math.hypot(to.x - s.x, to.y - s.y)));
  next.rotation = Math.round((Math.atan2(to.y - s.y, to.x - s.x) * 180) / Math.PI);
  return next;
}

export interface PathKeyOptions {
  /** Clip-local start time. */
  t0: number;
  duration: number;
  easing: string;
  /** Go there AND come back to the original pose (ping-pong). */
  returnPass?: boolean;
}

/**
 * Sample the (possibly chained) route into x/y keyframe tracks. The chosen
 * easing shapes progress along the WHOLE route; arcs are subdivided so the
 * interpolation follows the curve instead of cutting chords.
 */
export function buildPathKeys(sliders: MotionSlider[], opts: PathKeyOptions): MotionTracks {
  const route = sliders.filter((s) => sliderArcLength(s) > 0);
  const totalLen = route.reduce((n, s) => n + sliderArcLength(s), 0) || 1;

  const posAt = (u: number): { x: number; y: number } => {
    const target = u * totalLen;
    let acc = 0;
    for (const s of route) {
      const len = sliderArcLength(s);
      if (target <= acc + len || s === route[route.length - 1]) {
        return sliderPoint(s, len > 0 ? (target - acc) / len : 0);
      }
      acc += len;
    }
    return sliderPoint(route[route.length - 1]!, 1);
  };

  // Subdivide each segment so curves stay curved.
  const stops: number[] = [];
  {
    let acc = 0;
    for (const s of route) {
      const len = sliderArcLength(s);
      const segs = s.kind === "arc" ? Math.max(4, Math.ceil(Math.abs(s.sweep) / 20)) : 1;
      for (let i = 0; i < segs; i++) stops.push((acc + (len * i) / segs) / totalLen);
      acc += len;
    }
    stops.push(1);
  }

  const ease = getEase(opts.easing);

  // Non-linear easings are baked at uniform TIME steps: the position at
  // each step uses ease(progress), so the engine's linear interpolation
  // between consecutive keys reproduces the pacing exactly.
  const bake = (duration: number): { t: number; u: number }[] => {
    if (opts.easing === "linear") {
      return stops.map((su) => ({ t: Math.round((opts.t0 + su * duration) * 1000) / 1000, u: su }));
    }
    const N = 16;
    const out: { t: number; u: number }[] = [];
    for (let i = 0; i <= N; i++) {
      const p = i / N;
      out.push({ t: Math.round((opts.t0 + p * duration) * 1000) / 1000, u: ease(p) });
    }
    return out;
  };

  let samples: { t: number; u: number }[];
  if (opts.returnPass && opts.duration > 0.1) {
    // There and back: forward half, then the mirrored reverse half.
    const halfDur = opts.duration / 2;
    const forward = bake(halfDur);
    const back = forward
      .slice(0, -1)
      .reverse()
      .map((s) => ({
        t: Math.round((opts.t0 + halfDur + (halfDur - (s.t - opts.t0))) * 1000) / 1000,
        u: s.u,
      }));
    samples = [...forward, ...back];
  } else {
    samples = bake(opts.duration);
  }

  const xKeys: MotionTracks[string] = [];
  const yKeys: MotionTracks[string] = [];
  const seen = new Set<string>();
  for (const sm of samples) {
    const stamp = String(sm.t);
    if (seen.has(stamp)) continue;
    seen.add(stamp);
    const pt = posAt(Math.min(1, Math.max(0, sm.u)));
    xKeys.push({ t: sm.t, v: Math.round(pt.x * 10) / 10, easing: "linear" });
    yKeys.push({ t: sm.t, v: Math.round(pt.y * 10) / 10, easing: "linear" });
  }
  return { x: xKeys, y: yKeys };
}

type EaseFn = (t: number) => number;

let easeResolver: ((name: string) => EaseFn) | null = null;

/** Injected by the app layer so this module stays engine-agnostic. */
export function registerEaseResolver(fn: (name: string) => EaseFn): void {
  easeResolver = fn;
}

function getEase(name: string): EaseFn {
  if (easeResolver) return easeResolver(name);
  return (t) => t;
}
