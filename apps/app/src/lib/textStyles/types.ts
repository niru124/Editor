import type { CSSProperties } from "react";

/**
 * Styled text presets for the left-bar Text panel.
 *
 * Each preset carries a stable `id` that is stored on the clip
 * (`props.styleId`) so a future iteration can attach per-text *animations*
 * on top of styles (right-dock section) without migrating data.
 *
 * One file per family lives next to this interface; `index.ts` assembles
 * the registry. Add new presets to the family file they belong to.
 */

export interface TextPreset {
  id: string;
  name: string;
  category:
    | "Basic"
    | "Outline"
    | "Neon & Glow"
    | "Gradient"
    | "Caption"
    | "Fun"
    | "Thumbnail"
    | "Canva FX"
    | "My Styles"
    | "Plugins";
  props: Record<string, unknown>;
  /** Close HTML/CSS approximation for the panel card preview. */
  preview: CSSProperties;
  /** Optional initial rotation (degrees) applied to the clip. */
  rotation?: number;
  /**
   * Resolve an image asset at insert time (selected image clip's asset,
   * else the most recently imported image) and fill the glyphs with it
   * via the renderer's knockout composite (`props.fillImageAssetId`).
   */
  imageFill?: boolean;
}

/** Shared font stacks so previews and canvas renders stay consistent. */
export const SANS = "Inter, system-ui, sans-serif";
export const BLACK = "'Arial Black', 'Archivo Black', Impact, sans-serif";
export const IMPACT = "Impact, Haettenschweiler, 'Arial Narrow Bold', sans-serif";
export const SERIF = "Georgia, 'Times New Roman', serif";
export const MONO = "'Courier New', ui-monospace, monospace";
export const SCRIPT = "'Segoe Script', 'Brush Script MT', 'Comic Sans MS', cursive";
export const ROUNDED = "'Arial Rounded MT Bold', 'Baloo 2', Verdana, sans-serif";
export const MARKER = "'Segoe Print', 'Bradley Hand', 'Comic Sans MS', cursive";
