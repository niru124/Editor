import { useEffect, useRef, useState } from "react";
import { useEditor } from "../store";
import { renderer } from "../lib/render";
import {
  applyGesture,
  createGesture,
  cursorFor,
  getGizmoState,
  pickHandle,
  type Gesture,
} from "../lib/gizmo";

interface Props {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
}

export default function StageView({ canvasRef }: Props) {
  const [dragOver, setDragOver] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const hoverCursor = useRef<string>("default");

  function toStage(e: { clientX: number; clientY: number }): { x: number; y: number } | null {
    const canvas = canvasRef.current;
    const project = useEditor.getState().project;
    if (!canvas || !project) return null;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * project.meta.width,
      y: ((e.clientY - rect.top) / rect.height) * project.meta.height,
    };
  }

  function onPointerDown(e: React.PointerEvent<HTMLCanvasElement>): void {
    const canvas = canvasRef.current;
    const st = useEditor.getState();
    if (!canvas || !st.project) return;
    const p = toStage(e);
    if (!p) return;
    const rect = canvas.getBoundingClientRect();
    const hitR = 12 * (st.project.meta.width / rect.width);

    const g = st.selectedClipId
      ? getGizmoState(renderer, st.project, st.time, st.selectedClipId)
      : null;

    if (g) {
      const handle = pickHandle(g, p, hitR, st.gizmoCropMode);
      if (handle) {
        st.pushHistory();
        gesture.current = createGesture(handle.mode, handle.cropEdge, g, p);
        canvas.setPointerCapture(e.pointerId);
        return;
      }
    }

    const hitId = renderer.hitTest(st.project, st.time, p.x, p.y);
    st.select(hitId);
    if (hitId) {
      const g2 = getGizmoState(renderer, st.project, st.time, hitId);
      if (g2) {
        st.pushHistory();
        gesture.current = createGesture("move", undefined, g2, p);
        canvas.setPointerCapture(e.pointerId);
      }
    }
  }

  function onPointerMove(e: React.PointerEvent<HTMLCanvasElement>): void {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const st = useEditor.getState();
    const dg = gesture.current;

    if (!dg) {
      const p = toStage(e);
      if (!p || !st.project) return;
      const rect = canvas.getBoundingClientRect();
      const hitR = 12 * (st.project.meta.width / rect.width);
      let handle = null;
      let hoveredClip = false;
      if (st.selectedClipId) {
        const g = getGizmoState(renderer, st.project, st.time, st.selectedClipId);
        if (g) handle = pickHandle(g, p, hitR, st.gizmoCropMode);
      }
      if (!handle) {
        hoveredClip = renderer.hitTest(st.project, st.time, p.x, p.y) !== null;
      }
      const cursor = cursorFor(handle, hoveredClip);
      if (cursor !== hoverCursor.current) {
        hoverCursor.current = cursor;
        canvas.style.cursor = cursor;
      }
      return;
    }

    if (e.buttons !== 1) return;
    const project = st.project;
    const clipId = st.selectedClipId;
    if (!project || !clipId) return;
    const p = toStage(e);
    if (!p) return;

    const patch = applyGesture(dg, p, e.shiftKey);
    if (patch.transform) st.updateTransform(clipId, patch.transform);
    if (patch.crop) st.updateCrop(clipId, patch.crop);
  }

  function onPointerUp(): void {
    gesture.current = null;
  }

  return (
    <div
      ref={wrapRef}
      className={`stage-wrap${dragOver ? " drop-target" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.relatedTarget === null) setDragOver(false);
      }}
      onDrop={async (e) => {
        e.preventDefault();
        setDragOver(false);
        const files = Array.from(e.dataTransfer.files);
        if (files.length > 0) {
          const { importFiles } = await import("../lib/media.js");
          importFiles(files);
        }
      }}
    >
      <div className="stage-frame">
        <canvas
          id="stage"
          ref={canvasRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onLostPointerCapture={onPointerUp}
        />
      </div>
    </div>
  );
}
