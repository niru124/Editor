import { useEffect, useRef } from "react";
import { getEasing } from "@vedit/engine";
import { registry } from "../../lib/render";

/**
 * Live transition preview — loops the presentation between two synthetic
 * scenes (A: blue/violet gradient, B: amber/pink gradient) so each card
 * shows how the transition plays out, GIF-style. One shared rAF loop drives
 * every mounted preview; entries carry getters so param edits re-read live.
 */

interface PreviewEntry {
  cv: HTMLCanvasElement;
  id: string;
  params: Record<string, unknown>;
  direction: string;
  easingName: string;
  /** Loop length in ms — mirrors the clip's real duration in the editor card. */
  periodMs: number;
  errors: number;
}

const live = new Set<PreviewEntry>();
let rafId = 0;
const warnedIds = new Set<string>();

const sceneCache = new Map<string, HTMLCanvasElement>();

function scene(kind: "a" | "b", w: number, h: number): HTMLCanvasElement {
  const key = `${kind}@${w}x${h}`;
  const cached = sceneCache.get(key);
  if (cached) return cached;
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d")!;
  if (kind === "a") {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, "#3b82f6");
    g.addColorStop(1, "#8b5cf6");
    ctx.fillStyle = g;
  } else {
    const g = ctx.createLinearGradient(0, h, w, 0);
    g.addColorStop(0, "#f59e0b");
    g.addColorStop(1, "#ec4899");
    ctx.fillStyle = g;
  }
  ctx.fillRect(0, 0, w, h);
  // Diagonal stripes give directional transitions visible texture.
  ctx.strokeStyle = "rgba(255,255,255,0.14)";
  ctx.lineWidth = Math.max(2, h / 18);
  for (let x = -h; x < w + h; x += h / 4) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + h, h);
    ctx.stroke();
  }
  ctx.fillStyle = "rgba(255,255,255,0.82)";
  ctx.font = `800 ${Math.round(h * 0.52)}px Inter, system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(kind === "a" ? "A" : "B", w / 2, h * 0.54);
  sceneCache.set(key, cv);
  return cv;
}

function resetCtx(ctx: CanvasRenderingContext2D): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.filter = "none";
}

function tick(now: number): void {
  for (const entry of live) {
    const def = registry.getTransition(entry.id);
    const ctx = entry.cv.getContext("2d");
    if (!def || !ctx) continue;
    const w = entry.cv.width;
    const h = entry.cv.height;
    const raw = (now % entry.periodMs) / entry.periodMs;
    const progress = getEasing(entry.easingName)(raw);
    resetCtx(ctx);
    ctx.clearRect(0, 0, w, h);
    try {
      def.apply(
        {
          ctx,
          left: scene("a", w, h),
          right: scene("b", w, h),
          width: w,
          height: h,
          progress,
          direction: entry.direction,
        },
        { ...def.defaults, ...entry.params }
      );
      entry.errors = 0;
    } catch (e) {
      // Never swallow silently: mark the card and warn once per transition.
      entry.errors++;
      if (entry.errors === 3 && !warnedIds.has(entry.id)) {
        warnedIds.add(entry.id);
        console.warn(`[vedit] preview for "${entry.id}" keeps failing:`, e);
      }
      if (entry.errors >= 3) {
        resetCtx(ctx);
        ctx.fillStyle = "#11111b";
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "#f38ba8";
        ctx.font = "600 13px Inter, system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("preview error", w / 2, h / 2);
      }
    }
  }
  rafId = live.size > 0 ? requestAnimationFrame(tick) : 0;
}

export default function TransitionPreview({
  id,
  params,
  direction,
  easing,
  durationMs = 1500,
  className,
}: {
  id: string;
  params?: Record<string, unknown>;
  direction?: string;
  easing?: string;
  durationMs?: number;
  className?: string;
}): React.ReactElement {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv || !registry.getTransition(id)) return;
    cv.width = 192;
    cv.height = 108;
    const entry: PreviewEntry = {
      cv,
      id,
      params: params ?? {},
      direction: direction ?? "",
      easingName: easing || "easeInOut",
      periodMs: Math.max(500, durationMs),
      errors: 0,
    };
    live.add(entry);
    if (!rafId) rafId = requestAnimationFrame(tick);
    return () => {
      live.delete(entry);
      if (live.size === 0 && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };
  }, [id, direction, easing, durationMs, JSON.stringify(params ?? {})]);

  return <canvas ref={ref} className={className ?? "tr-preview"} />;
}
