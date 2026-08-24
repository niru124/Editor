import type { Crop, Transform } from "@vedit/schema";
import type { Project } from "@vedit/schema";
import type { Renderer } from "@vedit/engine";

export type CropEdge = "left" | "right" | "top" | "bottom";
export type GizmoMode = "move" | "scale" | "rotate" | "crop";

export interface GizmoState {
  transform: Transform;
  full: { w: number; h: number };
  visual: { w: number; h: number };
  crop: Crop;
}

export interface HandlePositions {
  corners: { x: number; y: number }[];
  rotate: { x: number; y: number } | null;
  cropEdges: { edge: CropEdge; x: number; y: number }[];
}

export interface Gesture {
  mode: GizmoMode;
  cropEdge?: CropEdge;
  startStage: { x: number; y: number };
  startT: Transform;
  startCrop: Crop;
  center: { x: number; y: number };
  startAngle: number;
  startDist: number;
  full: { w: number; h: number };
  /** Visible (post-crop) size at gesture start — used for alignment snapping. */
  visual: { w: number; h: number };
}

export function getGizmoState(
  renderer: Renderer,
  project: Project,
  time: number,
  clipId: string
): GizmoState | null {
  const g = renderer.getGizmoState(project, time, clipId);
  if (!g) return null;
  const clip = findClip(project, clipId);
  if (!clip) return null;
  return { ...g, crop: { ...clip.crop } };
}

function findClip(project: Project, clipId: string) {
  for (const track of project.tracks) {
    for (const clip of track.clips) {
      if (clip.id === clipId) return clip;
    }
  }
  return null;
}

export function localToStage(
  tr: Transform,
  lx: number,
  ly: number
): { x: number; y: number } {
  const rad = (tr.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: tr.x + (lx * cos - ly * sin) * tr.scale,
    y: tr.y + (lx * sin + ly * cos) * tr.scale,
  };
}

export function handlePositions(g: GizmoState): HandlePositions {
  const { transform: tr, visual } = g;
  const ox = tr.anchor === "center" ? -visual.w / 2 : 0;
  const oy = tr.anchor === "center" ? -visual.h / 2 : 0;
  return {
    corners: [
      localToStage(tr, ox, oy),
      localToStage(tr, ox + visual.w, oy),
      localToStage(tr, ox, oy + visual.h),
      localToStage(tr, ox + visual.w, oy + visual.h),
    ],
    rotate: localToStage(tr, ox + visual.w / 2, oy - 26),
    cropEdges: [
      { edge: "top", ...localToStage(tr, ox + visual.w / 2, oy) },
      { edge: "bottom", ...localToStage(tr, ox + visual.w / 2, oy + visual.h) },
      { edge: "left", ...localToStage(tr, ox, oy + visual.h / 2) },
      { edge: "right", ...localToStage(tr, ox + visual.w, oy + visual.h / 2) },
    ],
  };
}

export function pickHandle(
  g: GizmoState,
  p: { x: number; y: number },
  hitRadius: number,
  cropMode: boolean
): { mode: GizmoMode; cropEdge?: CropEdge } | null {
  const { corners, rotate, cropEdges } = handlePositions(g);
  if (rotate && Math.hypot(p.x - rotate.x, p.y - rotate.y) <= hitRadius) {
    return { mode: "rotate" };
  }
  for (const c of corners) {
    if (Math.hypot(p.x - c.x, p.y - c.y) <= hitRadius) return { mode: "scale" };
  }
  if (cropMode) {
    for (const ce of cropEdges) {
      if (Math.hypot(p.x - ce.x, p.y - ce.y) <= hitRadius) {
        return { mode: "crop", cropEdge: ce.edge };
      }
    }
  }
  return null;
}

export function createGesture(
  mode: GizmoMode,
  cropEdge: CropEdge | undefined,
  g: GizmoState,
  pointer: { x: number; y: number }
): Gesture {
  return {
    mode,
    cropEdge,
    startStage: pointer,
    startT: { ...g.transform },
    startCrop: { ...g.crop },
    center: { x: g.transform.x, y: g.transform.y },
    startAngle: Math.atan2(pointer.y - g.transform.y, pointer.x - g.transform.x),
    startDist: Math.hypot(pointer.x - g.transform.x, pointer.y - g.transform.y),
    full: g.full,
    visual: g.visual,
  };
}

export interface GesturePatch {
  transform?: Partial<Transform>;
  crop?: Partial<Crop>;
}

export function applyGesture(
  dg: Gesture,
  pointer: { x: number; y: number },
  shift: boolean
): GesturePatch {
  if (dg.mode === "move") {
    return {
      transform: {
        x: dg.startT.x + (pointer.x - dg.startStage.x),
        y: dg.startT.y + (pointer.y - dg.startStage.y),
      },
    };
  }

  if (dg.mode === "scale") {
    const dist = Math.hypot(pointer.x - dg.center.x, pointer.y - dg.center.y);
    const f = dg.startDist > 1 ? dist / dg.startDist : 1;
    return { transform: { scale: Math.max(0.02, dg.startT.scale * f) } };
  }

  if (dg.mode === "rotate") {
    const ang = Math.atan2(pointer.y - dg.center.y, pointer.x - dg.center.x);
    let deg = dg.startT.rotation + ((ang - dg.startAngle) * 180) / Math.PI;
    // Hard angles (0/90/180/270) snap within ±3° by default;
    // Shift switches to the fine 15° ruler instead.
    if (!shift) {
      const hard = Math.round(deg / 90) * 90;
      if (Math.abs(deg - hard) < 3) deg = hard;
    } else {
      const snap = Math.round(deg / 15) * 15;
      if (Math.abs(deg - snap) < 5) deg = snap;
    }
    return { transform: { rotation: Math.round(deg * 10) / 10 } };
  }

  const edge = dg.cropEdge ?? "left";
  const rad = (-dg.startT.rotation * Math.PI) / 180;
  const dxs = pointer.x - dg.startStage.x;
  const dys = pointer.y - dg.startStage.y;
  const dx = (dxs * Math.cos(rad) - dys * Math.sin(rad)) / dg.startT.scale;
  const dy = (dxs * Math.sin(rad) + dys * Math.cos(rad)) / dg.startT.scale;
  const min = 4;
  const crop: Partial<Crop> = {};
  if (edge === "left") {
    crop.left = Math.max(0, Math.min(dg.startCrop.left + dx, dg.full.w - dg.startCrop.right - min));
  } else if (edge === "right") {
    crop.right = Math.max(0, Math.min(dg.startCrop.right - dx, dg.full.w - dg.startCrop.left - min));
  } else if (edge === "top") {
    crop.top = Math.max(0, Math.min(dg.startCrop.top + dy, dg.full.h - dg.startCrop.bottom - min));
  } else {
    crop.bottom = Math.max(0, Math.min(dg.startCrop.bottom - dy, dg.full.h - dg.startCrop.top - min));
  }
  return { crop };
}

export function cursorFor(
  handle: { mode: GizmoMode } | null,
  hoveredClip: boolean
): string {
  if (handle?.mode === "scale") return "nwse-resize";
  if (handle?.mode === "rotate") return "grab";
  if (handle?.mode === "crop") return "crosshair";
  return hoveredClip ? "move" : "default";
}
