import type { ElementPlugin, FrameContext, Transform } from "@vedit/engine";
import type { BlurProps } from "./blur.js";

/**
 * Blur region: an overlay rectangle that blurs/pixelates whatever has
 * already been drawn beneath it (faces, logos, screens — a privacy/mosaic
 * box). The draw snapshots the backdrop in device pixels (padded so edge
 * blur doesn't pull in transparent fringes), filters it, then clips it back
 * through the element's transformed polygon with an optional feathered
 * alpha mask. Pure function of the frame beneath it: scrub/export exact.
 */
export interface BlurRegionProps extends BlurProps {
  width: number;
  height: number;
  /** Edge softness in px (0 = hard edge). */
  feather?: number;
}

const pool = new Map<string, HTMLCanvasElement>();

function pooledCanvas(kind: string, w: number, h: number): HTMLCanvasElement | null {
  try {
    if (typeof document === "undefined") return null;
    const key = `${kind}:${w}x${h}`;
    let c = pool.get(key);
    if (!c) {
      c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      pool.set(key, c);
      if (pool.size > 12) {
        const oldest = pool.keys().next().value;
        if (oldest !== undefined && oldest !== key) pool.delete(oldest);
      }
    } else if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    return c;
  } catch {
    return null;
  }
}

function resetCtx(c: HTMLCanvasElement): CanvasRenderingContext2D | null {
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = "source-over";
  ctx.filter = "none";
  ctx.imageSmoothingEnabled = true;
  ctx.clearRect(0, 0, c.width, c.height);
  return ctx;
}

export const blurRegionPlugin: ElementPlugin<BlurRegionProps> = {
  id: "effect.blurRegion",
  label: "Blur region",
  defaults: {
    width: 320,
    height: 180,
    blurType: "gaussian",
    blurAmount: 12,
    feather: 8,
  },
  fields: [
    { key: "width", label: "Width", type: "number", min: 1 },
    { key: "height", label: "Height", type: "number", min: 1 },
    { key: "blurType", label: "Blur type", type: "select", options: ["gaussian", "pixelate"] },
    { key: "blurAmount", label: "Amount", type: "number", min: 0 },
    { key: "feather", label: "Edge feather (px)", type: "number", min: 0 },
  ],
  bounds(props: BlurRegionProps): { w: number; h: number } {
    return { w: props.width, h: props.height };
  },
  draw(frame: FrameContext, props: BlurRegionProps, transform: Transform): void {
    const { ctx } = frame;
    const type = props.blurType ?? "gaussian";
    const amount = Math.max(0, props.blurAmount ?? 0);
    if (type === "none" || amount <= 0) return;
    const w = Math.max(1, props.width);
    const h = Math.max(1, props.height);
    const ox = transform.anchor === "center" ? -w / 2 : 0;
    const oy = transform.anchor === "center" ? -h / 2 : 0;

    const m =
      typeof ctx.getTransform === "function" ? (ctx.getTransform() as DOMMatrix | undefined) : undefined;
    if (!m || typeof m.a !== "number") return;
    const pt = (x: number, y: number): { x: number; y: number } => ({
      x: m.a * x + m.c * y + m.e,
      y: m.b * x + m.d * y + m.f,
    });
    const corners = [pt(ox, oy), pt(ox + w, oy), pt(ox + w, oy + h), pt(ox, oy + h)];
    const cw = ctx.canvas.width;
    const ch = ctx.canvas.height;
    if (cw <= 0 || ch <= 0) return;

    const pad = type === "pixelate" ? Math.ceil(amount) : Math.min(64, Math.ceil(amount * 1.5) + 2);
    const minX = Math.floor(Math.min(...corners.map((c) => c.x))) - pad;
    const minY = Math.floor(Math.min(...corners.map((c) => c.y))) - pad;
    const maxX = Math.ceil(Math.max(...corners.map((c) => c.x))) + pad;
    const maxY = Math.ceil(Math.max(...corners.map((c) => c.y))) + pad;
    const x0 = Math.max(0, minX);
    const y0 = Math.max(0, minY);
    const x1 = Math.min(cw, maxX);
    const y1 = Math.min(ch, maxY);
    const sw = x1 - x0;
    const sh = y1 - y0;
    if (sw <= 0 || sh <= 0) return;

    const srcC = pooledCanvas("src", sw, sh);
    const dstC = pooledCanvas("dst", sw, sh);
    const sctx = srcC ? resetCtx(srcC) : null;
    const dctx = dstC ? resetCtx(dstC) : null;
    if (!srcC || !dstC || !sctx || !dctx) return;

    // Snapshot the backdrop currently on the canvas.
    sctx.drawImage(ctx.canvas, x0, y0, sw, sh, 0, 0, sw, sh);

    if (type === "pixelate") {
      const tw = Math.max(1, Math.ceil(sw / amount));
      const th = Math.max(1, Math.ceil(sh / amount));
      const tinyC = pooledCanvas("tiny", tw, th);
      const tctx = tinyC ? resetCtx(tinyC) : null;
      if (!tinyC || !tctx) return;
      tctx.drawImage(srcC, 0, 0, tw, th);
      dctx.imageSmoothingEnabled = false;
      dctx.drawImage(tinyC, 0, 0, sw, sh);
    } else {
      dctx.filter = `blur(${amount}px)`;
      dctx.drawImage(srcC, 0, 0);
      dctx.filter = "none";
    }

    const feather = Math.max(0, props.feather ?? 0);
    if (feather > 0) {
      const maskC = pooledCanvas("msk", sw, sh);
      const mctx = maskC ? resetCtx(maskC) : null;
      if (maskC && mctx) {
        mctx.filter = `blur(${feather}px)`;
        mctx.fillStyle = "#ffffff";
        mctx.beginPath();
        corners.forEach((c, i) => {
          const x = c.x - x0;
          const y = c.y - y0;
          if (i === 0) mctx.moveTo(x, y);
          else mctx.lineTo(x, y);
        });
        mctx.closePath();
        mctx.fill();
        mctx.filter = "none";
        dctx.globalCompositeOperation = "destination-in";
        dctx.drawImage(maskC, 0, 0);
        dctx.globalCompositeOperation = "source-over";
      }
    }

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath();
    corners.forEach((c, i) => {
      if (i === 0) ctx.moveTo(c.x, c.y);
      else ctx.lineTo(c.x, c.y);
    });
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(dstC, x0, y0);
    ctx.restore();
  },
};
