/**
 * Registry for user-authored background animations (via the plugins editor:
 * `vedit.registerBackground({ id, name, draw })`). Draw functions receive
 * the canvas context, stage size and clip-local seconds — keep them pure in
 * `t` for deterministic scrubbing/export.
 */

export interface CustomBackground {
  id: string;
  name: string;
  draw(ctx: CanvasRenderingContext2D, w: number, h: number, t: number): void;
}

const registry = new Map<string, CustomBackground>();

export function registerCustomBackground(bg: CustomBackground): void {
  if (!bg || typeof bg !== "object") {
    throw new Error("registerBackground: expected an options object");
  }
  if (typeof bg.id !== "string" || !bg.id) throw new Error("registerBackground: id is required");
  if (typeof bg.name !== "string" || !bg.name) {
    throw new Error("registerBackground: name is required");
  }
  if (typeof bg.draw !== "function") {
    throw new Error("registerBackground: draw(ctx, w, h, t) function is required");
  }
  registry.set(bg.id, { id: bg.id, name: bg.name, draw: bg.draw });
}

export function listCustomBackgrounds(): CustomBackground[] {
  return [...registry.values()];
}

export function getCustomBackground(id: string): CustomBackground | undefined {
  return registry.get(id);
}

export function resetCustomBackgrounds(): void {
  registry.clear();
}
