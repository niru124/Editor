import { useEffect, useRef } from "react";
import type { AnimatableTarget } from "@vedit/engine";
import { registry } from "../../lib/render";

/**
 * Live animation preview — loops the preset against a synthetic subject
 * (gradient card labeled A), GIF-style, exactly like TransitionPreview but
 * driving `AnimationPlugin.apply(progress, params, target)` instead of a
 * scene pair. A dashed ghost marks the resting pose for context. One shared
 * rAF loop drives every mounted preview.
 */

interface PreviewEntry {
  cv: HTMLCanvasElement;
  id: string;
}

const live = new Set<PreviewEntry>();
let rafId = 0;

/** In/out presets hold their end state briefly; loops cycle continuously. */
const PERIOD_MS = 1500;
const ACTIVE_FRACTION = 0.72;

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function resetCtx(ctx: CanvasRenderingContext2D): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.filter = "none";
}

function subjectPath(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
): void {
  // Rounded-rect subject centered on the origin (~1/3 of frame width).
  const sw = w * 0.32;
  const sh = h * 0.62;
  const r = Math.min(sw, sh) * 0.18;
  ctx.beginPath();
  ctx.moveTo(-sw / 2 + r, -sh / 2);
  ctx.arcTo(sw / 2, -sh / 2, sw / 2, sh / 2, r);
  ctx.arcTo(sw / 2, sh / 2, -sw / 2, sh / 2, r);
  ctx.arcTo(-sw / 2, sh / 2, -sw / 2, -sh / 2, r);
  ctx.arcTo(-sw / 2, -sh / 2, sw / 2, -sh / 2, r);
  ctx.closePath();
}

function drawGhost(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = "rgba(205, 214, 244, 0.28)";
  ctx.lineWidth = 1.5;
  subjectPath(ctx, ctx.canvas.width, ctx.canvas.height);
  ctx.stroke();
  ctx.restore();
}

function drawSubject(ctx: CanvasRenderingContext2D, w: number, h: number, t: AnimatableTarget): void {
  ctx.save();
  ctx.globalAlpha = clamp01(t.opacity);
  ctx.translate(t.x, t.y);
  if (t.rotation !== 0) ctx.rotate((t.rotation * Math.PI) / 180);
  ctx.scale(Math.max(0.001, t.scale), Math.max(0.001, t.scale));
  const g = ctx.createLinearGradient(-w * 0.16, -h * 0.31, w * 0.16, h * 0.31);
  g.addColorStop(0, "#89b4fa");
  g.addColorStop(1, "#cba6f7");
  ctx.fillStyle = g;
  subjectPath(ctx, w, h);
  ctx.fill();
  ctx.fillStyle = "rgba(17,17,27,0.85)";
  ctx.font = `800 ${Math.round(h * 0.3)}px Inter, system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("A", 0, h * 0.02);
  ctx.restore();
}

function tick(now: number): void {
  for (const entry of live) {
    const def = registry.getAnimation(entry.id);
    const ctx = entry.cv.getContext("2d");
    if (!def || !ctx) continue;
    const w = entry.cv.width;
    const h = entry.cv.height;
    const raw = (now % PERIOD_MS) / PERIOD_MS;
    const progress = def.loop ? raw : clamp01(raw / ACTIVE_FRACTION);
    const target: AnimatableTarget = { x: w / 2, y: h / 2, scale: 1, rotation: 0, opacity: 1 };
    try {
      def.apply(progress, { ...def.defaults }, target);
    } catch {
      continue;
    }
    resetCtx(ctx);
    ctx.clearRect(0, 0, w, h);
    drawGhost(ctx);
    drawSubject(ctx, w, h, target);
  }
  rafId = live.size > 0 ? requestAnimationFrame(tick) : 0;
}

export default function AnimationPreview({
  id,
  className,
}: {
  id: string;
  className?: string;
}): React.ReactElement | null {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv || !registry.getAnimation(id)) return;
    cv.width = 192;
    cv.height = 108;
    const entry: PreviewEntry = { cv, id };
    live.add(entry);
    if (!rafId) rafId = requestAnimationFrame(tick);
    return () => {
      live.delete(entry);
      if (live.size === 0 && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };
  }, [id]);

  return <canvas ref={ref} className={className ?? "tr-preview"} />;
}
