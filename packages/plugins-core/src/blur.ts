/**
 * Generic per-element blur: "gaussian" (soft, ctx.filter radius in px) and
 * "pixelate" (mosaic — paints at 1/amount resolution, upscales with
 * smoothing off).
 *
 * Performance:
 * - ctx.filter applies per DRAW CALL, so multi-primitive paints (starfields,
 *   bubbles) would trigger one filter pass per arc. Instead the paint runs
   * unblurred into a padded scratch canvas and the blur is a single filter
   * pass over one drawImage.
 * - When the caller provides `blurCacheKey` (a signature covering everything
 *   the paint reads), the final blurred pixels are cached and reused while
 *   the signature is unchanged — paused/scrubbed frames become one blit.
 *   Backgrounds quantize time to 30fps steps for their keys, so playback
 *   hits too while staying deterministic (same t → same frame).
 * - Pixelate renders through a low-res scratch canvas; with no DOM
 *   (headless tests) everything degrades to a direct paint.
 */

export interface BlurProps {
  blurType?: "none" | "gaussian" | "pixelate";
  /** Gaussian: blur radius px. Pixelate: pixel size px (≥2 is visible). */
  blurAmount?: number;
  /**
   * Cache signature for the final blurred pixels. MUST change whenever any
   * input of the paint changes (time, colors, size, …). Omit for content
   * that changes every frame anyway (e.g. video).
   */
  blurCacheKey?: string;
}

const scratch = new Map<string, HTMLCanvasElement>();
const resultCache = new Map<string, HTMLCanvasElement>();
const RESULT_CACHE_MAX = 4;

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

function cachedResult(sig: string): HTMLCanvasElement | undefined {
  const hit = resultCache.get(sig);
  if (hit) {
    // refresh recency
    resultCache.delete(sig);
    resultCache.set(sig, hit);
  }
  return hit;
}

function storeResult(sig: string, canvas: HTMLCanvasElement): void {
  resultCache.set(sig, canvas);
  while (resultCache.size > RESULT_CACHE_MAX) {
    const oldest = resultCache.keys().next().value;
    if (oldest === undefined) break;
    resultCache.delete(oldest);
  }
}

function resultCanvas(w: number, h: number): HTMLCanvasElement | null {
  try {
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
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
  if (type === "none" || amount <= 0) {
    paint(ctx);
    return;
  }

  const sig = props.blurCacheKey
    ? `${props.blurCacheKey}|${type}|${amount}|${w}x${h}`
    : null;
  if (sig) {
    const hit = cachedResult(sig);
    if (hit) {
      ctx.drawImage(hit, 0, 0, w, h);
      return;
    }
  }

  if (type === "pixelate") {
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
      if (sig) {
        const result = resultCanvas(w, h);
        const rctx = result?.getContext("2d") ?? null;
        if (result && rctx) {
          rctx.imageSmoothingEnabled = false;
          rctx.drawImage(off, 0, 0, w, h);
          storeResult(sig, result);
          ctx.drawImage(result, 0, 0, w, h);
          return;
        }
      }
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(off, 0, 0, w, h);
      ctx.restore();
      return;
    }
    paint(ctx);
    return;
  }

  // gaussian: paint unblurred into a padded scratch, then ONE filter pass.
  // Padding keeps the blur from pulling transparent fringes inward.
  const pad = Math.min(48, Math.ceil(amount * 1.5) + 2);
  const off = scratchCanvas(w + pad * 2, h + pad * 2);
  const octx = off?.getContext("2d") ?? null;
  if (off && octx) {
    octx.clearRect(0, 0, off.width, off.height);
    octx.save();
    octx.translate(pad, pad);
    paint(octx);
    octx.restore();
    if (sig) {
      const result = resultCanvas(w, h);
      const rctx = result?.getContext("2d") ?? null;
      if (result && rctx) {
        rctx.filter = `blur(${amount}px)`;
        rctx.drawImage(off, -pad, -pad);
        rctx.filter = "none";
        storeResult(sig, result);
        ctx.drawImage(result, 0, 0, w, h);
        return;
      }
    }
    ctx.save();
    ctx.filter = `blur(${amount}px)`;
    ctx.drawImage(off, -pad, -pad);
    ctx.restore();
    return;
  }

  // No DOM (headless): legacy direct-filter path.
  ctx.save();
  ctx.filter = `blur(${amount}px)`;
  paint(ctx);
  ctx.restore();
}
