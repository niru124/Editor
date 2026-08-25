import type { Registry } from "@vedit/engine";
import { audioPlugin } from "./audio.js";
import { allAnimations } from "./animations.js";
import { circlePlugin } from "./circle.js";
import { imagePlugin } from "./image.js";
import { rectPlugin } from "./rect.js";
import {
  bgAuroraPlugin,
  bgBubblesPlugin,
  bgCustomPlugin,
  bgGradientPlugin,
  bgStarsPlugin,
} from "./backgrounds.js";
import {
  registerCustomBackground,
  listCustomBackgrounds,
  getCustomBackground,
  resetCustomBackgrounds,
} from "./customBackgrounds.js";
import { shapeSvgPlugin, SVG_SHAPES } from "./shapeSvg.js";
import { textPlugin } from "./text.js";
import { videoPlugin } from "./video.js";
import { EFFECTS, EFFECT_PRESETS, effectInstancesFromPreset } from "./effects.js";

export { textPlugin, type TextProps } from "./text.js";
export {
  bgGradientPlugin,
  bgAuroraPlugin,
  bgBubblesPlugin,
  bgStarsPlugin,
  bgCustomPlugin,
  type BgGradientProps,
  type BgAuroraProps,
  type BgBubblesProps,
  type BgStarsProps,
  type BgCustomProps,
} from "./backgrounds.js";
export {
  registerCustomBackground,
  listCustomBackgrounds,
  getCustomBackground,
  resetCustomBackgrounds,
  type CustomBackground,
} from "./customBackgrounds.js";
export { paintWithBlur, type BlurProps } from "./blur.js";
export {
  shapeSvgPlugin,
  SVG_SHAPES,
  tracePath,
  injectSvgBorder,
  normalizeShapePath,
  setSvgRasterizer,
  type SvgShapeProps,
  type BuiltinShape,
  type SvgRasterizer,
} from "./shapeSvg.js";
export {
  listTextAnimPresets,
  getTextAnimPreset,
  type TextAnimEffect,
  type TextAnimSlot,
  type TextAnimOrder,
} from "./textAnim.js";
export {
  EFFECTS,
  EFFECT_PRESETS,
  effectInstancesFromPreset,
  type EffectPresetDef,
} from "./effects.js";
export { rectPlugin, type RectProps } from "./rect.js";
export { circlePlugin, type CircleProps } from "./circle.js";
export { imagePlugin, type ImageProps } from "./image.js";
export { videoPlugin, type VideoProps } from "./video.js";
export { audioPlugin, type AudioProps } from "./audio.js";
export {
  allAnimations,
  fadeIn,
  appear,
  popIn,
  revolveIn,
  slideInLeft,
  slideInRight,
  slideInUp,
  slideInDown,
  scaleIn,
  fadeOut,
  slideOutLeft,
  slideOutRight,
  slideOutUp,
  slideOutDown,
  scaleOut,
  spinOut,
  pulse,
  wave,
  swing,
  shimmer,
  bounceLoop,
  spinLoop,
  customAnim,
} from "./animations.js";

export function registerCorePlugins(registry: Registry): void {
  registry.registerElement(textPlugin);
  registry.registerElement(rectPlugin);
  registry.registerElement(circlePlugin);
  registry.registerElement(shapeSvgPlugin);
  registry.registerElement(bgGradientPlugin);
  registry.registerElement(bgAuroraPlugin);
  registry.registerElement(bgBubblesPlugin);
  registry.registerElement(bgStarsPlugin);
  registry.registerElement(bgCustomPlugin);
  registry.registerElement(imagePlugin);
  registry.registerElement(videoPlugin);
  registry.registerElement(audioPlugin);

  for (const anim of allAnimations) {
    registry.registerAnimation(anim);
  }

  for (const fx of EFFECTS) {
    registry.registerEffect(fx);
  }
}
