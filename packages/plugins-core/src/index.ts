import type { Registry, TransitionPlugin } from "@vedit/engine";
import { audioPlugin } from "./audio.js";
import { allAnimations } from "./animations.js";
import { circlePlugin } from "./circle.js";
import { imagePlugin } from "./image.js";
import { rectPlugin } from "./rect.js";
import { blurRegionPlugin } from "./blurRegion.js";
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
import {
  additiveDissolveTransition,
  bandWipeTransition,
  barnDoorTransition,
  blurDissolveTransition,
  centerWipeTransition,
  chromaticTransition,
  clockWipeTransition,
  crossIrisTransition,
  diamondIrisTransition,
  dissolveTransition,
  dipToColorDissolveTransition,
  fadeTransition,
  flipTransition,
  glitchTransition,
  heartShapeTransition,
  hexagonIrisTransition,
  irisTransition,
  nonAdditiveDissolveTransition,
  ovalIrisTransition,
  pentagonIrisTransition,
  pixelateTransition,
  radialWipeTransition,
  slideTransition,
  spiralWipeTransition,
  splitTransition,
  squareIrisTransition,
  starShapeTransition,
  triangleIrisTransition,
  venetianBlindWipeTransition,
  wipeTransition,
  xWipeTransition,
  fireTransition,
  filmBurnTransition,
  lightFlashTransition,
  zoomPunchTransition,
} from "./transitions.js";
import {
  listCustomTransitions,
  registerCustomTransition,
  resetCustomTransitions,
  wrapAsTransitionPlugin,
  customTransitionPluginId,
} from "./customTransitions.js";

/** All built-in transition presentations (freecut port). */
export const ALL_TRANSITIONS: TransitionPlugin[] = [
  fadeTransition,
  dissolveTransition,
  nonAdditiveDissolveTransition,
  additiveDissolveTransition,
  blurDissolveTransition,
  dipToColorDissolveTransition,
  slideTransition,
  flipTransition,
  barnDoorTransition,
  splitTransition,
  wipeTransition,
  centerWipeTransition,
  bandWipeTransition,
  venetianBlindWipeTransition,
  radialWipeTransition,
  clockWipeTransition,
  spiralWipeTransition,
  xWipeTransition,
  irisTransition,
  ovalIrisTransition,
  squareIrisTransition,
  diamondIrisTransition,
  triangleIrisTransition,
  pentagonIrisTransition,
  hexagonIrisTransition,
  starShapeTransition,
  heartShapeTransition,
  crossIrisTransition,
  glitchTransition,
  pixelateTransition,
  chromaticTransition,
  fireTransition,
  filmBurnTransition,
  lightFlashTransition,
  zoomPunchTransition,
];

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
  registerCustomTransition,
  listCustomTransitions,
  resetCustomTransitions,
  wrapAsTransitionPlugin,
  customTransitionPluginId,
  type CustomTransition,
} from "./customTransitions.js";
export {
  registerCustomAnimation,
  listCustomAnimations,
  getCustomAnimation,
  resetCustomAnimations,
  wrapAsAnimationPlugin,
  customAnimationPluginId,
  type CustomAnimation,
} from "./customAnimations.js";
export {
  registerCustomMotionPath,
  listCustomMotionPaths,
  getCustomMotionPath,
  resetCustomMotionPaths,
  type CustomMotionPath,
  type MotionPathWaypoint,
} from "./customMotionPaths.js";
export { rectPlugin, type RectProps } from "./rect.js";
export { blurRegionPlugin, type BlurRegionProps } from "./blurRegion.js";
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
  registry.registerElement(blurRegionPlugin);

  for (const anim of allAnimations) {
    registry.registerAnimation(anim);
  }

  for (const transition of ALL_TRANSITIONS) {
    registry.registerTransition(transition);
  }
}
