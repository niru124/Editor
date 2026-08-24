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
    w += (props.strokeWidth ?? 0) * 2 + (props.bgColor ? (props.bgPaddingX ?? 0) * 2 : 0);
    const h =
      lines.length * props.fontSize * props.lineHeight +
      (props.strokeWidth ?? 0) * 2 +
      (props.bgColor ? (props.bgPaddingY ?? 0) * 2 : 0);
    return { w, h };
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

    // Fill style: flat color or two-stop gradient across the text block.
    if (props.gradientFrom && props.gradientTo) {
      const grad =
        ctx.createLinearGradient(0, -totalHeight / 2, 0, totalHeight);
      grad.addColorStop(0, props.gradientFrom);
      grad.addColorStop(1, props.gradientTo);
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = props.fill;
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
        const prevFill: string | CanvasGradient = ctx.fillStyle;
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

      const paintTracked = (): void => {
        let cursorX = startX;
        for (const ch of line) {
          if (hasStroke) ctx.strokeText(ch, cursorX, y);
          ctx.fillText(ch, cursorX, y);
          cursorX += ctx.measureText(ch).width + props.letterSpacing;
        }
      };

      if (hasStroke && props.letterSpacing <= 0) {
        // Outline behind the fill for solid (untracked) lines.
        ctx.strokeText(line, startX, y);
        ctx.fillText(line, startX, y);
      } else if (props.letterSpacing > 0) {
        paintTracked();
      } else {
        ctx.fillText(line, startX, y);
      }

      y += lh;
    }
    ctx.restore();
  },
};
