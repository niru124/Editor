import type { AnimationAmount, AnimationGroup, AnimationPlugin, AnimatableTarget } from "@vedit/engine";

/**
 * Registry for user-authored clip animations (via
 * `vedit.registerAnimation({ id, name, group, loop, amount, defaults, apply
 * })` in plugin/snippet code). `apply` receives the eased progress 0→1, the
 * merged params, and the animatable target — mutate target.x/y/scale/rotation/
 * opacity exactly like built-ins. The engine already isolates throwing
 * plugins per frame, so user code can never freeze playback/export.
 */

export interface CustomAnimation {
  id: string;
  name: string;
  group?: string;
  loop?: boolean;
  amount?: {
    key: string;
    label: string;
    min: number;
    max: number;
    step: number;
    unit?: string;
  };
  defaults?: Record<string, unknown>;
  apply(p: number, params: Record<string, unknown>, target: AnimatableTarget): void;
}

const registry = new Map<string, CustomAnimation>();

export function registerCustomAnimation(def: CustomAnimation): void {
  if (!def || typeof def !== "object") {
    throw new Error("registerAnimation: expected an options object");
  }
  if (typeof def.id !== "string" || !def.id) throw new Error("registerAnimation: id is required");
  if (typeof def.name !== "string" || !def.name) {
    throw new Error("registerAnimation: name is required");
  }
  if (typeof def.apply !== "function") {
    throw new Error(`registerAnimation(${def.id}): apply(p, params, target) function is required`);
  }
  registry.set(def.id, def);
}

export function listCustomAnimations(): CustomAnimation[] {
  return [...registry.values()];
}

export function getCustomAnimation(id: string): CustomAnimation | undefined {
  return registry.get(id);
}

export function resetCustomAnimations(): void {
  registry.clear();
}

/** Stable plugin id for a user animation ("user." namespace). */
export const customAnimationPluginId = (id: string): string => `user.${id}`;

const VALID_GROUPS = new Set(["quick", "in", "out", "loop", "custom"]);

function sanitizeAmount(
  amount: CustomAnimation["amount"]
): AnimationAmount | undefined {
  if (!amount || typeof amount !== "object") return undefined;
  const { key, label, min, max, step, unit } = amount;
  if (typeof key !== "string" || !key) throw new Error("registerAnimation: amount.key is required");
  if (typeof label !== "string" || !label) throw new Error("registerAnimation: amount.label is required");
  for (const [k, v] of Object.entries({ min, max, step })) {
    if (typeof v !== "number" || !Number.isFinite(v)) {
      throw new Error(`registerAnimation: amount.${k} must be a number`);
    }
  }
  if (min! >= max!) throw new Error("registerAnimation: amount.min must be below amount.max");
  return {
    key,
    label,
    min: min!,
    max: max!,
    step: step!,
    ...(typeof unit === "string" && unit ? { unit } : {}),
  };
}

/** Wrap a user def as a first-class engine AnimationPlugin. */
export function wrapAsAnimationPlugin(def: CustomAnimation): AnimationPlugin {
  const group = VALID_GROUPS.has(def.group ?? "") ? (def.group as AnimationGroup) : "custom";
  const defaults =
    def.defaults && typeof def.defaults === "object" ? { ...(def.defaults as Record<string, unknown>) } : {};
  return {
    id: customAnimationPluginId(def.id),
    label: def.name,
    group,
    loop: !!def.loop,
    amount: sanitizeAmount(def.amount),
    defaults,
    apply(p, params, target) {
      def.apply(p, (params ?? {}) as Record<string, unknown>, target);
    },
  };
}
