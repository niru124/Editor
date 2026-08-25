import type { TransitionContext, TransitionPlugin } from "@vedit/engine";

/**
 * Registry for user-authored transitions (via `vedit.registerTransition({
 * id, name, apply })` in plugin/snippet code). `apply` receives the same
 * scene pair as built-ins — full-frame outgoing (left) and incoming (right)
 * canvases plus an eased progress — and paints the composite. Keep it pure
 * in progress for deterministic scrubbing/export.
 */

export interface CustomTransitionApplyArgs extends TransitionContext {
  /** Numeric params from the clip spec (`transitionIn.params`), if any. */
  params: Record<string, unknown>;
}

export interface CustomTransition {
  id: string;
  name: string;
  category?: string;
  hasDirection?: boolean;
  directions?: string[];
  /** Default length in frames @30fps (freecut parity); default 30. */
  durationFrames?: number;
  minDurationFrames?: number;
  maxDurationFrames?: number;
  defaults?: Record<string, unknown>;
  fields?: { key: string; label: string; type: "number" | "string" | "color" | "select"; options?: string[]; min?: number; max?: number; step?: number }[];
  apply(t: CustomTransitionApplyArgs): void;
}

const registry = new Map<string, CustomTransition>();

export function registerCustomTransition(def: CustomTransition): void {
  if (!def || typeof def !== "object") {
    throw new Error("registerTransition: expected an options object");
  }
  if (typeof def.id !== "string" || !def.id) throw new Error("registerTransition: id is required");
  if (typeof def.name !== "string" || !def.name) throw new Error("registerTransition: name is required");
  if (typeof def.apply !== "function") {
    throw new Error(`registerTransition(${def.id}): apply(t) function is required`);
  }
  registry.set(def.id, def);
}

export function listCustomTransitions(): CustomTransition[] {
  return [...registry.values()];
}

export function getCustomTransition(id: string): CustomTransition | undefined {
  return registry.get(id);
}

export function resetCustomTransitions(): void {
  registry.clear();
}

/** Stable plugin id for a user transition ("user." namespace). */
export const customTransitionPluginId = (id: string): string => `user.${id}`;

const VALID_CATEGORIES = new Set(["basic", "dissolve", "motion", "wipe", "iris", "shape", "custom"]);

/** Wrap a user def as a first-class engine TransitionPlugin. */
export function wrapAsTransitionPlugin(def: CustomTransition): TransitionPlugin {
  return {
    id: customTransitionPluginId(def.id),
    label: def.name,
    description: "User-defined transition",
    category: (VALID_CATEGORIES.has(def.category ?? "") ? def.category : "custom") as TransitionPlugin["category"],
    hasDirection: !!def.hasDirection,
    ...(def.hasDirection && Array.isArray(def.directions) ? { directions: def.directions } : {}),
    defaultDurationFrames: Math.max(4, Math.round(def.durationFrames ?? 30)),
    minDurationFrames: Math.max(2, Math.round(def.minDurationFrames ?? 5)),
    maxDurationFrames: Math.max(10, Math.round(def.maxDurationFrames ?? 120)),
    defaults: { ...(def.defaults ?? {}) },
    fields: def.fields,
    apply(tctx, params) {
      try {
        def.apply({
          ctx: tctx.ctx,
          left: tctx.left,
          right: tctx.right,
          width: tctx.width,
          height: tctx.height,
          progress: tctx.progress,
          direction: tctx.direction,
          params: params as Record<string, unknown>,
        });
      } catch (e) {
        console.warn(`[vedit] user transition "${def.id}" failed:`, e);
      }
    },
  };
}
