import { clamp01, getEasing } from "@vedit/engine";

/**
 * Per-unit text motion — the freecut text-motion model ported to vedit:
 * three slots (in / loop / out), character- or word-granularity, each unit
 * getting eased progress that feeds a channel function producing
 * { alpha, dx, dy, scale, rotation, soften }.
 *
 * Durations/staggers are seconds (freecut uses frames). Travel distances are
 * fontSize-relative so presets read the same at any text size. Pure functions
 * only — the text renderer owns layout and painting.
 *
 * Progress conventions:
 * - in:  p = 0 → hidden start state, p = 1 → settled (identity)
 * - out: p = 0 → settled (identity),  p = 1 → fully exited
 * - loop: p is the cycle phase in [0, 1)
 */

export type TextAnimSlot = "in" | "loop" | "out";
export type TextAnimUnit = "character" | "word";
export type TextAnimOrder = "forward" | "backward" | "random";

export interface TextAnimEffect {
  preset: string;
  /** Per-unit animation length in seconds. */
  duration: number;
  /** Seconds between unit starts. */
  stagger: number;
  /** Effect magnitude, 0–2. */
  intensity: number;
  order: TextAnimOrder;
  easing: string;
  /** Deterministic randomness seed (random order, shimmer phase). */
  seed: number;
}

export type TextAnimProps = {
  textAnimIn?: TextAnimEffect;
  textAnimLoop?: TextAnimEffect;
  textAnimOut?: TextAnimEffect;
};

export interface GlyphMotion {
  alpha: number;
  dx: number;
  dy: number;
  scale: number;
  /** Radians. */
  rotation: number;
  /** Blur radius in px. */
  soften: number;
}

export interface MotionUnitContext {
  unitIndex: number;
  unitCount: number;
  fontSize: number;
  boxWidth: number;
  intensity: number;
  seed: number;
}

interface PresetDef {
  id: string;
  slot: TextAnimSlot;
  label: string;
  unit: TextAnimUnit;
  defaults: Omit<TextAnimEffect, "preset" | "seed">;
  channels(p: number, ctx: MotionUnitContext): Partial<GlyphMotion>;
}

const TWO_PI = Math.PI * 2;

/** Seed → [0,1) hash, wrapped small so big seeds don't collapse sin(). */
function hash01(seed: number): number {
  const wrapped = ((seed % 4096) + 4096) % 4096;
  const x = Math.sin(wrapped * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

const BASE: Omit<TextAnimEffect, "preset" | "seed"> = {
  duration: 0.4,
  stagger: 0.08,
  intensity: 1,
  order: "forward",
  easing: "easeOut",
};

function definePreset(
  input: Pick<PresetDef, "id" | "slot" | "label" | "unit" | "channels"> & {
    defaults?: Partial<Omit<TextAnimEffect, "preset" | "seed">>;
  }
): PresetDef {
  return {
    ...input,
    defaults: { ...BASE, ...input.defaults },
  };
}

export const TEXT_ANIM_PRESETS: PresetDef[] = [
  // ── In ────────────────────────────────────────────────────────────────
  definePreset({
    id: "typewriter",
    slot: "in",
    label: "Typewriter",
    unit: "character",
    // Step/hold reveal lives in the channel (alpha 0 until p ≥ 1).
    defaults: { duration: 0.01, stagger: 0.07, easing: "linear" },
    channels: (p) => ({ alpha: p >= 1 ? 1 : 0 }),
  }),
  definePreset({
    id: "fade-up",
    slot: "in",
    label: "Fade Up",
    unit: "word",
    channels: (p, ctx) => ({
      alpha: p,
      dy: (1 - p) * 0.25 * ctx.fontSize * ctx.intensity,
    }),
  }),
  definePreset({
    id: "rise",
    slot: "in",
    label: "Rise",
    unit: "word",
    defaults: { duration: 0.47, stagger: 0.13 },
    channels: (p, ctx) => ({
      alpha: clamp01(p * 1.5),
      dy: (1 - p) * 0.6 * ctx.fontSize * ctx.intensity,
    }),
  }),
  definePreset({
    id: "cascade",
    slot: "in",
    label: "Cascade",
    unit: "character",
    defaults: { duration: 0.33, stagger: 0.03 },
    channels: (p, ctx) => ({
      alpha: p,
      dy: -(1 - p) * 0.8 * ctx.fontSize * ctx.intensity,
    }),
  }),
  definePreset({
    id: "pop",
    slot: "in",
    label: "Pop",
    unit: "word",
    defaults: { duration: 0.33, stagger: 0.08, easing: "easeOutBack" },
    channels: (p, ctx) => ({
      alpha: clamp01(p * 2),
      // easeOutBack overshoots p past 1 → scale pops past 1 before settling.
      scale: Math.max(0, 1 + (p - 1) * ctx.intensity),
    }),
  }),
  definePreset({
    id: "wave-in",
    slot: "in",
    label: "Wave In",
    unit: "character",
    defaults: { duration: 0.33, stagger: 0.03 },
    channels: (p, ctx) => ({
      alpha: p,
      dy: (1 - p) * Math.sin(ctx.unitIndex * 0.9) * 0.5 * ctx.fontSize * ctx.intensity,
    }),
  }),
  definePreset({
    id: "blur-in",
    slot: "in",
    label: "Blur In",
    unit: "word",
    defaults: { duration: 0.47 },
    channels: (p, ctx) => ({
      alpha: p,
      soften: Math.max(0, (1 - p) * 0.4 * ctx.fontSize * ctx.intensity),
    }),
  }),
  definePreset({
    id: "slide-in",
    slot: "in",
    label: "Slide In",
    unit: "word",
    defaults: { duration: 0.4, stagger: 0.1 },
    channels: (p, ctx) => ({ dx: -(1 - p) * ctx.boxWidth * ctx.intensity }),
  }),

  // ── Out ───────────────────────────────────────────────────────────────
  definePreset({
    id: "fade-down",
    slot: "out",
    label: "Fade Down",
    unit: "word",
    defaults: { easing: "easeIn" },
    channels: (p, ctx) => ({
      alpha: 1 - p,
      dy: p * 0.25 * ctx.fontSize * ctx.intensity,
    }),
  }),
  definePreset({
    id: "sink",
    slot: "out",
    label: "Sink",
    unit: "word",
    defaults: { duration: 0.47, stagger: 0.13, easing: "easeIn" },
    channels: (p, ctx) => ({
      alpha: 1 - p,
      dy: p * 0.6 * ctx.fontSize * ctx.intensity,
    }),
  }),
  definePreset({
    id: "pop-out",
    slot: "out",
    label: "Pop Out",
    unit: "word",
    defaults: { duration: 0.33, easing: "easeIn" },
    channels: (p, ctx) => ({
      alpha: 1 - p,
      scale: Math.max(0, 1 - p * ctx.intensity),
    }),
  }),
  definePreset({
    id: "blur-out",
    slot: "out",
    label: "Blur Out",
    unit: "word",
    defaults: { duration: 0.47, easing: "easeIn" },
    channels: (p, ctx) => ({
      alpha: 1 - p,
      soften: Math.max(0, p * 0.4 * ctx.fontSize * ctx.intensity),
    }),
  }),
  definePreset({
    id: "erase",
    slot: "out",
    label: "Erase",
    unit: "character",
    // Reverse reveal: characters hold until their step completes; default
    // backward order erases from the end, like backspacing.
    defaults: { duration: 0.01, stagger: 0.07, easing: "linear", order: "backward" },
    channels: (p) => ({ alpha: p >= 1 ? 0 : 1 }),
  }),

  // ── Loop ──────────────────────────────────────────────────────────────
  definePreset({
    id: "pulse",
    slot: "loop",
    label: "Pulse",
    unit: "word",
    defaults: { duration: 1.2, stagger: 0, easing: "linear" },
    channels: (p, ctx) => ({ scale: 1 + 0.06 * ctx.intensity * Math.sin(TWO_PI * p) }),
  }),
  definePreset({
    id: "wave",
    slot: "loop",
    label: "Wave",
    unit: "character",
    defaults: { duration: 1.0, stagger: 0.1, easing: "linear" },
    channels: (p, ctx) => ({
      dy: 0.18 * ctx.fontSize * ctx.intensity * Math.sin(TWO_PI * p),
    }),
  }),
  definePreset({
    id: "shimmer",
    slot: "loop",
    label: "Shimmer",
    unit: "word",
    defaults: { duration: 0.8, stagger: 0, easing: "linear" },
    channels: (p, ctx) => ({
      alpha: clamp01(
        1 -
          0.35 *
            ctx.intensity *
            (0.5 + 0.5 * Math.sin(TWO_PI * (p + hash01(ctx.seed * 31 + ctx.unitIndex))))
      ),
    }),
  }),
  definePreset({
    id: "swing",
    slot: "loop",
    label: "Swing",
    unit: "character",
    defaults: { duration: 1.05, stagger: 0.06, easing: "linear" },
    channels: (p, ctx) => ({ rotation: 0.09 * ctx.intensity * Math.sin(TWO_PI * p) }),
  }),
];

const BY_ID = new Map(TEXT_ANIM_PRESETS.map((p) => [p.id, p]));

export function getTextAnimPreset(id: string): PresetDef | undefined {
  return BY_ID.get(id);
}

export function listTextAnimPresets(slot: TextAnimSlot): PresetDef[] {
  return TEXT_ANIM_PRESETS.filter((p) => p.slot === slot);
}

/**
 * rank[i] = sequence position of unit i. forward = left→right, backward =
 * right→left, random = deterministic seeded shuffle.
 */
export function rankMap(count: number, order: TextAnimOrder, seed: number): number[] {
  const ranks = Array.from({ length: count }, (_, i) => i);
  if (order === "backward") {
    for (let i = 0; i < count; i++) ranks[i] = count - 1 - i;
  } else if (order === "random") {
    const order6 = Array.from({ length: count }, (_, i) => ({
      i,
      k: hash01(seed * 31 + i),
    })).sort((a, b) => a.k - b.k);
    order6.forEach((entry, rank) => {
      ranks[entry.i] = rank;
    });
  }
  return ranks;
}

const IDENTITY: GlyphMotion = { alpha: 1, dx: 0, dy: 0, scale: 1, rotation: 0, soften: 0 };

/**
 * Motion for one unit under one slot effect. In/out progress is staggered by
 * the unit's rank; loop progress is a wrapped phase offset per rank.
 */
export function evaluateUnitMotion(
  effect: TextAnimEffect | undefined,
  slot: TextAnimSlot,
  localTime: number,
  clipDuration: number,
  unitCount: number,
  unitIndex: number,
  box: { fontSize: number; boxWidth: number }
): GlyphMotion {
  if (!effect || unitCount <= 0) return IDENTITY;
  const preset = getTextAnimPreset(effect.preset);
  if (!preset || preset.slot !== slot) return IDENTITY;
  const ranks = rankMap(unitCount, effect.order, effect.seed);
  const rank = ranks[unitIndex] ?? unitIndex;
  const duration = Math.max(0.001, effect.duration);
  const stagger = Math.max(0, effect.stagger);

  let p: number;
  if (slot === "loop") {
    const phase = (localTime - rank * stagger) / duration;
    p = phase - Math.floor(phase);
  } else if (slot === "in") {
    const start = rank * stagger;
    p = clamp01((localTime - start) / duration);
  } else {
    const total = duration + stagger * Math.max(0, unitCount - 1);
    const outStart = clipDuration - total;
    p = clamp01((localTime - outStart - rank * stagger) / duration);
  }

  const eased = slot === "loop" ? p : getEasing(effect.easing)(p);
  const partial = preset.channels(eased, {
    unitIndex,
    unitCount,
    fontSize: box.fontSize,
    boxWidth: box.boxWidth,
    intensity: Math.max(0, Math.min(2, effect.intensity)),
    seed: effect.seed,
  });
  return {
    alpha: partial.alpha ?? 1,
    dx: partial.dx ?? 0,
    dy: partial.dy ?? 0,
    scale: partial.scale ?? 1,
    rotation: partial.rotation ?? 0,
    soften: partial.soften ?? 0,
  };
}

/** Compose slot motions: alphas/scales multiply, offsets add. */
export function combineMotions(...motions: GlyphMotion[]): GlyphMotion {
  let m = IDENTITY;
  for (const next of motions) {
    m = {
      alpha: m.alpha * next.alpha,
      dx: m.dx + next.dx,
      dy: m.dy + next.dy,
      scale: m.scale * next.scale,
      rotation: m.rotation + next.rotation,
      soften: m.soften + next.soften,
    };
  }
  return m;
}

export function hasTextAnim(props: TextAnimProps): boolean {
  return !!(props.textAnimIn || props.textAnimLoop || props.textAnimOut);
}
