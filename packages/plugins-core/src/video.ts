import type { ElementPlugin, FrameContext, Transform } from "@vedit/engine";

export interface VideoProps {
  assetId: string;
  width: number;
  height: number;
  /** Offset (seconds) into the source where playback begins — advanced when the clip head is trimmed away. */
  sourceIn?: number;
  /** Playback rate multiplier (1 = normal). */
  speed?: number;
}

export const videoPlugin: ElementPlugin<VideoProps> = {
  id: "video.basic",
  label: "Video",
  defaults: {
    assetId: "",
    width: 0,
    height: 0,
    sourceIn: 0,
    speed: 1,
  },
  fields: [
    { key: "assetId", label: "Asset id", type: "string" },
    { key: "width", label: "Width", type: "number", min: 0 },
    { key: "height", label: "Height", type: "number", min: 0 },
    { key: "sourceIn", label: "Source in (s)", type: "number", min: 0 },
    { key: "speed", label: "Speed", type: "number", min: 0.25, step: 0.05 },
  ],
  bounds(props: VideoProps): { w: number; h: number } {
    return { w: props.width, h: props.height };
  },
  draw(frame: FrameContext, props: VideoProps, transform: Transform): void {
    const { ctx, assets, localTime } = frame;
    const video = assets.getVideo(props.assetId);

    let w = props.width || video?.videoWidth || 640;
    let h = props.height || video?.videoHeight || 360;

    const ox = transform.anchor === "center" ? -w / 2 : 0;
    const oy = transform.anchor === "center" ? -h / 2 : 0;

    ctx.save();
    ctx.translate(ox, oy);

    if (video && video.readyState >= 2) {
      const dur = Number.isFinite(video.duration) ? video.duration : 0;
      const sourceIn = Math.max(0, props.sourceIn ?? 0);
      const speed = Math.max(0.0625, props.speed ?? 1);
      const target = Math.min(localTime * speed + sourceIn, Math.max(sourceIn, dur - 0.001));

      if (frame.playing) {
        video.playbackRate = speed;
        if (video.paused) {
          try {
            video.currentTime = target;
          } catch {
            video.currentTime = video.currentTime;
          }
          void video.play().catch(() => undefined);
        } else if (dur > 0 && Math.abs(video.currentTime - target) > 0.2) {
          try {
            video.currentTime = target;
          } catch {
            video.currentTime = video.currentTime;
          }
        }
      } else {
        video.pause();
        const drift = Math.abs(video.currentTime - target);
        if (
          dur > 0 &&
          !video.seeking &&
          drift > 1 / 15 &&
          video.seekable.length > 0
        ) {
          try {
            video.currentTime = target;
          } catch {
            video.currentTime = video.currentTime;
          }
        }
      }
      ctx.drawImage(video, 0, 0, w, h);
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
      const reason =
        video === undefined
          ? `missing asset ${props.assetId || "(none)"}`
          : video.error
            ? `undecodable (${video.error.message})`
            : `decoding... (readyState ${video.readyState})`;
      ctx.fillText(reason, 8, 8);
    }
    ctx.restore();
  },
};
