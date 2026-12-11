import { useEffect, useRef } from "react";
import type { MotionTemplate } from "../../lib/customMotions";
import { evalMotionTrack } from "../../lib/customMotions";

/**
 * Looping canvas preview for a saved motion template — the same ghost +
 * gradient-subject language as AnimationPreview, driven by the template's
 * relative keyframe tracks instead of an animation plugin. One shared rAF
 * loop drives every mounted preview.
 */

interface PreviewEntry {
  cv: HTMLCanvasElement;
  template: MotionTemplate;
}

const live = new Set<PreviewEntry>();
let rafId = 0;

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function subjectPath(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const sw = w * 0.3;
  const sh = h * 0.56;
  const r = Math.min(sw, sh) * 0.18;
  ctx.beginPath();
  ctx.moveTo(-sw / 2 + r, -sh / 2);
  ctx.arcTo(sw / 2, -sh / 2, sw / 2, sh / 2, r);
  ctx.arcTo(sw / 2, sh / 2, -sw / 2, sh / 2, r);
  ctx.arcTo(-sw / 2, sh / 2, -sw / 2, -sh / 2, r);
  ctx.arcTo(-sw / 2, -sh / 2, sw / 2, -sh / 2, r);
  ctx.closePath();
}

function drawGhost(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = "rgba(205, 214, 244, 0.28)";
  ctx.lineWidth = 1.5;
  subjectPath(ctx, w, h);
  ctx.stroke();
  ctx.restore();
}

function drawSubject(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: { x: number; y: number; scale: number; rotation: number; opacity: number },
): void {
  ctx.save();
  ctx.globalAlpha = clamp01(t.opacity);
  ctx.translate(t.x, t.y);
  if (t.rotation !== 0) ctx.rotate((t.rotation * Math.PI) / 180);
  ctx.scale(Math.max(0.001, t.scale), Math.max(0.001, t.scale));
  const g = ctx.createLinearGradient(-w * 0.15, -h * 0.28, w * 0.15, h * 0.28);
  g.addColorStop(0, "#89b4fa");
  g.addColorStop(1, "#cba6f7");
  ctx.fillStyle = g;
  subjectPath(ctx, w, h);
  ctx.fill();
  ctx.fillStyle = "rgba(17,17,27,0.85)";
  ctx.font = `800 ${Math.round(h * 0.28)}px Inter, system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("A", 0, h * 0.02);
  ctx.restore();
}

function tick(now: number): void {
  for (const entry of live) {
    const ctx = entry.cv.getContext("2d");
    if (!ctx) continue;
    const w = entry.cv.width;
    const h = entry.cv.height;
    const dur = Math.max(0.05, entry.template.duration);
    // Loop with a short settle at the end pose.
    const periodMs = dur * 1000 + 450;
    const raw = (now % periodMs) / 1000;
    const t = Math.min(raw, dur);
    const state = {
      x: w / 2 + evalMotionTrack(entry.template.tracks.x, t, 0),
      y: h / 2 + evalMotionTrack(entry.template.tracks.y, t, 0),
      scale: evalMotionTrack(entry.template.tracks.scale, t, 1),
      rotation: evalMotionTrack(entry.template.tracks.rotation, t, 0),
      opacity: evalMotionTrack(entry.template.tracks.opacity, t, 1),
    };
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, w, h);
    drawGhost(ctx, w, h);
    drawSubject(ctx, w, h, state);
  }
  rafId = live.size > 0 ? requestAnimationFrame(tick) : 0;
}

export default function MotionPreview({
  template,
  className,
}: {
  template: MotionTemplate;
  className?: string;
}): React.ReactElement | null {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    cv.width = 192;
    cv.height = 108;
    const entry: PreviewEntry = { cv, template };
    live.add(entry);
    if (!rafId) rafId = requestAnimationFrame(tick);
    return () => {
      live.delete(entry);
      if (live.size === 0 && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };
  }, [template]);

  return <canvas ref={ref} className={className ?? "tr-preview"} />;
}
