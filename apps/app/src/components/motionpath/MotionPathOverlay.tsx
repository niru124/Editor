import { useRef } from "react";
import type { Clip } from "@vedit/schema";
import { useEditor } from "../../store";
import { renderer } from "../../lib/render";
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

  return (
    <div
      className={`mp-overlay${pathTool ? " armed" : ""}`}
      onClick={onStageClick}
      title={pathTool ? "Click to drop a waypoint at the playhead" : undefined}
    >
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <defs>
          <marker id="mp-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 1 L 9 5 L 0 9 z" fill="#a6e3a1" />
          </marker>
        </defs>
        {keys.length >= 2 && (
          <polyline
            points={line}
            fill="none"
            stroke="#89b4fa"
            strokeWidth={Math.max(2, W / 640)}
            strokeLinejoin="round"
            strokeLinecap="round"
            strokeDasharray={pathTool ? "none" : `${Math.max(6, W / 200)} ${Math.max(4, W / 320)}`}
            markerEnd="url(#mp-arrow)"
            opacity={0.9}
          />
        )}
        {ghost && (
          <g opacity={0.85}>
            <circle cx={ghost.x} cy={ghost.y} r={Math.max(6, W / 160)} fill="none" stroke="#a6e3a1" strokeWidth={Math.max(2, W / 640)} strokeDasharray={`${Math.max(4, W / 320)} ${Math.max(3, W / 480)}`} />
          </g>
        )}
        {keys.map((k, i) => {
          const isStart = i === 0;
          const isEnd = i === keys.length - 1;
          const fill = selKey === i ? "#f9e2af" : isStart ? "#a6e3a1" : isEnd ? "#f38ba8" : "#89b4fa";
          const r = selKey === i ? Math.max(10, W / 110) : Math.max(8, W / 140);
          return (
            <g key={`${k.t.toFixed(3)}-${i}`}>
              <circle
                data-mp-dot={i}
                cx={k.x}
                cy={k.y}
                r={r * 2.2}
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
                strokeWidth={Math.max(2, W / 640)}
                style={{ pointerEvents: "none" }}
              />
              <text
                x={k.x}
                y={k.y - r - 6}
                textAnchor="middle"
                fontSize={Math.max(20, W / 70)}
                fontWeight={700}
                fill={selKey === i ? "#f9e2af" : "#cdd6f4"}
                stroke="#11111b"
                strokeWidth={4}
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
