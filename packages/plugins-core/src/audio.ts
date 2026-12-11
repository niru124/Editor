import type { ElementPlugin, FrameContext, Transform } from "@vedit/engine";

export interface AudioProps {
  assetId: string;
  /** Output level; 1 = 100%, may exceed 1 for boost (WebAudio gain). */
  volume?: number;
  /** Playback rate multiplier (1 = normal). */
  speed?: number;
  /** Offset (seconds) into the source where playback begins — advanced when the clip head is trimmed away. */
  sourceIn?: number;
  /** Seconds of linear fade from silence at the clip's head. */
  fadeIn?: number;
  /** Seconds of linear fade to silence at the clip's tail. */
  fadeOut?: number;
  /** 0–2 background-noise-reduction strength (app consumes processed variant `${assetId}#nr${pct}`). */
  denoise?: number;
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

function envelopeVolume(frame: FrameContext, props: AudioProps): number {
  // Fade envelope only; the base volume is applied on top so boosts (>100%)
  // keep their headroom while fades still ramp from true silence.
  let v = 1;
  const fi = Math.max(0, props.fadeIn ?? 0);
  const fo = Math.max(0, props.fadeOut ?? 0);
  if (fi > 0 && frame.localTime < fi) v *= frame.localTime / fi;
  if (fo > 0 && frame.localTime > frame.clipDuration - fo) {
    v *= Math.max(0, (frame.clipDuration - frame.localTime) / fo);
  }
  return v;
}

export const audioPlugin: ElementPlugin<AudioProps> = {
  id: "audio.basic",
  label: "Audio",
  defaults: {
    assetId: "",
    volume: 1,
    speed: 1,
    sourceIn: 0,
    fadeIn: 0,
    fadeOut: 0,
  },
  fields: [
    { key: "assetId", label: "Asset id", type: "string" },
    { key: "volume", label: "Volume", type: "number", min: 0, max: 2, step: 0.05 },
    { key: "speed", label: "Speed", type: "number", min: 0.25, step: 0.05 },
    { key: "sourceIn", label: "Source in (s)", type: "number", min: 0 },
    { key: "fadeIn", label: "Fade in (s)", type: "number", min: 0, step: 0.1 },
    { key: "fadeOut", label: "Fade out (s)", type: "number", min: 0, step: 0.1 },
    { key: "denoise", label: "Noise reduction", type: "number", min: 0, max: 2, step: 0.05 },
  ],
  // No bounds(): the renderer's hit-test skips audio clips, so the canvas
  // stays click-through for sound-only clips.
  draw(frame: FrameContext, props: AudioProps, _transform: Transform): void {
    const pct = Math.round(Math.max(0, Math.min(1, props.denoise ?? 0)) * 100);
    const el =
      (pct > 0 ? frame.assets.getAudio(`${props.assetId}#nr${pct}`) : undefined) ??
      frame.assets.getAudio(props.assetId);
    if (!el) return;

    const dur = Number.isFinite(el.duration) ? el.duration : 0;
    const sourceIn = Math.max(0, props.sourceIn ?? 0);
    const speed = Math.max(0.0625, props.speed ?? 1);
    const target = Math.min(frame.localTime * speed + sourceIn, Math.max(sourceIn, dur - 0.001));
    const env = envelopeVolume(frame, props);
    const volume = Math.max(0, Math.min(2, props.volume ?? 1));
    const trackGain = frame.trackAudible === false ? 0 : 1;
    const gain = frame.assets.audioGain(el);
    if (gain) {
      // WebAudio path: full range including >100% boost.
      gain.gain.value = Math.max(0, volume * env * trackGain);
      el.volume = 1;
    } else {
      // Fallback without WebAudio: element cap at 100%.
      el.volume = clamp01(Math.min(1, volume) * env) * trackGain;
    }

    if (frame.playing) {
      el.playbackRate = speed;
      if (el.paused) {
        try {
          el.currentTime = target;
        } catch {
          /* ignore seek errors */
        }
        void el.play().catch(() => undefined);
      } else if (dur > 0 && Math.abs(el.currentTime - target) > 0.2) {
        try {
          el.currentTime = target;
        } catch {
          /* ignore seek errors */
        }
      }
    } else {
      el.pause();
      const drift = Math.abs(el.currentTime - target);
      if (
        dur > 0 &&
        !el.seeking &&
        drift > 1 / 15 &&
        el.seekable.length > 0
      ) {
        try {
          el.currentTime = target;
        } catch {
          /* ignore seek errors */
        }
      }
    }
  },
};
