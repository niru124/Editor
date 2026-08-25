import type {
  EffectContext,
  EffectPlugin,
} from "@vedit/engine";
import type { Clip, EffectInstance } from "@vedit/schema";

/**
 * Post-process effect catalog — a Canvas2D port of FreeCut's GPU effect
 * registry (ids, param names, ranges and defaults match `gpu-*` where the
 * port allows). Effects process a region-local scratch holding only the
 * affected clip; `filterPart` contributions compose into one CSS-filter
 * pass, everything else runs as ordered in-place passes.
 *
 * Determinism: every time-dependent term seeds off clip-local time, so
 * paused/scrubbed/exported frames are exact.
 */

const TAU = Math.PI * 2;

function hash2(x: number, y: number): number {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / Math.max(1e-6, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Wrap a time-derived term so sin-hash seeds stay precise (see FreeCut VHS). */
function wrapSeed(v: number, period = 512): number {
  return v - Math.floor(v / period) * period;
}

// ── Scratch pool ───────────────────────────────────────────────────────────

const pool = new Map<string, HTMLCanvasElement>();

function scratchCtx(key: string, w: number, h: number): CanvasRenderingContext2D {
  let cv = pool.get(key);
  if (!cv) {
    cv = document.createElement("canvas");
    pool.set(key, cv);
  }
  const ctx = cv.getContext("2d")!;
  if (cv.width !== w || cv.height !== h) {
    cv.width = w;
    cv.height = h;
  } else {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.filter = "none";
    ctx.clearRect(0, 0, w, h);
  }
  return ctx;
}

function scratchEl(key: string, w: number, h: number): HTMLCanvasElement {
  scratchCtx(key, w, h);
  return pool.get(key)!;
}

function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [0, 0, 0];
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Multiply-blend a solid color over the region, isolating that channel mix. */
function tintRegion(ectx: EffectContext, key: string, color: string): HTMLCanvasElement {
  const { width: w, height: h } = ectx;
  const tctx = scratchCtx(key, w, h);
  tctx.drawImage(ectx.ctx.canvas, 0, 0);
  tctx.globalCompositeOperation = "multiply";
  tctx.fillStyle = color;
  tctx.fillRect(0, 0, w, h);
  // multiply darkens alpha-less areas; restore the source alpha channel.
  tctx.globalCompositeOperation = "destination-in";
  tctx.drawImage(ectx.ctx.canvas, 0, 0);
  return scratchEl(key, w, h);
}

// ── Color ──────────────────────────────────────────────────────────────────

interface ColorParams {
  amount: number;
}

const brightness: EffectPlugin<ColorParams> = {
  id: "fx.brightness",
  label: "Brightness",
  category: "color",
  defaults: { amount: 0 },
  fields: [{ key: "amount", label: "Amount", type: "number", min: -1, max: 1, step: 0.01 }],
  filterPart: (p) => `brightness(${Math.max(0, 1 + p.amount)})`,
  apply() {},
};

const contrast: EffectPlugin<ColorParams> = {
  id: "fx.contrast",
  label: "Contrast",
  category: "color",
  defaults: { amount: 1 },
  fields: [{ key: "amount", label: "Amount", type: "number", min: 0, max: 3, step: 0.01 }],
  filterPart: (p) => `contrast(${Math.max(0, p.amount)})`,
  apply() {},
};

const saturation: EffectPlugin<ColorParams> = {
  id: "fx.saturation",
  label: "Saturation",
  category: "color",
  defaults: { amount: 1 },
  fields: [{ key: "amount", label: "Amount", type: "number", min: 0, max: 3, step: 0.01 }],
  filterPart: (p) => `saturate(${Math.max(0, p.amount)})`,
  apply() {},
};

const grayscaleFx: EffectPlugin<ColorParams> = {
  id: "fx.grayscale",
  label: "Grayscale",
  category: "color",
  defaults: { amount: 1 },
  fields: [{ key: "amount", label: "Amount", type: "number", min: 0, max: 1, step: 0.01 }],
  filterPart: (p) => `grayscale(${Math.min(1, Math.max(0, p.amount))})`,
  apply() {},
};

const sepia: EffectPlugin<ColorParams> = {
  id: "fx.sepia",
  label: "Sepia",
  category: "color",
  defaults: { amount: 0.4 },
  fields: [{ key: "amount", label: "Amount", type: "number", min: 0, max: 1, step: 0.01 }],
  filterPart: (p) => `sepia(${Math.min(1, Math.max(0, p.amount))})`,
  apply() {},
};

const exposure: EffectPlugin<ColorParams> = {
  id: "fx.exposure",
  label: "Exposure",
  category: "color",
  defaults: { amount: 0 },
  fields: [{ key: "amount", label: "Stops", type: "number", min: -2, max: 2, step: 0.05 }],
  filterPart: (p) => `brightness(${Math.max(0.01, Math.pow(2, p.amount))})`,
  apply() {},
};

const invertFx: EffectPlugin<Record<string, never>> = {
  id: "fx.invert",
  label: "Invert",
  category: "color",
  defaults: {},
  filterPart: () => "invert(1)",
  apply() {},
};

interface HueShiftParams {
  shift: number;
}

const hueShift: EffectPlugin<HueShiftParams> = {
  id: "fx.hue-shift",
  label: "Hue Shift",
  category: "color",
  defaults: { shift: 0 },
  fields: [
    { key: "shift", label: "Shift", type: "number", min: 0, max: 1, step: 0.01 },
  ],
  filterPart: (p) => `hue-rotate(${p.shift * 360}deg)`,
  apply() {},
};

interface TemperatureParams {
  temperature: number;
  tint: number;
}

const temperature: EffectPlugin<TemperatureParams> = {
  id: "fx.temperature",
  label: "Temperature",
  category: "color",
  defaults: { temperature: 0, tint: 0 },
  fields: [
    { key: "temperature", label: "Temperature", type: "number", min: -1, max: 1, step: 0.01 },
    { key: "tint", label: "Tint", type: "number", min: -1, max: 1, step: 0.01 },
  ],
  apply(ectx, p) {
    if (p.temperature === 0 && p.tint === 0) return;
    const { ctx, width: w, height: h } = ectx;
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    const dr = p.temperature * 0.1 * 255 - p.tint * 0.05 * 255;
    const db = -p.temperature * 0.1 * 255 + p.tint * 0.05 * 255;
    const dg = -p.tint * 0.1 * 255;
    for (let i = 0; i < d.length; i += 4) {
      d[i] = Math.min(255, Math.max(0, d[i]! + dr));
      d[i + 1] = Math.min(255, Math.max(0, d[i + 1]! + dg));
      d[i + 2] = Math.min(255, Math.max(0, d[i + 2]! + db));
    }
    ctx.putImageData(img, 0, 0);
  },
};

// ── Stylize ────────────────────────────────────────────────────────────────

interface VignetteParams {
  amount: number;
  size: number;
  softness: number;
  roundness: number;
}

const vignette: EffectPlugin<VignetteParams> = {
  id: "fx.vignette",
  label: "Vignette",
  category: "stylize",
  defaults: { amount: 0.5, size: 0.5, softness: 0.5, roundness: 1 },
  fields: [
    { key: "amount", label: "Amount", type: "number", min: 0, max: 1, step: 0.01 },
    { key: "size", label: "Size", type: "number", min: 0, max: 1.5, step: 0.01 },
    { key: "softness", label: "Softness", type: "number", min: 0, max: 1, step: 0.01 },
    { key: "roundness", label: "Roundness", type: "number", min: 0.5, max: 2, step: 0.01 },
  ],
  apply(ectx, p) {
    const { ctx, width: w, height: h } = ectx;
    ctx.save();
    ctx.globalCompositeOperation = "source-atop";
    // Scaling y by roundness turns the circular falloff elliptical, matching
    // the shader's `length(center * vec2(1, roundness))`.
    ctx.translate(w / 2, h / 2);
    ctx.scale(1, p.roundness);
    const rMax = Math.hypot(w / 2, h / 2);
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, rMax);
    const STEPS = 14;
    for (let i = 0; i <= STEPS; i++) {
      const t = (i / STEPS) * rMax;
      const dist = (t / rMax) * 2; // shader: dist = length(center)*2
      const vig = 1 - smoothstep(p.size, p.size + p.softness, dist);
      const alpha = (1 - vig) * Math.min(1, Math.max(0, p.amount));
      grad.addColorStop(i / STEPS, `rgba(0,0,0,${alpha.toFixed(4)})`);
    }
    ctx.fillStyle = grad;
    ctx.fillRect(-w / 2, -h / 2 / p.roundness, w, (h / p.roundness) * 1.0001);
    ctx.restore();
  },
};

let grainTile: HTMLCanvasElement | null = null;
let grainSeed = -1;

interface GrainParams {
  amount: number;
  size: number;
  speed: number;
}

const grain: EffectPlugin<GrainParams> = {
  id: "fx.grain",
  label: "Film Grain",
  category: "stylize",
  defaults: { amount: 0.1, size: 1, speed: 1 },
  fields: [
    { key: "amount", label: "Amount", type: "number", min: 0, max: 0.5, step: 0.01 },
    { key: "size", label: "Size", type: "number", min: 0.5, max: 5, step: 0.1 },
    { key: "speed", label: "Speed", type: "number", min: 0, max: 5, step: 0.1 },
  ],
  apply(ectx, p) {
    if (p.amount <= 0) return;
    const { ctx, width: w, height: h, time } = ectx;
    const cell = Math.max(1, Math.round(p.size));
    const tw = Math.min(256, Math.ceil(w / cell));
    const th = Math.min(256, Math.ceil(h / cell));
    const seed = wrapSeed(Math.floor(time * p.speed * 24), 4096);
    if (!grainTile || grainSeed !== seed || grainTile.width !== tw || grainTile.height !== th) {
      grainSeed = seed;
      const tile = grainTile ?? document.createElement("canvas");
      tile.width = tw;
      tile.height = th;
      const tctx = tile.getContext("2d")!;
      const img = tctx.createImageData(tw, th);
      const d = img.data;
      for (let y = 0; y < th; y++) {
        for (let x = 0; x < tw; x++) {
          const n = hash2(x * cell + seed * 7.13, y * cell + seed * 3.71) * 2 - 1;
          const v = Math.round(128 + n * 127);
          const i = (y * tw + x) * 4;
          d[i] = d[i + 1] = d[i + 2] = v;
          d[i + 3] = 255;
        }
      }
      tctx.putImageData(img, 0, 0);
      grainTile = tile;
    }
    ctx.save();
    ctx.globalCompositeOperation = "overlay";
    ctx.globalAlpha = Math.min(1, p.amount * 2);
    ctx.imageSmoothingEnabled = false;
    for (let y = 0; y < h; y += th * cell) {
      for (let x = 0; x < w; x += tw * cell) {
        ctx.drawImage(grainTile, x, y, tw * cell, th * cell);
      }
    }
    ctx.restore();
  },
};

interface ScanlinesParams {
  density: number;
  opacity: number;
  speed: number;
}

const scanlines: EffectPlugin<ScanlinesParams> = {
  id: "fx.scanlines",
  label: "Scanlines",
  category: "stylize",
  defaults: { density: 5, opacity: 0.3, speed: 0 },
  fields: [
    { key: "density", label: "Density", type: "number", min: 1, max: 20, step: 0.5 },
    { key: "opacity", label: "Opacity", type: "number", min: 0, max: 1, step: 0.01 },
    { key: "speed", label: "Scroll Speed", type: "number", min: 0, max: 5, step: 0.1 },
  ],
  apply(ectx, p) {
    if (p.opacity <= 0) return;
    const { ctx, width: w, height: h, time } = ectx;
    const period = Math.max(2, Math.round(h / (p.density * 50)));
    const line = scratchEl("fx-scanline-line", period, period);
    const lctx = line.getContext("2d")!;
    lctx.clearRect(0, 0, period, period);
    lctx.fillStyle = `rgba(0,0,0,${Math.min(1, Math.max(0, p.opacity))})`;
    lctx.fillRect(0, period / 2, period, period / 2);
    const offset = ((time * p.speed * 0.1 * h) % period + period) % period;
    const pat = ctx.createPattern(line, "repeat");
    if (!pat) return;
    ctx.save();
    ctx.globalCompositeOperation = "source-atop";
    ctx.translate(0, offset - period);
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, w, h + period * 2);
    ctx.restore();
  },
};

interface GlowParams {
  radius: number;
  intensity: number;
}

const glow: EffectPlugin<GlowParams> = {
  id: "fx.glow",
  label: "Glow",
  category: "stylize",
  defaults: { radius: 18, intensity: 0.6 },
  fields: [
    { key: "radius", label: "Radius", type: "number", min: 2, max: 80, step: 1 },
    { key: "intensity", label: "Intensity", type: "number", min: 0, max: 1.5, step: 0.05 },
  ],
  apply(ectx, p) {
    if (p.intensity <= 0 || p.radius <= 0) return;
    const { ctx, width: w, height: h } = ectx;
    const gctx = scratchCtx("fx-glow", w, h);
    gctx.filter = `brightness(1.35) contrast(2.2) blur(${p.radius}px)`;
    gctx.drawImage(ctx.canvas, 0, 0);
    gctx.filter = "none";
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = Math.min(1, p.intensity);
    ctx.drawImage(scratchEl("fx-glow", w, h), 0, 0);
    ctx.restore();
  },
};

// ── Distort ────────────────────────────────────────────────────────────────

interface RgbSplitParams {
  amount: number;
  angle: number;
}

const rgbSplit: EffectPlugin<RgbSplitParams> = {
  id: "fx.rgb-split",
  label: "RGB Split",
  category: "distort",
  defaults: { amount: 0.01, angle: 0 },
  fields: [
    { key: "amount", label: "Amount", type: "number", min: 0, max: 0.1, step: 0.001 },
    { key: "angle", label: "Angle", type: "number", min: 0, max: 6.28318, step: 0.01 },
  ],
  apply(ectx, p) {
    if (p.amount <= 0) return;
    const { ctx, width: w, height: h } = ectx;
    const dx = Math.cos(p.angle) * p.amount * w;
    const dy = Math.sin(p.angle) * p.amount * w;
    const rC = tintRegion(ectx, "fx-rs-r", "#ff0000");
    const gC = tintRegion(ectx, "fx-rs-g", "#00ff00");
    const bC = tintRegion(ectx, "fx-rs-b", "#0000ff");
    const out = scratchCtx("fx-rs-out", w, h);
    out.globalCompositeOperation = "lighter";
    out.drawImage(gC, 0, 0);
    out.drawImage(rC, dx, dy);
    out.drawImage(bC, -dx, -dy);
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(scratchEl("fx-rs-out", w, h), 0, 0);
  },
};

interface PixelateParams {
  size: number;
}

const pixelate: EffectPlugin<PixelateParams> = {
  id: "fx.pixelate",
  label: "Pixelate",
  category: "distort",
  defaults: { size: 12 },
  fields: [{ key: "size", label: "Cell Size", type: "number", min: 2, max: 120, step: 1 }],
  apply(ectx, p) {
    const cell = Math.max(2, Math.round(p.size));
    const { ctx, width: w, height: h } = ectx;
    const sw = Math.max(1, Math.ceil(w / cell));
    const sh = Math.max(1, Math.ceil(h / cell));
    const down = scratchCtx("fx-px-down", sw, sh);
    down.imageSmoothingEnabled = true;
    down.drawImage(ctx.canvas, 0, 0, sw, sh);
    const up = scratchEl("fx-px-down", sw, sh);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(up, 0, 0, w, h);
    ctx.restore();
  },
};

interface WaveParams {
  amplitudeX: number;
  amplitudeY: number;
  frequencyX: number;
  frequencyY: number;
}

const wave: EffectPlugin<WaveParams> = {
  id: "fx.wave",
  label: "Wave",
  category: "distort",
  defaults: { amplitudeX: 0.02, amplitudeY: 0.02, frequencyX: 5, frequencyY: 5 },
  fields: [
    { key: "amplitudeX", label: "Horizontal Amp", type: "number", min: 0, max: 0.1, step: 0.001 },
    { key: "amplitudeY", label: "Vertical Amp", type: "number", min: 0, max: 0.1, step: 0.001 },
    { key: "frequencyX", label: "Horizontal Freq", type: "number", min: 1, max: 20, step: 0.5 },
    { key: "frequencyY", label: "Vertical Freq", type: "number", min: 1, max: 20, step: 0.5 },
  ],
  apply(ectx, p) {
    const { ctx, width: w, height: h } = ectx;
    if (p.amplitudeX <= 0 && p.amplitudeY <= 0) return;
    const src = scratchEl("fx-wave-src", w, h);
    {
      const cctx = scratchCtx("fx-wave-src", w, h);
      cctx.drawImage(ctx.canvas, 0, 0);
    }
    ctx.clearRect(0, 0, w, h);
    // Horizontal displacement varies per row (amplitudeX), vertical per column.
    const BAND = 2;
    if (p.amplitudeX > 0) {
      for (let y = 0; y < h; y += BAND) {
        const dx = Math.sin((y / h) * p.frequencyX * TAU) * p.amplitudeX * w;
        ctx.drawImage(src, 0, y, w, BAND, dx, y, w, BAND);
      }
    } else {
      ctx.drawImage(src, 0, 0);
    }
    if (p.amplitudeY > 0) {
      const mid = scratchEl("fx-wave-mid", w, h);
      {
        const mctx = scratchCtx("fx-wave-mid", w, h);
        mctx.drawImage(ctx.canvas, 0, 0);
      }
      ctx.clearRect(0, 0, w, h);
      for (let x = 0; x < w; x += BAND) {
        const dy = Math.sin((x / w) * p.frequencyY * TAU) * p.amplitudeY * h;
        ctx.drawImage(mid, x, 0, BAND, h, x, dy, BAND, h);
      }
    }
  },
};

interface MirrorParams {
  axis: string;
}

const mirror: EffectPlugin<MirrorParams> = {
  id: "fx.mirror",
  label: "Mirror",
  category: "distort",
  defaults: { axis: "horizontal" },
  fields: [
    { key: "axis", label: "Axis", type: "select", options: ["horizontal", "vertical"] },
  ],
  apply(ectx, p) {
    const { ctx, width: w, height: h } = ectx;
    const src = scratchEl("fx-mirror-src", w, h);
    scratchCtx("fx-mirror-src", w, h).drawImage(ctx.canvas, 0, 0);
    ctx.save();
    if (p.axis === "vertical") {
      ctx.beginPath();
      ctx.rect(0, h / 2, w, h / 2);
      ctx.clip();
      ctx.translate(0, h);
      ctx.scale(1, -1);
      ctx.drawImage(src, 0, 0);
    } else {
      ctx.beginPath();
      ctx.rect(w / 2, 0, w / 2, h);
      ctx.clip();
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(src, 0, 0);
    }
    ctx.restore();
  },
};

interface MotionBlurParams {
  distance: number;
  angle: number;
  samples: number;
}

const motionBlur: EffectPlugin<MotionBlurParams> = {
  id: "fx.motion-blur",
  label: "Motion Blur",
  category: "blur",
  defaults: { distance: 30, angle: 0, samples: 10 },
  fields: [
    { key: "distance", label: "Distance", type: "number", min: 2, max: 200, step: 1 },
    { key: "angle", label: "Angle", type: "number", min: 0, max: 360, step: 1 },
    { key: "samples", label: "Samples", type: "number", min: 2, max: 24, step: 1 },
  ],
  apply(ectx, p) {
    const { ctx, width: w, height: h } = ectx;
    const src = scratchEl("fx-mb-src", w, h);
    scratchCtx("fx-mb-src", w, h).drawImage(ctx.canvas, 0, 0);
    const acc = scratchCtx("fx-mb-acc", w, h);
    acc.drawImage(src, 0, 0);
    const n = Math.max(2, Math.round(p.samples));
    const dx = (Math.cos((p.angle * Math.PI) / 180) * p.distance) / n;
    const dy = (Math.sin((p.angle * Math.PI) / 180) * p.distance) / n;
    for (let i = 1; i < n; i++) {
      acc.globalAlpha = 1 / (i + 1);
      acc.drawImage(src, dx * i, dy * i);
    }
    acc.globalAlpha = 1;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(scratchEl("fx-mb-acc", w, h), 0, 0);
  },
};

interface ZoomBlurParams {
  amount: number;
  samples: number;
}

const zoomBlur: EffectPlugin<ZoomBlurParams> = {
  id: "fx.zoom-blur",
  label: "Zoom Blur",
  category: "blur",
  defaults: { amount: 0.15, samples: 10 },
  fields: [
    { key: "amount", label: "Amount", type: "number", min: 0, max: 0.5, step: 0.01 },
    { key: "samples", label: "Samples", type: "number", min: 2, max: 24, step: 1 },
  ],
  apply(ectx, p) {
    if (p.amount <= 0) return;
    const { ctx, width: w, height: h } = ectx;
    const src = scratchEl("fx-zb-src", w, h);
    scratchCtx("fx-zb-src", w, h).drawImage(ctx.canvas, 0, 0);
    const acc = scratchCtx("fx-zb-acc", w, h);
    acc.drawImage(src, 0, 0);
    const n = Math.max(2, Math.round(p.samples));
    for (let i = 1; i < n; i++) {
      const s = 1 + (p.amount * i) / (n - 1);
      const dw = w * s;
      const dh = h * s;
      acc.globalAlpha = 1 / (i + 1);
      acc.drawImage(src, (w - dw) / 2, (h - dh) / 2, dw, dh);
    }
    acc.globalAlpha = 1;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(scratchEl("fx-zb-acc", w, h), 0, 0);
  },
};

// ── Keying ─────────────────────────────────────────────────────────────────

interface ChromaKeyParams {
  keyColor: string;
  tolerance: number;
  softness: number;
  spillSuppression: number;
}

function rgbToYCbCr(r: number, g: number, b: number): [number, number, number] {
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  return [y, 0.564 * (b - y), 0.713 * (r - y)];
}

const chromaKey: EffectPlugin<ChromaKeyParams> = {
  id: "fx.chroma-key",
  label: "Chroma Key",
  category: "key",
  defaults: { keyColor: "green", tolerance: 0.28, softness: 0.12, spillSuppression: 0.4 },
  fields: [
    { key: "keyColor", label: "Key Color", type: "select", options: ["green", "blue"] },
    { key: "tolerance", label: "Tolerance", type: "number", min: 0, max: 1, step: 0.01 },
    { key: "softness", label: "Softness", type: "number", min: 0, max: 1, step: 0.01 },
    { key: "spillSuppression", label: "Spill Suppress", type: "number", min: 0, max: 1, step: 0.01 },
  ],
  apply(ectx, p) {
    const { ctx, width: w, height: h } = ectx;
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    const key = p.keyColor === "blue" ? ([0, 0, 1] as const) : ([0, 1, 0] as const);
    const [, kcb, kcr] = rgbToYCbCr(key[0], key[1], key[2]);
    const inner = p.tolerance;
    const outer = p.tolerance + Math.max(0.001, p.softness);
    const spill = p.spillSuppression;
    const suppressBlue = key[2] > key[1];
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3]!;
      if (a === 0) continue;
      const r = d[i]! / 255;
      const g = d[i + 1]! / 255;
      const b = d[i + 2]! / 255;
      const [, cb, cr] = rgbToYCbCr(r, g, b);
      const dist = Math.hypot(cb - kcb, cr - kcr);
      const alpha = smoothstep(inner, outer, dist);
      let nr = r;
      let ng = g;
      let nb = b;
      if (spill > 0) {
        if (!suppressBlue) {
          const s = Math.max(0, g - Math.max(r, b)) * spill;
          ng -= s;
          nr += s * 0.5;
          nb += s * 0.5;
        } else {
          const s = Math.max(0, b - Math.max(r, g)) * spill;
          nb -= s;
          nr += s * 0.5;
          ng += s * 0.5;
        }
      }
      d[i] = Math.round(Math.min(1, Math.max(0, nr)) * 255);
      d[i + 1] = Math.round(Math.min(1, Math.max(0, ng)) * 255);
      d[i + 2] = Math.round(Math.min(1, Math.max(0, nb)) * 255);
      d[i + 3] = Math.round(a * alpha);
    }
    ctx.putImageData(img, 0, 0);
  },
};

// ── Registration + presets ─────────────────────────────────────────────────

export const EFFECTS: EffectPlugin[] = [
  brightness,
  contrast,
  saturation,
  exposure,
  grayscaleFx,
  sepia,
  invertFx,
  hueShift,
  temperature,
  vignette,
  grain,
  scanlines,
  glow,
  rgbSplit,
  pixelate,
  wave,
  mirror,
  motionBlur,
  zoomBlur,
  chromaKey,
];

export interface EffectPresetDef {
  id: string;
  name: string;
  /** Instances without ids — assigned on apply. */
  effects: { type: string; params: Record<string, unknown> }[];
}

/** Ported from FreeCut's EFFECT_PRESETS (params preserved verbatim). */
export const EFFECT_PRESETS: EffectPresetDef[] = [
  {
    id: "preset-crt",
    name: "CRT",
    effects: [
      // gpu-crt's curvature/barrel warp isn't portable to Canvas2D; the
      // scanline/vignette/chroma character comes from this stack instead.
      { type: "fx.scanlines", params: { density: 8, opacity: 0.35, speed: 0 } },
      { type: "fx.vignette", params: { amount: 0.45, size: 0.55, softness: 0.6, roundness: 1 } },
      { type: "fx.rgb-split", params: { amount: 0.004, angle: 0 } },
      { type: "fx.grain", params: { amount: 0.06, size: 1.2, speed: 1 } },
      { type: "fx.saturation", params: { amount: 1.1 } },
    ],
  },
  {
    id: "preset-retro-tv",
    name: "Retro TV",
    effects: [
      { type: "fx.wave", params: { amplitudeX: 0.006, amplitudeY: 0, frequencyX: 9, frequencyY: 5 } },
      { type: "fx.rgb-split", params: { amount: 0.006, angle: 0 } },
      { type: "fx.scanlines", params: { density: 6, opacity: 0.3, speed: 0.4 } },
      { type: "fx.vignette", params: { amount: 0.4, size: 0.6, softness: 0.55, roundness: 1 } },
      { type: "fx.grain", params: { amount: 0.07, size: 1.4, speed: 1 } },
    ],
  },
  {
    id: "preset-glitch",
    name: "Glitch",
    effects: [
      { type: "fx.rgb-split", params: { amount: 0.012, angle: 0 } },
      { type: "fx.scanlines", params: { density: 10, opacity: 0.18, speed: 0.6 } },
      { type: "fx.grain", params: { amount: 0.08, size: 1.2, speed: 2 } },
    ],
  },
  {
    id: "preset-vintage",
    name: "Vintage",
    effects: [
      { type: "fx.sepia", params: { amount: 0.4 } },
      { type: "fx.contrast", params: { amount: 1.1 } },
      { type: "fx.brightness", params: { amount: -0.1 } },
    ],
  },
  {
    id: "preset-noir",
    name: "Noir",
    effects: [
      { type: "fx.grayscale", params: { amount: 1 } },
      { type: "fx.contrast", params: { amount: 1.3 } },
    ],
  },
  {
    id: "preset-cold",
    name: "Cold",
    effects: [
      { type: "fx.hue-shift", params: { shift: 0.5 } },
      { type: "fx.saturation", params: { amount: 0.8 } },
    ],
  },
  {
    id: "preset-warm",
    name: "Warm",
    effects: [
      { type: "fx.sepia", params: { amount: 0.2 } },
      { type: "fx.saturation", params: { amount: 1.2 } },
    ],
  },
  {
    id: "preset-dramatic",
    name: "Dramatic",
    effects: [
      { type: "fx.contrast", params: { amount: 1.5 } },
      { type: "fx.saturation", params: { amount: 1.3 } },
    ],
  },
  {
    id: "preset-faded",
    name: "Faded",
    effects: [
      { type: "fx.contrast", params: { amount: 0.8 } },
      { type: "fx.brightness", params: { amount: 0.1 } },
      { type: "fx.saturation", params: { amount: 0.7 } },
    ],
  },
];

export function effectInstancesFromPreset(presetId: string): EffectInstance[] {
  const preset = EFFECT_PRESETS.find((p) => p.id === presetId);
  if (!preset) return [];
  return preset.effects.map((e) => ({
    id: `ef_${Math.random().toString(36).slice(2, 9)}`,
    type: e.type,
    enabled: true,
    params: { ...e.params },
  }));
}
