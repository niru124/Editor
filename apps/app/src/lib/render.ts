import { createRegistry, Renderer } from "@vedit/engine";
import { registerCorePlugins } from "@vedit/plugins-core";
import { useEditor } from "../store";
import { stageUiMetrics } from "./stageUi";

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
    // One scaled UI pixel expressed in project units. The multiplier grows
    // with the displayed stage size, so handles stay proportionate for
    // landscape, square and vertical projects alike.
    const uiScale = stageUiMetrics(ctx.canvas, state.project.meta.width).uiUnit;
    renderer.renderFrame(ctx, state.project, useEditor.getState().time, {
      playing: state.playing,
      selectedClipId: state.selectedClipId,
      selectedClipIds: state.selectedClipIds,
      cropMode: state.gizmoCropMode,
      hiddenClipId: state.textEditClipId ?? undefined,
      uiScale,
    });
    for (const warning of renderer.takeWarnings()) console.warn(warning);
  }
  lastTs = ts;
  requestAnimationFrame(loop);
}

export function startLoop(): void {
  requestAnimationFrame(loop);
}

/** Grabs a downscaled JPEG snapshot of the stage for the recent-projects list. */
export function captureStageThumbnail(maxW = 480): Promise<Blob | undefined> {
  return new Promise((resolve) => {
    const src = document.getElementById("stage") as HTMLCanvasElement | null;
    if (!src || src.width === 0 || src.height === 0) {
      resolve(undefined);
      return;
    }
    const scale = Math.min(1, maxW / src.width);
    const out = document.createElement("canvas");
    out.width = Math.max(1, Math.round(src.width * scale));
    out.height = Math.max(1, Math.round(src.height * scale));
    const ctx = out.getContext("2d");
    if (!ctx) {
      resolve(undefined);
      return;
    }
    ctx.drawImage(src, 0, 0, out.width, out.height);
    out.toBlob(
      (blob) => resolve(blob ?? undefined),
      "image/jpeg",
      0.7
    );
  });
}
