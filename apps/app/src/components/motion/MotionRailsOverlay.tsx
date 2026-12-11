import { useLayoutEffect, useRef, useState } from "react";
import { type MotionSlider, reshapeSlider, sliderHandles, sliderPoint } from "../../lib/motionSliders";
import { type StageUiMetrics, stageUiMetrics } from "../../lib/stageUi";
import { useEditor } from "../../store";

type HandleName = "start" | "end" | "center";

/**
 * Motion rails for the selected clip: line/arc paths drawn in stage
 * coordinates (SVG viewBox = project size) with draggable reshape handles.
 * Visible only while the Animations panel is open (spec gate) so everyday
 * stage editing is never intercepted. Dragging the clip body near a rail
 * slides it along the rail — handled in StageView's gesture pipeline.
 */
export default function MotionRailsOverlay({
  canvasRef,
}: {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
}) {
  const project = useEditor((s) => s.project);
  const selectedClipId = useEditor((s) => s.selectedClipId);
  const sliders = useEditor((s) => s.motionSliders);
  const rev = useEditor((s) => s.rev);
  const panelOpen = useEditor((s) => s.activePanel === "animations" && s.leftPanelOpen);
  void rev;
  const dragRef = useRef<{ id: string; handle: HandleName; last: { x: number; y: number } } | null>(null);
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
  }, [canvasRef, project?.meta.width, project?.meta.height]);

  if (!project || !selectedClipId || !panelOpen) return null;
  const clipSliders = sliders.filter((s) => s.clipId === selectedClipId);
  if (clipSliders.length === 0) return null;

  const { width: W, height: H } = project.meta;
  const u = metrics?.uiUnit ?? Math.max(1, W / 640);
  const unitsPerPx = metrics?.unitsPerPx ?? Math.max(1, W / 640);
  const hitR = Math.min(22, 18 * (metrics?.scale ?? 1)) * unitsPerPx;
  const stroke = 2 * u;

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

  function onHandleDown(e: React.PointerEvent, slider: MotionSlider, handle: HandleName): void {
    e.stopPropagation();
    e.preventDefault();
    if (useEditor.getState().recordingMotion) return;
    const p = toStage(e);
    if (!p) return;
    dragRef.current = { id: slider.id, handle, last: p };
    (e.target as Element).setPointerCapture?.(e.pointerId);
  }

  function onHandleMove(e: React.PointerEvent, slider: MotionSlider): void {
    const drag = dragRef.current;
    if (!drag || drag.id !== slider.id) return;
    const p = toStage(e);
    if (!p) return;
    const delta = { dx: p.x - drag.last.x, dy: p.y - drag.last.y };
    drag.last = p;
    useEditor.getState().updateMotionSlider(reshapeSlider(slider, drag.handle, p, delta));
  }

  function onHandleUp(e: React.PointerEvent): void {
    dragRef.current = null;
    (e.target as Element).releasePointerCapture?.(e.pointerId);
  }

  function railPath(s: MotionSlider): string {
    const steps = s.kind === "arc" ? 32 : 1;
    const pts: string[] = [];
    for (let i = 0; i <= steps; i++) {
      const pt = sliderPoint(s, i / steps);
      pts.push(`${pt.x.toFixed(1)},${pt.y.toFixed(1)}`);
    }
    return pts.join(" ");
  }

  return (
    <div className="mr-overlay">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        {clipSliders.map((s) => {
          const h = sliderHandles(s);
          const handles: { name: HandleName; pt: { x: number; y: number }; label: string }[] = [
            { name: "start", pt: h.start, label: s.kind === "arc" ? "Arc start" : "Rail start" },
            {
              name: "end",
              pt: h.end,
              label: s.kind === "arc" ? "Arc end (sets sweep/radius)" : "Rail end (sets length/angle)",
            },
          ];
          if (s.kind === "arc" && h.center) {
            handles.push({ name: "center", pt: h.center, label: "Arc center" });
          }
          return (
            <g key={s.id}>
              <polyline
                points={railPath(s)}
                fill="none"
                stroke="#cba6f7"
                strokeWidth={stroke}
                strokeDasharray={`${7 * u} ${5 * u}`}
                strokeLinejoin="round"
                strokeLinecap="round"
                opacity={0.95}
                style={{ pointerEvents: "none" }}
              />
              {handles.map((hd) => (
                <g key={hd.name}>
                  <circle
                    cx={hd.pt.x}
                    cy={hd.pt.y}
                    r={hitR}
                    fill="transparent"
                    style={{ cursor: "move", pointerEvents: "all" }}
                    onPointerDown={(e) => onHandleDown(e, s, hd.name)}
                    onPointerMove={(e) => onHandleMove(e, s)}
                    onPointerUp={onHandleUp}
                  >
                    <title>{`${hd.label} · drag to reshape · linked rails animate as one route`}</title>
                  </circle>
                  <circle
                    cx={hd.pt.x}
                    cy={hd.pt.y}
                    r={6.5 * u}
                    fill={hd.name === "center" ? "#f9e2af" : "#cba6f7"}
                    stroke="#11111b"
                    strokeWidth={stroke}
                    style={{ pointerEvents: "none" }}
                  />
                </g>
              ))}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
