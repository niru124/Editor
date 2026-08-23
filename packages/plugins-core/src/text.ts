import type { ElementPlugin, FrameContext, Transform } from "@vedit/engine";

export interface TextProps {
  text: string;
  fontSize: number;
  fontFamily: string;
  fontWeight: string;
  fill: string;
  lineHeight: number;
  letterSpacing: number;
}

function drawLine(
  ctx: CanvasRenderingContext2D,
  line: string,
  y: number,
  anchor: Transform["anchor"],
  align: CanvasTextAlign
): void {
  const metrics = ctx.measureText(line);
  let x = 0;
  if (align === "center") {
    x = anchor === "center" ? -metrics.width / 2 : -metrics.width / 2;
  } else {
    x = anchor === "center" ? -metrics.width / 2 : 0;
  }
  drawTracked(ctx, line, x, y);
}

function drawTracked(ctx: CanvasRenderingContext2D, text: string, x: number, y: number): void {
  ctx.fillText(text, x, y);
}

let measureCtx: CanvasRenderingContext2D | null = null;

export const textPlugin: ElementPlugin<TextProps> = {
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
  },
  fields: [
    { key: "text", label: "Text", type: "string" },
    { key: "fontSize", label: "Font size", type: "number", min: 4 },
    { key: "fontWeight", label: "Weight", type: "select", options: ["300", "400", "600", "700", "800"] },
    { key: "fill", label: "Color", type: "color" },
    { key: "lineHeight", label: "Line height", type: "number", min: 0.8, step: 0.05 },
    { key: "letterSpacing", label: "Letter spacing", type: "number", min: 0 },
  ],
  bounds(props: TextProps): { w: number; h: number } {
    if (!measureCtx) {
      measureCtx = document.createElement("canvas").getContext("2d");
    }
    let w = 0;
    const lines = props.text.split("\n");
    if (measureCtx) {
      measureCtx.font = `${props.fontWeight} ${props.fontSize}px ${props.fontFamily}`;
      for (const line of lines) {
        const textWidth =
          measureCtx.measureText(line).width + props.letterSpacing * Math.max(0, line.length - 1);
        w = Math.max(w, textWidth);
      }
    }
    return { w, h: lines.length * props.fontSize * props.lineHeight };
  },
  draw(frame: FrameContext, props: TextProps, transform: Transform): void {
    const { ctx } = frame;
    const lines = props.text.split("\n");
    const lh = props.fontSize * props.lineHeight;
    const totalHeight = lh * lines.length;

    ctx.save();
    ctx.font = `${props.fontWeight} ${props.fontSize}px ${props.fontFamily}`;
    ctx.fillStyle = props.fill;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";

    let y: number;
    if (transform.anchor === "center") {
      y = -totalHeight / 2 + lh / 2;
    } else {
      y = lh / 2;
    }

    for (const line of lines) {
      if (props.letterSpacing > 0) {
        const metrics = ctx.measureText(line);
        let startX: number;
        if (transform.anchor === "center") {
          startX = -(metrics.width + props.letterSpacing * (line.length - 1)) / 2;
        } else {
          startX = 0;
        }
        let cursorX = startX;
        for (const ch of line) {
          ctx.fillText(ch, cursorX, y);
          cursorX += ctx.measureText(ch).width + props.letterSpacing;
        }
      } else {
        drawLine(ctx, line, y, transform.anchor, "center");
      }
      y += lh;
    }
    ctx.restore();
  },
};
