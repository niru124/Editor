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
  easeOutElastic: (t) => {
    const c4 = (2 * Math.PI) / 3;
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
  },
};

const registry = new Map<string, EasingFn>(Object.entries(builtins));
const bezierCache = new Map<string, EasingFn>();

export function registerEasing(name: string, fn: EasingFn): void {
  registry.set(name, fn);
}

export function getEasing(name: string | undefined): EasingFn {
  if (!name) return builtins.linear!;
  const known = registry.get(name);
  if (known) return known;
  if (name.startsWith("bezier(") && name.endsWith(")")) {
    const cached = bezierCache.get(name);
    if (cached) return cached;
    const nums = name
      .slice(7, -1)
      .split(",")
      .map((s) => Number(s.trim()));
    if (nums.length === 4 && nums.every((n) => Number.isFinite(n))) {
      const fn = cubicBezier(nums[0]!, nums[1]!, nums[2]!, nums[3]!);
      bezierCache.set(name, fn);
      return fn;
    }
  }
  return builtins.linear!;
}

export function listEasings(): string[] {
  return [...registry.keys()];
}

export { clamp01 };
