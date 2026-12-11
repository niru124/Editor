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
  const moveWhole = useEditor((s) => s.moveWholePath);
  const dragIdx = useRef<number | null>(null);
  const wholeDrag = useRef<{ x: number; y: number } | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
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
    // Recording (Motion panel) owns the stage pointer: no path edits/history.
    if (useEditor.getState().recordingMotion) return;
    if (!pathTool) return;
    const st = useEditor.getState();
    // Clicking a dot is handled by the dot itself.
    if ((e.target as Element).closest?.("[data-mp-dot]")) return;
    const p = toStage(e as unknown as React.PointerEvent);
    if (!p) return;
    const lt = Math.max(0, Math.min(time - clip.start, Math.max(0, clip.duration - 1e-3)));
    st.addPathKey(clip.id, lt, p.x, p.y, "easeInOut");
  }

  function onDotDown(e: React.PointerEvent, index: number, off: boolean, display: { x: number; y: number }): void {
    e.stopPropagation();
    e.preventDefault();
    if (useEditor.getState().recordingMotion) return;
    const st = useEditor.getState();
    st.setSelectedPathKey(index);
    st.pushHistory();
    // An off-canvas waypoint's handle is drawn at the stage edge. Grabbing it
    // pulls the real waypoint to that spot so it can never be stuck outside
    // the picture with no way to grab it.
    if (off) st.updatePathKey(clip.id, index, { x: display.x, y: display.y });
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

  // Whole-path gesture: one history step, then the same x/y delta on every
  // waypoint via the store, so the path's shape and timing never change.
  function beginWholeDrag(e: React.PointerEvent): void {
    e.stopPropagation();
    e.preventDefault();
    if (useEditor.getState().recordingMotion) return;
    const p = toStage(e);
    if (!p) return;
    wholeDrag.current = p;
    useEditor.getState().pushHistory();
    overlayRef.current?.setPointerCapture?.(e.pointerId);
  }

  function onWholeMove(e: React.PointerEvent<HTMLDivElement>): void {
    if (!wholeDrag.current) return;
    const p = toStage(e);
    if (!p) return;
    const dx = p.x - wholeDrag.current.x;
    const dy = p.y - wholeDrag.current.y;
    wholeDrag.current = p;
    if (dx !== 0 || dy !== 0) useEditor.getState().translatePathKeys(clip.id, dx, dy);
  }

  function onWholeUp(e: React.PointerEvent<HTMLDivElement>): void {
    if (!wholeDrag.current) return;
    wholeDrag.current = null;
    overlayRef.current?.releasePointerCapture?.(e.pointerId);
  }

  const line = keys.map((k) => `${k.x.toFixed(1)},${k.y.toFixed(1)}`).join(" ");
  // Scaled UI pixels converted into project units for the stretched SVG.
  const u = metrics?.uiUnit ?? Math.max(1, W / 640);
  const unitsPerPx = metrics?.unitsPerPx ?? Math.max(1, W / 640);
  // Hit targets stay generous but stop growing once the stage is large.
  const hitR = Math.min(22, 18 * (metrics?.scale ?? 1)) * unitsPerPx;
  const stroke = 2 * u;
  // Waypoints may legitimately sit outside the canvas (presets such as
  // "Slide in" start offscreen), but an SVG clips everything outside its
  // viewBox, making those dots impossible to see or grab. Draw their handles
  // at the nearest on-canvas edge instead, with a dashed ring marking them as
  // off-canvas; dragging one snaps it back inside. Bounds follow the current
  // project size, so this works for landscape, square and vertical stages.
  const pad = Math.min(hitR + 2 * u, Math.min(W, H) / 4);
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  const displayKeys = keys.map((k) => {
    const off = k.x < 0 || k.x > W || k.y < 0 || k.y > H;
    return {
      off,
      x: off ? clamp(k.x, pad, W - pad) : k.x,
      y: off ? clamp(k.y, pad, H - pad) : k.y,
      dirX: k.x < 0 ? -1 : k.x > W ? 1 : 0,
      dirY: k.y < 0 ? -1 : k.y > H ? 1 : 0,
    };
  });
  const bbox = displayKeys.length
    ? {
        x0: Math.min(...displayKeys.map((d) => d.x)),
        y0: Math.min(...displayKeys.map((d) => d.y)),
        x1: Math.max(...displayKeys.map((d) => d.x)),
        y1: Math.max(...displayKeys.map((d) => d.y)),
      }
    : null;

  return (
    <div
      ref={overlayRef}
      className={`mp-overlay${pathTool ? " armed" : ""}${moveWhole ? " whole" : ""}`}
      onClick={onStageClick}
      onPointerDown={moveWhole ? beginWholeDrag : undefined}
      onPointerMove={onWholeMove}
      onPointerUp={onWholeUp}
      title={pathTool ? "Click to drop a waypoint at the playhead"
        : moveWhole ? "Drag anywhere to move the whole path" : undefined}
    >
      <button
        data-mp-whole-toggle
        className={`mp-whole-chip${moveWhole ? " active" : ""}`}
        title="Select and move the whole motion path without changing its shape"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => {
          const st = useEditor.getState();
          if (moveWhole) st.setMoveWholePath(false);
          else { st.setPathTool(false); st.setMoveWholePath(true); }
        }}
      >
        {moveWhole ? "✓ Whole path" : "↔ Move whole path"}
      </button>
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
            pointerEvents="stroke"
            style={{ cursor: moveWhole ? "move" : "pointer" }}
            onPointerDown={(e) => {
              if (!moveWhole) useEditor.getState().setMoveWholePath(true);
              beginWholeDrag(e);
            }}
          />
        )}
        {moveWhole && bbox && (
          <g pointerEvents="none">
            <rect
              x={bbox.x0 - 5 * u}
              y={bbox.y0 - 5 * u}
              width={bbox.x1 - bbox.x0 + 10 * u}
              height={bbox.y1 - bbox.y0 + 10 * u}
              fill="none"
              stroke="#f9e2af"
              strokeWidth={u}
              strokeDasharray={`${5 * u} ${4 * u}`}
              opacity={0.9}
            />
            <circle
              cx={(bbox.x0 + bbox.x1) / 2}
              cy={(bbox.y0 + bbox.y1) / 2}
              r={7 * u}
              fill="none"
              stroke="#f9e2af"
              strokeWidth={2 * u}
            />
            <text
              x={W / 2}
              y={H - 12 * u}
              textAnchor="middle"
              fontSize={11 * u}
              fontWeight={700}
              fill="#f9e2af"
              stroke="#11111b"
              strokeWidth={3 * u}
              paintOrder="stroke"
            >
              whole path · drag to move
            </text>
          </g>
        )}
        {ghost && (
          <g opacity={0.85}>
            <circle cx={ghost.x} cy={ghost.y} r={8 * u} fill="none" stroke="#a6e3a1" strokeWidth={stroke} strokeDasharray={`${5 * u} ${4 * u}`} />
          </g>
        )}
        {keys.map((k, i) => {
          const d = displayKeys[i]!;
          const isStart = i === 0;
          const isEnd = i === keys.length - 1;
          const fill = selKey === i ? "#f9e2af" : d.off ? "#fab387" : isStart ? "#a6e3a1" : isEnd ? "#f38ba8" : "#89b4fa";
          const r = (selKey === i ? 8.5 : 6.5) * u;
          const labelY = Math.max(12 * u, d.y - r - 6 * u);
          const arrow = d.dirY < 0 ? (d.dirX < 0 ? "↖" : d.dirX > 0 ? "↗" : "↑")
            : d.dirY > 0 ? (d.dirX < 0 ? "↙" : d.dirX > 0 ? "↘" : "↓")
            : d.dirX < 0 ? "←" : d.dirX > 0 ? "→" : "";
          return (
            <g key={`${k.t.toFixed(3)}-${i}`}>
              <circle
                data-mp-dot={i}
                cx={d.x}
                cy={d.y}
                r={hitR}
                fill="transparent"
                style={{ cursor: "move", pointerEvents: moveWhole ? "none" : "all" }}
                onPointerDown={(e) => onDotDown(e, i, d.off, d)}
                onPointerMove={(e) => onDotMove(e, i)}
                onPointerUp={onDotUp}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  useEditor.getState().removePathKey(clip.id, i);
                }}
              >
                <title>{d.off
                  ? `Point ${i + 1} · off-canvas (${arrow}) · drag to bring it back · double-click to delete`
                  : `Point ${i + 1} · ${k.t.toFixed(2)}s · drag to move · double-click to delete`}</title>
              </circle>
              {d.off && (
                <circle
                  cx={d.x}
                  cy={d.y}
                  r={r + 4 * u}
                  fill="none"
                  stroke="#fab387"
                  strokeWidth={u}
                  strokeDasharray={`${3 * u} ${3 * u}`}
                  style={{ pointerEvents: "none" }}
                />
              )}
              <circle
                cx={d.x}
                cy={d.y}
                r={r}
                fill={fill}
                stroke="#11111b"
                strokeWidth={stroke}
                style={{ pointerEvents: "none" }}
              />
              <text
                x={d.x}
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
                {i + 1}{d.off ? arrow : ""}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
