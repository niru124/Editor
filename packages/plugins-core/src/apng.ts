import * as UPNG from "upng-js";

/**
 * Animated PNG support: chunk detection, decoding (via upng-js) and a
 * per-asset frame registry the `image.apng` element reads from.
 *
 * The app owns the decode lifecycle (import + project reload) and registers
 * drawable frames here; the plugin picks the frame purely from
 * `localTime`, so playback/scrubbing/export stay deterministic. Until frames
 * are registered the element paints nothing (filmstrip pattern).
 */

export interface ApngFrames {
  width: number;
  height: number;
  /** Drawable frames (canvases in the app), all natural-size. */
  frames: CanvasImageSource[];
  /** Per-frame delay in ms. */
  delays: number[];
  /** Total loop length in ms. */
  total: number;
}

export interface DecodedApng {
  width: number;
  height: number;
  delays: number[];
  /** Raw RGBA pixels per frame (Uint8Array), natural-size. */
  frames: Uint8Array[];
  /** 0 = loop forever, as authored. */
  numPlays: number;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** True when the bytes are a PNG carrying an acTL (animation) chunk. */
export function detectApng(bytes: Uint8Array): boolean {
  if (bytes.length < 8) return false;
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return false;
  }
  // Walk chunks: [len u32][type 4][data len][crc 4] — look for acTL.
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let off = 8;
  while (off + 8 <= bytes.length) {
    const len = view.getUint32(off);
    const type = String.fromCharCode(
      bytes[off + 4]!,
      bytes[off + 5]!,
      bytes[off + 6]!,
      bytes[off + 7]!
    );
    if (type === "acTL") return true;
    if (type === "IDAT") return false; // acTL must precede the first IDAT
    off += 12 + len;
  }
  return false;
}

/** Decode an APNG into raw RGBA frames + delays. Throws on plain PNGs. */
export function decodeApng(bytes: Uint8Array): DecodedApng {
  const img = UPNG.decode(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  );
  const tabs = (img as unknown as { tabs?: { acTL?: { num_frames: number; num_plays: number } } })
    .tabs;
  const acTL = tabs?.acTL;
  if (!acTL) {
    throw new Error("Not an animated PNG (no acTL chunk)");
  }
  const frameObjs = (img as unknown as { frames?: { delay?: number }[] }).frames ?? [];
  const delays = frameObjs.map((f) => Math.max(1, f.delay ?? 100));
  const frames = (UPNG.toRGBA8(img) as ArrayBuffer[]).map((buf) => new Uint8Array(buf));
  return {
    width: img.width,
    height: img.height,
    delays,
    frames,
    numPlays: acTL.num_plays ?? 0,
  };
}

const registry = new Map<string, ApngFrames>();

export function registerApng(assetId: string, frames: ApngFrames): void {
  registry.set(assetId, frames);
}

export function isApngAsset(assetId: string): boolean {
  return registry.has(assetId);
}

/** Total loop length in ms, or null when the asset has no registered APNG. */
export function apngTotalMs(assetId: string): number | null {
  return registry.get(assetId)?.total ?? null;
}

export interface ApngFrameRef {
  src: CanvasImageSource;
  index: number;
}

/** Frame for a clip-local time; loops over the authored delays forever. */
export function getApngFrame(assetId: string, localTimeSec: number): ApngFrameRef | null {
  const entry = registry.get(assetId);
  if (!entry || entry.frames.length === 0) return null;
  let t = (localTimeSec * 1000) % Math.max(1, entry.total);
  for (let i = 0; i < entry.delays.length; i++) {
    const d = entry.delays[i]!;
    if (t < d || i === entry.delays.length - 1) {
      return { src: entry.frames[Math.min(i, entry.frames.length - 1)]!, index: i };
    }
    t -= d;
  }
  return null;
}
