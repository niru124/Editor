import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Clip } from "@vedit/schema";
import { useEditor } from "../store";
import { renderer, resizeCanvas } from "../lib/render";
import { stageUiMetrics } from "../lib/stageUi";
import {
  applyGesture,
  cornerCenter,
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
  snapSizeToPeers,
  type SnapMoveResult,
} from "../lib/align";
import { buildClipMenuItems } from "../lib/clipMenu";
import ContextMenu, { type MenuState } from "./timeline/ClipContextMenu";
import MotionPathOverlay from "./motionpath/MotionPathOverlay";
import MotionRailsOverlay from "./motion/MotionRailsOverlay";
import { routeMotionPick } from "../lib/customMotions";
import { distToSlider, projectToSlider, type MotionSlider } from "../lib/motionSliders";

const SNAP_PX = 8;
/** Plugins whose props carry explicit width/height, so corners can free-resize. */
const FREE_RESIZE = new Set([
  "image.basic",
  "video.basic",
  "shape.rect",
  "shape.svg",
  // The blur region's box IS its width/height props; corners resize it directly.
  "effect.blurRegion",
]);

interface Props {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
}

export default function StageView({ canvasRef }: Props) {
  const [dragOver, setDragOver] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const gesture = useRef<Gesture | null>(null);
  /** Pick gestures push history lazily on first routed write (see pointermove). */
  const pickPushedRef = useRef(false);
  /** Active drag-along-rail slide (Animations panel open only; see pointerdown). */
  const slideRef = useRef<{
    rail: MotionSlider;
    offset: { dx: number; dy: number };
    centerAtGrab: { x: number; y: number };
    baseAtGrab: { x: number; y: number };
    mode: "keys" | "base";
  } | null>(null);
  const hoverCursor = useRef<string>("default");
  const snapRef = useRef<SnapMoveResult | null>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const textEditClipId = useEditor((s) => s.textEditClipId);
  const project = useEditor((s) => s.project);
  const time = useEditor((s) => s.time);
  // Subscribe to the numbers themselves rather than the project object: if the
  // project size is ever changed in place (and a store update follows), the
  // stage must still notice and resize. A 16:9 fallback is used when no
  // project is loaded yet.
  const stageW = useEditor((s) => s.project?.meta.width ?? 16);
  const stageH = useEditor((s) => s.project?.meta.height ?? 9);

  // The drawing buffer must match the project aspect — otherwise a 9:16
  // project renders into the previous 16:9 canvas and looks stretched.
  // Layout effect so the backing store is correct before the first paint.
  useLayoutEffect(() => {
    resizeCanvas();
  }, [stageW, stageH]);

  const stageStyle = {
    "--stage-ar": String(stageW / stageH),
    "--stage-aspect": `${stageW} / ${stageH}`,
  } as React.CSSProperties;
  const editClip = textEditClipId
    ? project?.tracks.flatMap((t) => t.clips).find((c) => c.id === textEditClipId) ?? null
    : null;

  function trackLocked(clipId: string): boolean {
    const p = useEditor.getState().project;
    if (!p) return false;
    return p.tracks.some((t) => t.locked && t.clips.some((c) => c.id === clipId));
  }

  function onDoubleClick(e: React.MouseEvent<HTMLCanvasElement>): void {
    const st = useEditor.getState();
    if (st.recordingMotion) return;
    if (!st.project) return;
    const p = toStage(e);
    if (!p) return;
    const hitId = renderer.hitTest(st.project, st.time, p.x, p.y);
    if (!hitId) return;
    const clip = st.project.tracks.flatMap((t) => t.clips).find((c) => c.id === hitId);
    if (!clip || clip.plugin !== "text.basic") return;
    if (trackLocked(clip.id)) return;
    st.select(hitId);
    st.setTextEditClipId(hitId);
  }

  function onContextMenu(e: React.MouseEvent<HTMLCanvasElement>): void {
    e.preventDefault();
    // On macOS Ctrl+click fires this too — treat the modifier as the
    // multi-select toggle, not as "open clip menu".
    if (e.ctrlKey || e.metaKey) return;
    const st = useEditor.getState();
    if (st.recordingMotion) return;
    if (!st.project) return;
    const p = toStage(e);
    if (!p) return;
    const hitId =
      renderer.hitTest(st.project, st.time, p.x, p.y) ?? st.selectedClipId;
    if (!hitId) return;
    // Right-clicking a member of the current multi-selection KEEPS that
    // selection (so Group sees all of it); clicking elsewhere selects that
    // clip/group as usual.
    if (!st.selectedClipIds.includes(hitId)) {
      st.selectClipOrGroup(hitId);
    }
    setMenu({
      x: e.clientX,
      y: e.clientY,
      items: buildClipMenuItems(useEditor.getState().project!, hitId, {
        selectedIds: useEditor.getState().selectedClipIds,
      }),
    });
  }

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
    // Snap guides use the same adaptive multiplier as the gizmo so they stay
    // proportionate on small vertical/square stages and large displays.
    const project = useEditor.getState().project;
    const uiPx = project ? stageUiMetrics(stage, project.meta.width).scale : 1;
    ctx.strokeStyle = "#f38ba8";
    ctx.fillStyle = "#f38ba8";
    ctx.lineWidth = 1 * uiPx;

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
      ctx.lineWidth = 2 * uiPx;
      ctx.strokeRect(
        (p.cx - p.w / 2) * k,
        (p.cy - p.h / 2) * k,
        p.w * k,
        p.h * k
      );
    }

    // Rotation hard-angle guide: dashed diameter through the element center.
    if (snap.rotateGuide) {
      const g = snap.rotateGuide;
      const rad = (g.angleDeg * Math.PI) / 180;
      const len = (Math.max(rect.width, rect.height) / k) * 0.75;
      const cxp = g.cx * k;
      const cyp = g.cy * k;
      ctx.strokeStyle = "#f38ba8";
      ctx.setLineDash([6 * uiPx, 5 * uiPx]);
      ctx.beginPath();
      ctx.moveTo(cxp - Math.cos(rad) * len * k, cyp - Math.sin(rad) * len * k);
      ctx.lineTo(cxp + Math.cos(rad) * len * k, cyp + Math.sin(rad) * len * k);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = `${11 * uiPx}px ui-monospace, monospace`;
      ctx.fillText(`${Math.round(((g.angleDeg % 360) + 360) % 360)}°`, cxp + 8 * uiPx, cyp - 8 * uiPx);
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
    // Right/middle clicks never touch selection or gestures — the
    // context-menu handler decides what a right-click means.
    if (e.button !== 0) return;
    const p = toStage(e);
    if (!p) return;
    const ui = stageUiMetrics(canvas, st.project.meta.width);
    const hitR = Math.max(12, 11 * ui.scale) * ui.unitsPerPx;

    const g = st.selectedClipId
      ? getGizmoState(renderer, st.project, st.time, st.selectedClipId)
      : null;

    // While recording, the panel owns pointer motion: selection still works
    // (choreography by clicking other elements) but no gesture/history here.
    // Locked tracks are selectable but never gesture-editable.
    const recording = st.recordingMotion;
    const gizmoLocked = st.selectedClipId ? trackLocked(st.selectedClipId) : false;
    if (g && !recording && !gizmoLocked) {
      const clip = st.project.tracks
        .flatMap((t) => t.clips)
        .find((c) => c.id === st.selectedClipId);
      const capFree = !!clip && FREE_RESIZE.has(clip.plugin);
      const handle = pickHandle(g, p, hitR, st.gizmoCropMode, capFree, ui.uiUnit);
      if (handle) {
        // Pick guard: a handle drag on a clip other than the picked one
        // disarms the pick and proceeds as a normal edit.
        const pick = st.motionPick;
        const pickForTarget = pick && pick.clipId === st.selectedClipId ? pick : null;
        if (pick && !pickForTarget) st.setMotionPick(null);
        // Pick gestures defer the history push to the first routed write in
        // pointermove — a swallowed (non-matching) gesture must not leave an
        // empty undo step. Non-pick gestures push here as before.
        pickPushedRef.current = false;
        if (!pickForTarget) st.pushHistory();
        let mode: string;
        if (handle.mode === "scale") {
          // Scale picks need the plain scale gesture: corner/edge patches
          // carry transform.scale = 1 and would write a constant key.
          if (pickForTarget?.pairs.some((pr) => pr.prop === "scale")) mode = "scale";
          else if (handle.corner !== undefined && capFree) mode = "corner";
          else if (handle.side && capFree) mode = "edge";
          else mode = "scale";
        } else {
          mode = handle.mode;
        }
        gesture.current = createGesture(mode as never, handle.cropEdge, g, p, handle.corner, handle.side);
        canvas.setPointerCapture(e.pointerId);
        return;
      }
    }

    const hitId = renderer.hitTest(st.project, st.time, p.x, p.y);
    // Ctrl/Cmd/Shift-click toggles membership in the multi-selection instead
    // of collapsing it — same contract as modifier-click on timeline clips.
    if ((e.ctrlKey || e.metaKey || e.shiftKey) && hitId) {
      st.toggleClipSelect(hitId);
      return;
    }
    if (hitId) st.selectClipOrGroup(hitId);
    else st.select(null);
    // Pick guard (body-drag path): picking is bound to one clip — selecting
    // anything else disarms it instead of writing keys to the wrong clip.
    if (st.motionPick && hitId !== st.motionPick.clipId) st.setMotionPick(null);
    // Clicking anything other than the clip being edited closes the editor.
    if (st.textEditClipId && st.textEditClipId !== hitId) {
      st.setTextEditClipId(null);
    }
    if (hitId && !recording && !trackLocked(hitId)) {
      const g2 = getGizmoState(renderer, st.project, st.time, hitId);
      if (g2) {
        // Same deferred-push rule as the handle path (body-drag pick).
        pickPushedRef.current = false;
        if (!(st.motionPick && st.motionPick.clipId === hitId)) st.pushHistory();
        gesture.current = createGesture("move", undefined, g2, p);
        canvas.setPointerCapture(e.pointerId);
        // Drag-along-rail: with the Animations panel open, grabbing the clip
        // body near one of its rails slides it along the rail instead of a
        // free move. Pick mode (armed for any clip) takes precedence.
        slideRef.current = null;
        const fresh = useEditor.getState();
        if (!fresh.motionPick && fresh.activePanel === "animations" && fresh.leftPanelOpen) {
          const clip = st.project.tracks.flatMap((t) => t.clips).find((c) => c.id === hitId);
          const rails = fresh.motionSliders.filter((s) => s.clipId === hitId);
          if (clip && rails.length > 0) {
            let best: MotionSlider | null = null;
            let bestDist = Infinity;
            for (const rail of rails) {
              const d = distToSlider(rail, p);
              if (d < bestDist) {
                bestDist = d;
                best = rail;
              }
            }
            if (best && bestDist <= 24 * ui.unitsPerPx) {
              const lt0 = st.time - clip.start;
              const ev = renderer.evaluateTransform(
                clip,
                Math.max(0, Math.min(lt0, Math.max(0, clip.duration)))
              );
              const proj = projectToSlider(best, p);
              slideRef.current = {
                rail: best,
                offset: { dx: ev.x - proj.pt.x, dy: ev.y - proj.pt.y },
                centerAtGrab: { x: ev.x, y: ev.y },
                baseAtGrab: { x: clip.transform.x, y: clip.transform.y },
                mode: lt0 >= 0 && lt0 < clip.duration ? "keys" : "base",
              };
            }
          }
        }
      }
    }
  }

  function onPointerMove(e: React.PointerEvent<HTMLCanvasElement>): void {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const st = useEditor.getState();
    // Recording: the Motion panel captures window pointermove itself and
    // drives updateTransform; the stage must not fight it with its own moves.
    if (st.recordingMotion) return;
    const dg = gesture.current;

    if (!dg) {
      const p = toStage(e);
      if (!p || !st.project) return;
      const ui = stageUiMetrics(canvas, st.project.meta.width);
      const hitR = Math.max(12, 11 * ui.scale) * ui.unitsPerPx;
      let handle = null;
      let hoveredClip = false;
      if (st.selectedClipId && !trackLocked(st.selectedClipId)) {
        const g = getGizmoState(renderer, st.project, st.time, st.selectedClipId);
        if (g) {
          const clip = st.project.tracks.flatMap((t) => t.clips).find((c) => c.id === st.selectedClipId);
          handle = pickHandle(g, p, hitR, st.gizmoCropMode, !!clip && FREE_RESIZE.has(clip.plugin), ui.uiUnit);
        }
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

    // Drag-along-rail slide: the rail owns the motion for this drag.
    const slide = slideRef.current;
    if (slide && dg.mode === "move") {
      if (snapRef.current) clearOverlay();
      const proj = projectToSlider(slide.rail, p);
      const center = { x: proj.pt.x + slide.offset.dx, y: proj.pt.y + slide.offset.dy };
      if (slide.mode === "keys") {
        const clip = project.tracks.flatMap((t) => t.clips).find((c) => c.id === clipId);
        if (clip) {
          const lt = Math.max(0, Math.min(st.time - clip.start, Math.max(0, clip.duration - 1e-3)));
          const upsert = (prop: "x" | "y", v: number): void => {
            // Read the legacy `transform.<prop>` track too: writing a fresh
            // one-key plain track would shadow the legacy keys at playback.
            const keys = [...(clip.keyframes[prop] ?? clip.keyframes[`transform.${prop}`] ?? [])];
            const i = keys.findIndex((k) => Math.abs(k.t - lt) < 1e-4);
            if (i >= 0) keys[i] = { ...keys[i]!, v };
            else {
              keys.push({ t: lt, v, easing: "easeInOut" });
              keys.sort((a, b) => a.t - b.t);
            }
            st.setClipKeyframes(clipId, prop, keys);
          };
          upsert("x", Math.round(center.x * 10) / 10);
          upsert("y", Math.round(center.y * 10) / 10);
        }
      } else {
        st.applyTransformToSelection(clipId, {
          x: slide.baseAtGrab.x + (center.x - slide.centerAtGrab.x),
          y: slide.baseAtGrab.y + (center.y - slide.centerAtGrab.y),
        });
      }
      return;
    }

    const patch = applyGesture(dg, p, e.shiftKey);

    if (dg.mode === "corner" || dg.mode === "edge") {
      const thr = SNAP_PX * (project.meta.width / canvas.getBoundingClientRect().width);
      const targets = collectAlignTargets(renderer, project, st.time, clipId);
      const raw = {
        w: Number(patch.props?.width ?? dg.visual.w),
        h: Number(patch.props?.height ?? dg.visual.h),
      };
      const snapped = snapSizeToPeers(raw.w, raw.h, targets, thr, !e.altKey);
      const c = cornerCenter(dg, snapped.w, snapped.h);
      patch.props = { width: Math.round(snapped.w), height: Math.round(snapped.h) };
      patch.transform = { x: c.x, y: c.y, scale: 1 };
      if (snapped.peer) {
        const p = snapped.peer;
        snapRef.current = {
          x: 0,
          y: 0,
          guidesX: [],
          guidesY: [],
          spacing: null,
          peerBox: { cx: p.cx, cy: p.cy, w: p.w, h: p.h },
        };
        drawOverlay();
      } else if (snapRef.current) {
        clearOverlay();
      }
    } else if (patch.transform && dg.mode === "move") {
      const thr = SNAP_PX * (project.meta.width / canvas.getBoundingClientRect().width);
      const targets = collectAlignTargets(renderer, project, st.time, clipId);
      const box = {
        cx: dg.startT.x + dg.windowOffset.x,
        cy: dg.startT.y + dg.windowOffset.y,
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

    // Pick mode: route the post-snap patch into the picked keys and swallow
    // the base-transform write (history was already pushed once on pointerdown).
    const pick = st.motionPick;
    let pickHandled = false;
    if (pick && pick.clipId === clipId) {
      pickHandled = true;
      const routed = routeMotionPick(pick, dg.mode, { transform: patch.transform });
      if (routed) {
        const clip = project.tracks.flatMap((t) => t.clips).find((c) => c.id === clipId);
        if (clip) {
          // Push once, on the first gesture move that actually writes a key.
          const writable = routed.filter(
            ({ prop, idx }) => (clip.keyframes[prop] ?? clip.keyframes[`transform.${prop}`] ?? [])[idx]
          );
          if (writable.length > 0 && !pickPushedRef.current) {
            st.pushHistory();
            pickPushedRef.current = true;
          }
          for (const { prop, idx, v } of writable) {
            const keys = [...(clip.keyframes[prop] ?? clip.keyframes[`transform.${prop}`] ?? [])];
            const cur = keys[idx];
            if (!cur) continue;
            keys[idx] = { ...cur, v };
            st.setClipKeyframes(clipId, prop, keys);
          }
        }
      }
    }

    // Grouped clips move as one element: translations carry every member,
    // scale/rotate pivot on the primary and orbit the rest.
    if (!pickHandled) {
      if (patch.transform) st.applyTransformToSelection(clipId, patch.transform);
      if (patch.crop) st.updateCrop(clipId, patch.crop);
      if (patch.props) st.updateClipProps(clipId, patch.props);
    }

    // Rotation hard-angle guide: draw a diameter line through the center.
    if (dg.mode === "rotate" && patch.transform?.rotation !== undefined) {
      const rot = patch.transform.rotation;
      const isHard = Math.abs((rot % 90) / 90) < 1e-6;
      if (isHard) {
        snapRef.current = {
          x: dg.center.x,
          y: dg.center.y,
          guidesX: [],
          guidesY: [],
          spacing: null,
          peerBox: null,
          rotateGuide: { cx: dg.center.x, cy: dg.center.y, angleDeg: rot },
        };
        drawOverlay();
      } else if (snapRef.current) {
        clearOverlay();
      }
    }
  }

  function onPointerUp(): void {
    gesture.current = null;
    slideRef.current = null;
    pickPushedRef.current = false;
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
      <div className="stage-frame" style={stageStyle}>
        <canvas
          id="stage"
          ref={canvasRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onLostPointerCapture={onPointerUp}
          onDoubleClick={onDoubleClick}
          onContextMenu={onContextMenu}
        />
        <canvas className="stage-overlay" ref={overlayRef} />
        <MotionPathOverlay canvasRef={canvasRef} />
        <MotionRailsOverlay canvasRef={canvasRef} />
        {editClip && (
          <TextStageEditor clip={editClip} canvasRef={canvasRef} onClose={() => useEditor.getState().setTextEditClipId(null)} />
        )}
      </div>
      {menu && <ContextMenu state={menu} onClose={() => setMenu(null)} />}
    </div>
  );
}

/**
 * In-place text editor: a transparent textarea overlaid exactly on the text
 * block (position/rotation/font matched, canvas text hidden via
 * `hiddenClipId`). Edits write straight into clip props; the Properties
 * dock's Content field keeps working as before.
 */
function TextStageEditor({
  clip,
  canvasRef,
  onClose,
}: {
  clip: Clip;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  onClose: () => void;
}) {
  const rev = useEditor((s) => s.rev);
  const project = useEditor((s) => s.project);
  const time = useEditor((s) => s.time);
  void rev;
  const [draft, setDraft] = useState(String(clip.props.text ?? ""));
  const dirty = useRef(false);

  useEffect(() => {
    setDraft(String(clip.props.text ?? ""));
    dirty.current = false;
  }, [clip.id]);

  const canvas = canvasRef.current;
  if (!canvas || !project) return null;
  const rect = canvas.getBoundingClientRect();
  if (rect.width === 0) return null;
  const scale = rect.width / project.meta.width;
  const g = renderer.getGizmoState(project, time, clip.id);
  const tr = clip.transform;
  const w = Math.max(48, (g?.visual.w ?? 200) * scale + 14);
  const h = Math.max(28, (g?.visual.h ?? 60) * scale + 10);
  const align = String(clip.props.textAlign ?? "center");

  return (
    <textarea
      className="text-stage-editor"
      style={{
        left: tr.x * scale,
        top: tr.y * scale,
        width: w,
        height: h,
        transform: `translate(-50%, -50%) rotate(${tr.rotation}deg)`,
        fontFamily: String(clip.props.fontFamily ?? "Inter, system-ui, sans-serif"),
        fontSize: `${Number(clip.props.fontSize ?? 48) * scale}px`,
        fontWeight: String(clip.props.fontWeight ?? "700"),
        fontStyle: (clip.props.fontStyle as "italic" | "normal") ?? "normal",
        color: String(clip.props.fill ?? "#ffffff"),
        letterSpacing: `${Number(clip.props.letterSpacing ?? 0) * scale}px`,
        lineHeight: String(clip.props.lineHeight ?? 1.25),
        textAlign: (align === "justify" ? "justify" : align) as React.CSSProperties["textAlign"],
      }}
      value={draft}
      autoFocus
      onFocus={(e) => e.currentTarget.select()}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onChange={(e) => {
        setDraft(e.target.value);
        if (!dirty.current) {
          dirty.current = true;
          useEditor.getState().pushHistory();
        }
        useEditor.getState().updateClipProps(clip.id, { text: e.target.value });
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") onClose();
      }}
      onBlur={onClose}
    />
  );
}
