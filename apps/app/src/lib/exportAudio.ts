import type { Clip, Project } from "@vedit/schema";
import { renderer } from "./render";
import { ensureProcessedAudio, processedAudioKey } from "./noise";

/** Common mix rate for export (Opus/AAC both accept 48 kHz). */
export const MIX_RATE = 48000;

export interface MixedAudio {
  sampleRate: number;
  left: Float32Array;
  right: Float32Array;
  durationSec: number;
}

export interface DecodedSource {
  channels: Float32Array[];
  duration: number;
}

export interface AudioDecoder {
  decode(url: string): Promise<DecodedSource>;
}

export const browserDecoder: AudioDecoder = {
  async decode(url: string): Promise<DecodedSource> {
    const res = await fetch(url);
    const bytes = await res.arrayBuffer();
    // OfflineAudioContext resamples to its own rate on decode.
    const ctx = new OfflineAudioContext(1, 1, MIX_RATE);
    const buf = await ctx.decodeAudioData(bytes);
    const channels: Float32Array[] = [];
    for (let c = 0; c < buf.numberOfChannels; c++) {
      // Keep views into the decoded AudioBuffer instead of copying each
      // channel. Export only reads from them, and this halves the peak
      // memory of the audio mix on long timelines.
      channels.push(buf.getChannelData(c));
    }
    return { channels, duration: buf.duration };
  },
};

/** Linear fade envelope — mirrors the audio plugin's playback envelope. */
export function fadeEnvelope(localTime: number, clipDuration: number, fadeIn: number, fadeOut: number): number {
  let v = 1;
  const fi = Math.max(0, fadeIn);
  const fo = Math.max(0, fadeOut);
  if (fi > 0 && localTime < fi) v *= localTime / fi;
  if (fo > 0 && localTime > clipDuration - fo) {
    v *= Math.max(0, (clipDuration - localTime) / fo);
  }
  return v;
}

function sampleLinear(channel: Float32Array, pos: number): number {
  if (pos <= 0) return channel[0] ?? 0;
  const i = Math.floor(pos);
  if (i >= channel.length - 1) return channel[channel.length - 1] ?? 0;
  const frac = pos - i;
  return (channel[i] ?? 0) * (1 - frac) + (channel[i + 1] ?? 0) * frac;
}

export interface ClipRenderParams {
  start: number;
  duration: number;
  sourceIn: number;
  speed: number;
  volume: number;
  fadeIn: number;
  fadeOut: number;
}

/** Read the mix parameters for a clip exactly as playback interprets them. */
export function clipRenderParams(clip: Clip): ClipRenderParams {
  const isVideo = clip.plugin === "video.basic";
  return {
    start: Math.max(0, clip.start),
    duration: clip.duration,
    sourceIn: Math.max(0, Number(clip.props.sourceIn ?? 0)),
    speed: Math.max(0.0625, Number(clip.props.speed ?? 1)),
    volume: Math.max(0, Math.min(2, Number(clip.props.volume ?? (isVideo ? 0 : 1)))),
    fadeIn: Math.max(0, Number(clip.props.fadeIn ?? 0)),
    fadeOut: Math.max(0, Number(clip.props.fadeOut ?? 0)),
  };
}

/**
 * Mix one clip's contribution into a stereo window covering samples
 * `[windowStart, windowStart + targetL.length)`. Accumulates in place.
 *
 * Working window-by-window means the export never allocates a master buffer
 * for the whole timeline (which would be ~384 KB per second of audio).
 */
export function mixClipWindow(
  targetL: Float32Array,
  targetR: Float32Array,
  windowStart: number,
  source: DecodedSource,
  params: ClipRenderParams,
  sampleRate: number
): void {
  const left = source.channels[0];
  if (!left || left.length === 0) return;
  const right = source.channels[1] ?? left;
  const speed = Math.max(0.0625, params.speed);
  const volume = Math.max(0, Math.min(2, params.volume));
  if (volume <= 0) return;
  const clipStartSample = Math.max(0, Math.floor(params.start * sampleRate));
  const clipEndSample = Math.ceil((params.start + params.duration) * sampleRate);
  const from = Math.max(windowStart, clipStartSample);
  const to = Math.min(windowStart + targetL.length, clipEndSample);
  for (let n = from; n < to; n++) {
    const localTime = n / sampleRate - params.start;
    const srcPos = (params.sourceIn + localTime * speed) * sampleRate;
    if (srcPos < 0 || srcPos >= left.length) continue;
    const gain = volume * fadeEnvelope(localTime, params.duration, params.fadeIn, params.fadeOut);
    if (gain <= 0) continue;
    const i = n - windowStart;
    targetL[i] = (targetL[i] ?? 0) + sampleLinear(left, srcPos) * gain;
    targetR[i] = (targetR[i] ?? 0) + sampleLinear(right, srcPos) * gain;
  }
}

function clipAudioUrl(project: Project, clip: Clip): string | null {
  const assetId = typeof clip.props.assetId === "string" ? clip.props.assetId : "";
  if (!assetId) return null;
  const pct = Math.round(Math.max(0, Math.min(2, Number(clip.props.denoise ?? 0))) * 100);
  const el =
    (pct > 0 ? renderer.assets.getAudio(processedAudioKey(assetId, pct)) : undefined) ??
    renderer.assets.getAudio(assetId);
  if (el && el.currentSrc) return el.currentSrc;
  // Fallback: raw asset bytes (decoder handles data: URLs too).
  return project.assets?.find((a) => a.id === assetId)?.src ?? null;
}

/** Collect the playable URL for every audible clip. */
async function audibleClipUrls(project: Project): Promise<{ clip: Clip; url: string }[]> {
  const clips: { clip: Clip; url: string }[] = [];
  const anySolo = project.tracks.some((t) => t.solo && !t.hidden && !t.muted);
  for (const track of project.tracks) {
    // Muted / solo-suppressed / hidden tracks contribute no audio.
    if (track.muted || track.hidden || (anySolo && !track.solo)) continue;
    for (const clip of track.clips) {
      const isVideo = clip.plugin === "video.basic";
      if (clip.plugin !== "audio.basic" && !isVideo) continue;
      const defaultVolume = isVideo ? 0 : 1;
      if (Math.max(0, Math.min(2, Number(clip.props.volume ?? defaultVolume))) <= 0) continue;
      // Make sure denoised variants are baked before we read them (audio only).
      const assetId = typeof clip.props.assetId === "string" ? clip.props.assetId : "";
      const asset = project.assets?.find((a) => a.id === assetId);
      const pct = !isVideo ? Math.round(Math.max(0, Math.min(2, Number(clip.props.denoise ?? 0))) * 100) : 0;
      if (asset && pct > 0) {
        try {
          await ensureProcessedAudio(asset, pct);
        } catch {
          /* fall back to the raw source below */
        }
      }
      const url = clipAudioUrl(project, clip);
      if (url) clips.push({ clip, url });
    }
  }
  return clips;
}

export interface DecodedClip {
  clip: Clip;
  source: DecodedSource;
}

/**
 * Decode every audible clip so the encoder can stream windows across them.
 * Sources are kept as views into their decoded buffers (no per-channel copy).
 */
export async function decodeTimelineAudio(
  project: Project,
  decoder: AudioDecoder = browserDecoder
): Promise<DecodedClip[]> {
  const decoded: DecodedClip[] = [];
  for (const { clip, url } of await audibleClipUrls(project)) {
    try {
      decoded.push({ clip, source: await decoder.decode(url) });
    } catch (e) {
      console.warn(`[vedit] export: skipping undecodable audio (${String(clip.props.assetId ?? "?")}):`, e);
    }
  }
  return decoded;
}

/**
 * Offline mix of every audible clip: audio.basic tracks plus video.basic
 * clips opted in via volume > 0 (video clips start muted). Honors volume
 * (incl. boost), speed, sourceIn trims, fades and baked noise-reduction
 * variants. Returns null when there is nothing audible to mix.
 *
 * Kept for callers that want the whole mix at once; the export path uses
 * `decodeTimelineAudio` + `mixClipWindow` to avoid the full-length buffers.
 */
export async function mixTimelineAudio(
  project: Project,
  durationSec: number,
  decoder: AudioDecoder = browserDecoder
): Promise<MixedAudio | null> {
  const clips = await decodeTimelineAudio(project, decoder);
  if (clips.length === 0) return null;

  const totalSamples = Math.max(1, Math.ceil(durationSec * MIX_RATE));
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);
  for (const { clip, source } of clips) {
    mixClipWindow(left, right, 0, source, clipRenderParams(clip), MIX_RATE);
  }
  // Hard-clip to valid PCM range (matches element distortion character).
  for (let n = 0; n < totalSamples; n++) {
    left[n] = Math.max(-1, Math.min(1, left[n] ?? 0));
    right[n] = Math.max(-1, Math.min(1, right[n] ?? 0));
  }
  return { sampleRate: MIX_RATE, left, right, durationSec };
}
