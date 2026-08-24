import type { Asset } from "@vedit/schema";
import { renderer } from "./render";
import { findClip, useEditor } from "../store";

/**
 * Background-noise reduction for audio clips.
 *
 * Offline spectral gating: STFT (1024/256 Hann), per-bin noise-floor
 * tracking (exponential min-follower), oversubtracted spectral subtraction
 * scaled by a 0–100% strength slider, Wiener-style gain flooring to avoid
 * musical noise, ISTFT overlap-add, WAV re-encode.
 *
 * The processed variant replaces playback only — the original asset src is
 * never touched, and lowering the strength always re-bakes from the source,
 * so artifacts never compound.
 */

const FRAME = 1024;
const HOP = 256;
const GAIN_FLOOR = 0.06;

export interface ProcessedKey {
  /** Cache key in the AssetStore: `${assetId}#nr${percent}`. */
  key: string;
}

export function processedAudioKey(assetId: string, percent: number): string {
  return `${assetId}#nr${percent}`;
}

// --- FFT -----------------------------------------------------------------

function fft(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i]!;
      re[i] = re[j]!;
      re[j] = t;
      t = im[i]!;
      im[i] = im[j]!;
      im[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const ang = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < half; k++) {
        const c = Math.cos(ang * k);
        const s = Math.sin(ang * k);
        const ar = re[i + k]!;
        const ai = im[i + k]!;
        const br = re[i + k + half]!;
        const bi = im[i + k + half]!;
        const vr = br * c - bi * s;
        const vi = br * s + bi * c;
        re[i + k] = ar + vr;
        im[i + k] = ai + vi;
        re[i + k + half] = ar - vr;
        im[i + k + half] = ai - vi;
      }
    }
  }
}

function inverseFftInPlace(re: Float32Array, im: Float32Array): void {
  fft(im, re);
  const inv = 1 / re.length;
  for (let i = 0; i < re.length; i++) {
    re[i] = re[i]! * inv;
    im[i] = im[i]! * inv;
  }
}

// --- Core (pure, unit-testable) -------------------------------------------

/** Processes every channel; learns the noise profile from the quietest frames only. */
export function denoiseChannels(
  channels: Float32Array[],
  sampleRate: number,
  strength: number
): Float32Array[] {
  const s = Math.max(0, Math.min(2, strength));
  if (s <= 0.001) return channels.map((c) => c.slice());
  void sampleRate;

  const bins = FRAME / 2 + 1;
  const window = new Float32Array(FRAME);
  for (let i = 0; i < FRAME; i++) {
    window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FRAME - 1));
  }

  // Frame grid shared by all channels (channels are processed independently
  // but the noise-profile selection uses the first channel's energy).
  const first = channels[0]!;
  const frames = Math.max(1, Math.ceil((first.length - FRAME) / HOP) + 1);
  const offs = new Int32Array(frames);
  const rms = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    const off = Math.min(f * HOP, Math.max(0, first.length - FRAME));
    offs[f] = off;
    let acc = 0;
    for (let i = 0; i < FRAME; i++) acc += (first[off + i] ?? 0) ** 2;
    rms[f] = Math.sqrt(acc / FRAME);
  }

  // Noise-only candidates: the quietest ~15% of frames. If the clip has no
  // dynamic contrast (one steady signal throughout — e.g. constant tone or
  // wall-to-wall music), any profile we learn IS the content, so refuse.
  const sorted = rms.slice().sort();
  const threshold = (sorted[Math.floor(sorted.length * 0.15)] ?? 0) * 1.25;
  const p10 = sorted[Math.floor(sorted.length * 0.1)] ?? 0;
  const p90 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.9))] ?? 0;
  const contrast = (p90 - p10) / Math.max(p90, 1e-9);
  let profileFrames = 0;
  for (let f = 0; f < frames; f++) if (rms[f]! <= threshold) profileFrames++;
  if (
    profileFrames < Math.max(4, Math.floor(frames * 0.02)) ||
    contrast < 0.15
  ) {
    return channels.map((c) => c.slice());
  }

  const prof = new Float32Array(bins);
  const re = new Float32Array(FRAME);
  const im = new Float32Array(FRAME);
  for (let f = 0; f < frames; f++) {
    if (rms[f]! > threshold) continue;
    const off = offs[f]!;
    for (let i = 0; i < FRAME; i++) {
      re[i] = (first[off + i] ?? 0) * (window[i] ?? 0);
      im[i] = 0;
    }
    fft(re, im);
    for (let b = 0; b < bins; b++) {
      prof[b] = (prof[b] ?? 0) + Math.hypot(re[b]!, im[b]!);
    }
  }
  for (let b = 0; b < bins; b++) prof[b] = (prof[b] ?? 0) / profileFrames;

  return channels.map((input) => {
    const out = new Float32Array(input.length);
    const wsum = new Float32Array(input.length);
    const gain = new Float32Array(bins).fill(1);

    for (let f = 0; f < frames; f++) {
      const off = offs[f]!;
      for (let i = 0; i < FRAME; i++) {
        re[i] = (input[off + i] ?? 0) * (window[i] ?? 0);
        im[i] = 0;
      }
      fft(re, im);

      for (let b = 0; b < bins; b++) {
        const mag = Math.hypot(re[b]!, im[b]!);
        // Wiener-style power-domain gain: deep cuts near the noise floor,
        // transparent for well-above-floor content. Past 100% the floor
        // itself opens downward — up to full digital silence at 200%.
        const r = (prof[b] ?? 0) / Math.max(mag, 1e-9);
        const k = 1 + 9 * s;
        const floor = s <= 1 ? GAIN_FLOOR : Math.max(0, GAIN_FLOOR * (2 - s) / 1);
        const g = Math.max(floor, 1 - k * r * r);
        const ng = g * 0.65 + (gain[b] ?? 1) * 0.35; // temporal smoothing
        gain[b] = ng;
        re[b] = re[b]! * ng;
        im[b] = im[b]! * ng;
      }

      // Mirror conjugate-symmetric spectrum before the inverse transform.
      for (let b = 1; b < FRAME / 2; b++) {
        re[FRAME - b] = re[b]!;
        im[FRAME - b] = -im[b]!;
      }
      im[0] = 0;
      inverseFftInPlace(re, im);

      for (let i = 0; i < FRAME; i++) {
        const w = window[i]!;
        const idx = off + i;
        out[idx] = (out[idx] ?? 0) + re[i]! * w;
        wsum[idx] = (wsum[idx] ?? 0) + w * w;
      }
    }
    for (let i = 0; i < out.length; i++) {
      out[i] = wsum[i]! > 1e-6 ? out[i]! / wsum[i]! : 0;
    }
    return out;
  });
}

// --- WAV encoding ----------------------------------------------------------

export function encodeWav(channels: Float32Array[], sampleRate: number): Blob {
  const numCh = channels.length;
  const frames = channels[0]?.length ?? 0;
  const bytesPerSample = 2;
  const dataSize = frames * numCh * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeStr = (off: number, str: string): void => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numCh, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numCh * bytesPerSample, true);
  view.setUint16(32, numCh * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);
  let off = 44;
  for (let i = 0; i < frames; i++) {
    for (let ch = 0; ch < numCh; ch++) {
      const v = Math.max(-1, Math.min(1, channels[ch]![i] ?? 0));
      view.setInt16(off, v < 0 ? v * 0x8000 : v * 0x7fff, true);
      off += 2;
    }
  }
  return new Blob([buffer], { type: "audio/wav" });
}

// --- App-level orchestration -----------------------------------------------

const inflight = new Set<string>();

export function isProcessingAudio(key: string): boolean {
  return inflight.has(key);
}

async function decodeToChannels(src: string): Promise<{ channels: Float32Array[]; sampleRate: number }> {
  const response = await fetch(src);
  const buf = await response.arrayBuffer();
  const ctx = new AudioContext();
  try {
    const decoded = await ctx.decodeAudioData(buf);
    const channels: Float32Array[] = [];
    for (let ch = 0; ch < decoded.numberOfChannels; ch++) {
      channels.push(decoded.getChannelData(ch).slice());
    }
    return { channels, sampleRate: decoded.sampleRate };
  } finally {
    void ctx.close();
  }
}

/**
 * Builds (once) the noise-reduced variant of an asset at the given strength
 * percent and registers it in the AssetStore under its cache key.
 */
export async function ensureProcessedAudio(
  asset: Asset,
  percent: number,
  onComplete?: () => void
): Promise<void> {
  const key = processedAudioKey(asset.id, percent);
  if (percent <= 0 || renderer.assets.getAudio(key) || inflight.has(key)) return;
  inflight.add(key);
  useEditor.getState().bump();
  try {
    const { channels, sampleRate } = await decodeToChannels(asset.src);
    const processed = denoiseChannels(channels, sampleRate, percent / 100);
    const url = URL.createObjectURL(encodeWav(processed, sampleRate));
    await renderer.assets.loadAudio(key, url);
    useEditor.getState().bump();
    onComplete?.();
  } catch (e) {
    console.warn("[vedit] noise reduction failed:", e);
  } finally {
    inflight.delete(key);
    useEditor.getState().bump();
  }
}

/** Re-bakes processed variants for every clip carrying a denoise setting. */
export async function ensureAllProcessedAudio(): Promise<void> {
  const project = useEditor.getState().project;
  if (!project) return;
  const jobs: Promise<void>[] = [];
  for (const track of project.tracks) {
    for (const clip of track.clips) {
      if (clip.plugin !== "audio.basic") continue;
      const pct = Math.round(Number(clip.props.denoise ?? 0) * 100);
      if (pct <= 0) continue;
      const asset = project.assets.find((a) => a.id === clip.props.assetId);
      if (asset) jobs.push(ensureProcessedAudio(asset, pct));
    }
  }
  await Promise.all(jobs);
}

/** Convenience for the properties panel: resolve asset for the selected clip. */
export function selectedClipAsset(): Asset | undefined {
  const st = useEditor.getState();
  if (!st.project || !st.selectedClipId) return undefined;
  const found = findClip(st.project, st.selectedClipId);
  const assetId = typeof found?.clip.props.assetId === "string" ? found.clip.props.assetId : "";
  return st.project.assets.find((a) => a.id === assetId);
}
