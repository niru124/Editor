import { useLayoutEffect, useRef, useState } from "react";
import type { Clip } from "@vedit/schema";
import { useEditor } from "../../store";
import { renderer } from "../../lib/render";
import { stageUiMetrics, type StageUiMetrics } from "../../lib/stageUi";
import { getPathKeys } from "../../lib/motionPath";

/**
 * PowerPoint-style motion-path overlay: the clip's x/y keyframes drawn as a
 * line through waypoints, with draggable breakpoint dots. Rendered in stage
 * coordinates (SVG viewBox = project size) so it always matches playback.
 */
export default function MotionPathOverlay({
  canvasRef,
}: {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
}) {
  const project = useEditor((s) => s.project);
  const time = useEditor((s) => s.time);
  const rev = useEditor((s) => s.rev);
  const selectedClipId = useEditor((s) => s.selectedClipId);
  const showPath = useEditor((s) => s.showMotionPath);
  const pathTool = useEditor((s) => s.pathTool);
  const selKey = useEditor((s) => s.selectedPathKey);
  const dragIdx = useRef<number | null>(null);
  // Motion-path affordances are sized in CSS pixels and scaled with the
  // stage's short edge, so waypoints stay legible but don't overwhelm a small
  // vertical/square canvas or vanish on a large landscape one.
  const [metrics, setMetrics] = useState<StageUiMetrics | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const canvas = canvasRef.current;
      const p = useEditor.getState().project;
      if (!canvas || !p) return;
      setMetrics(stageUiMetrics(canvas, p.meta.width));
    };
    measure();
    const canvas = canvasRef.current;
    const ro = canvas && typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    if (ro && canvas) ro.observe(canvas);
    window.addEventListener("resize", measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", measure);
    };
    // Project resolution matters too: a 1080p and a 4K project can share the
    // exact same stage box, but units-per-pixel differs, so re-measure.
  }, [canvasRef, project?.meta.width, project?.meta.height]);
  void rev;

  if (!project || !selectedClipId || !showPath) return null;
  const found = project.tracks.flatMap((t) => t.clips).find((c) => c.id === selectedClipId);
  if (!found || found.plugin === "audio.basic") return null;
  const clip: Clip = found;

  const keys = getPathKeys(clip);
  const { width: W, height: H } = project.meta;
  const local = time - clip.start;
  const inRange = local >= 0 && local < clip.duration;
  let ghost: { x: number; y: number } | null = null;
  if (inRange) {
    try {
      const tr = renderer.evaluateTransform(clip, local);
      ghost = { x: tr.x, y: tr.y };
    } catch {
      ghost = null;
    }
  }

  function toStage(e: React.PointerEvent): { x: number; y: number } | null {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: ((e.clientX - rect.left) / rect.width) * W,
      y: ((e.clientY - rect.top) / rect.height) * H,
    };
  }

  function onStageClick(e: React.MouseEvent): void {
    if (!pathTool) return;
    const st = useEditor.getState();
    // Clicking a dot is handled by the dot itself.
    if ((e.target as Element).closest?.("[data-mp-dot]")) return;
    const p = toStage(e as unknown as React.PointerEvent);
    if (!p) return;
    const lt = Math.max(0, Math.min(time - clip.start, Math.max(0, clip.duration - 1e-3)));
    st.addPathKey(clip.id, lt, p.x, p.y, "easeInOut");
  }

  function onDotDown(e: React.PointerEvent, index: number): void {
    e.stopPropagation();
    e.preventDefault();
    const st = useEditor.getState();
    st.setSelectedPathKey(index);
    st.pushHistory();
    dragIdx.current = index;
    (e.target as Element).setPointerCapture?.(e.pointerId);
  }

  function onDotMove(e: React.PointerEvent, index: number): void {
    if (dragIdx.current !== index) return;
    const p = toStage(e);
    if (!p) return;
    useEditor.getState().updatePathKey(clip.id, index, {
      x: Math.max(0, Math.min(W, p.x)),
      y: Math.max(0, Math.min(H, p.y)),
    });
  }

  function onDotUp(e: React.PointerEvent): void {
    dragIdx.current = null;
    (e.target as Element).releasePointerCapture?.(e.pointerId);
  }

  const line = keys.map((k) => `${k.x.toFixed(1)},${k.y.toFixed(1)}`).join(" ");
  // Scaled UI pixels converted into project units for the stretched SVG.
  const u = metrics?.uiUnit ?? Math.max(1, W / 640);
  const unitsPerPx = metrics?.unitsPerPx ?? Math.max(1, W / 640);
  // Hit targets stay generous but stop growing once the stage is large.
  const hitR = Math.min(22, 18 * (metrics?.scale ?? 1)) * unitsPerPx;
  const stroke = 2 * u;

  return (
    <div
      className={`mp-overlay${pathTool ? " armed" : ""}`}
      onClick={onStageClick}
      title={pathTool ? "Click to drop a waypoint at the playhead" : undefined}
    >
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <defs>
          <marker id="mp-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 9 5 L 0 9 z" fill="#a6e3a1" />
          </marker>
        </defs>
        {keys.length >= 2 && (
          <polyline
            points={line}
            fill="none"
            stroke="#89b4fa"
            strokeWidth={stroke}
            strokeLinejoin="round"
            strokeLinecap="round"
            strokeDasharray={pathTool ? "none" : `${6 * u} ${4 * u}`}
            markerEnd="url(#mp-arrow)"
            opacity={0.9}
          />
        )}
        {ghost && (
          <g opacity={0.85}>
            <circle cx={ghost.x} cy={ghost.y} r={8 * u} fill="none" stroke="#a6e3a1" strokeWidth={stroke} strokeDasharray={`${5 * u} ${4 * u}`} />
          </g>
        )}
        {keys.map((k, i) => {
          const isStart = i === 0;
          const isEnd = i === keys.length - 1;
          const fill = selKey === i ? "#f9e2af" : isStart ? "#a6e3a1" : isEnd ? "#f38ba8" : "#89b4fa";
          const r = (selKey === i ? 8.5 : 6.5) * u;
          const labelY = Math.max(12 * u, k.y - r - 6 * u);
          return (
            <g key={`${k.t.toFixed(3)}-${i}`}>
              <circle
                data-mp-dot={i}
                cx={k.x}
                cy={k.y}
                r={hitR}
                fill="transparent"
                style={{ cursor: "move", pointerEvents: "all" }}
                onPointerDown={(e) => onDotDown(e, i)}
                onPointerMove={(e) => onDotMove(e, i)}
                onPointerUp={onDotUp}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  useEditor.getState().removePathKey(clip.id, i);
                }}
              >
                <title>{`Point ${i + 1} · ${k.t.toFixed(2)}s · drag to move · double-click to delete`}</title>
              </circle>
              <circle
                cx={k.x}
                cy={k.y}
                r={r}
                fill={fill}
                stroke="#11111b"
                strokeWidth={stroke}
                style={{ pointerEvents: "none" }}
              />
              <text
                x={k.x}
                y={labelY}
                textAnchor="middle"
                fontSize={11.5 * u}
                fontWeight={700}
                fill={selKey === i ? "#f9e2af" : "#cdd6f4"}
                stroke="#11111b"
                strokeWidth={3 * u}
                paintOrder="stroke"
                style={{ pointerEvents: "none", userSelect: "none" }}
              >
                {i + 1}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
