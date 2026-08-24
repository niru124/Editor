import type { Asset } from "@vedit/schema";
import { useEditor } from "../store";

/**
 * Timeline media caches: per-asset filmstrip frames for video clips and
 * decoded peak arrays for audio waveforms. Generated lazily off the main
 * flow; every finished artifact bumps the store so open clip blocks repaint.
 */

export const FILMSTRIP_TILES = 12;

export interface Filmstrip {
  /** Source-time (seconds) each captured frame represents. */
  times: number[];
  urls: string[];
}

export const filmstrips = new Map<string, Filmstrip>();
export const waveforms = new Map<string, Float32Array>();

const filmInflight = new Set<string>();
const waveInflight = new Set<string>();

function seek(el: HTMLVideoElement, t: number): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (!settled) {
        settled = true;
        el.removeEventListener("seeked", done);
        resolve();
      }
    };
    el.addEventListener("seeked", done);
    window.setTimeout(done, 1500);
    try {
      el.currentTime = t;
    } catch {
      done();
    }
  });
}

function grabFrame(el: HTMLVideoElement): string {
  const c = document.createElement("canvas");
  c.width = 160;
  c.height = Math.max(1, Math.round((160 * el.videoHeight) / Math.max(1, el.videoWidth)));
  const cx = c.getContext("2d");
  if (!cx) return "";
  cx.drawImage(el, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.55);
}

/** Captures evenly spaced frames across a video's source duration. */
export async function ensureFilmstrip(asset: Asset): Promise<void> {
  if (
    asset.type !== "video" ||
    filmstrips.has(asset.id) ||
    filmInflight.has(asset.id)
  ) {
    return;
  }
  filmInflight.add(asset.id);
  try {
    const el = document.createElement("video");
    el.muted = true;
    el.playsInline = true;
    el.preload = "auto";
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };
      el.onloadeddata = done;
      el.onerror = done;
      window.setTimeout(done, 8000);
      el.src = asset.src;
      el.load();
    });
    if (el.error || el.videoWidth === 0) return;

    const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : (asset.duration ?? 5);
    const times: number[] = [];
    const urls: string[] = [];
    for (let i = 0; i < FILMSTRIP_TILES; i++) {
      const t = (dur * (i + 0.5)) / FILMSTRIP_TILES;
      await seek(el, t);
      const url = grabFrame(el);
      if (!url) break;
      times.push(t);
      urls.push(url);
      useEditor.getState().bump();
    }
    if (urls.length > 0) filmstrips.set(asset.id, { times, urls });
  } catch {
    /* best effort */
  } finally {
    filmInflight.delete(asset.id);
  }
}

let audioCtx: AudioContext | null = null;

/** Decodes an audio asset into fixed-length absolute-peak buckets. */
export async function ensureWaveform(asset: Asset): Promise<void> {
  if (
    asset.type !== "audio" ||
    waveforms.has(asset.id) ||
    waveInflight.has(asset.id)
  ) {
    return;
  }
  waveInflight.add(asset.id);
  try {
    audioCtx ??= new AudioContext();
    const response = await fetch(asset.src);
    const buffer = await audioCtx.decodeAudioData(await response.arrayBuffer());
    const data = buffer.getChannelData(0);
    const buckets = Math.min(600, Math.max(60, Math.floor(data.length / 256)));
    const per = Math.max(1, Math.floor(data.length / buckets));
    const peaks = new Float32Array(buckets);
    for (let b = 0; b < buckets; b++) {
      let peak = 0;
      const from = b * per;
      const to = Math.min(data.length, from + per);
      for (let i = from; i < to; i += 2) {
        const abs = Math.abs(data[i]!);
        if (abs > peak) peak = abs;
      }
      peaks[b] = peak;
    }
    waveforms.set(asset.id, peaks);
    useEditor.getState().bump();
  } catch {
    /* best effort — clips fall back to a flat bar */
  } finally {
    waveInflight.delete(asset.id);
  }
}
