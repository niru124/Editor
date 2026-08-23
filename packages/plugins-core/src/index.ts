import type { Registry } from "@vedit/engine";
import { fadeIn, fadeOut, popOut, scaleIn, slideIn } from "./animations.js";
import { circlePlugin } from "./circle.js";
import { imagePlugin } from "./image.js";
import { rectPlugin } from "./rect.js";
import { textPlugin } from "./text.js";
import { videoPlugin } from "./video.js";

export { textPlugin, type TextProps } from "./text.js";
export { rectPlugin, type RectProps } from "./rect.js";
export { circlePlugin, type CircleProps } from "./circle.js";
export { imagePlugin, type ImageProps } from "./image.js";
export { videoPlugin, type VideoProps } from "./video.js";
export { fadeIn, fadeOut, slideIn, scaleIn, popOut } from "./animations.js";

export function registerCorePlugins(registry: Registry): void {
  registry.registerElement(textPlugin);
  registry.registerElement(rectPlugin);
  registry.registerElement(circlePlugin);
  registry.registerElement(imagePlugin);
  registry.registerElement(videoPlugin);

  registry.registerAnimation(fadeIn);
  registry.registerAnimation(fadeOut);
  registry.registerAnimation(slideIn);
  registry.registerAnimation(scaleIn);
  registry.registerAnimation(popOut);
}
