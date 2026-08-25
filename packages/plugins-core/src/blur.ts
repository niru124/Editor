/**
 * Generic per-element blur: "gaussian" (soft, ctx.filter radius in px) and
 * "pixelate" (mosaic — paints at 1/amount resolution, upscales with
 * smoothing off). Pixelate renders through a cached scratch canvas; when no
 * DOM is available (headless tests) it degrades to a direct paint.
 *
 * All background/image draws are pure functions of time; blur wraps the
 * paint without touching that property.
 */

export interface BlurProps {
  blurType?: "none" | "gaussian" | "pixelate";
  /** Gaussian: blur radius px. Pixelate: pixel size px (≥2 is visible). */
  blurAmount?: number;
}

const scratch = new Map<string, HTMLCanvasElement>();

function scratchCanvas(w: number, h: number): HTMLCanvasElement | null {
  try {
    if (typeof document === "undefined") return null;
    const key = `${w}x${h}`;
    let c = scratch.get(key);
    if (!c) {
      c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      scratch.set(key, c);
      if (scratch.size > 8) {
        const oldest = scratch.keys().next().value;
        if (oldest !== undefined && oldest !== key) scratch.delete(oldest);
      }
    }
    return c;
  } catch {
    return null;
  }
}

export function paintWithBlur(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  props: BlurProps,
  paint: (c: CanvasRenderingContext2D) => void
): void {
  const type = props.blurType ?? "none";
  const amount = Math.max(0, props.blurAmount ?? 0);

  if (type === "pixelate" && amount >= 2) {
    const sw = Math.max(1, Math.round(w / amount));
    const sh = Math.max(1, Math.round(h / amount));
    const off = scratchCanvas(sw, sh);
    const octx = off?.getContext("2d") ?? null;
    if (off && octx) {
      octx.clearRect(0, 0, sw, sh);
      octx.save();
      octx.scale(sw / w, sh / h);
      paint(octx);
      octx.restore();
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(off, 0, 0, w, h);
      ctx.restore();
      return;
    }
    paint(ctx);
    return;
  }

  if (type === "gaussian" && amount > 0) {
    ctx.save();
    ctx.filter = `blur(${amount}px)`;
    paint(ctx);
    ctx.restore();
    return;
  }

  paint(ctx);
}
