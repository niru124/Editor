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
import {
  collectAlignTargets,
  snapMove,
  snapScaleToPeer,
  type SnapMoveResult,
} from "../lib/align";

const SNAP_PX = 8;

interface Props {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
}

export default function StageView({ canvasRef }: Props) {
  const [dragOver, setDragOver] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const hoverCursor = useRef<string>("default");
  const snapRef = useRef<SnapMoveResult | null>(null);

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

  function pxPerUnit(): number {
    const canvas = canvasRef.current;
    const project = useEditor.getState().project;
    if (!canvas || !project) return 1;
    return canvas.getBoundingClientRect().width / project.meta.width;
  }

  function drawOverlay(): void {
    const overlay = overlayRef.current;
    const stage = canvasRef.current;
    if (!overlay || !stage) return;
    const rect = stage.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (overlay.width !== w || overlay.height !== h) {
      overlay.width = w;
      overlay.height = h;
    }
    const ctx = overlay.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);
    const snap = snapRef.current;
    if (!snap) return;

    const k = pxPerUnit();
    ctx.strokeStyle = "#f38ba8";
    ctx.fillStyle = "#f38ba8";
    ctx.lineWidth = 1;

    for (const gx of snap.guidesX) {
      const x = Math.round(gx * k) + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, rect.height);
      ctx.stroke();
    }
    for (const gy of snap.guidesY) {
      const y = Math.round(gy * k) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(rect.width, y);
      ctx.stroke();
    }

    // Equal-spacing ticks + connector.
    if (snap.spacing) {
      const s = snap.spacing;
      ctx.strokeStyle = "#fab387";
      ctx.beginPath();
      if (s.axis === "x") {
        const yMid = s.mid * k;
        ctx.moveTo(s.lo * k, yMid);
        ctx.lineTo(s.hi * k, yMid);
      } else {
        const xMid = s.mid * k;
        ctx.moveTo(xMid, s.lo * k);
        ctx.lineTo(xMid, s.hi * k);
      }
      ctx.stroke();
    }

    // Peer outline flash while size-matching.
    if (snap.peerBox) {
      const p = snap.peerBox;
      ctx.strokeStyle = "#cba6f7";
      ctx.lineWidth = 2;
      ctx.strokeRect(
        (p.cx - p.w / 2) * k,
        (p.cy - p.h / 2) * k,
        p.w * k,
        p.h * k
      );
    }
  }

  function clearOverlay(): void {
    snapRef.current = null;
    drawOverlay();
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

    if (patch.transform && dg.mode === "move") {
      const thr = SNAP_PX * (project.meta.width / canvas.getBoundingClientRect().width);
      const targets = collectAlignTargets(renderer, project, st.time, clipId);
      const box = {
        cx: dg.startT.x,
        cy: dg.startT.y,
        w: dg.visual.w * dg.startT.scale,
        h: dg.visual.h * dg.startT.scale,
      };
      // applyGesture returns the raw moved transform; snap around it.
      const rawX = patch.transform.x ?? dg.startT.x;
      const rawY = patch.transform.y ?? dg.startT.y;
      const snap = snapMove({ x: rawX, y: rawY }, box, targets, thr, !e.altKey);
      patch.transform.x = snap.x;
      patch.transform.y = snap.y;
      snapRef.current = snap;
      drawOverlay();
    } else if (patch.transform?.scale !== undefined && dg.mode === "scale") {
      const thr = SNAP_PX * (project.meta.width / canvas.getBoundingClientRect().width);
      const targets = collectAlignTargets(renderer, project, st.time, clipId);
      const match = snapScaleToPeer(dg.visual.w, dg.visual.h, patch.transform.scale, targets, thr, !e.altKey);
      if (match.peer) {
        patch.transform.scale = match.scale;
        snapRef.current = {
          x: 0, y: 0, guidesX: [], guidesY: [],
          spacing: null,
          peerBox: { cx: match.peer.cx, cy: match.peer.cy, w: match.peer.w, h: match.peer.h },
        };
        drawOverlay();
      } else if (snapRef.current) {
        clearOverlay();
      }
    } else if (snapRef.current) {
      clearOverlay();
    }

    if (patch.transform) st.updateTransform(clipId, patch.transform);
    if (patch.crop) st.updateCrop(clipId, patch.crop);
  }

  function onPointerUp(): void {
    gesture.current = null;
    clearOverlay();
  }

  useEffect(() => {
    const onResize = () => drawOverlay();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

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
        <canvas className="stage-overlay" ref={overlayRef} />
      </div>
    </div>
  );
}
