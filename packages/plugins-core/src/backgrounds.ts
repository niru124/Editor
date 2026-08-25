import type { ElementPlugin, FrameContext, Transform } from "@vedit/engine";
import { paintWithBlur, type BlurProps } from "./blur.js";
import { getCustomBackground } from "./customBackgrounds.js";

/**
 * Background elements — full-bleed, time-driven backdrops placed on the
 * background track (track 0). All drawing is a pure function of
 * `frame.localTime`, so scrubbing and export stay deterministic. They paint
 * over the project's base color and under every other track.
 */

interface BgBase {
  width: number;
  height: number;
}

function fillBase(ctx: CanvasRenderingContext2D, w: number, h: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w, h);
}

/** Deterministic per-index hash → [0,1). */
function hash01(i: number): number {
  const x = Math.sin(((i % 4096) + 4096) * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Blur cache signature for a background frame: time quantized to 30fps
 * steps (deterministic, and playback hits the cache) plus every paint input.
 */
function bgBlurSig(frame: FrameContext, id: string, props: object): string {
  const p = props as Record<string, unknown>;
  const t = Math.round(frame.localTime * 30) / 30;
  return [
    id, t, p.colorA, p.colorB, p.colorC,
    p.angle, p.drift, p.speed, p.count, p.bgId,
  ].join("|");
}

// ── bg.gradient — two-stop linear gradient with a slow angle drift ─────────

export interface BgGradientProps extends BgBase, BlurProps {
  colorA: string;
  colorB: string;
  /** Base gradient angle in degrees (90 = top→bottom). */
  angle: number;
  /** Peak oscillation around the base angle, degrees. */
  drift: number;
  /** Drift speed (cycles per second). */
  speed: number;
}

export const bgGradientPlugin: ElementPlugin<BgGradientProps> = {
  id: "bg.gradient",
  label: "Gradient Background",
  defaults: {
    colorA: "#1e1e2e",
    colorB: "#45475a",
    angle: 115,
    drift: 25,
    speed: 0.08,
    width: 1920,
    height: 1080,
  },
  bounds(props: BgGradientProps) {
    return { w: props.width, h: props.height };
  },
  draw(frame: FrameContext, props: BgGradientProps, _transform: Transform): void {
    paintWithBlur(frame.ctx, props.width, props.height, { ...props, blurCacheKey: bgBlurSig(frame, "bg.gradient", props) }, (ctx) => {
      const w = props.width;
      const h = props.height;
      const ang =
        ((props.angle + Math.sin(frame.localTime * Math.PI * 2 * props.speed) * props.drift) *
          Math.PI) / 180;
      const dx = Math.cos(ang);
      const dy = Math.sin(ang);
      const half = (Math.abs(dx) * w + Math.abs(dy) * h) / 2;
      const grad = ctx.createLinearGradient(
        -dx * half,
        -dy * half,
        dx * half,
        dy * half
      );
      grad.addColorStop(0, props.colorA);
      grad.addColorStop(1, props.colorB);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    });
  },
};

// ── bg.aurora — sine ribbons drifting over a dark base ─────────────────────

export interface BgAuroraProps extends BgBase, BlurProps {
  colorA: string;
  colorB: string;
  colorC: string;
  /** Ribbon drift speed multiplier. */
  speed: number;
  width: number;
  height: number;
}

export const bgAuroraPlugin: ElementPlugin<BgAuroraProps> = {
  id: "bg.aurora",
  label: "Aurora Background",
  defaults: {
    colorA: "#181825",
    colorB: "#94e2d5",
    colorC: "#cba6f7",
    speed: 1,
    width: 1920,
    height: 1080,
  },
  bounds(props: BgAuroraProps) {
    return { w: props.width, h: props.height };
  },
  draw(frame: FrameContext, props: BgAuroraProps, _transform: Transform): void {
    paintWithBlur(frame.ctx, props.width, props.height, { ...props, blurCacheKey: bgBlurSig(frame, "bg.aurora", props) }, (ctx) => {
      const w = props.width;
      const h = props.height;
      fillBase(ctx, w, h, props.colorA);
      const cols = [props.colorB, props.colorC, props.colorB];
      for (let band = 0; band < 3; band++) {
        const amp = h * (0.08 + band * 0.04);
        const yBase = h * (0.36 + band * 0.14);
        const speed = frame.localTime * Math.PI * 2 * props.speed * (1 + band * 0.18);
        ctx.globalAlpha = 0.4;
        ctx.fillStyle = cols[band]!;
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x <= w; x += 16) {
          const y =
            yBase +
            Math.sin(x / (w / 9) + speed) * amp +
            Math.sin(x / (w / 28) - speed * 1.4) * amp * 0.3;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    });
  },
};

// ── bg.custom — user-authored background animations (plugins editor) ───────

export interface BgCustomProps extends BgBase, BlurProps {
  bgId: string;
}

export const bgCustomPlugin: ElementPlugin<BgCustomProps> = {
  id: "bg.custom",
  label: "Custom Background",
  defaults: {
    bgId: "",
    width: 1920,
    height: 1080,
  },
  bounds(props: BgCustomProps) {
    return { w: props.width, h: props.height };
  },
  draw(frame: FrameContext, props: BgCustomProps, _transform: Transform): void {
    paintWithBlur(frame.ctx, props.width, props.height, { ...props, blurCacheKey: bgBlurSig(frame, "bg.custom", props) }, (ctx) => {
      const w = props.width;
      const h = props.height;
      const bg = getCustomBackground(props.bgId);
      if (!bg) {
        ctx.strokeStyle = "#f38ba8";
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 6]);
        ctx.strokeRect(0, 0, w, h);
        ctx.setLineDash([]);
        ctx.font = "16px system-ui, sans-serif";
        ctx.fillStyle = "#f38ba8";
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillText(`missing background: ${props.bgId || "(none)"}`, 8, 8);
        return;
      }
      bg.draw(ctx, w, h, frame.localTime);
    });
  },
};

// ── bg.bubbles — seeded bubbles rising forever ──────────────────────────────

export interface BgBubblesProps extends BgBase, BlurProps {
  colorA: string;
  colorB: string;
  /** Bubble count (8–120). */
  count: number;
  /** Rise speed multiplier. */
  speed: number;
  width: number;
  height: number;
}

export const bgBubblesPlugin: ElementPlugin<BgBubblesProps> = {
  id: "bg.bubbles",
  label: "Bubbles Background",
  defaults: {
    colorA: "#11111b",
    colorB: "#89dceb",
    count: 40,
    speed: 1,
    width: 1920,
    height: 1080,
  },
  bounds(props: BgBubblesProps) {
    return { w: props.width, h: props.height };
  },
  draw(frame: FrameContext, props: BgBubblesProps, _transform: Transform): void {
    paintWithBlur(frame.ctx, props.width, props.height, { ...props, blurCacheKey: bgBlurSig(frame, "bg.bubbles", props) }, (ctx) => {
      const w = props.width;
      const h = props.height;
      fillBase(ctx, w, h, props.colorA);
      const count = Math.max(1, Math.min(120, Math.round(props.count)));
      ctx.fillStyle = props.colorB;
      for (let i = 0; i < count; i++) {
        const x = hash01(i * 3 + 1) * w;
        const r = 6 + hash01(i * 3 + 2) * (w / 48);
        const cycle = h + r * 2;
        const phase = hash01(i * 3 + 3) * cycle;
        const y = h + r - ((frame.localTime * props.speed * (h / 6) * (0.5 + hash01(i) * 0.8) + phase) % cycle);
        ctx.globalAlpha = 0.25 + hash01(i * 7) * 0.4;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    });
  },
};

// ── bg.stars — twinkling starfield ──────────────────────────────────────────

export interface BgStarsProps extends BgBase, BlurProps {
  colorA: string;
  colorB: string;
  /** Star count (20–400). */
  count: number;
  /** Twinkle speed multiplier. */
  speed: number;
  width: number;
  height: number;
}

export const bgStarsPlugin: ElementPlugin<BgStarsProps> = {
  id: "bg.stars",
  label: "Starfield Background",
  defaults: {
    colorA: "#0b0b14",
    colorB: "#cdd6f4",
    count: 160,
    speed: 1,
    width: 1920,
    height: 1080,
  },
  bounds(props: BgStarsProps) {
    return { w: props.width, h: props.height };
  },
  draw(frame: FrameContext, props: BgStarsProps, _transform: Transform): void {
    paintWithBlur(frame.ctx, props.width, props.height, { ...props, blurCacheKey: bgBlurSig(frame, "bg.stars", props) }, (ctx) => {
      const w = props.width;
      const h = props.height;
      fillBase(ctx, w, h, props.colorA);
      const count = Math.max(1, Math.min(400, Math.round(props.count)));
      ctx.fillStyle = props.colorB;
      for (let i = 0; i < count; i++) {
        const x = hash01(i * 3 + 1) * w;
        const y = hash01(i * 3 + 2) * h;
        const r = 0.8 + hash01(i * 3 + 3) * 2.4;
        const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(frame.localTime * Math.PI * 2 * props.speed * (0.5 + hash01(i) ) + hash01(i * 5) * Math.PI * 2));
        ctx.globalAlpha = tw;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    });
  },
};
