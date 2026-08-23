import type { Keyframe } from "@vedit/schema";
import { clamp01, getEasing } from "./easing.js";

export interface CurveKeyNorm {
  t: number;
  v: number;
  easing?: string;
}

export function evalCurveNorm(keys: CurveKeyNorm[], t: number): number {
  if (keys.length === 0) return 0;
  const sorted = [...keys].sort((a, b) => a.t - b.t);
  const first = sorted[0]!;
  if (t <= first.t) return first.v;
  const last = sorted[sorted.length - 1]!;
  if (t >= last.t) return last.v;
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i]!;
    const b = sorted[i + 1]!;
    if (t >= a.t && t <= b.t) {
      const span = b.t - a.t;
      const p = span <= 0 ? 1 : (t - a.t) / span;
      const eased = getEasing(a.easing)(clamp01(p));
      return a.v + (b.v - a.v) * eased;
    }
  }
  return last.v;
}

export function evalNumericTrack(kfs: Keyframe[] | undefined, t: number, fallback: number): number {
  if (!kfs || kfs.length === 0) return fallback;
  const first = kfs[0]!;
  if (t <= first.t) return first.v;
  const last = kfs[kfs.length - 1]!;
  if (t >= last.t) return last.v;
  for (let i = 0; i < kfs.length - 1; i++) {
    const a = kfs[i]!;
    const b = kfs[i + 1]!;
    if (t >= a.t && t <= b.t) {
      const span = b.t - a.t;
      const p = span <= 0 ? 1 : (t - a.t) / span;
      const eased = getEasing(a.easing)(clamp01(p));
      return a.v + (b.v - a.v) * eased;
    }
  }
  return last.v;
}
