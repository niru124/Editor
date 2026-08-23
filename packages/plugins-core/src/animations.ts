import type { AnimationGroup, AnimationPlugin } from "@vedit/engine";
import { evalCurveNorm } from "@vedit/engine";

type Empty = Record<string, never>;

export const fadeIn: AnimationPlugin<Empty> = {
  id: "anim.fadeIn",
  label: "Fade in",
  group: "quick",
  defaults: {},
  apply(p, _params, target) {
    target.opacity *= p;
  },
};

export const appear: AnimationPlugin<Empty> = {
  id: "anim.appear",
  label: "Appear",
  group: "quick",
  defaults: {},
  apply() {},
};

export const popIn: AnimationPlugin<{ from: number }> = {
  id: "anim.popIn",
  label: "Pop in",
  group: "quick",
  amount: { key: "from", label: "Zoom from", min: 0.05, max: 0.95, step: 0.05 },
  defaults: { from: 0.3 },
  apply(p, params, target) {
    const c1 = 1.70158;
    const p3 = p - 1;
    const back = 1 + p3 * p3 * ((c1 + 1) * p3 + c1);
    target.scale *= params.from + (1 - params.from) * back;
    target.opacity *= Math.min(1, p * 3);
  },
};

export const revolveIn: AnimationPlugin<{ angle: number; from: number }> = {
  id: "anim.revolveIn",
  label: "Revolve in",
  group: "quick",
  amount: { key: "angle", label: "Spin", min: 90, max: 720, step: 45, unit: "°" },
  defaults: { angle: 180, from: 0.4 },
  apply(p, params, target) {
    target.rotation += -params.angle * (1 - p);
    target.scale *= params.from + (1 - params.from) * p;
    target.opacity *= p;
  },
};

export interface SlideParams {
  distance: number;
}

function slide(
  id: string,
  label: string,
  group: AnimationGroup,
  dx: number,
  dy: number,
  exit: boolean
): AnimationPlugin<SlideParams> {
  return {
    id,
    label,
    group,
    amount: { key: "distance", label: "Distance", min: 0, max: 400, step: 5, unit: "px" },
    defaults: { distance: 120 },
    apply(p, params, target) {
      if (exit) {
        target.x += dx * params.distance * p;
        target.y += dy * params.distance * p;
        target.opacity *= 1 - p;
      } else {
        target.x += dx * params.distance * (1 - p);
        target.y += dy * params.distance * (1 - p);
        target.opacity *= Math.min(1, p * 2);
      }
    },
  };
}

// Entry slides start displaced by (dx,dy) * distance and settle at 0;
// "up" means rising from below, so its vector points down (+y).
export const slideInLeft = slide("anim.slideInLeft", "Slide in left", "in", -1, 0, false);
export const slideInRight = slide("anim.slideInRight", "Slide in right", "in", 1, 0, false);
export const slideInUp = slide("anim.slideInUp", "Slide in up", "in", 0, 1, false);
export const slideInDown = slide("anim.slideInDown", "Slide in down", "in", 0, -1, false);
export const slideOutLeft = slide("anim.slideOutLeft", "Slide out left", "out", -1, 0, true);
export const slideOutRight = slide("anim.slideOutRight", "Slide out right", "out", 1, 0, true);
export const slideOutUp = slide("anim.slideOutUp", "Slide out up", "out", 0, -1, true);
export const slideOutDown = slide("anim.slideOutDown", "Slide out down", "out", 0, 1, true);

export const scaleIn: AnimationPlugin<{ from: number }> = {
  id: "anim.scaleIn",
  label: "Scale in",
  group: "in",
  amount: { key: "from", label: "Zoom from", min: 0.05, max: 1, step: 0.05 },
  defaults: { from: 0.6 },
  apply(p, params, target) {
    target.scale *= params.from + (1 - params.from) * p;
    target.opacity *= Math.min(1, p * 2);
  },
};

export const fadeOut: AnimationPlugin<Empty> = {
  id: "anim.fadeOut",
  label: "Fade out",
  group: "out",
  defaults: {},
  apply(p, _params, target) {
    target.opacity *= 1 - p;
  },
};

export const scaleOut: AnimationPlugin<{ to: number }> = {
  id: "anim.scaleOut",
  label: "Scale out",
  group: "out",
  amount: { key: "to", label: "Zoom to", min: 0.05, max: 0.95, step: 0.05 },
  defaults: { to: 0.2 },
  apply(p, params, target) {
    target.scale *= 1 - (1 - params.to) * p;
    target.opacity *= 1 - p;
  },
};

export const spinOut: AnimationPlugin<{ degrees: number }> = {
  id: "anim.spinOut",
  label: "Spin out",
  group: "out",
  amount: { key: "degrees", label: "Spin", min: 90, max: 1080, step: 90, unit: "°" },
  defaults: { degrees: 360 },
  apply(p, params, target) {
    target.rotation += params.degrees * p;
    target.scale *= 1 - 0.7 * p;
    target.opacity *= 1 - p;
  },
};

export const pulse: AnimationPlugin<{ amount: number }> = {
  id: "anim.pulse",
  label: "Pulse",
  group: "loop",
  loop: true,
  amount: { key: "amount", label: "Depth", min: 0.01, max: 0.5, step: 0.01 },
  defaults: { amount: 0.08 },
  apply(p, params, target) {
    target.scale *= 1 + params.amount * Math.sin(p * Math.PI * 2);
  },
};

export const wave: AnimationPlugin<{ amount: number }> = {
  id: "anim.wave",
  label: "Wave",
  group: "loop",
  loop: true,
  amount: { key: "amount", label: "Height", min: 1, max: 40, step: 1, unit: "px" },
  defaults: { amount: 8 },
  apply(p, params, target) {
    target.y += params.amount * Math.sin(p * Math.PI * 4);
    target.rotation += 2 * Math.sin(p * Math.PI * 4);
  },
};

export const swing: AnimationPlugin<{ degrees: number }> = {
  id: "anim.swing",
  label: "Swing",
  group: "loop",
  loop: true,
  amount: { key: "degrees", label: "Angle", min: 2, max: 90, step: 2, unit: "°" },
  defaults: { degrees: 10 },
  apply(p, params, target) {
    target.rotation += params.degrees * Math.sin(p * Math.PI * 2);
  },
};

export const shimmer: AnimationPlugin<Empty> = {
  id: "anim.shimmer",
  label: "Shimmer",
  group: "loop",
  loop: true,
  defaults: {},
  apply(p, _params, target) {
    const s = 0.5 + 0.5 * Math.sin(p * Math.PI * 2);
    target.opacity *= 0.65 + 0.35 * s;
    target.scale *= 1 + 0.02 * s;
  },
};

export const bounceLoop: AnimationPlugin<{ height: number }> = {
  id: "anim.bounce",
  label: "Bounce",
  group: "loop",
  loop: true,
  amount: { key: "height", label: "Height", min: 2, max: 120, step: 2, unit: "px" },
  defaults: { height: 20 },
  apply(p, params, target) {
    target.y -= params.height * Math.abs(Math.sin(p * Math.PI * 2));
  },
};

export const spinLoop: AnimationPlugin<{ degrees: number }> = {
  id: "anim.spinLoop",
  label: "Spin",
  group: "loop",
  loop: true,
  amount: { key: "degrees", label: "Turns", min: 90, max: 1440, step: 90, unit: "°" },
  defaults: { degrees: 360 },
  apply(p, params, target) {
    target.rotation += params.degrees * p;
  },
};

export interface CustomAnimParams {
  curves: Record<string, { keys: { t: number; v: number; easing?: string }[] }>;
}

export const customAnim: AnimationPlugin<CustomAnimParams> = {
  id: "anim.custom",
  label: "Custom (graph)",
  group: "custom",
  defaults: { curves: {} },
  apply(p, params, target) {
    const curves = params.curves ?? {};
    if (curves.x) target.x += evalCurveNorm(curves.x.keys, p);
    if (curves.y) target.y += evalCurveNorm(curves.y.keys, p);
    if (curves.rotation) target.rotation += evalCurveNorm(curves.rotation.keys, p);
    if (curves.scale) target.scale *= evalCurveNorm(curves.scale.keys, p);
    if (curves.opacity) {
      const o = evalCurveNorm(curves.opacity.keys, p);
      target.opacity *= Math.max(0, Math.min(1, o));
    }
  },
};

export const allAnimations = [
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
];
