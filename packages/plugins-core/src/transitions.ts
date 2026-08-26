import type { TransitionContext, TransitionPlugin } from "@vedit/engine";

/**
 * Transition catalog — a Canvas2D port of FreeCut's built-in presentation
 * registry (ids, categories, directions, frame durations and params match
 * where the port allows). Each renderer receives full-frame outgoing
 * (left) and incoming (right) scene canvases and paints the composite.
 *
 * Determinism: progress is derived from clip-local time only, so paused/
 * scrubbed/exported frames replay exactly.
 */

const ALL_DIRECTIONS = ["from-left", "from-right", "from-top", "from-bottom"];

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function hash2(x: number, y: number): number {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

// ── Scratch pool ───────────────────────────────────────────────────────────

const pool = new Map<string, HTMLCanvasElement>();

function scratchCtx(key: string, w: number, h: number): CanvasRenderingContext2D {
  // Namespace by size: panel previews and the main renderer share keys but
  // never sizes — without this they would resize-thrash the pooled canvas.
  const pooledKey = `${key}@${w}x${h}`;
  let cv = pool.get(pooledKey);
  if (!cv) {
    cv = document.createElement("canvas");
    pool.set(pooledKey, cv);
  }
  // SIZE BEFORE getContext: resizing after context acquisition leaves some
  // canvas implementations with a stale/zero backing store (observed as
  // completely blank fire/pixelate output).
  if ((cv as { width: number }).width !== w || (cv as { height: number }).height !== h) {
    (cv as { width: number }).width = w;
    (cv as { height: number }).height = h;
  }
  // Burn/pixelate passes read pixels back every frame — this MUST be a
  // getContext option (a canvas property is ignored by Chrome).
  const ctx = cv.getContext("2d", { willReadFrequently: true })!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.filter = "none";
  ctx.clearRect(0, 0, w, h);
  return ctx;
}

function scratchEl(key: string, w: number, h: number): HTMLCanvasElement {
  // Fetch ONLY — re-acquiring the context via scratchCtx would run its
  // clear/reset and wipe the content that was just drawn into the scratch
  // (this exact bug made fire/pixelate render empty frames).
  const pooledKey = `${key}@${w}x${h}`;
  let cv = pool.get(pooledKey);
  if (!cv) {
    scratchCtx(key, w, h);
    cv = pool.get(pooledKey)!;
  }
  return cv;
}

type ApplyArgs = Parameters<TransitionPlugin["apply"]>[0];

// ── Debug ──────────────────────────────────────────────────────────────────
// Temporary diagnostics for hard-to-see transitions: logs the first few
// applies per id. Remove once stable.

const dbgCounts: Record<string, number> = {};

function dbg(id: string, data: Record<string, unknown>): void {
  const n = (dbgCounts[id] = (dbgCounts[id] ?? 0) + 1);
  if (n <= 4) console.info(`[vedit/tr] ${id} #${n}`, data);
}

/**
 * Pixel readback that reports instead of poisoning the whole effect: some
 * environments throw on getImageData (tainted canvas), which used to kill
 * the entire transition silently.
 */
function safeRead(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  tag: string
): ImageData | null {
  try {
    return ctx.getImageData(0, 0, w, h);
  } catch (e) {
    dbg(tag, { readbackFailed: true, name: e instanceof Error ? e.name : String(e) });
    return null;
  }
}

// ── Basic ──────────────────────────────────────────────────────────────────

/** cos²/sin² equal-power weights — always sum to 1 (freecut fade). */
function fadeWeight(progress: number, isOutgoing: boolean): number {
  const c = Math.cos((progress * Math.PI) / 2);
  return isOutgoing ? c * c : 1 - c * c;
}

function fadeScale(progress: number, isOutgoing: boolean): number {
  return isOutgoing ? 1 - 0.04 * progress : 1.04 - 0.04 * progress;
}

export const fadeTransition: TransitionPlugin = {
  id: "fade",
  label: "Fade",
  description: "Equal-power crossfade between clips",
  category: "basic",
  defaultDurationFrames: 30,
  minDurationFrames: 5,
  maxDurationFrames: 90,
  defaults: {},
  apply({ ctx, left, right, width: w, height: h, progress }: ApplyArgs) {
    const p = clamp01(progress);
    const draw = (src: HTMLCanvasElement, scale: number, alpha: number): void => {
      ctx.save();
      ctx.globalAlpha = alpha;
      if (scale !== 1) {
        ctx.translate(w / 2, h / 2);
        ctx.scale(scale, scale);
        ctx.translate(-w / 2, -h / 2);
      }
      ctx.drawImage(src, 0, 0, w, h);
      ctx.restore();
    };
    ctx.save();
    ctx.globalCompositeOperation = "copy";
    draw(right, fadeScale(p, false), fadeWeight(p, false));
    ctx.globalCompositeOperation = "lighter";
    draw(left, fadeScale(p, true), fadeWeight(p, true));
    ctx.restore();
  },
};

// ── Dissolves ──────────────────────────────────────────────────────────────

function crossDissolve(
  ctx: CanvasRenderingContext2D,
  left: HTMLCanvasElement,
  right: HTMLCanvasElement,
  w: number,
  h: number,
  p: number,
): void {
  ctx.save();
  ctx.globalCompositeOperation = "copy";
  ctx.globalAlpha = 1 - p;
  ctx.drawImage(left, 0, 0, w, h);
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = p;
  ctx.drawImage(right, 0, 0, w, h);
  ctx.restore();
}

/** Seeded low-res noise tile driving the pixel dissolve (deterministic). */
let noiseTile: HTMLCanvasElement | null = null;

function getNoiseTile(): HTMLCanvasElement {
  if (noiseTile) return noiseTile;
  const size = 96;
  const cv = document.createElement("canvas");
  cv.width = size;
  cv.height = size;
  const cctx = cv.getContext("2d")!;
  const img = cctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const v = hash2(i % size, Math.floor(i / size));
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = 255;
    img.data[i * 4 + 3] = Math.round(v * 255);
  }
  cctx.putImageData(img, 0, 0);
  noiseTile = cv;
  return cv;
}

/** Pixel dissolve — right revealed through a deterministic noise mask. */
function dissolveApply(tctx: TransitionContext): void {
  const { ctx, left, right, width: w, height: h, progress } = tctx;
  const p = clamp01(progress);
  crossDissolve(ctx, left, right, w, h, p);
  const tile = getNoiseTile();
  // Masked copy of the outgoing frame: alpha = per-pixel noise, so pixels
  // whose noise sits above the progress line still show the old scene.
  const mctx = scratchCtx("tr-dissolve", w, h);
  mctx.drawImage(left, 0, 0, w, h);
  mctx.globalCompositeOperation = "destination-in";
  mctx.imageSmoothingEnabled = false;
  mctx.drawImage(tile, 0, 0, w, h);
  mctx.globalCompositeOperation = "source-over";
  ctx.drawImage(scratchEl("tr-dissolve", w, h), 0, 0);
}

export const dissolveTransition: TransitionPlugin = {
  id: "dissolve",
  label: "Cross Dissolve",
  description: "Pixel-noise dissolve between clips",
  category: "dissolve",
  defaultDurationFrames: 30,
  minDurationFrames: 10,
  maxDurationFrames: 90,
  defaults: {},
  apply: dissolveApply,
};

export const nonAdditiveDissolveTransition: TransitionPlugin = {
  id: "nonAdditiveDissolve",
  label: "Non-Additive Dissolve",
  description: "Luminance-aware dissolve",
  category: "dissolve",
  defaultDurationFrames: 30,
  minDurationFrames: 10,
  maxDurationFrames: 90,
  defaults: {},
  apply: dissolveApply,
};

export const additiveDissolveTransition: TransitionPlugin = {
  id: "additiveDissolve",
  label: "Additive Dissolve",
  description: "Bright additive blend flashing through highlights",
  category: "dissolve",
  defaultDurationFrames: 30,
  minDurationFrames: 10,
  maxDurationFrames: 90,
  defaults: {},
  apply({ ctx, left, right, width: w, height: h, progress }: ApplyArgs) {
    const p = clamp01(progress);
    ctx.save();
    ctx.globalCompositeOperation = "copy";
    ctx.globalAlpha = 1 - p;
    ctx.drawImage(left, 0, 0, w, h);
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = p;
    ctx.drawImage(right, 0, 0, w, h);
    ctx.restore();
  },
};

interface BlurStrengthParams {
  strength: number;
}

export const blurDissolveTransition: TransitionPlugin<BlurStrengthParams> = {
  id: "blurDissolve",
  label: "Blur Dissolve",
  description: "Cross dissolve with a soft midpoint blur",
  category: "dissolve",
  defaultDurationFrames: 30,
  minDurationFrames: 10,
  maxDurationFrames: 90,
  defaults: { strength: 9 },
  fields: [{ key: "strength", label: "Blur", type: "number", min: 0, max: 24, step: 0.5 }],
  apply(tctx: TransitionContext, params: BlurStrengthParams) {
    const envelope = Math.sin(clamp01(tctx.progress) * Math.PI);
    tctx.ctx.save();
    tctx.ctx.filter = `blur(${(envelope * params.strength).toFixed(2)}px)`;
    crossDissolve(tctx.ctx, tctx.left, tctx.right, tctx.width, tctx.height, clamp01(tctx.progress));
    tctx.ctx.restore();
  },
};

interface DipColorParams {
  color: string;
}

export const dipToColorDissolveTransition: TransitionPlugin<DipColorParams> = {
  id: "dipToColorDissolve",
  label: "Dip To Color",
  description: "Dissolve through a solid color",
  category: "dissolve",
  defaultDurationFrames: 30,
  minDurationFrames: 10,
  maxDurationFrames: 90,
  defaults: { color: "#000000" },
  fields: [{ key: "color", label: "Color", type: "color" }],
  apply(tctx: TransitionContext, params: DipColorParams) {
    const { ctx, left, right, width: w, height: h, progress } = tctx;
    const p = clamp01(progress);
    ctx.save();
    ctx.fillStyle = params.color || "#000000";
    ctx.fillRect(0, 0, w, h);
    if (p < 0.5) {
      ctx.globalAlpha = 1 - p * 2;
      ctx.drawImage(left, 0, 0, w, h);
    } else {
      ctx.globalAlpha = (p - 0.5) * 2;
      ctx.drawImage(right, 0, 0, w, h);
    }
    ctx.restore();
  },
};

// ── Motion ─────────────────────────────────────────────────────────────────

function slideOffset(
  progress: number,
  direction: string,
  isOutgoing: boolean,
  w: number,
  h: number,
): { x: number; y: number } {
  // Incoming starts fully off-screen opposite the travel direction; both
  // frames move together (round to whole pixels to avoid shimmering).
  const p = isOutgoing ? progress : progress - 1;
  switch (direction) {
    case "from-right":
      return { x: Math.round(p * w), y: 0 };
    case "from-top":
      return { x: 0, y: Math.round(-p * h) };
    case "from-bottom":
      return { x: 0, y: Math.round(p * h) };
    case "from-left":
    default:
      return { x: Math.round(p * w), y: 0 };
  }
}

export const slideTransition: TransitionPlugin = {
  id: "slide",
  label: "Push",
  description: "Push between clips from a direction",
  category: "motion",
  hasDirection: true,
  directions: ALL_DIRECTIONS,
  defaultDurationFrames: 30,
  minDurationFrames: 5,
  maxDurationFrames: 90,
  defaults: {},
  apply(tctx: TransitionContext) {
    const ro = slideOffset(tctx.progress, tctx.direction || "from-left", false, tctx.width, tctx.height);
    tctx.ctx.drawImage(tctx.right, ro.x, ro.y);
    const lo = slideOffset(tctx.progress, tctx.direction || "from-left", true, tctx.width, tctx.height);
    tctx.ctx.drawImage(tctx.left, lo.x, lo.y);
  },
};

export const flipTransition: TransitionPlugin = {
  id: "flip",
  label: "Flip",
  description: "Flip transition around the midpoint",
  category: "motion",
  hasDirection: true,
  directions: ALL_DIRECTIONS,
  defaultDurationFrames: 30,
  minDurationFrames: 10,
  maxDurationFrames: 60,
  defaults: {},
  apply(tctx: TransitionContext) {
    const { ctx, left, right, width: w, height: h, progress, direction } = tctx;
    const p = clamp01(progress);
    const horizontal = direction !== "from-top" && direction !== "from-bottom";
    const drawScaled = (src: HTMLCanvasElement, scale: number): void => {
      ctx.save();
      ctx.translate(w / 2, h / 2);
      if (horizontal) ctx.scale(Math.max(0.001, scale), 1);
      else ctx.scale(1, Math.max(0.001, scale));
      ctx.translate(-w / 2, -h / 2);
      ctx.drawImage(src, 0, 0, w, h);
      ctx.restore();
    };
    const midpoint = 0.5;
    if (p < midpoint) drawScaled(left, Math.cos(((p / midpoint) * Math.PI) / 2));
    else drawScaled(right, Math.sin((((p - midpoint) / midpoint) * Math.PI) / 2));
  },
};

type MotionMask = "barnDoor" | "split";

function outgoingMaskPath(path: Path2D, kind: MotionMask, w: number, h: number, p: number): void {
  const cx = w / 2;
  const cy = h / 2;
  if (kind === "barnDoor") {
    const pw = Math.max(0, cx * (1 - p));
    path.rect(0, 0, pw, h);
    path.rect(w - pw, 0, pw, h);
    return;
  }
  const pw = Math.max(0, cx * (1 - p));
  const ph = Math.max(0, cy * (1 - p));
  path.rect(0, 0, pw, ph);
  path.rect(w - pw, 0, pw, ph);
  path.rect(0, h - ph, pw, ph);
  path.rect(w - pw, h - ph, pw, ph);
}

function motionMaskApply(kind: MotionMask) {
  return (tctx: TransitionContext): void => {
    const { ctx, left, right, width: w, height: h, progress } = tctx;
    const p = clamp01(progress);
    ctx.drawImage(right, 0, 0, w, h);
    ctx.save();
    const path = new Path2D();
    outgoingMaskPath(path, kind, w, h, p);
    ctx.clip(path);
    ctx.drawImage(left, 0, 0, w, h);
    ctx.restore();
  };
}

export const barnDoorTransition: TransitionPlugin = {
  id: "barnDoor",
  label: "Barn Door",
  description: "Center-opening two-panel reveal",
  category: "motion",
  defaultDurationFrames: 30,
  minDurationFrames: 5,
  maxDurationFrames: 90,
  defaults: {},
  apply: motionMaskApply("barnDoor"),
};

export const splitTransition: TransitionPlugin = {
  id: "split",
  label: "Split",
  description: "Four-panel split reveal",
  category: "motion",
  defaultDurationFrames: 30,
  minDurationFrames: 5,
  maxDurationFrames: 90,
  defaults: {},
  apply: motionMaskApply("split"),
};

// ── Wipes ──────────────────────────────────────────────────────────────────

/** Standard mask-wipe pattern: right beneath, left clipped to its remnant. */
function maskedLeftApply(
  buildPath: (path: Path2D, w: number, h: number, p: number, direction: string) => void,
  punch?: (ctx: CanvasRenderingContext2D, w: number, h: number, p: number) => void,
) {
  return (tctx: TransitionContext): void => {
    const { ctx, left, right, width: w, height: h, progress, direction } = tctx;
    const p = clamp01(progress);
    ctx.drawImage(right, 0, 0, w, h);
    // Punch cut-outs out of the incoming frame first (spiral / X strokes).
    if (punch && p > 0 && p < 1) {
      ctx.save();
      punch(ctx, w, h, p);
      ctx.restore();
    }
    ctx.save();
    const path = new Path2D();
    buildPath(path, w, h, p, direction || "from-left");
    ctx.clip(path);
    ctx.drawImage(left, 0, 0, w, h);
    ctx.restore();
  };
}

export const wipeTransition: TransitionPlugin = {
  id: "wipe",
  label: "Wipe",
  description: "Directional linear wipe",
  category: "wipe",
  hasDirection: true,
  directions: ALL_DIRECTIONS,
  defaultDurationFrames: 30,
  minDurationFrames: 5,
  maxDurationFrames: 90,
  defaults: {},
  apply: maskedLeftApply((path, w, h, p, direction) => {
    switch (direction) {
      case "from-right":
        path.rect(0, 0, w * (1 - p), h);
        break;
      case "from-top":
        path.rect(0, h * p, w, h * (1 - p));
        break;
      case "from-bottom":
        path.rect(0, 0, w, h * (1 - p));
        break;
      case "from-left":
      default:
        path.rect(w * p, 0, w * (1 - p), h);
        break;
    }
  }),
};

export const centerWipeTransition: TransitionPlugin = {
  id: "centerWipe",
  label: "Center Wipe",
  description: "Opens from both sides toward the middle",
  category: "wipe",
  defaultDurationFrames: 30,
  minDurationFrames: 5,
  maxDurationFrames: 90,
  defaults: {},
  apply: maskedLeftApply((path, w, h, p) => {
    const side = (w / 2) * (1 - p);
    path.rect(0, 0, side, h);
    path.rect(w - side, 0, side, h);
  }),
};

export const bandWipeTransition: TransitionPlugin = {
  id: "bandWipe",
  label: "Band Wipe",
  description: "Staggered alternating stripes",
  category: "wipe",
  defaultDurationFrames: 30,
  minDurationFrames: 5,
  maxDurationFrames: 90,
  defaults: {},
  apply: maskedLeftApply((path, w, h, p) => {
    const count = 10;
    const stripeH = h / count;
    for (let i = 0; i < count; i++) {
      const stagger = (i % 2) * 0.18;
      const local = clamp01((p - stagger) / Math.max(0.2, 1 - stagger));
      const revealW = w * local;
      if (i % 2 === 0) path.rect(revealW, i * stripeH, w - revealW, stripeH);
      else path.rect(0, i * stripeH, w - revealW, stripeH);
    }
  }),
};

export const venetianBlindWipeTransition: TransitionPlugin = {
  id: "venetianBlindWipe",
  label: "Venetian Blinds",
  description: "Horizontal slats collapse upward",
  category: "wipe",
  defaultDurationFrames: 30,
  minDurationFrames: 5,
  maxDurationFrames: 90,
  defaults: {},
  apply: maskedLeftApply((path, w, h, p) => {
    const count = 10;
    const stripeH = h / count;
    for (let i = 0; i < count; i++) {
      path.rect(0, i * stripeH, w, stripeH * (1 - p));
    }
  }),
};

function radialFanPath(path: Path2D, w: number, h: number, p: number): void {
  if (p <= 0) {
    path.rect(0, 0, w, h);
    return;
  }
  if (p >= 1) return;
  const cx = w / 2;
  const cy = h / 2;
  const radius = Math.sqrt(w * w + h * h);
  const segments = 4;
  const segmentAngle = (Math.PI * 2) / segments;
  for (let i = 0; i < segments; i++) {
    const start = -Math.PI / 2 + i * segmentAngle + p * segmentAngle;
    const end = -Math.PI / 2 + (i + 1) * segmentAngle;
    path.moveTo(cx, cy);
    path.lineTo(cx + Math.cos(start) * radius, cy + Math.sin(start) * radius);
    path.arc(cx, cy, radius, start, end);
    path.closePath();
  }
}

export const radialWipeTransition: TransitionPlugin = {
  id: "radialWipe",
  label: "Radial Wipe",
  description: "Four-blade fan sweep around the center",
  category: "wipe",
  defaultDurationFrames: 30,
  minDurationFrames: 5,
  maxDurationFrames: 90,
  defaults: {},
  apply: maskedLeftApply(radialFanPath),
};

export const clockWipeTransition: TransitionPlugin = {
  id: "clockWipe",
  label: "Clock Wipe",
  description: "Circular sweep like a clock hand",
  category: "wipe",
  defaultDurationFrames: 30,
  minDurationFrames: 10,
  maxDurationFrames: 90,
  defaults: {},
  apply(tctx: TransitionContext) {
    const { ctx, left, right, width: w, height: h, progress } = tctx;
    const p = clamp01(progress);
    ctx.save();
    ctx.globalAlpha = 0.85 + 0.15 * p;
    ctx.drawImage(right, 0, 0, w, h);
    ctx.restore();
    ctx.save();
    const cx = w / 2;
    const cy = h / 2;
    const radius = Math.sqrt(w * w + h * h);
    const startAngle = -Math.PI / 2;
    const currentAngle = startAngle + p * Math.PI * 2;
    const path = new Path2D();
    path.moveTo(cx, cy);
    path.arc(cx, cy, radius, currentAngle, startAngle + Math.PI * 2, false);
    path.closePath();
    ctx.clip(path);
    ctx.globalAlpha = 1 - 0.1 * p;
    ctx.drawImage(left, 0, 0, w, h);
    ctx.restore();
  },
};

export const spiralWipeTransition: TransitionPlugin = {
  id: "spiralWipe",
  label: "Spiral Wipe",
  description: "Archimedean spiral carves through the frame",
  category: "wipe",
  defaultDurationFrames: 30,
  minDurationFrames: 10,
  maxDurationFrames: 90,
  defaults: {},
  apply(tctx: TransitionContext) {
    const { ctx, left, right, width: w, height: h, progress } = tctx;
    const p = clamp01(progress);
    ctx.drawImage(right, 0, 0, w, h);
    if (p <= 0 || p >= 1) {
      if (p >= 1) return;
      ctx.drawImage(left, 0, 0, w, h);
      return;
    }
    // Spiral stroke punched out of the outgoing frame (freecut geometry).
    const sctx = scratchCtx("tr-spiral", w, h);
    sctx.drawImage(left, 0, 0, w, h);
    const maxRadius = Math.sqrt(w * w + h * h) * 0.58;
    const spacing = (maxRadius / 0.58) * 0.58 / 3.8;
    sctx.globalCompositeOperation = "destination-out";
    sctx.lineCap = "round";
    sctx.lineJoin = "round";
    sctx.lineWidth = Math.max(0, spacing * (0.04 + p * 1.25));
    sctx.beginPath();
    const turns = 3.8;
    const steps = 220;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const angle = t * Math.PI * 2 * turns;
      const radius = maxRadius * t;
      const x = w / 2 + Math.cos(angle) * radius;
      const y = h / 2 + Math.sin(angle) * radius;
      if (i === 0) sctx.moveTo(x, y);
      else sctx.lineTo(x, y);
    }
    sctx.stroke();
    sctx.globalCompositeOperation = "source-over";
    ctx.drawImage(scratchEl("tr-spiral", w, h), 0, 0);
  },
};

export const xWipeTransition: TransitionPlugin = {
  id: "xWipe",
  label: "X Wipe",
  description: "Corners shrink as an X cuts through",
  category: "wipe",
  defaultDurationFrames: 30,
  minDurationFrames: 5,
  maxDurationFrames: 90,
  defaults: {},
  apply(tctx: TransitionContext) {
    const { ctx, left, right, width: w, height: h, progress } = tctx;
    const p = clamp01(progress);
    ctx.drawImage(right, 0, 0, w, h);
    // X stroke punched out of the incoming frame.
    ctx.save();
    ctx.globalCompositeOperation = "destination-out";
    ctx.lineCap = "butt";
    ctx.lineWidth = Math.sqrt(w * w + h * h) * p * 0.36;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w, h);
    ctx.moveTo(w, 0);
    ctx.lineTo(0, h);
    ctx.stroke();
    ctx.restore();
    // Corner triangles of the outgoing frame remain.
    ctx.save();
    const insetX = (w / 2) * p;
    const insetY = (h / 2) * p;
    const path = new Path2D();
    path.moveTo(0, 0);
    path.lineTo(insetX, 0);
    path.lineTo(0, insetY);
    path.closePath();
    path.moveTo(w, 0);
    path.lineTo(w - insetX, 0);
    path.lineTo(w, insetY);
    path.closePath();
    path.moveTo(0, h);
    path.lineTo(insetX, h);
    path.lineTo(0, h - insetY);
    path.closePath();
    path.moveTo(w, h);
    path.lineTo(w - insetX, h);
    path.lineTo(w, h - insetY);
    path.closePath();
    ctx.clip(path);
    ctx.drawImage(left, 0, 0, w, h);
    ctx.restore();
  },
};

// ── Iris / shape reveals ───────────────────────────────────────────────────

type IrisShape =
  | "circle"
  | "oval"
  | "square"
  | "diamond"
  | "triangle"
  | "pentagon"
  | "hexagon"
  | "star"
  | "heart"
  | "cross";

function polygonPoints(sides: number, rotation = -Math.PI / 2): [number, number][] {
  return Array.from({ length: sides }, (_, i) => {
    const angle = rotation + (i / sides) * Math.PI * 2;
    return [Math.cos(angle), Math.sin(angle)] as [number, number];
  });
}

function starPoints(points = 5, inner = 0.45): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? 1 : inner;
    const angle = -Math.PI / 2 + (i / (points * 2)) * Math.PI * 2;
    out.push([Math.cos(angle) * r, Math.sin(angle) * r]);
  }
  return out;
}

function heartPoints(steps = 40): [number, number][] {
  // Classic parametric heart, normalized to roughly [-1, 1].
  const pts: [number, number][] = [];
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const x = 16 * Math.pow(Math.sin(t), 3);
    const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
    pts.push([x / 17, y / 17]);
  }
  return pts;
}

const CROSS_POINTS: [number, number][] = [
  [-0.28, -1], [0.28, -1], [0.28, -0.28], [1, -0.28], [1, 0.28],
  [0.28, 0.28], [0.28, 1], [-0.28, 1], [-0.28, 0.28], [-1, 0.28],
  [-1, -0.28], [-0.28, -0.28],
];

const IRIS_POINTS: Record<IrisShape, [number, number][] | null> = {
  circle: null,
  oval: null,
  square: [[-1, -1], [1, -1], [1, 1], [-1, 1]],
  diamond: polygonPoints(4),
  triangle: polygonPoints(3),
  pentagon: polygonPoints(5),
  hexagon: polygonPoints(6, 0),
  star: starPoints(),
  heart: heartPoints(),
  cross: CROSS_POINTS,
};

/** Iris pattern — the aperture grows over the incoming frame (freecut scale). */
function irisApply(shape: IrisShape) {
  return (tctx: TransitionContext): void => {
    const { ctx, left, right, width: w, height: h, progress } = tctx;
    const p = clamp01(progress);
    ctx.drawImage(right, 0, 0, w, h);
    if (p >= 1) return;
    const cx = w / 2;
    const cy = h / 2;
    const s = p * Math.max(w, h) * 1.45;
    ctx.save();
    const path = new Path2D();
    path.rect(0, 0, w, h); // keep everything OUTSIDE the aperture on `left`
    if (shape === "circle") {
      path.arc(cx, cy, p * Math.hypot(w / 2, h / 2) * 1.2, 0, Math.PI * 2);
      ctx.clip(path, "evenodd");
    } else if (shape === "oval") {
      const aspect = w >= h ? 1.15 : 0.85;
      path.ellipse(cx, cy, s * aspect, s / aspect, 0, 0, Math.PI * 2);
      ctx.clip(path, "evenodd");
    } else {
      const pts = IRIS_POINTS[shape]!;
      pts.forEach(([ux, uy], i) => {
        const x = cx + ux * s;
        const y = cy + uy * s;
        if (i === 0) path.moveTo(x, y);
        else path.lineTo(x, y);
      });
      path.closePath();
      ctx.clip(path, "evenodd");
    }
    ctx.drawImage(left, 0, 0, w, h);
    ctx.restore();
  };
}

function irisDef(id: string, label: string, shape: IrisShape): TransitionPlugin {
  return {
    id,
    label,
    description: `${label} aperture reveal`,
    category: id === "iris" ? "basic" : "shape",
    defaultDurationFrames: 30,
    minDurationFrames: 10,
    maxDurationFrames: 90,
    defaults: {},
    apply: irisApply(shape),
  };
}

export const irisTransition = irisDef("iris", "Iris", "circle");
export const ovalIrisTransition = irisDef("ovalIris", "Oval Iris", "oval");
export const squareIrisTransition = irisDef("squareIris", "Square Iris", "square");
export const diamondIrisTransition = irisDef("diamondIris", "Diamond Iris", "diamond");
export const triangleIrisTransition = irisDef("triangleIris", "Triangle Iris", "triangle");
export const pentagonIrisTransition = irisDef("pentagonIris", "Pentagon Iris", "pentagon");
export const hexagonIrisTransition = irisDef("hexagonIris", "Hexagon Iris", "hexagon");
export const starShapeTransition = irisDef("starShape", "Star", "star");
export const heartShapeTransition = irisDef("heartShape", "Heart", "heart");
export const crossIrisTransition = irisDef("crossIris", "Cross Iris", "cross");

// ── Custom ─────────────────────────────────────────────────────────────────

interface GlitchParams {
  intensity: number;
  blocks: number;
  rgbSplit: number;
}

export const glitchTransition: TransitionPlugin<GlitchParams> = {
  id: "glitch",
  label: "Glitch",
  description: "Digital block scramble with channel fringing",
  category: "custom",
  defaultDurationFrames: 20,
  minDurationFrames: 5,
  maxDurationFrames: 60,
  defaults: { intensity: 0.5, blocks: 12, rgbSplit: 0.4 },
  fields: [
    { key: "intensity", label: "Intensity", type: "number", min: 0, max: 1, step: 0.05 },
    { key: "blocks", label: "Blocks", type: "number", min: 2, max: 30, step: 1 },
    { key: "rgbSplit", label: "RGB Split", type: "number", min: 0, max: 1, step: 0.05 },
  ],
  apply(tctx: TransitionContext, params: GlitchParams) {
    const { ctx, left, right, width: w, height: h, progress } = tctx;
    const p = clamp01(progress);
    // Discrete steps give the stuttering cadence; deterministic in progress.
    const step = Math.floor(p * 12);
    const rows = Math.max(2, Math.round(params.blocks));
    const rowH = Math.ceil(h / rows);
    for (let row = 0; row < rows; row++) {
      const y = row * rowH;
      const pick = hash2(row + 1, step + 3);
      const src = pick < p ? right : left;
      const shift = (hash2(row * 7 + step, 11) - 0.5) * params.intensity * w * 0.25;
      ctx.drawImage(src, 0, y, w, rowH, shift, y, w, rowH);
      if (params.rgbSplit > 0 && pick > 0.75) {
        const off = (0.004 + 0.02 * params.intensity) * w;
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = 0.35;
        ctx.drawImage(src, 0, y, w, rowH, shift + off, y, w, rowH);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
      }
    }
  },
};

interface PixelateParams {
  blockSize: number;
}

export const pixelateTransition: TransitionPlugin<PixelateParams> = {
  id: "pixelate",
  label: "Pixelate",
  description: "Crossfade through chunky pixels",
  category: "custom",
  defaultDurationFrames: 24,
  minDurationFrames: 5,
  maxDurationFrames: 60,
  defaults: { blockSize: 24 },
  fields: [{ key: "blockSize", label: "Block Size", type: "number", min: 4, max: 120, step: 2 }],
  apply(tctx: TransitionContext, params: PixelateParams) {
    const { ctx, left, right, width: w, height: h, progress } = tctx;
    const p = clamp01(progress);
    // Crossfade at low res, upscale nearest — pixel size peaks mid-transition.
    const envelope = Math.sin(p * Math.PI);
    // Floor the cell size so the pixelation stays obvious even at the
    // cycle's edges (tiny cells on smooth gradients read as "no effect").
    const cell = Math.max(8, params.blockSize * (0.25 + envelope));
    const sw = Math.max(2, Math.ceil(w / cell));
    const sh = Math.max(2, Math.ceil(h / cell));
    dbg("pixelate", { cell: +cell.toFixed(1), sw, sh, p: +p.toFixed(2) });
    const dctx = scratchCtx("tr-px", sw, sh);
    dctx.imageSmoothingEnabled = true;
    dctx.globalAlpha = 1;
    dctx.drawImage(left, 0, 0, sw, sh);
    dctx.globalAlpha = p;
    dctx.drawImage(right, 0, 0, sw, sh);
    dctx.globalAlpha = 1;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(scratchEl("tr-px", sw, sh), 0, 0, w, h);
    ctx.restore();
  },
};

interface ChromaticParams {
  amount: number;
}

export const chromaticTransition: TransitionPlugin<ChromaticParams> = {
  id: "chromatic",
  label: "Chromatic",
  description: "Channel-separated slide-in with color fringing",
  category: "custom",
  defaultDurationFrames: 24,
  minDurationFrames: 5,
  maxDurationFrames: 60,
  defaults: { amount: 0.6 },
  fields: [{ key: "amount", label: "Amount", type: "number", min: 0, max: 1.5, step: 0.05 }],
  apply(tctx: TransitionContext, params: ChromaticParams) {
    const { ctx, left, right, width: w, height: h, progress } = tctx;
    const p = clamp01(progress);
    const env = Math.sin(p * Math.PI);
    const off = params.amount * env * w * 0.03;
    const slideX = Math.round((1 - p) * w);
    ctx.drawImage(left, 0, 0);
    // Incoming slides in as separated R/G/B copies.
    const channels: [string, number][] = [
      ["#ff0000", off],
      ["#00ff00", 0],
      ["#0000ff", -off],
    ];
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const [color, dx] of channels) {
      const tinted = scratchCtx(`tr-chroma-${color}`, w, h);
      tinted.drawImage(right, slideX + dx, 0);
      tinted.globalCompositeOperation = "multiply";
      tinted.fillStyle = color;
      tinted.fillRect(0, 0, w, h);
      tinted.globalCompositeOperation = "destination-in";
      tinted.drawImage(right, slideX + dx, 0);
      tinted.globalCompositeOperation = "source-over";
      ctx.drawImage(scratchEl(`tr-chroma-${color}`, w, h), 0, 0);
    }
    ctx.restore();
  },
};

// ── Cinematic ──────────────────────────────────────────────────────────────

/** Static seeded noise tile shared by the burn family (deterministic). */
let burnNoise: ImageData | null = null;

function getBurnNoise(size: number): ImageData {
  if (!burnNoise || burnNoise.width !== size) {
    const cv = document.createElement("canvas");
    cv.width = size;
    cv.height = size;
    const cctx = cv.getContext("2d")!;
    const img = cctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        // Two octaves of value noise, contrast-stretched toward the extremes
        // so the burn frontier sweeps crisply instead of lingering as a
        // half-mixed haze (that read as "no animation" in small previews).
        const base = hash2(x * 0.71, y * 0.73);
        const fine = hash2(x * 2.3 + 91, y * 2.1 + 17);
        let v = base * 0.65 + fine * 0.35;
        v = Math.min(1, Math.max(0, (v - 0.5) * 1.9 + 0.5));
        img.data[(y * size + x) * 4] = Math.round(v * 255);
        img.data[(y * size + x) * 4 + 3] = 255;
      }
    }
    burnNoise = img;
  }
  return burnNoise;
}

interface BurnParams {
  /** Flame length multiplier (fraction of frame height added). */
  edge: number;
  /** Ember glow strength 0–1.5. */
  heat: number;
  /** How much the un-burnt frame dims as the fire advances. */
  scorch: number;
}

/** Fire color ramp: transparent smoke → deep red → orange → yellow → white core. */
function fireRamp(h: number): [number, number, number, number] {
  const stops: [number, number, number, number, number][] = [
    [0.0, 30, 6, 4, 0],
    [0.18, 120, 26, 8, 0.45],
    [0.42, 228, 88, 14, 0.85],
    [0.68, 255, 158, 28, 0.95],
    [0.88, 255, 226, 118, 1],
    [1.0, 255, 255, 226, 1],
  ];
  const k = Math.min(1, Math.max(0, h));
  for (let i = 1; i < stops.length; i++) {
    if (k <= stops[i]![0]) {
      const [t0, r0, g0, b0, a0] = stops[i - 1]!;
      const [t1, r1, g1, b1, a1] = stops[i]!;
      const f = (k - t0) / (t1 - t0);
      return [r0 + (r1 - r0) * f, g0 + (g1 - g0) * f, b0 + (b1 - b0) * f, a0 + (a1 - a0) * f];
    }
  }
  return [255, 255, 226, 1];
}

/**
 * Rising-fire transition: a flame front sweeps from the bottom up, with
 * per-column flame licks shaped by scrolling turbulence. Below the front the
 * incoming clip is revealed; the outgoing clip burns inside the flames with
 * a white-hot → yellow → orange → red ramp (deterministic in progress).
 */
function burnApply(tctx: TransitionContext, params: BurnParams): void {
  const { ctx, left, right, width: w, height: h, progress } = tctx;
  const p = clamp01(progress);
  const SCALE = 4;
  const sw = Math.max(8, Math.ceil(w / SCALE));
  const sh = Math.max(6, Math.ceil(h / SCALE));
  dbg("burn", { w, h, sw, sh, p: +p.toFixed(2), edge: params.edge });
  const lowL = scratchCtx("tr-fire-l", sw, sh);
  lowL.drawImage(left, 0, 0, sw, sh);
  const lowR = scratchCtx("tr-fire-r", sw, sh);
  lowR.drawImage(right, 0, 0, sw, sh);
  const lData = safeRead(lowL, sw, sh, "burn-read-left");
  const rData = safeRead(lowR, sw, sh, "burn-read-right");
  if (!lData || !rData) {
    // Tainted canvas (or readback unavailable): ember-band approximation so
    // the transition still reads as fire instead of vanishing.
    ctx.drawImage(right, 0, 0, w, h);
    ctx.save();
    ctx.globalAlpha = 1 - p;
    ctx.drawImage(left, 0, 0, w, h);
    ctx.restore();
    const bx = (p * 1.15 - 0.075) * w;
    const grad = ctx.createLinearGradient(bx - w * params.edge * 0.6, 0, bx + w * params.edge, 0);
    grad.addColorStop(0, "rgba(255,235,150,0.95)");
    grad.addColorStop(0.55, "rgba(255,120,30,0.85)");
    grad.addColorStop(1, "rgba(180,20,10,0)");
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = grad;
    ctx.fillRect(bx - w * params.edge * 0.6, 0, w * params.edge * 1.6, h);
    ctx.restore();
    return;
  }
  const out = scratchCtx("tr-fire-o", sw, sh);
  const oImg = out.createImageData(sw, sh);
  const noise = getBurnNoise(128);
  const N = noise.width;
  const flameH = sh * (0.3 + params.edge * 2.4);
  const heatK = 0.75 + params.heat * 0.5;
  const d = oImg.data;
  const ld = lData.data;
  const rd = rData.data;
  const sample = (x: number, y: number): number =>
    noise.data[(((Math.round(y) % N) + N) % N) * N + (((Math.round(x) % N) + N) % N)]! / 255;
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const i = (y * sw + x) * 4;
      let r: number;
      let g: number;
      let b: number;
      let a = 255;
      // Wavy front line: the fire line itself flickers per column.
      const fy = sh + flameH - (sh + flameH * 2) * p + (sample(x * 0.8, p * 9) - 0.5) * sh * 0.08;
      const dist = y - (fy - flameH); // 0 at flame tip, flameH at the front
      if (dist >= flameH) {
        // Below the front: revealed incoming clip.
        r = rd[i]!;
        g = rd[i + 1]!;
        b = rd[i + 2]!;
      } else if (dist < 0) {
        // Above the flames: untouched outgoing clip.
        r = ld[i]!;
        g = ld[i + 1]!;
        b = ld[i + 2]!;
      } else {
        // Two-octave turbulence + per-column lick heights → separated
        // flame tongues with wispy tips, scrolling upward with progress.
        const fine = sample(x * 2.3 - p * 13, y * 2.6 - p * 41);
        const coarse = sample(x * 0.9 + 41, y * 1.1 - p * 23);
        const turb = fine * 0.6 + coarse * 0.4;
        const lick = 0.45 + 0.55 * sample(x * 1.35 + p * 19, 7);
        let dn = (dist / (flameH * lick)) * (0.62 + 0.76 * turb) - (turb - 0.5) * 0.4;
        if (dn >= 1) {
          // Burned through — revealed incoming with a hot scorch edge.
          const edgeGlow = Math.max(0, 1 - (dn - 1) * 5) * params.heat;
          r = rd[i]! + edgeGlow * 170;
          g = rd[i + 1]! + edgeGlow * 74;
          b = rd[i + 2]! + edgeGlow * 12;
        } else {
          // Heat peaks at the front line (white-hot) and cools to dark red
          // smoke at the flame tips — this orientation is what makes the
          // fire read as RISING instead of dripping.
          const heat = Math.pow(Math.min(1, Math.max(0, dn)), 1.15) * heatK;
          const [fr, fg, fb, fa] = fireRamp(heat);
          const dim = 1 - params.scorch * 0.5 * dn;
          r = ld[i]! * dim * (1 - fa) + fr * fa;
          g = ld[i + 1]! * dim * (1 - fa) + fg * fa;
          b = ld[i + 2]! * dim * (1 - fa) + fb * fa;
        }
      }
      d[i] = Math.min(255, Math.max(0, r));
      d[i + 1] = Math.min(255, Math.max(0, g));
      d[i + 2] = Math.min(255, Math.max(0, b));
      d[i + 3] = a;
    }
  }
  out.putImageData(oImg, 0, 0);
  const fireLayer = scratchEl("tr-fire-o", sw, sh);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(fireLayer, 0, 0, w, h);
  ctx.restore();
  // Additive bloom — the blurred fire over itself reads as real light emission.
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.filter = `blur(${Math.max(5, Math.round(w / 64))}px)`;
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = 0.38 * Math.min(1.2, params.heat);
  ctx.drawImage(fireLayer, 0, 0, w, h);
  ctx.restore();
  // Rising embers: deterministic sparks that lift off the front and fade.
  const sparks = 34;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let k = 0; k < sparks; k++) {
    const sx = (hash2(k * 3.7, 11) * 1.1 - 0.05) * w;
    const rise = (p * (0.9 + hash2(k, 5) * 0.8) + hash2(k, 23) * 0.4) % 1;
    const sy = h * (1.05 - rise * 1.25);
    const fade = Math.sin(Math.min(1, rise) * Math.PI);
    const size = 1.5 + hash2(k, 41) * 3;
    ctx.globalAlpha = fade * 0.85 * params.heat;
    ctx.fillStyle = hash2(k, 61) > 0.5 ? "#ffd873" : "#ff9a3c";
    ctx.beginPath();
    ctx.arc(sx, sy, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export const fireTransition: TransitionPlugin<BurnParams> = {
  id: "fire",
  label: "Fire",
  description: "Fire burns across the frame revealing the next clip",
  category: "custom",
  defaultDurationFrames: 36,
  minDurationFrames: 10,
  maxDurationFrames: 120,
  defaults: { edge: 0.09, heat: 1, scorch: 0.35 },
  fields: [
    { key: "edge", label: "Edge", type: "number", min: 0.03, max: 0.3, step: 0.01 },
    { key: "heat", label: "Heat", type: "number", min: 0, max: 1.5, step: 0.05 },
  ],
  apply: burnApply,
};

export const filmBurnTransition: TransitionPlugin<BurnParams> = {
  id: "filmBurn",
  label: "Film Burn",
  description: "Vintage celluloid burn with heavy scorch and grain",
  category: "custom",
  defaultDurationFrames: 42,
  minDurationFrames: 12,
  maxDurationFrames: 120,
  defaults: { edge: 0.14, heat: 0.85, scorch: 0.7 },
  fields: [
    { key: "edge", label: "Edge", type: "number", min: 0.03, max: 0.4, step: 0.01 },
    { key: "heat", label: "Heat", type: "number", min: 0, max: 1.5, step: 0.05 },
  ],
  apply: burnApply,
};

interface FlashColorParams {
  color: string;
}

export const lightFlashTransition: TransitionPlugin<FlashColorParams> = {
  id: "lightFlash",
  label: "Light Flash",
  description: "A warm light sweep flashes across the cut",
  category: "custom",
  defaultDurationFrames: 18,
  minDurationFrames: 5,
  maxDurationFrames: 60,
  defaults: { color: "#ffd9a0" },
  fields: [{ key: "color", label: "Tint", type: "color" }],
  apply(tctx: TransitionContext, params: FlashColorParams) {
    const { ctx, left, right, width: w, height: h, progress } = tctx;
    const p = clamp01(progress);
    if (p < 0.5) ctx.drawImage(left, 0, 0, w, h);
    else ctx.drawImage(right, 0, 0, w, h);
    const env = Math.sin(p * Math.PI);
    const cx = (-0.25 + 1.5 * p) * w;
    const grad = ctx.createRadialGradient(cx, h * 0.5, 0, cx, h * 0.5, w * 0.75);
    grad.addColorStop(0, params.color);
    grad.addColorStop(1, "rgba(255,255,255,0)");
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = Math.min(1, env * 0.95);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  },
};

interface ZoomPunchParams {
  from: number;
}

export const zoomPunchTransition: TransitionPlugin<ZoomPunchParams> = {
  id: "zoomPunch",
  label: "Zoom Punch",
  description: "Incoming clip slams in from a zoom with a dimmed push-out",
  category: "custom",
  defaultDurationFrames: 16,
  minDurationFrames: 4,
  maxDurationFrames: 45,
  defaults: { from: 1.45 },
  fields: [{ key: "from", label: "Zoom From", type: "number", min: 1.05, max: 2.5, step: 0.05 }],
  apply(tctx: TransitionContext, params: ZoomPunchParams) {
    const { ctx, left, right, width: w, height: h, progress } = tctx;
    const p = clamp01(progress);
    const drawScaled = (src: HTMLCanvasElement, s: number, alpha: number): void => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(w / 2, h / 2);
      ctx.scale(s, s);
      ctx.translate(-w / 2, -h / 2);
      ctx.drawImage(src, 0, 0, w, h);
      ctx.restore();
    };
    const ease = 1 - Math.pow(1 - p, 3);
    drawScaled(left, 1 + 0.12 * p, 1 - p * p);
    drawScaled(right, params.from + (1 - params.from) * ease, Math.min(1, p * 2.5));
  },
};
