import type { AnimationApplyCtx, AnimationPlugin } from "@vedit/engine";

/**
 * User-authored motion code ("My code motions") — JavaScript snippets that
 * run every frame and can drive EVERYTHING: the transform target (x, y,
 * scale/zoom, rotation, opacity) AND any live element property via ctx.props
 * (width, height, radius, blur, fill, fontSize, strokeWidth, … depending on
 * the element type).
 *
 * Snippets persist in localStorage and are compiled into AnimationPlugins
 * registered on the engine registry, so they behave exactly like built-in
 * presets once applied to a clip.
 */

const STORAGE_KEY = "vedit.motions.code";
export const MAX_MOTION_CODE = 30;
export const MOTION_CODE_PREFIX = "user.motion.";

export interface MotionCodeSnippet {
  id: string;
  name: string;
  code: string;
  /** Wrap progress as there-and-back (p goes 0→1→0). */
  returnPass: boolean;
  createdAt: number;
}

export function loadMotionCodes(): MotionCodeSnippet[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (m): m is MotionCodeSnippet =>
        !!m &&
        typeof m === "object" &&
        typeof (m as MotionCodeSnippet).id === "string" &&
        typeof (m as MotionCodeSnippet).name === "string" &&
        typeof (m as MotionCodeSnippet).code === "string",
    );
  } catch {
    return [];
  }
}

export function persistMotionCodes(list: MotionCodeSnippet[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, MAX_MOTION_CODE)));
  } catch {
    // Quota / private mode: keep snippets in memory for this session only.
  }
}

function pingPong(p: number): number {
  return p < 0.5 ? p * 2 : (1 - p) * 2;
}

/**
 * Compile a snippet into an engine animation plugin. The user code runs as
 *   fn(p, t, props, ctx)
 * where t = transform target, props = live clip property bag, ctx carries
 * stage size + clip. Errors are swallowed per-frame (renderer warns once).
 */
export function compileMotionPlugin(snippet: MotionCodeSnippet): AnimationPlugin | null {
  let fn: (p: number, t: unknown, props: Record<string, unknown>, ctx: AnimationApplyCtx) => void;
  try {
    // User-authored motion snippets run by design (same trust model as userPlugins).
    fn = new Function("p", "t", "props", "ctx", `"use strict";\n${snippet.code}`) as typeof fn;
  } catch (e) {
    console.warn(`[vedit] motion code "${snippet.name}" failed to parse`, e);
    return null;
  }
  return {
    id: `${MOTION_CODE_PREFIX}${snippet.id}`,
    label: snippet.name,
    group: "custom",
    defaults: {},
    apply(progress01: number, _params: unknown, target: unknown, ctx?: AnimationApplyCtx): void {
      try {
        const p = snippet.returnPass ? pingPong(progress01) : progress01;
        fn(
          p,
          target,
          ctx?.props ?? {},
          ctx ?? { props: {}, clip: undefined as never, stage: { width: 1280, height: 720 } },
        );
      } catch {
        // Per-frame failures stay silent; a broken script must never break rendering.
      }
    },
  };
}

/** Compile + register every snippet (idempotent per unique id). */
export function syncMotionRegistry(
  list: MotionCodeSnippet[],
  registry: import("@vedit/engine").Registry,
): void {
  for (const s of list) {
    const plugin = compileMotionPlugin(s);
    if (!plugin) continue;
    registry.unregisterAnimation(plugin.id);
    registry.registerAnimation(plugin);
  }
}

export function makeMotionCode(name: string, code: string, returnPass: boolean): MotionCodeSnippet {
  return {
    id: `mc_${Math.random().toString(36).slice(2, 9)}`,
    name,
    code,
    returnPass,
    createdAt: Date.now(),
  };
}
