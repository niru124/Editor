import { useEffect, useRef } from "react";
import { getEasing } from "@vedit/engine";
import type { PathKey } from "../../lib/motionPath";

/**
 * Live motion-path preview — loops a subject along the waypoints GIF-style,
 * exactly like AnimationPreview but driving waypoint interpolation (the same
 * per-segment easing the renderer uses) instead of an AnimationPlugin. The
 * travelling subject is the same gradient "A" card, so path cards read as
 * siblings of the animation cards. Each instance runs its own rAF; canvases
 * are tiny so a grid of them is cheap.
 */

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

/** Travelling card size on the 192×108 preview canvas. */
const SUBJ_W = 30;
const SUBJ_H = 40;

function posAt(keys: PathKey[], t: number): { x: number; y: number } {
  const first = keys[0]!;
  const last = keys[keys.length - 1]!;
  if (t <= first.t) return { x: first.x, y: first.y };
  if (t >= last.t) return { x: last.x, y: last.y };
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i]!;
    const b = keys[i + 1]!;
    if (t >= a.t && t <= b.t) {
      const span = b.t - a.t;
      const p = span <= 0 ? 1 : (t - a.t) / span;
      const e = getEasing(a.easing)(clamp01(p));
      return { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e };
    }
  }
  return { x: last.x, y: last.y };
}

function subjectPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number
): void {
  // Rounded-rect subject centered on (cx, cy), like AnimationPreview's card.
  const sw = w;
  const sh = h;
  const r = Math.min(sw, sh) * 0.22;
  ctx.beginPath();
  ctx.moveTo(cx - sw / 2 + r, cy - sh / 2);
  ctx.arcTo(cx + sw / 2, cy - sh / 2, cx + sw / 2, cy + sh / 2, r);
  ctx.arcTo(cx + sw / 2, cy + sh / 2, cx - sw / 2, cy + sh / 2, r);
  ctx.arcTo(cx - sw / 2, cy + sh / 2, cx - sw / 2, cy - sh / 2, r);
  ctx.arcTo(cx - sw / 2, cy - sh / 2, cx + sw / 2, cy - sh / 2, r);
  ctx.closePath();
}

export default function MotionPathPreview({
  keys,
  stageW,
  stageH,
  duration,
  className,
}: {
  keys: PathKey[];
  stageW: number;
  stageH: number;
  duration: number;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef({ keys, stageW, stageH, duration });
  live.current = { keys, stageW, stageH, duration };

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    cv.width = 192;
    cv.height = 108;
    let raf = 0;
    const draw = (now: number): void => {
      const { keys, stageW, stageH, duration } = live.current;
      const ctx = cv.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, 192, 108);
      if (keys.length > 0 && stageW > 0 && stageH > 0) {
        const sx = 192 / stageW;
        const sy = 108 / stageH;
        const X = (x: number): number => x * sx;
        const Y = (y: number): number => y * sy;
        // Path line.
        if (keys.length >= 2) {
          ctx.strokeStyle = "rgba(137,180,250,0.85)";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          keys.forEach((k, i) => {
            if (i === 0) ctx.moveTo(X(k.x), Y(k.y));
            else ctx.lineTo(X(k.x), Y(k.y));
          });
          ctx.stroke();
        }
        // Waypoint dots.
        ctx.fillStyle = "rgba(137,180,250,0.9)";
        for (const k of keys) {
          ctx.beginPath();
          ctx.arc(X(k.x), Y(k.y), 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
        // Resting ghost at the first point.
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = "rgba(205,214,244,0.35)";
        ctx.lineWidth = 1;
        subjectPath(ctx, X(keys[0]!.x), Y(keys[0]!.y), SUBJ_W, SUBJ_H);
        ctx.stroke();
        ctx.setLineDash([]);
        // Moving subject — the same gradient "A" card as AnimationPreview.
        const dur = Math.max(0.2, duration);
        const p = posAt(keys, (now / 1000) % dur);
        const g = ctx.createLinearGradient(X(p.x) - SUBJ_W / 2, Y(p.y) - SUBJ_H / 2, X(p.x) + SUBJ_W / 2, Y(p.y) + SUBJ_H / 2);
        g.addColorStop(0, "#89b4fa");
        g.addColorStop(1, "#cba6f7");
        ctx.fillStyle = g;
        subjectPath(ctx, X(p.x), Y(p.y), SUBJ_W, SUBJ_H);
        ctx.fill();
        ctx.fillStyle = "rgba(17,17,27,0.85)";
        ctx.font = `800 ${Math.round(SUBJ_H * 0.52)}px Inter, system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("A", X(p.x), Y(p.y) + 1);
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  return <canvas ref={ref} className={className ?? "mp-preview"} />;
}
