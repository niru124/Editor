import type { ElementPlugin, FrameContext, Transform } from "@vedit/engine";
import { paintWithBlur, type BlurProps } from "./blur.js";

export interface VideoProps extends BlurProps {
  assetId: string;
  width: number;
  height: number;
  /** Offset (seconds) into the source where playback begins — advanced when the clip head is trimmed away. */
  sourceIn?: number;
  /** Playback rate multiplier (1 = normal). */
  speed?: number;
  /** Corner radius in px for rounded-corner clipping. */
  radius?: number;
  /**
   * Clip audio level; 1 = 100%, may exceed 1 for boost (WebAudio gain).
   * Defaults to 0 (muted) — raise it to hear the video's own sound.
   */
  volume?: number;
  /** Seconds of linear audio fade from silence at the clip's head. */
  fadeIn?: number;
  /** Seconds of linear audio fade to silence at the clip's tail. */
  fadeOut?: number;
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

function audioEnvelope(localTime: number, clipDuration: number, fadeIn: number, fadeOut: number): number {
  // Fade envelope only; the base volume is applied on top so boosts (>100%)
  // keep their headroom while fades still ramp from true silence.
  let v = 1;
  const fi = Math.max(0, fadeIn);
  const fo = Math.max(0, fadeOut);
  if (fi > 0 && localTime < fi) v *= localTime / fi;
  if (fo > 0 && localTime > clipDuration - fo) {
    v *= Math.max(0, (clipDuration - localTime) / fo);
  }
  return v;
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

export const videoPlugin: ElementPlugin<VideoProps> = {
  id: "video.basic",
  label: "Video",
  defaults: {
    assetId: "",
    width: 0,
    height: 0,
    sourceIn: 0,
    speed: 1,
    radius: 0,
    volume: 0,
    fadeIn: 0,
    fadeOut: 0,
  },
  fields: [
    { key: "assetId", label: "Asset id", type: "string" },
    { key: "width", label: "Width", type: "number", min: 0 },
    { key: "height", label: "Height", type: "number", min: 0 },
    { key: "sourceIn", label: "Source in (s)", type: "number", min: 0 },
    { key: "speed", label: "Speed", type: "number", min: 0.25, step: 0.05 },
    { key: "radius", label: "Radius", type: "number", min: 0 },
    { key: "volume", label: "Volume", type: "number", min: 0, max: 2, step: 0.05 },
    { key: "fadeIn", label: "Fade in (s)", type: "number", min: 0, step: 0.1 },
    { key: "fadeOut", label: "Fade out (s)", type: "number", min: 0, step: 0.1 },
  ],
  bounds(props: VideoProps): { w: number; h: number } {
    return { w: props.width, h: props.height };
  },
  draw(frame: FrameContext, props: VideoProps, transform: Transform): void {
    const { ctx, assets, localTime } = frame;
    const video = assets.getVideo(props.assetId);

    // Cropped? Paint only the visible window — radius and geometry then
    // reference the cropped frame, not the original full source.
    const win = frame.cropWindow;
    const fullW = props.width || video?.videoWidth || 640;
    const fullH = props.height || video?.videoHeight || 360;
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

    if (video && video.readyState >= 2) {
      const dur = Number.isFinite(video.duration) ? video.duration : 0;
      const sourceIn = Math.max(0, props.sourceIn ?? 0);
      const speed = Math.max(0.0625, props.speed ?? 1);
      const target = Math.min(localTime * speed + sourceIn, Math.max(sourceIn, dur - 0.001));
      const volume = Math.max(0, Math.min(2, props.volume ?? 0));
      const env = audioEnvelope(
        localTime,
        frame.clipDuration,
        props.fadeIn ?? 0,
        props.fadeOut ?? 0
      );

      // Clip audio: unmute only while audible — the element stays muted at
      // load (autoplay-safe) and while scrubbed/paused, exactly like the
      // audio plugin's element handling.
      const audible = volume > 0 && frame.playing && frame.trackAudible !== false;
      video.muted = !audible;
      const gain = assets.audioGain(video);
      if (gain) {
        gain.gain.value = audible ? Math.max(0, volume * env) : 0;
        video.volume = 1;
      } else {
        video.volume = audible ? clamp01(Math.min(1, volume) * env) : 0;
      }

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
      const paintFrame = (c: CanvasRenderingContext2D): void => {
        if (win) {
          // Props-space crop → natural video pixels before sampling.
          const kx = (video.videoWidth || fullW) / fullW;
          const ky = (video.videoHeight || fullH) / fullH;
          c.drawImage(
            video,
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
          c.drawImage(video, 0, 0, w, h);
        }
      };
      paintWithBlur(ctx, w, h, props, paintFrame);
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
