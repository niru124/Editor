import type { ElementPlugin, FrameContext, Transform } from "@vedit/engine";

export interface CircleProps {
  radius: number;
  fill: string;
}

export const circlePlugin: ElementPlugin<CircleProps> = {
  id: "shape.circle",
  label: "Circle",
  defaults: {
    radius: 120,
    fill: "#f59e0b",
  },
  fields: [
    { key: "radius", label: "Radius", type: "number", min: 1 },
    { key: "fill", label: "Fill", type: "color" },
  ],
  bounds(props: CircleProps): { w: number; h: number } {
    return { w: props.radius * 2, h: props.radius * 2 };
  },
  draw(frame: FrameContext, props: CircleProps, transform: Transform): void {
    const { ctx } = frame;
    ctx.save();
    ctx.beginPath();
    if (transform.anchor === "center") {
      ctx.arc(0, 0, props.radius, 0, Math.PI * 2);
    } else {
      ctx.arc(props.radius, props.radius, props.radius, 0, Math.PI * 2);
    }
    ctx.fillStyle = props.fill;
    ctx.fill();
    ctx.restore();
  },
};
