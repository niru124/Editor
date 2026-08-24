import type { ElementPlugin, FrameContext, Transform } from "@vedit/engine";

export interface TextStyleFlags {
  fontStyle?: "italic" | "normal";
  strokeColor?: string;
  strokeWidth?: number;
  shadowColor?: string;
  shadowBlur?: number;
  shadowOffsetX?: number;
  shadowOffsetY?: number;
  /** Vertical ("v" implied) two-stop gradient replacing the flat fill. */
  gradientFrom?: string;
  gradientTo?: string;
  /**
   * Gradient direction in degrees through the block center — 0 = left→right,
   * 90 = top→bottom. Unset keeps the legacy vertical span shipped presets
   * were tuned against.
   */
  gradientAngle?: number;
  /** Image-filled text (knockout): glyphs act as a window onto this asset. */
  fillImageAssetId?: string;
  /** Repeated fading copies stepping down-right behind the fill (Canva "Echo"). */
  echoCount?: number;
  echoDx?: number;
  echoDy?: number;
  /** Rounded background pill behind each line. */
  bgColor?: string;
  bgPaddingX?: number;
  bgPaddingY?: number;
  bgRadius?: number;
}

export interface TextProps extends TextStyleFlags {
  text: string;
  fontSize: number;
  fontFamily: string;
  fontWeight: string;
  fill: string;
  lineHeight: number;
  letterSpacing: number;
}

interface StyledProps extends TextProps {
  styleId?: string;
}

function traceBg(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rr = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, w, h, rr);
  } else {
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }
  ctx.fill();
}

let measureCtx: CanvasRenderingContext2D | null = null;

/**
 * Gradient line for the two-stop text fill. Without an explicit angle this
 * keeps the legacy vertical span; with one, the line runs through the block
 * center at that angle, sized to fully cover the text block.
 */
function createTextGradient(
  ctx: CanvasRenderingContext2D,
  props: StyledProps,
  totalHeight: number
): CanvasGradient {
  if (typeof props.gradientAngle !== "number") {
    return ctx.createLinearGradient(0, -totalHeight / 2, 0, totalHeight);
  }
  const rad = (props.gradientAngle * Math.PI) / 180;
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);
  let blockW = 0;
  for (const line of props.text.split("\n")) {
    blockW = Math.max(
      blockW,
      ctx.measureText(line).width + props.letterSpacing * Math.max(0, line.length - 1)
    );
  }
  const half = (Math.abs(dx) * blockW + Math.abs(dy) * totalHeight) / 2;
  return ctx.createLinearGradient(-dx * half, -dy * half, dx * half, dy * half);
}

/** Cache for composited image-fill text blocks, keyed by render signature. */
const fillImageCache = new Map<string, HTMLCanvasElement>();
const MAX_FILL_CACHE = 8;

function buildImageFillBlock(
  props: StyledProps,
  img: HTMLImageElement,
  blockW: number,
  blockH: number,
  lines: string[],
  lh: number,
  sig: string
): HTMLCanvasElement | null {
  const cached = fillImageCache.get(sig);
  if (cached) return cached;

  const off = document.createElement("canvas");
  off.width = Math.max(1, Math.ceil(blockW));
  off.height = Math.max(1, Math.ceil(blockH));
  const octx = off.getContext("2d");
  if (!octx) return null;

  const fontStyle = props.fontStyle ? `${props.fontStyle} ` : "";
  octx.font = `${fontStyle}${props.fontWeight} ${props.fontSize}px ${props.fontFamily}`;
  octx.textBaseline = "middle";
  octx.textAlign = "left";
  octx.fillStyle = "#ffffff";

  let y = lh / 2;
  for (const line of lines) {
    const metrics = octx.measureText(line);
    const tracked = metrics.width + props.letterSpacing * Math.max(0, line.length - 1);
    let cursorX = (blockW - tracked) / 2;
    for (const ch of line) {
      octx.fillText(ch, cursorX, y);
      cursorX += octx.measureText(ch).width + props.letterSpacing;
    }
    y += lh;
  }

  // Knock the glyphs out of the image (cover-fit, centered).
  octx.globalCompositeOperation = "source-in";
  const s = Math.max(blockW / img.naturalWidth, blockH / img.naturalHeight);
  const dw = img.naturalWidth * s;
  const dh = img.naturalHeight * s;
  octx.drawImage(img, (blockW - dw) / 2, (blockH - dh) / 2, dw, dh);

  fillImageCache.set(sig, off);
  if (fillImageCache.size > MAX_FILL_CACHE) {
    const first = fillImageCache.keys().next().value;
    if (first) fillImageCache.delete(first);
  }
  return off;
}

export const textPlugin: ElementPlugin<StyledProps> = {
  id: "text.basic",
  label: "Text",
  defaults: {
    text: "Hello",
    fontSize: 64,
    fontFamily: "Inter, system-ui, sans-serif",
    fontWeight: "700",
    fill: "#ffffff",
    lineHeight: 1.25,
    letterSpacing: 0,
    strokeWidth: 0,
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    bgPaddingX: 18,
    bgPaddingY: 10,
    bgRadius: 12,
  },
  fields: [
    { key: "text", label: "Text", type: "string" },
    { key: "fontSize", label: "Font size", type: "number", min: 4 },
    { key: "fontWeight", label: "Weight", type: "select", options: ["300", "400", "600", "700", "800"] },
    { key: "fill", label: "Color", type: "color" },
    { key: "lineHeight", label: "Line height", type: "number", min: 0.8, step: 0.05 },
    { key: "letterSpacing", label: "Letter spacing", type: "number", min: 0 },
    { key: "strokeColor", label: "Stroke", type: "color" },
    { key: "strokeWidth", label: "Stroke width", type: "number", min: 0 },
  ],
  bounds(props: StyledProps): { w: number; h: number } {
    if (!measureCtx) {
      measureCtx = document.createElement("canvas").getContext("2d");
    }
    let w = 0;
    const lines = props.text.split("\n");
    if (measureCtx) {
      const fontStyle = props.fontStyle ? `${props.fontStyle} ` : "";
      measureCtx.font = `${fontStyle}${props.fontWeight} ${props.fontSize}px ${props.fontFamily}`;
      for (const line of lines) {
        const textWidth =
          measureCtx.measureText(line).width + props.letterSpacing * Math.max(0, line.length - 1);
        w = Math.max(w, textWidth);
      }
    }
    const echoN = Math.max(0, Math.floor(props.echoCount ?? 0));
    const echoW = echoN > 0 ? (props.echoDx ?? 0) * echoN : 0;
    const echoH = echoN > 0 ? (props.echoDy ?? 0) * echoN : 0;
    const w2 = w + (props.strokeWidth ?? 0) * 2 + (props.bgColor ? (props.bgPaddingX ?? 0) * 2 : 0) + echoW;
    const h =
      lines.length * props.fontSize * props.lineHeight +
      (props.strokeWidth ?? 0) * 2 +
      (props.bgColor ? (props.bgPaddingY ?? 0) * 2 : 0) +
      echoH;
    return { w: w2, h };
  },
  draw(frame: FrameContext, props: StyledProps, transform: Transform): void {
    const { ctx } = frame;
    const lines = props.text.split("\n");
    const lh = props.fontSize * props.lineHeight;
    const totalHeight = lh * lines.length;

    ctx.save();
    const fontStyle = props.fontStyle ? `${props.fontStyle} ` : "";
    ctx.font = `${fontStyle}${props.fontWeight} ${props.fontSize}px ${props.fontFamily}`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";

    // Image-filled text: composite glyphs × image offscreen, paint result.
    const fillImg = props.fillImageAssetId
      ? frame.assets.getImage(props.fillImageAssetId)
      : undefined;
    let imageFill: HTMLCanvasElement | null = null;
    if (fillImg && fillImg.naturalWidth > 0) {
      let blockW = 0;
      for (const line of lines) {
        const m = ctx.measureText(line);
        blockW = Math.max(blockW, m.width + props.letterSpacing * Math.max(0, line.length - 1));
      }
      const blockH = lh * lines.length;
      const sig = [
        props.fillImageAssetId,
        props.text,
        props.fontSize,
        props.fontFamily,
        props.fontWeight,
        props.fontStyle ?? "",
        props.letterSpacing,
        fillImg.naturalWidth,
        fillImg.naturalHeight,
        Math.ceil(blockW),
        Math.ceil(blockH),
      ].join("|");
      imageFill = buildImageFillBlock(props, fillImg, blockW, blockH, lines, lh, sig);
    }

    // Fill style: image fill > gradient > flat color.
    if (!imageFill) {
      if (props.gradientFrom && props.gradientTo) {
        const grad = createTextGradient(ctx, props, totalHeight);
        grad.addColorStop(0, props.gradientFrom);
        grad.addColorStop(1, props.gradientTo);
        ctx.fillStyle = grad;
      } else {
        ctx.fillStyle = props.fill;
      }
    }

    // Glow / drop shadow behind every painted pass.
    if (props.shadowColor && ((props.shadowBlur ?? 0) > 0 || (props.shadowOffsetX ?? 0) !== 0 || (props.shadowOffsetY ?? 0) !== 0)) {
      ctx.shadowColor = props.shadowColor;
      ctx.shadowBlur = props.shadowBlur ?? 0;
      ctx.shadowOffsetX = props.shadowOffsetX ?? 0;
      ctx.shadowOffsetY = props.shadowOffsetY ?? 0;
    }

    const hasStroke = !!props.strokeColor && (props.strokeWidth ?? 0) > 0;
    if (hasStroke) {
      ctx.lineJoin = "round";
      ctx.miterLimit = 2;
      ctx.lineWidth = (props.strokeWidth ?? 0) * 2;
      ctx.strokeStyle = props.strokeColor!;
    }

    let y: number;
    if (transform.anchor === "center") {
      y = -totalHeight / 2 + lh / 2;
    } else {
      y = lh / 2;
    }

    for (const line of lines) {
      const metrics = ctx.measureText(line);
      const tracked = metrics.width + props.letterSpacing * Math.max(0, line.length - 1);

      // Background pill behind this line.
      if (props.bgColor) {
        const px = props.bgPaddingX ?? 0;
        const py = props.bgPaddingY ?? 0;
        const prevFill: string | CanvasGradient | CanvasPattern = ctx.fillStyle;
        ctx.fillStyle = props.bgColor;
        const bx = transform.anchor === "center" ? -tracked / 2 - px : -px;
        traceBg(ctx, bx, y - props.fontSize / 2 - py, tracked + px * 2, props.fontSize + py * 2, props.bgRadius ?? 0);
        ctx.fillStyle = prevFill;
      }

      let startX: number;
      if (transform.anchor === "center") {
        startX = -tracked / 2;
      } else {
        startX = 0;
      }

      // Echo copies first: fading fill-only passes, shadow suppressed so the
      // glow stacks on the main paint only.
      const echoN = Math.max(0, Math.min(16, Math.floor(props.echoCount ?? 0)));
      if (echoN > 0 && !imageFill) {
        const keepBlur = ctx.shadowBlur;
        const keepOffX = ctx.shadowOffsetX;
        const keepOffY = ctx.shadowOffsetY;
        const keepColor = ctx.shadowColor;
        const keepAlpha = ctx.globalAlpha;
        ctx.shadowColor = "transparent";
        ctx.shadowBlur = 0;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
        const dx = props.echoDx ?? 6;
        const dy = props.echoDy ?? 6;
        for (let i = echoN; i >= 1; i--) {
          ctx.globalAlpha = keepAlpha * (1 - i / (echoN + 1));
          let cx = startX + dx * i;
          for (const ch of line) {
            ctx.fillText(ch, cx, y);
            cx += ctx.measureText(ch).width + props.letterSpacing;
          }
        }
        ctx.globalAlpha = keepAlpha;
        ctx.shadowColor = keepColor;
        ctx.shadowBlur = keepBlur;
        ctx.shadowOffsetX = keepOffX;
        ctx.shadowOffsetY = keepOffY;
      }

      const paintTracked = (): void => {
        let cursorX = startX;
        for (const ch of line) {
          if (hasStroke) ctx.strokeText(ch, cursorX, y);
          if (!imageFill) ctx.fillText(ch, cursorX, y);
          cursorX += ctx.measureText(ch).width + props.letterSpacing;
        }
      };

      if (hasStroke && props.letterSpacing <= 0) {
        // Outline behind the fill for solid (untracked) lines.
        ctx.strokeText(line, startX, y);
        if (!imageFill) ctx.fillText(line, startX, y);
      } else if (props.letterSpacing > 0) {
        paintTracked();
      } else {
        if (!imageFill) ctx.fillText(line, startX, y);
      }

      y += lh;
    }

    // Image-filled text lands above the stroke pass, below any future overlays.
    if (imageFill) {
      const blockW = imageFill.width;
      const blockH = imageFill.height;
      ctx.drawImage(
        imageFill,
        transform.anchor === "center" ? -blockW / 2 : 0,
        transform.anchor === "center" ? -blockH / 2 : 0
      );
    }
    ctx.restore();
  },
};
