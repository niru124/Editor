import type { ElementPlugin, FrameContext } from "@vedit/engine";
import svgpath from "svgpath";
import svgBounds from "svg-path-bounds";
import { STOCK_SVGS } from "./stockSvgs.js";

/**
 * Generic SVG shape element (`shape.svg`).
 *
 * Two sources:
 * - `props.path` — a built-in path (viewBox 0 0 100 100, absolute M/L/Z
 *   commands) traced natively on the canvas and filled with `props.fill`:
 *   crisp at any scale, no rasterization, fully deterministic.
 * - `props.svg` — raw SVG markup (stock + user-imported), rasterized
 *   offscreen at 2× via Blob→Image and blitted. Loading is async; the draw
 *   paints nothing for that frame and the render loop picks the raster up
 *   on the next one. Border controls (color/thickness/border-only) apply to
 *   markup too: an injected `<style>` overrides strokes before rasterizing.
 *
 * `props.fill` recolors native paths; markup keeps its own colors unless a
 * border override is active.
 */

export interface SvgShapeProps {
  /** Built-in path data (absolute M/L/C/Z, viewBox 0 0 100 100). */
  path?: string;
  /** Raw SVG markup for user-imported shapes. */
  svg?: string;
  /** Fill color. */
  fill: string;
  /** Border color; falls back to the fill color when unset. */
  strokeColor?: string;
  /** Border thickness in on-screen px (0 = no border). */
  strokeWidth: number;
  /** Stroke the outline only, no fill. */
  strokeOnly: boolean;
  width: number;
  height: number;
}

export interface BuiltinShape {
  id: string;
  name: string;
  /** Native path (viewBox 0 0 100 100, absolute M/L/C/Z) — fillable. */
  path?: string;
  /** Raw SVG markup — renders through the raster path, border-controllable. */
  svg?: string;
}

/**
 * Rescale a path so its geometry exactly fills the 0–100 × 0–100 box (the
 * freecut shapes invariant: path bounds ≡ declared size, so selection boxes
 * hug the visible shape).
 *
 * Built on svgpath + svg-path-bounds so ANY path syntax normalizes — arcs,
 * relative commands, shorthand letters — and the bbox is the true curve
 * bounds (Béziers sampled, not control-point approximated). Output is
 * canonical absolute M/L/C/Z, which the native canvas tracer handles.
 */
export function normalizeShapePath(d: string): string {
  try {
    const [minX, minY, maxX, maxY] = svgBounds(d);
    if (![minX, minY, maxX, maxY].every(Number.isFinite) || maxX <= minX || maxY <= minY) {
      return d;
    }
    const transformed = svgpath(d)
      .translate(-minX, -minY)
      .scale(100 / (maxX - minX), 100 / (maxY - minY))
      .abs()
      .unshort()
      .unarc()
      .toString();
    return toMLCZ(transformed).trim();
  } catch {
    return d;
  }
}

/** Rewrite remaining H/V commands as L (svgpath leaves them after abs()). */
function toMLCZ(d: string): string {
  const tokens = d.match(/[A-Za-z]|-?\d*\.?\d+(?:e[-+]?\d+)?/gi) ?? [];
  const out: string[] = [];
  let i = 0;
  let cmd = "";
  let cx = 0;
  let cy = 0;
  while (i < tokens.length) {
    const token = tokens[i]!;
    if (/^[A-Za-z]$/.test(token)) {
      cmd = token.toUpperCase();
      i++;
      if (cmd === "Z") {
        out.push("Z");
        continue;
      }
    }
    const take = cmd === "C" ? 6 : cmd === "Q" ? 4 : cmd === "H" || cmd === "V" ? 1 : 2;
    const nums: number[] = [];
    for (let k = 0; k < take; k++) {
      nums.push(Number(tokens[i++]));
    }
    if (cmd === "H") {
      cx = nums[0]!;
      out.push("L", String(cx), String(cy));
    } else if (cmd === "V") {
      cy = nums[0]!;
      out.push("L", String(cx), String(cy));
    } else if (cmd === "Q") {
      // Quadratic → cubic: C1 = P0 + ⅔(P1−P0), C2 = P2 + ⅔(P1−P2).
      const x1 = cx + (2 / 3) * (nums[0]! - cx);
      const y1 = cy + (2 / 3) * (nums[1]! - cy);
      const x2 = nums[2]! + (2 / 3) * (nums[0]! - nums[2]!);
      const y2 = nums[3]! + (2 / 3) * (nums[1]! - nums[3]!);
      cx = nums[2]!;
      cy = nums[3]!;
      out.push("C", String(Math.round(x1 * 100) / 100), String(Math.round(y1 * 100) / 100), String(Math.round(x2 * 100) / 100), String(Math.round(y2 * 100) / 100), String(cx), String(cy));
    } else if (cmd === "M") {
      out.push("M", ...nums.map((n) => String(Math.round(n * 100) / 100)));
      cx = nums[0]!;
      cy = nums[1]!;
      cmd = "L";
    } else {
      if (cmd === "C") {
        cx = nums[4]!;
        cy = nums[5]!;
      } else if (cmd === "L") {
        cx = nums[0]!;
        cy = nums[1]!;
      }
      out.push(cmd, ...nums.map((n) => String(Math.round(n * 100) / 100)));
    }
  }
  return out.join(" ");
}

const SHAPE_DEFS: (BuiltinShape & { path: string })[] = [
  { id: "triangle", name: "Triangle", path: "M50 5 L95 95 L5 95 Z" },
  { id: "diamond", name: "Diamond", path: "M50 3 L97 50 L50 97 L3 50 Z" },
  { id: "pentagon", name: "Pentagon", path: "M50 3 L97 38 L79 95 L21 95 L3 38 Z" },
  { id: "hexagon", name: "Hexagon", path: "M25 5 L75 5 L98 50 L75 95 L25 95 L2 50 Z" },
  {
    id: "star",
    name: "Star",
    path: "M50 5 L61 38 L98 38 L68 59 L79 92 L50 71 L21 92 L32 59 L2 38 L39 38 Z",
  },
  {
    id: "heart",
    name: "Heart",
    path: "M50 88 C20 62 5 45 5 28 C5 12 18 4 30 4 C39 4 46 9 50 17 C54 9 61 4 70 4 C82 4 95 12 95 28 C95 45 80 62 50 88 Z",
  },
  {
    id: "arrow-right",
    name: "Arrow",
    path: "M5 38 L60 38 L60 15 L95 50 L60 85 L60 62 L5 62 Z",
  },
  {
    id: "speech-bubble",
    name: "Speech Bubble",
    path: "M10 10 L90 10 L90 70 L45 70 L25 90 L25 70 L10 70 Z",
  },
  {
    id: "cross",
    name: "Cross",
    path: "M40 5 L60 5 L60 40 L95 40 L95 60 L60 60 L60 95 L40 95 L40 60 L5 60 L5 40 L40 40 Z",
  },
  {
    id: "burst",
    name: "Burst",
    path: "M50 2 L58 30 L85 15 L70 42 L98 50 L70 58 L85 85 L58 70 L50 98 L42 70 L15 85 L30 58 L2 50 L30 42 L15 15 L42 30 Z",
  },
];

/** Built-in shape library, normalized so geometry fills the 100×100 box. */
export const SVG_SHAPES: BuiltinShape[] = [
  ...SHAPE_DEFS.map((s) => ({ ...s, path: normalizeShapePath(s.path) })),
  ...STOCK_SVGS,
];

function escapeAttr(value: string): string {
  return value.replace(/"/g, "&quot;");
}

function buildPathMarkup(
  path: string,
  fill: string,
  border?: { color: string; width: number; only: boolean }
): string {
  const only = !!border?.only;
  const width = Math.max(0, border?.width ?? 0);
  const hasStroke = only || width > 0;
  const strokeColor = border?.color || fill;
  const fillAttr = only ? "none" : fill;
  const stroke = hasStroke
    ? ` stroke="${escapeAttr(strokeColor)}" stroke-width="${only && width <= 0 ? 2 : width}" stroke-linejoin="round"`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="${path}" fill="${escapeAttr(fillAttr)}"${stroke}/></svg>`;
}

/** Ensure a user SVG's root tag carries explicit sizing for rasterization. */
function ensureSized(markup: string): string {
  if (!/<svg[^>]*>/i.test(markup)) return markup;
  return markup.replace(/<svg([^>]*)>/i, (_m, attrs: string) => {
    let next = attrs;
    if (!/\swidth=/i.test(next)) next += ' width="100%"';
    if (!/\sheight=/i.test(next)) next += ' height="100%"';
    return `<svg${next}>`;
  });
}

export interface SvgBorderOverride {
  color?: string;
  width: number;
  only: boolean;
}

const SVG_PAINTABLE = "path, rect, circle, ellipse, polygon, polyline, line";

/**
 * Force border styling onto every paintable element of an SVG via an
 * injected <style> — presentation attributes and inline styles lose to
 * !important, so imported artwork recolors no matter how it was authored.
 * Only the requested properties are overridden; with nothing active the
 * markup passes through untouched.
 */
export function injectSvgBorder(markup: string, border: SvgBorderOverride): string {
  const decls: string[] = [];
  if (border.color) decls.push(`stroke: ${border.color} !important`);
  if (border.width > 0) {
    decls.push(`stroke-width: ${border.width}px !important`);
    decls.push("stroke-linejoin: round !important");
    decls.push("stroke-linecap: round !important");
  }
  if (border.only) decls.push("fill: none !important");
  if (decls.length === 0) return markup;
  const style = `<style>${SVG_PAINTABLE}{${decls.join(";")}}</style>`;
  if (/<svg[^>]*>/i.test(markup)) {
    return markup.replace(/<svg[^>]*>/i, (m) => `${m}${style}`);
  }
  return markup;
}

/**
 * Trace absolute M/L/C/Z path data with native canvas commands (C = cubic
 * Bézier → bezierCurveTo). Returns false for anything it can't represent
 * (arcs, quadratics, relative commands) so the caller can fall back to
 * rasterization.
 */
export function tracePath(ctx: CanvasRenderingContext2D, d: string): boolean {
  // Reject any command letter outside the supported set outright — the
  // tokenizer below skips non-matching characters, so unsupported commands
  // (A/Q/S/T/H/V and relatives) must fail before tracing starts.
  const letters = d.match(/[A-Za-z]/g) ?? [];
  if (!letters.every((l) => /^[MLCZmlcz]$/.test(l))) return false;
  const tokens = d.match(/[MLCZmlcz]|-?\d*\.?\d+(?:e[-+]?\d+)?/gi);
  if (!tokens) return false;
  let i = 0;
  let cmd = "";
  ctx.beginPath();
  while (i < tokens.length) {
    const token = tokens[i]!;
    if (/^[MLCZmlcz]$/.test(token)) {
      cmd = token;
      i++;
      if (cmd === "Z" || cmd === "z") {
        ctx.closePath();
        continue;
      }
    }
    if (cmd === "M" || cmd === "L") {
      const x = Number(tokens[i++]);
      const y = Number(tokens[i++]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
      if (cmd === "M") {
        ctx.moveTo(x, y);
        cmd = "L";
      } else {
        ctx.lineTo(x, y);
      }
    } else if (cmd === "C") {
      const x1 = Number(tokens[i++]);
      const y1 = Number(tokens[i++]);
      const x2 = Number(tokens[i++]);
      const y2 = Number(tokens[i++]);
      const x = Number(tokens[i++]);
      const y = Number(tokens[i++]);
      if (
        ![x1, y1, x2, y2, x, y].every((n) => Number.isFinite(n))
      ) {
        return false;
      }
      ctx.bezierCurveTo(x1, y1, x2, y2, x, y);
    } else {
      return false;
    }
  }
  return true;
}

interface RasterEntry {
  canvas: HTMLCanvasElement;
  ready: boolean;
}

/**
 * Optional external rasterizer (e.g. resvg-wasm registered by the app): when
 * it returns true the canvas is filled synchronously — no blank first frame
 * and no decode variance. Until registered/ready, ensureRaster falls back to
 * the browser Blob→Image decode path.
 */
export type SvgRasterizer = (
  markup: string,
  w: number,
  h: number,
  canvas: HTMLCanvasElement
) => boolean;

let externalRasterizer: SvgRasterizer | null = null;

export function setSvgRasterizer(fn: SvgRasterizer | null): void {
  externalRasterizer = fn;
}

/** Blit a full-shape raster, honoring the visible crop window (props space). */
function blitRaster(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  fullW: number,
  fullH: number,
  win: FrameContext["cropWindow"],
  x: number,
  y: number,
  w: number,
  h: number
): void {
  if (win) {
    // Raster pixels are 2× props size — rescale the source rect.
    const kx = canvas.width / fullW;
    const ky = canvas.height / fullH;
    ctx.drawImage(canvas, win.u0 * kx, win.v0 * ky, win.cw * kx, win.ch * ky, x, y, w, h);
  } else {
    ctx.drawImage(canvas, x, y, w, h);
  }
}

const rasterCache = new Map<string, RasterEntry>();
const MAX_RASTER = 24;

function ensureRaster(
  key: string,
  markup: string,
  w: number,
  h: number
): RasterEntry | undefined {
  const cached = rasterCache.get(key);
  if (cached) return cached;
  if (typeof Blob === "undefined" || typeof Image === "undefined" || typeof document === "undefined") {
    return undefined;
  }
  try {
    const scale = 2; // supersample so zooming stays crisp
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.ceil(w * scale));
    canvas.height = Math.max(1, Math.ceil(h * scale));
    const entry: RasterEntry = { canvas, ready: false };
    rasterCache.set(key, entry);
    if (rasterCache.size > MAX_RASTER) {
      const oldest = rasterCache.keys().next().value;
      if (oldest !== undefined && oldest !== key) rasterCache.delete(oldest);
    }
    if (externalRasterizer && externalRasterizer(markup, w, h, canvas)) {
      entry.ready = true;
      return entry;
    }
    const blob = new Blob([markup], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const nw = img.naturalWidth || canvas.width;
        const nh = img.naturalHeight || canvas.height;
        const s = Math.max(canvas.width / nw, canvas.height / nh);
        ctx.drawImage(img, (canvas.width - nw * s) / 2, (canvas.height - nh * s) / 2, nw * s, nh * s);
      }
      entry.ready = true;
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      rasterCache.delete(key);
    };
    img.src = url;
    return entry;
  } catch {
    rasterCache.delete(key);
    return undefined;
  }
}

export { STOCK_SVGS } from "./stockSvgs.js";

export const shapeSvgPlugin: ElementPlugin<SvgShapeProps> = {
  id: "shape.svg",
  label: "Shape",
  defaults: {
    fill: "#cba6f7",
    strokeWidth: 0,
    strokeOnly: false,
    width: 320,
    height: 320,
  },
  bounds(props: SvgShapeProps): { w: number; h: number } {
    return { w: Math.max(1, props.width), h: Math.max(1, props.height) };
  },
  draw(frame, props: SvgShapeProps, transform): void {
    const { ctx } = frame;
    const fullW = props.width;
    const fullH = props.height;
    if (!(fullW > 0 && fullH > 0)) return;

    // Cropped? Paint only the visible window at element origin (image.ts
    // convention): geometry, borders and pivots then reference the cropped
    // frame, and crop handles move together with the content.
    const win = frame.cropWindow;
    const w = win ? win.cw : fullW;
    const h = win ? win.ch : fullH;
    const x = transform.anchor === "center" ? -w / 2 : 0;
    const y = transform.anchor === "center" ? -h / 2 : 0;

    // Built-ins: native path trace, crisp and synchronous. Path space is
    // 0–100 (normalized to fill the box) — scale to the props size so the
    // geometry exactly spans width×height and selection boxes hug the shape.
    if (props.path) {
      if (tracePath(ctx, props.path)) {
        ctx.save();
        ctx.translate(x, y);
        if (win) {
          ctx.beginPath();
          ctx.rect(0, 0, w, h);
          ctx.clip();
          ctx.translate(-win.u0, -win.v0);
        }
        ctx.scale(fullW / 100, fullH / 100);
        const sw = Math.max(0, props.strokeWidth ?? 0);
        if (!props.strokeOnly) {
          ctx.fillStyle = props.fill;
          ctx.fill();
        }
        if (props.strokeOnly || sw > 0) {
          // Thickness is authored in on-screen px at scale 1 — undo the
          // viewBox→size scale via the geometric mean of the axes.
          ctx.lineWidth = (sw > 0 ? sw : 2) * (100 / Math.sqrt(fullW * fullH));
          ctx.lineJoin = "round";
          ctx.strokeStyle = props.strokeColor || props.fill;
          ctx.stroke();
        }
        ctx.restore();
        return;
      }
      // Unparseable path data — rasterize the markup instead.
      const border = {
        color: props.strokeColor || "",
        width: props.strokeWidth ?? 0,
        only: !!props.strokeOnly,
      };
      const entry = ensureRaster(
        `path|${props.path}|${props.fill}|${border.color}|${border.width}|${border.only}|${Math.ceil(fullW)}x${Math.ceil(fullH)}`,
        buildPathMarkup(props.path, props.fill, border),
        fullW,
        fullH
      );
      if (entry?.ready) blitRaster(ctx, entry.canvas, fullW, fullH, win, x, y, w, h);
      return;
    }

    // Markup shapes (stock + user imports): async raster, painted once
    // decoded. Border controls inject a CSS override so they work on any
    // artwork regardless of baked-in colors.
    if (props.svg) {
      const border = {
        color:
          typeof props.strokeColor === "string" && props.strokeColor
            ? props.strokeColor
            : undefined,
        width: Math.max(0, props.strokeWidth ?? 0),
        only: !!props.strokeOnly,
      };
      const borderActive = border.only || border.width > 0 || border.color !== undefined;
      const effective = ensureSized(
        borderActive ? injectSvgBorder(props.svg, border) : props.svg
      );
      const entry = ensureRaster(
        `svg|${effective.length}|${hashString(effective)}|${Math.ceil(fullW)}x${Math.ceil(fullH)}`,
        effective,
        fullW,
        fullH
      );
      if (entry?.ready) blitRaster(ctx, entry.canvas, fullW, fullH, win, x, y, w, h);
    }
  },
};

function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  }
  return h;
}
