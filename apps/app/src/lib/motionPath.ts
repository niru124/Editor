import type { Clip } from "@vedit/schema";

/** One motion-path waypoint: position (stage px) at clip-local time `t` (seconds). */
export interface PathKey {
  t: number;
  x: number;
  y: number;
  easing: string;
}

export interface MoveEasing {
  id: string;
  label: string;
  hint: string;
}

/**
 * How the object travels between two waypoints (applies to the segment that
 * STARTS at the waypoint). Overshoot/undershoot/spring go past the target —
 * the rendered position can briefly leave the drawn line, which is expected.
 */
export const MOVE_EASINGS: MoveEasing[] = [
  { id: "linear", label: "Linear", hint: "Constant speed" },
  { id: "easeIn", label: "Ease in", hint: "Slow start" },
  { id: "easeOut", label: "Ease out", hint: "Gentle stop" },
  { id: "easeInOut", label: "Ease in-out", hint: "Smooth both ends" },
  { id: "easeOutBack", label: "Overshoot", hint: "Passes the point, then settles back" },
  { id: "easeInBack", label: "Undershoot", hint: "Pulls back first, then goes" },
  { id: "easeInOutBack", label: "Overshoot both ends", hint: "Overshoots leaving and arriving" },
  { id: "easeOutElastic", label: "Spring", hint: "Wobbles into the point" },
  { id: "easeInElastic", label: "Spring out", hint: "Wobbles away from the point" },
  { id: "curve:bounce:out:1", label: "Bounce", hint: "Lands with small bounces" },
  { id: "bezier(0.65,0,0.35,1)", label: "Smooth glide", hint: "Soft cinematic glide" },
  { id: "hold", label: "Hold", hint: "Stays, then jumps at the next point" },
];

const T_EPS = 1e-6;

/** Merge the clip's x/y keyframe tracks into an ordered waypoint list. */
export function getPathKeys(clip: Clip): PathKey[] {
  const xs = clip.keyframes["x"] ?? clip.keyframes["transform.x"] ?? [];
  const ys = clip.keyframes["y"] ?? clip.keyframes["transform.y"] ?? [];
  const times: number[] = [];
  for (const k of [...xs, ...ys]) {
    if (!times.some((t) => Math.abs(t - k.t) < T_EPS)) times.push(k.t);
  }
  times.sort((a, b) => a - b);
  return times.map((t) => {
    const xk = xs.find((k) => Math.abs(k.t - t) < T_EPS);
    const yk = ys.find((k) => Math.abs(k.t - t) < T_EPS);
    return {
      t,
      x: xk ? xk.v : clip.transform.x,
      y: yk ? yk.v : clip.transform.y,
      easing: xk?.easing ?? yk?.easing ?? "linear",
    };
  });
}

export function easingLabel(id: string): string {
  return MOVE_EASINGS.find((e) => e.id === id)?.label ?? id;
}

/**
 * Validate waypoints returned by user `build()` code before baking them into
 * a clip: finite numbers, times clamped to the clip, sorted, rounded.
 * Throws a human-readable error for the panel to display.
 */
export function sanitizePathKeys(raw: unknown, duration: number): PathKey[] {
  if (!Array.isArray(raw)) throw new Error("build() must return an array of { t, x, y, easing? } waypoints.");
  if (raw.length === 0) throw new Error("build() returned no waypoints.");
  if (raw.length > 64) throw new Error("build() returned too many waypoints (max 64).");
  const dur = Math.max(0.1, duration);
  const keys: PathKey[] = raw.map((w, i) => {
    if (!w || typeof w !== "object") throw new Error(`Waypoint ${i + 1}: expected an object.`);
    const { t, x, y, easing } = w as Record<string, unknown>;
    for (const [k, v] of Object.entries({ t, x, y })) {
      if (typeof v !== "number" || !Number.isFinite(v)) {
        throw new Error(`Waypoint ${i + 1}: "${k}" must be a finite number.`);
      }
    }
    return {
      t: Math.max(0, Math.min(Number((t as number).toFixed(3)), Number((dur - 1e-3).toFixed(3)))),
      x: Math.round((x as number) * 10) / 10,
      y: Math.round((y as number) * 10) / 10,
      easing: typeof easing === "string" && easing ? easing : "linear",
    };
  });
  keys.sort((a, b) => a.t - b.t);
  return keys;
}

export interface PathPreset {
  id: string;
  label: string;
  desc: string;
  build: (baseX: number, baseY: number, dur: number, stageW: number, stageH: number) => PathKey[];
}

function at(frac: number, dur: number): number {
  return Number((dur * frac).toFixed(3));
}

function spread(n: number, dur: number): number[] {
  if (n <= 1) return [0];
  return Array.from({ length: n }, (_, i) => at(i / (n - 1), dur));
}

/** Predefined A→B (and A→…→B) paths, built around the object's current spot. */
export const PATH_PRESETS: PathPreset[] = [
  {
    id: "from-left",
    label: "Slide in ←",
    desc: "Enters from the left",
    build: (bx, by, dur, W) => [
      { t: 0, x: Math.round(bx - W * 0.6), y: Math.round(by), easing: "easeOut" },
      { t: at(1, dur), x: Math.round(bx), y: Math.round(by), easing: "linear" },
    ],
  },
  {
    id: "from-right",
    label: "Slide in →",
    desc: "Enters from the right",
    build: (bx, by, dur, W) => [
      { t: 0, x: Math.round(bx + W * 0.6), y: Math.round(by), easing: "easeOut" },
      { t: at(1, dur), x: Math.round(bx), y: Math.round(by), easing: "linear" },
    ],
  },
  {
    id: "rise",
    label: "Rise ↑",
    desc: "Rises from below",
    build: (bx, by, dur, _W, H) => [
      { t: 0, x: Math.round(bx), y: Math.round(by + H * 0.6), easing: "easeOut" },
      { t: at(1, dur), x: Math.round(bx), y: Math.round(by), easing: "linear" },
    ],
  },
  {
    id: "drop",
    label: "Drop ↓",
    desc: "Drops from above",
    build: (bx, by, dur, _W, H) => [
      { t: 0, x: Math.round(bx), y: Math.round(by - H * 0.6), easing: "easeIn" },
      { t: at(1, dur), x: Math.round(bx), y: Math.round(by), easing: "linear" },
    ],
  },
  {
    id: "diagonal",
    label: "Diagonal",
    desc: "Corner to corner",
    build: (bx, by, dur, W, H) => [
      { t: 0, x: Math.round(bx - W * 0.35), y: Math.round(by + H * 0.3), easing: "easeInOut" },
      { t: at(1, dur), x: Math.round(bx + W * 0.2), y: Math.round(by - H * 0.2), easing: "linear" },
    ],
  },
  {
    id: "arc",
    label: "Arc hop",
    desc: "Hops along an arc",
    build: (bx, by, dur, W) => {
      const [t0, t1, t2] = spread(3, dur);
      return [
        { t: t0!, x: Math.round(bx - W * 0.25), y: Math.round(by), easing: "easeInOut" },
        { t: t1!, x: Math.round(bx), y: Math.round(by - 160), easing: "easeInOut" },
        { t: t2!, x: Math.round(bx + W * 0.25), y: Math.round(by), easing: "linear" },
      ];
    },
  },
  {
    id: "zigzag",
    label: "Zigzag",
    desc: "Weaves side to side",
    build: (bx, by, dur) => {
      const ts = spread(5, dur);
      return ts.map((t, i) => ({
        t,
        x: Math.round(bx + (i % 2 === 0 ? -120 : 120) * (i === 0 || i === 4 ? 0.4 : 1)),
        y: Math.round(by - 200 + (400 * i) / 4),
        easing: i === 4 ? "linear" : "easeInOut",
      }));
    },
  },
  {
    id: "circle",
    label: "Circle loop",
    desc: "Loops once around",
    build: (bx, by, dur) => {
      const ts = spread(9, dur);
      return ts.map((t, i) => {
        const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
        return {
          t,
          x: Math.round(bx + Math.cos(a) * 140),
          y: Math.round(by + Math.sin(a) * 140),
          easing: "linear",
        };
      });
    },
  },
  {
    id: "drift",
    label: "Gentle drift",
    desc: "Slow subtle float",
    build: (bx, by, dur) => [
      { t: 0, x: Math.round(bx - 40), y: Math.round(by + 24), easing: "easeInOut" },
      { t: at(1, dur), x: Math.round(bx + 40), y: Math.round(by - 24), easing: "linear" },
    ],
  },
];
