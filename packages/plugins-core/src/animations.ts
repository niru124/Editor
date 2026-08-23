import type { AnimationPlugin } from "@vedit/engine";

type Empty = Record<string, never>;
export const fadeIn: AnimationPlugin<Empty> = {
  id: "anim.fadeIn",
  label: "Fade in",
  defaults: {},
  apply(p, _params, target) {
    target.opacity *= p;
  },
};

export const fadeOut: AnimationPlugin<Empty> = {
  id: "anim.fadeOut",
  label: "Fade out",
  defaults: {},
  apply(p, _params, target) {
    target.opacity *= 1 - p;
  },
};

export interface SlideInParams {
  direction: "up" | "down" | "left" | "right";
  distance: number;
}

export const slideIn: AnimationPlugin<SlideInParams> = {
  id: "anim.slideIn",
  label: "Slide in",
  defaults: {
    direction: "up",
    distance: 60,
  },
  apply(p, params, target) {
    const offset = params.distance * (1 - p);
    switch (params.direction) {
      case "up":
        target.y += offset;
        break;
      case "down":
        target.y -= offset;
        break;
      case "left":
        target.x += offset;
        break;
      case "right":
        target.x -= offset;
        break;
    }
  },
};

export interface ScaleInParams {
  from: number;
}

export const scaleIn: AnimationPlugin<ScaleInParams> = {
  id: "anim.scaleIn",
  label: "Scale in",
  defaults: {
    from: 0.6,
  },
  apply(p, params, target) {
    target.scale *= params.from + (1 - params.from) * p;
  },
};

export interface PopOutParams {
  to: number;
}

export const popOut: AnimationPlugin<PopOutParams> = {
  id: "anim.popOut",
  label: "Pop out",
  defaults: {
    to: 0.5,
  },
  apply(p, params, target) {
    target.scale *= 1 + (params.to - 1) * p;
    target.opacity *= 1 - p;
  },
};
