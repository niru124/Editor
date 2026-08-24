import { initWasm, Resvg } from "@resvg/resvg-wasm";
import wasmUrl from "@resvg/resvg-wasm/index_bg.wasm?url";
import type { SvgRasterizer } from "@vedit/plugins-core";

/**
 * resvg-wasm–backed SVG rasterizer for the shape plugin.
 *
 * WASM initializes lazily at boot; until it's ready the plugin falls back to
 * the browser Blob→Image decode path. Once ready, markup shapes render
 * synchronously (no blank first frame, deterministic across browsers) by
 * writing resvg's RGBA pixels straight into the raster canvas.
 */

let ready = false;
let starting: Promise<void> | null = null;

export function initSvgRaster(): Promise<void> {
  if (ready) return Promise.resolve();
  starting ??= (async () => {
    try {
      await initWasm(fetch(wasmUrl));
      ready = true;
      console.info("[vedit] resvg SVG rasterizer ready");
    } catch (e) {
      console.warn("[vedit] resvg unavailable — using browser SVG decode:", e);
    }
  })();
  return starting;
}

export const rasterizeSync: SvgRasterizer = (markup, _w, _h, canvas) => {
  if (!ready) return false;
  try {
    const resvg = new Resvg(markup, {
      fitTo: { mode: "width", value: canvas.width },
    });
    const image = resvg.render();
    const pixels = image.pixels as unknown as Uint8Array | undefined;
    if (!pixels || image.width === 0 || image.height === 0) return false;
    const tmp = document.createElement("canvas");
    tmp.width = image.width;
    tmp.height = image.height;
    const tctx = tmp.getContext("2d");
    if (!tctx) return false;
    tctx.putImageData(
      new ImageData(new Uint8ClampedArray(pixels), image.width, image.height),
      0,
      0
    );
    const ctx = canvas.getContext("2d");
    if (!ctx) return false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // Cover-fit: fitTo width fixes the scale on one axis; the other covers.
    const s = Math.max(canvas.width / image.width, canvas.height / image.height);
    ctx.drawImage(
      tmp,
      (canvas.width - image.width * s) / 2,
      (canvas.height - image.height * s) / 2,
      image.width * s,
      image.height * s
    );
    return true;
  } catch {
    return false;
  }
};
