import type { BuiltinShape } from "@vedit/plugins-core";

/**
 * User-imported SVG shapes ("My SVGs") — persisted in localStorage so they
 * survive reloads permanently, like My Styles for text. Raw markup is kept
 * verbatim (colors are part of the SVG); only minimal sanity checks run on
 * load.
 */

export interface CustomShape {
  id: string;
  name: string;
  svg: string;
}

const STORAGE_KEY = "vedit.shapes.custom";
export const MAX_CUSTOM_SHAPES = 40;

export function loadCustomShapes(): CustomShape[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (s): s is CustomShape =>
        !!s &&
        typeof s === "object" &&
        typeof (s as CustomShape).id === "string" &&
        typeof (s as CustomShape).name === "string" &&
        typeof (s as CustomShape).svg === "string" &&
        (s as CustomShape).svg.includes("<svg")
    );
  } catch {
    return [];
  }
}

export function persistCustomShapes(list: CustomShape[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, MAX_CUSTOM_SHAPES)));
  } catch {
    // Quota (SVGs can be large): keep them in memory for this session.
  }
}

export function makeCustomShape(name: string, svg: string): CustomShape | null {
  const markup = svg.trim();
  if (!markup.includes("<svg")) return null;
  return {
    id: `cshape-${Math.random().toString(36).slice(2, 9)}`,
    name: name.trim() || "My SVG",
    svg: markup,
  };
}

/** Width/height aspect from the viewBox (fallback 1) for default clip size. */
export function svgAspect(svg: string): number {
  const m = svg.match(/viewBox\s*=\s*["']\s*[\d.]+\s+[\d.]+\s+([\d.]+(?:e[-+]?\d+)?)\s+([\d.]+(?:e[-+]?\d+)?)\s*["']/i);
  const w = Number(m?.[1]);
  const h = Number(m?.[2]);
  if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) return w / h;
  return 1;
}

/** Data-URL for safe <img> previews (no inline markup in the panel DOM). */
export function svgPreviewUrl(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export type ShapeRef = { kind: "builtin"; shape: BuiltinShape } | { kind: "custom"; shape: CustomShape };
