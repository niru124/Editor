import type { ElementPlugin, FrameContext, Transform } from "@vedit/engine";
import { paintWithBlur, type BlurProps } from "./blur.js";

export interface ImageProps extends BlurProps {
  assetId: string;
  width: number;
  height: number;
  /** Corner radius in px for rounded-corner clipping. */
  radius?: number;
  /** Border color (strokes the visible rect; pairs with borderWidth). */
  borderColor?: string;
  /** Border thickness in px (0 = no border). */
  borderWidth?: number;
  /** Drop-shadow color (alpha-aware — follows transparent PNG silhouettes). */
  shadowColor?: string;
  /** Drop-shadow blur in px (0 = no shadow). */
  shadowBlur?: number;
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  r: number
): void {
  const rr = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  ctx.beginPath();
  if (rr <= 0) {
    ctx.rect(0, 0, w, h);
    return;
  }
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

export const imagePlugin: ElementPlugin<ImageProps> = {
  id: "image.basic",
  label: "Image",
  defaults: {
    assetId: "",
    width: 400,
    height: 300,
    radius: 0,
    borderWidth: 0,
    shadowBlur: 0,
  },
  fields: [
    { key: "assetId", label: "Asset id", type: "string" },
    { key: "width", label: "Width", type: "number", min: 1 },
    { key: "height", label: "Height", type: "number", min: 1 },
    { key: "radius", label: "Radius", type: "number", min: 0 },
  ],
  bounds(props: ImageProps): { w: number; h: number } {
    return { w: props.width, h: props.height };
  },
  draw(frame: FrameContext, props: ImageProps, transform: Transform): void {
    const { ctx, assets } = frame;
    const img = assets.getImage(props.assetId);

    // Cropped? Paint only the visible window — radius and geometry then
    // reference the cropped image, not the original full frame.
    const win = frame.cropWindow;
    const fullW = props.width || img?.naturalWidth || 1;
    const fullH = props.height || img?.naturalHeight || 1;
    let w = win ? win.cw : fullW;
    let h = win ? win.ch : fullH;

    const ox = transform.anchor === "center" ? -w / 2 : 0;
    const oy = transform.anchor === "center" ? -h / 2 : 0;

    ctx.save();
    ctx.translate(ox, oy);
    if ((props.radius ?? 0) > 0) {
      traceRoundedRect(ctx, w, h, props.radius ?? 0);
      ctx.clip();
    }

    const paintImage = (c: CanvasRenderingContext2D): void => {
      // Drop shadow behind the image (alpha-aware for transparent PNGs).
      const shadowBlur = Math.max(0, props.shadowBlur ?? 0);
      if (shadowBlur > 0 && props.shadowColor) {
        c.shadowColor = props.shadowColor;
        c.shadowBlur = shadowBlur;
        c.shadowOffsetX = 0;
        c.shadowOffsetY = 6;
      }
      if (img && img.naturalWidth > 0) {
        if (win) {
          // Crop values are in props-space; drawImage source rects are in
          // natural bitmap pixels — rescale before sampling.
          const kx = img.naturalWidth / fullW;
          const ky = img.naturalHeight / fullH;
          c.drawImage(
            img,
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
          c.drawImage(img, 0, 0, w, h);
        }
      } else {
        c.strokeStyle = "#f38ba8";
        c.lineWidth = 2;
        c.setLineDash([8, 6]);
        c.strokeRect(0, 0, w, h);
        c.setLineDash([]);
        c.font = "16px system-ui, sans-serif";
        c.fillStyle = "#f38ba8";
        c.textAlign = "left";
        c.textBaseline = "top";
        c.fillText(`missing asset: ${props.assetId || "(none)"}`, 8, 8);
      }
    };
    // Static content → the blurred result caches per signature (asset,
    // window, size, shadow) and replays as a single blit every frame.
    const blurSig = `img|${props.assetId}|${fullW}x${fullH}|${
      win ? `${win.u0},${win.v0},${win.cw},${win.ch}` : "full"
    }|${props.radius ?? 0}|${props.shadowColor ?? ""}|${props.shadowBlur ?? 0}`;
    paintWithBlur(ctx, w, h, { ...props, blurCacheKey: blurSig }, paintImage);

    // Border strokes the visible rect (crop-aware), above the image and blur.
    const borderWidth = Math.max(0, props.borderWidth ?? 0);
    if (borderWidth > 0 && props.borderColor) {
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;
      ctx.lineWidth = borderWidth;
      ctx.strokeStyle = props.borderColor;
      traceRoundedRect(ctx, w, h, props.radius ?? 0);
      ctx.stroke();
    }
    ctx.restore();
  },
};
