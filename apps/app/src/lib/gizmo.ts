import type { Crop, Transform } from "@vedit/schema";
import type { Project } from "@vedit/schema";
import type { Renderer } from "@vedit/engine";

export type CropEdge = "left" | "right" | "top" | "bottom";
export type GizmoMode = "move" | "scale" | "rotate" | "crop";

export interface GizmoState {
  transform: Transform;
  full: { w: number; h: number };
  visual: { w: number; h: number };
  /** World-space delta from transform origin to visible-window center. */
  windowOffset: { x: number; y: number };
  /** Merged crop in source units. */
  crop: Crop;
}

export interface HandlePositions {
  corners: { x: number; y: number }[];
  rotate: { x: number; y: number } | null;
  cropEdges: { edge: CropEdge; x: number; y: number }[];
}

export interface Gesture {
  mode: GizmoMode | "corner" | "edge";
  cropEdge?: CropEdge;
  /** For "corner": index of the grabbed corner (0 TL, 1 TR, 2 BL, 3 BR). */
  corner?: number;
  /** For "edge": which side is being dragged. */
  edge?: CropEdge;
  /** Opposite (fixed) edge/corner point in world space. */
  anchor?: { x: number; y: number };
  /** Center-direction signs from the anchor per local axis (+1/-1; 0 on axes the edge doesn't move). */
  sx?: number;
  sy?: number;
  startStage: { x: number; y: number };
  startT: Transform;
  startCrop: Crop;
  center: { x: number; y: number };
  startAngle: number;
  startDist: number;
  full: { w: number; h: number };
  /** Visible (post-crop) size at gesture start — used for alignment snapping. */
  visual: { w: number; h: number };
  /** World offset from transform origin to the visible-window center at start. */
  windowOffset: { x: number; y: number };
}

type Side = Extract<CropEdge, "left" | "right" | "top" | "bottom">;

function sideMidpoints(g: GizmoState): Record<Side, { x: number; y: number }> {
  const { transform: tr, visual } = g;
  const ox = tr.anchor === "center" ? -visual.w / 2 : 0;
  const oy = tr.anchor === "center" ? -visual.h / 2 : 0;
  return {
    top: localToStage(tr, ox + visual.w / 2, oy),
    bottom: localToStage(tr, ox + visual.w / 2, oy + visual.h),
    left: localToStage(tr, ox, oy + visual.h / 2),
    right: localToStage(tr, ox + visual.w, oy + visual.h / 2),
  };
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

export function handlePositions(g: GizmoState, uiUnit = 1): HandlePositions {
  const { transform: tr, full, crop } = g;
  // Visible window in anchor-local source coords (crop-aware).
  const u0 = (tr.anchor === "center" ? -full.w / 2 : 0) + crop.left;
  const v0 = (tr.anchor === "center" ? -full.h / 2 : 0) + crop.top;
  const u1 = u0 + Math.max(1, full.w - crop.left - crop.right);
  const v1 = v0 + Math.max(1, full.h - crop.top - crop.bottom);
  return {
    corners: [
      localToStage(tr, u0, v0),
      localToStage(tr, u1, v0),
      localToStage(tr, u0, v1),
      localToStage(tr, u1, v1),
    ],
    rotate: localToStage(tr, (u0 + u1) / 2, v0 - (30 * uiUnit) / Math.max(0.01, tr.scale)),
    cropEdges: [
      { edge: "top", ...localToStage(tr, (u0 + u1) / 2, v0) },
      { edge: "bottom", ...localToStage(tr, (u0 + u1) / 2, v1) },
      { edge: "left", ...localToStage(tr, u0, (v0 + v1) / 2) },
      { edge: "right", ...localToStage(tr, u1, (v0 + v1) / 2) },
    ],
  };
}

export function pickHandle(
  g: GizmoState,
  p: { x: number; y: number },
  hitRadius: number,
  cropMode: boolean,
  freeResize = true,
  uiUnit = 1
): { mode: GizmoMode; cropEdge?: CropEdge; corner?: number; side?: Side } | null {
  const { corners, rotate, cropEdges } = handlePositions(g, uiUnit);
  if (rotate && Math.hypot(p.x - rotate.x, p.y - rotate.y) <= hitRadius) {
    return { mode: "rotate" };
  }
  for (let i = 0; i < corners.length; i++) {
    const c = corners[i]!;
    if (Math.hypot(p.x - c.x, p.y - c.y) <= hitRadius) return { mode: "scale", corner: i };
  }
  if (cropMode) {
    for (const ce of cropEdges) {
      if (Math.hypot(p.x - ce.x, p.y - ce.y) <= hitRadius) {
        return { mode: "crop", cropEdge: ce.edge };
      }
    }
  } else if (freeResize) {
    // Outside crop mode the side midpoints resize from that edge — only on
    // plugins that actually carry width/height props.
    const mids = sideMidpoints(g);
    for (const side of ["top", "bottom", "left", "right"] as const) {
      const m = mids[side];
      if (Math.hypot(p.x - m.x, p.y - m.y) <= hitRadius * 0.9) {
        return { mode: "scale", side };
      }
    }
  }
  return null;
}

export function createGesture(
  mode: GizmoMode | "corner" | "edge",
  cropEdge: CropEdge | undefined,
  g: GizmoState,
  pointer: { x: number; y: number },
  corner?: number,
  edge?: Side
): Gesture {
  const gesture: Gesture = {
    mode,
    cropEdge,
    corner,
    edge,
    startStage: pointer,
    startT: { ...g.transform },
    startCrop: { ...g.crop },
    center: { x: g.transform.x, y: g.transform.y },
    startAngle: Math.atan2(pointer.y - g.transform.y, pointer.x - g.transform.x),
    startDist: Math.hypot(pointer.x - g.transform.x, pointer.y - g.transform.y),
    full: g.full,
    visual: g.visual,
    windowOffset: g.windowOffset ?? { x: 0, y: 0 },
  };
  if (mode === "corner" && corner !== undefined) {
    // Opposite corner is the fixed anchor; center-direction signs follow.
    const opposite = [3, 2, 1, 0][corner]!;
    const { corners } = handlePositions(g);
    const ox = g.transform.anchor === "center" ? -g.visual.w / 2 : 0;
    const oy = g.transform.anchor === "center" ? -g.visual.h / 2 : 0;
    const localCorners = [
      { x: ox, y: oy },
      { x: ox + g.visual.w, y: oy },
      { x: ox, y: oy + g.visual.h },
      { x: ox + g.visual.w, y: oy + g.visual.h },
    ];
    gesture.anchor = corners[opposite] ?? { x: g.transform.x, y: g.transform.y };
    const centerXLocal = ox + g.visual.w / 2;
    const centerYLocal = oy + g.visual.h / 2;
    const lc = localCorners[corner]!;
    gesture.sx = lc.x > centerXLocal ? 1 : -1;
    gesture.sy = lc.y > centerYLocal ? 1 : -1;
  }
  if (mode === "edge" && edge) {
    // Fixed anchor is the opposite side's midpoint; the center moves along
    // the grabbed axis only.
    const mids = sideMidpoints(g);
    const anchorMap: Record<Side, Side> = {
      left: "right",
      right: "left",
      top: "bottom",
      bottom: "top",
    };
    gesture.anchor = mids[anchorMap[edge]];
    gesture.sx = edge === "right" ? 1 : edge === "left" ? -1 : 0;
    gesture.sy = edge === "bottom" ? 1 : edge === "top" ? -1 : 0;
  }
  return gesture;
}

export interface GesturePatch {
  transform?: Partial<Transform>;
  crop?: Partial<Crop>;
  props?: Record<string, unknown>;
}

/**
 * Corner resize: aspect ratio is preserved by default (the image expands
 * exactly as intended); Shift unlocks free distortion.
 */
export function computeCornerResize(
  dg: Gesture,
  pointer: { x: number; y: number },
  shift: boolean
): { w: number; h: number } {
  const rad = (-dg.startT.rotation * Math.PI) / 180;
  const dxs = pointer.x - dg.startStage.x;
  const dys = pointer.y - dg.startStage.y;
  const dx = dxs * Math.cos(rad) - dys * Math.sin(rad);
  const dy = dxs * Math.sin(rad) + dys * Math.cos(rad);
  const sx = dg.sx ?? 1;
  const sy = dg.sy ?? 1;
  const rawW = dg.visual.w + sx * dx;
  const rawH = dg.visual.h + sy * dy;
  if (shift) {
    // Free distortion escape hatch.
    return { w: Math.max(16, rawW), h: Math.max(16, rawH) };
  }
  // Ratio-locked: scale from the dominant axis so both grow together.
  const f = Math.max(
    Math.max(16, rawW) / dg.visual.w,
    Math.max(16, rawH) / dg.visual.h
  );
  return { w: Math.max(16, dg.visual.w * f), h: Math.max(16, dg.visual.h * f) };
}

/**
 * Edge resize: stretches only along the grabbed side's axis (the image
 * distorts in that one dimension), anchored on the opposite side.
 */
export function computeEdgeResize(
  dg: Gesture,
  pointer: { x: number; y: number }
): { w: number; h: number } {
  const rad = (-dg.startT.rotation * Math.PI) / 180;
  const dxs = pointer.x - dg.startStage.x;
  const dys = pointer.y - dg.startStage.y;
  const dx = dxs * Math.cos(rad) - dys * Math.sin(rad);
  const dy = dxs * Math.sin(rad) + dys * Math.cos(rad);
  if (dg.edge === "left" || dg.edge === "right") {
    const sx = dg.sx ?? 1;
    return { w: Math.max(16, dg.visual.w + sx * dx), h: dg.visual.h };
  }
  const sy = dg.sy ?? 1;
  return { w: dg.visual.w, h: Math.max(16, dg.visual.h + sy * dy) };
}

/** Center position that keeps the opposite corner anchored for given sizes. */
export function cornerCenter(
  dg: Gesture,
  w: number,
  h: number
): { x: number; y: number } {
  const sx = dg.sx ?? 1;
  const sy = dg.sy ?? 1;
  const rr = (dg.startT.rotation * Math.PI) / 180;
  const ox = ((sx * w) / 2) * Math.cos(rr) - ((sy * h) / 2) * Math.sin(rr);
  const oy = ((sx * w) / 2) * Math.sin(rr) + ((sy * h) / 2) * Math.cos(rr);
  const a = dg.anchor ?? { x: dg.startT.x, y: dg.startT.y };
  return { x: a.x + ox, y: a.y + oy };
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

  if (dg.mode === "corner") {
    const { w, h } = computeCornerResize(dg, pointer, shift);
    const c = cornerCenter(dg, w, h);
    return {
      props: { width: Math.round(w), height: Math.round(h) },
      transform: { x: c.x, y: c.y, scale: 1 },
    };
  }

  if (dg.mode === "edge") {
    const { w, h } = computeEdgeResize(dg, pointer);
    const c = cornerCenter(dg, w, h);
    return {
      props: { width: Math.round(w), height: Math.round(h) },
      transform: { x: c.x, y: c.y, scale: 1 },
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
  const invScale = 1 / Math.max(0.01, dg.startT.scale);
  // Crop values live in unscaled source units — convert pointer deltas.
  const dx = (dxs * Math.cos(rad) - dys * Math.sin(rad)) * invScale;
  const dy = (dxs * Math.sin(rad) + dys * Math.cos(rad)) * invScale;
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
  handle: { mode: GizmoMode; corner?: number; side?: Side } | null,
  hoveredClip: boolean
): string {
  if (handle?.mode === "scale") {
    if (handle.side === "left" || handle.side === "right") return "ew-resize";
    if (handle.side === "top" || handle.side === "bottom") return "ns-resize";
    if (handle.corner === 0 || handle.corner === 3) return "nwse-resize";
    if (handle.corner === 1 || handle.corner === 2) return "nesw-resize";
    return "nwse-resize";
  }
  if (handle?.mode === "rotate") return "grab";
  if (handle?.mode === "crop") return "crosshair";
  return hoveredClip ? "move" : "default";
}
