import type { ElementPlugin, FrameContext, Transform } from "@vedit/engine";

export interface RectProps {
  width: number;
  height: number;
  fill: string;
  radius: number;
}

function roundedRectPath(ctx: CanvasRenderingContext2D, w: number, h: number, r: number): void {
  const radius = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  ctx.beginPath();
  ctx.moveTo(radius, 0);
  ctx.lineTo(w - radius, 0);
  ctx.quadraticCurveTo(w, 0, w, radius);
  ctx.lineTo(w, h - radius);
  ctx.quadraticCurveTo(w, h, w - radius, h);
  ctx.lineTo(radius, h);
  ctx.quadraticCurveTo(0, h, 0, h - radius);
  ctx.lineTo(0, radius);
  ctx.quadraticCurveTo(0, 0, radius, 0);
  ctx.closePath();
}

export const rectPlugin: ElementPlugin<RectProps> = {
  id: "shape.rect",
  label: "Rectangle",
  defaults: {
    width: 400,
    height: 240,
    fill: "#3b82f6",
    radius: 0,
  },
  fields: [
    { key: "width", label: "Width", type: "number", min: 1 },
    { key: "height", label: "Height", type: "number", min: 1 },
    { key: "fill", label: "Fill", type: "color" },
    { key: "radius", label: "Corner radius", type: "number", min: 0 },
  ],
  bounds(props: RectProps): { w: number; h: number } {
    return { w: props.width, h: props.height };
  },
  draw(frame: FrameContext, props: RectProps, transform: Transform): void {
    const { ctx } = frame;
    const ox = transform.anchor === "center" ? -props.width / 2 : 0;
    const oy = transform.anchor === "center" ? -props.height / 2 : 0;
    ctx.save();
    ctx.translate(ox, oy);
    ctx.fillStyle = props.fill;
    roundedRectPath(ctx, props.width, props.height, props.radius);
    ctx.fill();
    ctx.restore();
  },
};
