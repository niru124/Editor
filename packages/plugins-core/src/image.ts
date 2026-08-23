import type { ElementPlugin, FrameContext, Transform } from "@vedit/engine";

export interface ImageProps {
  assetId: string;
  width: number;
  height: number;
}

export const imagePlugin: ElementPlugin<ImageProps> = {
  id: "image.basic",
  label: "Image",
  defaults: {
    assetId: "",
    width: 400,
    height: 300,
  },
  fields: [
    { key: "assetId", label: "Asset id", type: "string" },
    { key: "width", label: "Width", type: "number", min: 1 },
    { key: "height", label: "Height", type: "number", min: 1 },
  ],
  bounds(props: ImageProps): { w: number; h: number } {
    return { w: props.width, h: props.height };
  },
  draw(frame: FrameContext, props: ImageProps, transform: Transform): void {
    const { ctx, assets } = frame;
    const img = assets.getImage(props.assetId);

    let w = props.width || (img?.naturalWidth ?? 1);
    let h = props.height || (img?.naturalHeight ?? 1);

    const ox = transform.anchor === "center" ? -w / 2 : 0;
    const oy = transform.anchor === "center" ? -h / 2 : 0;

    ctx.save();
    ctx.translate(ox, oy);

    if (img && img.naturalWidth > 0) {
      ctx.drawImage(img, 0, 0, w, h);
    } else {
      ctx.strokeStyle = "#f38ba8";
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.strokeRect(0, 0, w, h);
      ctx.setLineDash([]);
      ctx.font = "16px system-ui, sans-serif";
      ctx.fillStyle = "#f38ba8";
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText(`missing asset: ${props.assetId || "(none)"}`, 8, 8);
    }
    ctx.restore();
  },
};
