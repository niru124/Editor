import type { ElementPlugin, FrameContext, Transform } from "@vedit/engine";
import { getApngFrame } from "./apng.js";

export interface ApngImageProps {
  assetId: string;
  width: number;
  height: number;
  /** Corner radius in px for rounded-corner clipping. */
  radius?: number;
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  r: number
): void {
  const rr = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  if (rr <= 0) {
    ctx.rect(0, 0, w, h);
    return;
  }
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(0, 0, w, h, rr);
  } else {
    ctx.moveTo(rr, 0);
    ctx.arcTo(w, 0, w, h, rr);
    ctx.arcTo(w, h, 0, h, rr);
    ctx.arcTo(0, h, 0, 0, rr);
    ctx.arcTo(0, 0, w, 0, rr);
    ctx.closePath();
  }
}

/**
 * Animated PNG element — mirrors image.basic (window-aware crop, radius
 * clip) but selects the drawn frame from the clip-local time via the APNG
 * frame registry. Frame index is a pure function of `localTime`, so
 * playback, scrubbing and export stay deterministic.
 */
export const imageApngPlugin: ElementPlugin<ApngImageProps> = {
  id: "image.apng",
  label: "Animated PNG",
  defaults: {
    assetId: "",
    width: 400,
    height: 300,
    radius: 0,
  },
  bounds(props: ApngImageProps): { w: number; h: number } {
    return { w: props.width, h: props.height };
  },
  draw(frame: FrameContext, props: ApngImageProps, transform: Transform): void {
    const { ctx } = frame;

    const win = frame.cropWindow;
    const reg = getApngFrame(props.assetId, frame.localTime);
    const naturalW = reg ? frameNaturalWidth(reg.src) : 0;
    const naturalH = reg ? frameNaturalHeight(reg.src) : 0;
    const fullW = props.width || naturalW || 1;
    const fullH = props.height || naturalH || 1;
    const w = win ? win.cw : fullW;
    const h = win ? win.ch : fullH;
    const ox = transform.anchor === "center" ? -w / 2 : 0;
    const oy = transform.anchor === "center" ? -h / 2 : 0;

    ctx.save();
    ctx.translate(ox, oy);
    if ((props.radius ?? 0) > 0) {
      traceRoundedRect(ctx, w, h, props.radius ?? 0);
      ctx.clip();
    }

    if (reg && naturalW > 0 && naturalH > 0) {
      if (win) {
        // Crop is props-space; frame pixels are natural-size — rescale.
        const kx = naturalW / fullW;
        const ky = naturalH / fullH;
        ctx.drawImage(
          reg.src,
          win.u0 * kx,
          win.v0 * ky,
          win.cw * kx,
          win.ch * ky,
          0,
          0,
          w,
          h
        );
      } else {
        ctx.drawImage(reg.src, 0, 0, w, h);
      }
    } else {
      // Frames not registered (still decoding) or missing asset.
      ctx.strokeStyle = reg ? "#f9e2af" : "#f38ba8";
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.strokeRect(0, 0, w, h);
      ctx.setLineDash([]);
      ctx.font = "16px system-ui, sans-serif";
      ctx.fillStyle = reg ? "#f9e2af" : "#f38ba8";
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText(reg ? "decoding animation…" : `missing asset: ${props.assetId || "(none)"}`, 8, 8);
    }
    ctx.restore();
  },
};

function frameNaturalWidth(src: CanvasImageSource): number {
  const w = (src as HTMLCanvasElement).width;
  return typeof w === "number" ? w : 0;
}

function frameNaturalHeight(src: CanvasImageSource): number {
  const h = (src as HTMLCanvasElement).height;
  return typeof h === "number" ? h : 0;
}
