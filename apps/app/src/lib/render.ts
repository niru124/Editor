import { createRegistry, Renderer } from "@vedit/engine";
import { registerCorePlugins } from "@vedit/plugins-core";
import { useEditor } from "../store";

export const registry = createRegistry();
registerCorePlugins(registry);
export const renderer = new Renderer(registry);

let ctx: CanvasRenderingContext2D | null = null;

export function attachCanvas(canvas: HTMLCanvasElement): void {
  ctx = canvas.getContext("2d");
  resizeCanvas();
}

export function resizeCanvas(): void {
  if (!ctx) return;
  const canvas = ctx.canvas;
  const project = useEditor.getState().project;
  const w = project?.meta.width ?? 1280;
  const h = project?.meta.height ?? 720;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

let lastTs: number | null = null;

function loop(ts: number): void {
  const state = useEditor.getState();
  if (state.project && ctx && state.screen === "editor") {
    if (state.playing && lastTs !== null) {
      let t = state.time + (ts - lastTs) / 1000;
      if (state.duration > 0 && t >= state.duration) t = 0;
      useEditor.setState({ time: t });
    }
    renderer.renderFrame(ctx, state.project, useEditor.getState().time, {
      playing: state.playing,
      selectedClipId: state.selectedClipId,
      cropMode: state.gizmoCropMode,
    });
    for (const warning of renderer.takeWarnings()) console.warn(warning);
  }
  lastTs = ts;
  requestAnimationFrame(loop);
}

export function startLoop(): void {
  requestAnimationFrame(loop);
}
