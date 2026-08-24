/**
 * Preset registry for the Text panel — one file per family, assembled here.
 * See ./types.ts for the TextPreset contract and ./presets-canva.ts for the
 * effect-preset conventions (imageFill, echo).
 */
import type { TextPreset } from "./types";
import { listPluginPresets } from "../userPlugins";
import { BASIC_PRESETS } from "./presets-basic";
import { OUTLINE_PRESETS } from "./presets-outline";
import { GLOW_PRESETS } from "./presets-glow";
import { GRADIENT_PRESETS } from "./presets-gradient";
import { CAPTION_PRESETS } from "./presets-caption";
import { FUN_PRESETS } from "./presets-fun";
import { THUMBNAIL_PRESETS } from "./presets-thumbnail";
import { CANVA_PRESETS } from "./presets-canva";

export type { TextPreset } from "./types";
export {
  SANS,
  BLACK,
  IMPACT,
  SERIF,
  MONO,
  SCRIPT,
  ROUNDED,
  MARKER,
} from "./types";

export const TEXT_PRESETS: TextPreset[] = [
  ...BASIC_PRESETS,
  ...OUTLINE_PRESETS,
  ...GLOW_PRESETS,
  ...GRADIENT_PRESETS,
  ...CAPTION_PRESETS,
  ...FUN_PRESETS,
  ...THUMBNAIL_PRESETS,
  ...CANVA_PRESETS,
];

export function getTextPreset(id: string): TextPreset | undefined {
  return (
    TEXT_PRESETS.find((p) => p.id === id) ??
    listPluginPresets().find((p) => p.id === id)
  );
}

export const TEXT_CATEGORIES: TextPreset["category"][] = [
  "Basic",
  "Outline",
  "Neon & Glow",
  "Gradient",
  "Caption",
  "Fun",
  "Thumbnail",
  "Canva FX",
];
