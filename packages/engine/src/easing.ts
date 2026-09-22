export type EasingFn = (t: number) => number;

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

function cubicBezier(p1x: number, p1y: number, p2x: number, p2y: number): EasingFn {
  const cx = 3 * p1x;
  const bx = 3 * (p2x - p1x) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * p1y;
  const by = 3 * (p2y - p1y) - cy;
  const ay = 1 - cy - by;
  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t;
  const sampleDX = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (x: number) => {
    const target = clamp01(x);
    let t = target;
    for (let i = 0; i < 8; i++) {
      const err = sampleX(t) - target;
      if (Math.abs(err) < 1e-6) break;
      const d = sampleDX(t);
      if (Math.abs(d) < 1e-6) break;
      t -= err / d;
    }
    return sampleY(clamp01(t));
  };
}

const builtins: Record<string, EasingFn> = {
  linear: (t) => t,
  hold: () => 0,
  easeIn: cubicBezier(0.42, 0, 1, 1),
  easeOut: cubicBezier(0, 0, 0.58, 1),
  easeInOut: cubicBezier(0.42, 0, 0.58, 1),
  easeOutCubic: (t) => 1 - Math.pow(1 - t, 3),
  easeOutQuart: (t) => 1 - Math.pow(1 - t, 4),
  easeOutBack: (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  easeInBack: (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return c3 * t * t * t - c1 * t * t;
  },
  easeInOutBack: (t) => {
    const c1 = 1.70158 * 1.525;
    const c2 = c1 + 1;
    if (t < 0.5) return (Math.pow(2 * t, 2) * ((c2 + 1) * 2 * t - c2)) / 2;
    return (Math.pow(2 * t - 2, 2) * ((c2 + 1) * (t * 2 - 2) + c2) + 2) / 2;
  },
  easeInElastic: (t) => {
    const c4 = (2 * Math.PI) / 3;
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return -Math.pow(2, 10 * t - 10) * Math.sin((t * 10 - 10.75) * c4);
  },
  easeOutElastic: (t) => {
    const c4 = (2 * Math.PI) / 3;
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
  },
};

const registry = new Map<string, EasingFn>(Object.entries(builtins));
const dynamicCache = new Map<string, EasingFn>();

export function registerEasing(name: string, fn: EasingFn): void {
  registry.set(name, fn);
}

const FAMILIES = new Set([
  "linear",
  "sine",
  "quad",
  "cubic",
  "quartic",
  "quintic",
  "expo",
  "back",
  "elastic",
  "bounce",
]);

function easeOutBase(family: string, k: number): EasingFn {
  const p = (t: number, n: number) => Math.pow(t, Math.max(1, n));
  switch (family) {
    case "sine":
      return (t) => Math.sin((t * Math.PI) / 2);
    case "quad":
      return (t) => 1 - p(1 - t, 2 * k);
    case "cubic":
      return (t) => 1 - p(1 - t, 3 * k);
    case "quartic":
      return (t) => 1 - p(1 - t, 4 * k);
    case "quintic":
      return (t) => 1 - p(1 - t, 5 * k);
    case "expo": {
      const norm = 1 - Math.pow(2, -10 * k);
      return (t) => (t <= 0 ? 0 : t >= 1 ? 1 : (1 - Math.pow(2, -10 * t * k)) / norm);
    }
    case "back": {
      const c1 = 1.70158 * k;
      const c3 = c1 + 1;
      return (t) => 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    }
    case "elastic": {
      const c4 = (2 * Math.PI) / 3 / Math.max(0.25, k);
      return (t) => {
        if (t <= 0) return 0;
        if (t >= 1) return 1;
        return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
      };
    }
    case "bounce":
      return (t) => {
        const n1 = 7.5625;
        const d1 = 2.75;
        if (t < 1 / d1) return n1 * t * t;
        if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
        if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
        return n1 * (t -= 2.625 / d1) * t + 0.984375;
      };
    default:
      return (t) => t;
  }
}

function buildParametric(family: string, mode: string, k: number, step: number): EasingFn | null {
  if (!FAMILIES.has(family)) return null;
  const out = easeOutBase(family, k);
  const shaped: EasingFn =
    mode === "in"
      ? (t) => 1 - out(1 - t)
      : mode === "inout"
        ? (t) => (t < 0.5 ? (1 - out(1 - 2 * t)) / 2 : (1 + out(2 * t - 1)) / 2)
        : out;
  if (step <= 1) return shaped;
  const n = Math.round(step);
  return (t) => Math.round(shaped(t) * n) / n;
}

export function getEasing(name: string | undefined): EasingFn {
  if (!name) return builtins.linear!;
  const known = registry.get(name);
  if (known) return known;
  const cached = dynamicCache.get(name);
  if (cached) return cached;

  let fn: EasingFn | null = null;
  if (name.startsWith("bezier(") && name.endsWith(")")) {
    const nums = name
      .slice(7, -1)
      .split(",")
      .map((s) => Number(s.trim()));
    if (nums.length === 4 && nums.every((n) => Number.isFinite(n))) {
      fn = cubicBezier(nums[0]!, nums[1]!, nums[2]!, nums[3]!);
    }
  } else if (name.startsWith("curve:")) {
    const parts = name.split(":");
    const family = parts[1] ?? "linear";
    const mode = parts[2] ?? "out";
    const k = Number(parts[3] ?? 1) || 1;
    const step = Number(parts[4]?.replace("step", "") ?? 1) || 1;
    fn = buildParametric(family, mode, k, step);
  }

  if (!fn) fn = builtins.linear!;
  dynamicCache.set(name, fn);
  return fn;
}

export function listEasings(): string[] {
  return [...registry.keys()];
}

export { clamp01 };
