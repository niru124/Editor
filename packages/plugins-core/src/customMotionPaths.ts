/**
 * Registry for user-authored motion-path presets (via
 * `vedit.registerMotionPath({ id, name, desc, build })` in plugin/snippet
 * code). `build` receives the object's current spot, the clip duration and
 * the stage size, and returns waypoints — exactly like the built-in presets
 * in the app's motionPath lib. Applied presets are baked into the clip's x/y
 * keyframes, so they scrub, export and round-trip like hand-drawn paths.
 */

export interface MotionPathWaypoint {
  /** Clip-local seconds. */
  t: number;
  /** Stage px. */
  x: number;
  y: number;
  /** Segment easing leaving this waypoint (any easing id, default linear). */
  easing?: string;
  /** Zoom multiplier at this waypoint (omit = leave scale untouched). */
  scale?: number;
  /** Degrees at this waypoint (omit = leave rotation untouched). */
  rotation?: number;
  /** 0–1 multiplier at this waypoint (omit = leave opacity untouched). */
  opacity?: number;
}

export interface CustomMotionPath {
  id: string;
  name: string;
  desc?: string;
  build(
    baseX: number,
    baseY: number,
    duration: number,
    stageW: number,
    stageH: number
  ): MotionPathWaypoint[];
}

const registry = new Map<string, CustomMotionPath>();

export function registerCustomMotionPath(def: CustomMotionPath): void {
  if (!def || typeof def !== "object") {
    throw new Error("registerMotionPath: expected an options object");
  }
  if (typeof def.id !== "string" || !def.id) throw new Error("registerMotionPath: id is required");
  if (typeof def.name !== "string" || !def.name) {
    throw new Error("registerMotionPath: name is required");
  }
  if (typeof def.build !== "function") {
    throw new Error(`registerMotionPath(${def.id}): build(baseX, baseY, duration, stageW, stageH) function is required`);
  }
  registry.set(def.id, def);
}

export function listCustomMotionPaths(): CustomMotionPath[] {
  return [...registry.values()];
}

export function getCustomMotionPath(id: string): CustomMotionPath | undefined {
  return registry.get(id);
}

export function resetCustomMotionPaths(): void {
  registry.clear();
}
