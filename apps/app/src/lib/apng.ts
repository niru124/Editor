import {
  decodeApng,
  detectApng,
  isApngAsset,
  registerApng,
} from "@vedit/plugins-core";
import type { Asset } from "@vedit/schema";
import { useEditor } from "../store";

/**
 * Animated PNG lifecycle for the app: detect at import, decode frames into
 * drawable canvases, and register them with the `image.apng` plugin.
 *
 * Frames live in the plugin registry (in-memory). Assets persist as data
 * URLs, so frames re-decode on project load — `ensureApngFrames` is called
 * from the import path and the thumbs/load warm-up, painting a
 * "decoding animation…" placeholder until ready (filmstrip pattern).
 */

const inflight = new Set<string>();

/** True when the asset's bytes are an animated PNG. */
export async function fileIsApng(source: File | Blob): Promise<boolean> {
  try {
    const bytes = new Uint8Array(await source.arrayBuffer());
    return detectApng(bytes);
  } catch {
    return false;
  }
}

/** Decode + register frames for an asset. Returns true when it's an APNG. */
export async function ensureApngFrames(asset: Asset): Promise<boolean> {
  if (isApngAsset(asset.id)) return true;
  if (inflight.has(asset.id)) return false;
  inflight.add(asset.id);
  try {
    const res = await fetch(asset.src);
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (!detectApng(bytes)) return false;
    const decoded = decodeApng(bytes);
    const frames = decoded.frames.map((rgba) => {
      const canvas = document.createElement("canvas");
      canvas.width = decoded.width;
      canvas.height = decoded.height;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.putImageData(
          new ImageData(new Uint8ClampedArray(rgba), decoded.width, decoded.height),
          0,
          0
        );
      }
      return canvas;
    });
    registerApng(asset.id, {
      width: decoded.width,
      height: decoded.height,
      frames,
      delays: decoded.delays,
      total: decoded.delays.reduce((s, d) => s + d, 0),
    });
    useEditor.setState((s) => ({ rev: s.rev + 1 }));
    return true;
  } catch (e) {
    console.warn(`[vedit] APNG decode failed for "${asset.name ?? asset.id}":`, e);
    return false;
  } finally {
    inflight.delete(asset.id);
  }
}

/** Warm up every image asset that is an animated PNG (project load path). */
export async function ensureAllApngFrames(): Promise<void> {
  const project = useEditor.getState().project;
  if (!project) return;
  let any = false;
  for (const asset of project.assets) {
    if (asset.type !== "image") continue;
    if (await ensureApngFrames(asset)) any = true;
  }
  if (any) useEditor.getState().bump();
}
