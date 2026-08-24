import type { Project } from "@vedit/schema";
import { clipsAtTime, type Renderer } from "@vedit/engine";

/**
 * Canvas alignment snapping: while moving/scaling a clip we compare its
 * center/edges against the canvas and every other active clip, then nudge
 * onto the nearest line within threshold. Pure math lives here; StageView
 * owns pointer flow and draws the returned guides on an overlay canvas.
 */

export interface Box {
  cx: number;
  cy: number;
  w: number;
  h: number;
}

export interface AlignTargets {
  /** Vertical guide lines (x positions): canvas centers/edges + peer lines. */
  xs: number[];
  ys: number[];
  /** Peer boxes for size matching. */
  sizes: { id: string; cx: number; cy: number; w: number; h: number }[];
  /** Canvas bounds for gap-center fallbacks. */
  bounds: { w: number; h: number };
}

export interface SnapMoveResult {
  x: number;
  y: number;
  /** Lit vertical guide lines (x positions). */
  guidesX: number[];
  /** Lit horizontal guide lines (y positions). */
  guidesY: number[];
  /** Equal-spacing fixup that engaged, for special tick rendering. */
  spacing: { axis: "x" | "y"; lo: number; hi: number; mid: number } | null;
  /** Peer matched during size snapping (scale gesture). */
  peerBox: { cx: number; cy: number; w: number; h: number } | null;
  /** Diameter line shown while a rotation sits on a hard angle. */
  rotateGuide?: { cx: number; cy: number; angleDeg: number };
}

export function collectAlignTargets(
  renderer: Renderer,
  project: Project,
  time: number,
  excludeClipId: string | null
): AlignTargets {
  const W = project.meta.width;
  const H = project.meta.height;
  const targets: AlignTargets = {
    xs: [0, W / 2, W],
    ys: [0, H / 2, H],
    sizes: [],
    bounds: { w: W, h: H },
  };
  for (const { clip } of clipsAtTime(project, time)) {
    if (clip.id === excludeClipId || clip.plugin === "audio.basic") continue;
    try {
      const g = renderer.getGizmoState(project, time, clip.id);
      if (!g) continue;
      const w = g.visual.w * g.transform.scale;
      const h = g.visual.h * g.transform.scale;
      const wo = g.windowOffset ?? { x: 0, y: 0 };
      const cx = g.transform.x + wo.x;
      const cy = g.transform.y + wo.y;
      targets.xs.push(cx - w / 2, cx, cx + w / 2);
      targets.ys.push(cy - h / 2, cy, cy + h / 2);
      targets.sizes.push({ id: clip.id, cx, cy, w, h });
    } catch {
      /* skip unmeasurable clips */
    }
  }
  return targets;
}

function nearest(values: number[], anchors: number[]): { delta: number; line: number } | null {
  let best: { delta: number; line: number } | null = null;
  for (const t of values) {
    for (const a of anchors) {
      const d = t - a;
      if (!best || Math.abs(d) < Math.abs(best.delta)) best = { delta: d, line: t };
    }
  }
  return best;
}

/**
 * Gap-center candidate on one axis: the point where the dragged element's
 * center lands exactly in the middle of the leftover space between its two
 * neighbouring peers. A missing neighbour falls back to the canvas edge, so
 * a single element next to one peer still offers the gap's midpoint.
 */
function spacingCandidate(
  peers: AlignTargets["sizes"],
  box: Box,
  axis: "x" | "y",
  boundLo: number,
  boundHi: number
): { delta: number; lo: number; hi: number; mid: number } | null {
  if (peers.length < 1) return null;
  const c = axis === "x" ? box.cx : box.cy;
  const half = axis === "x" ? box.w / 2 : box.h / 2;

  let lo: { v: number } | null = null; // nearest peer edge below
  let hi: { v: number } | null = null; // nearest peer edge above
  for (const p of peers) {
    const pv = axis === "x" ? p.cx : p.cy;
    const ph = axis === "x" ? p.w / 2 : p.h / 2;
    if (pv < c) {
      const edge = pv + ph;
      if (!lo || edge > lo.v) lo = { v: edge };
    } else if (pv > c) {
      const edge = pv - ph;
      if (!hi || edge < hi.v) hi = { v: edge };
    }
  }
  if (!lo && !hi) return null;
  // Missing side falls back to the canvas bound (leftover-space centering).
  lo ??= { v: boundLo };
  hi ??= { v: boundHi };
  const gapL = c - half - lo.v;
  const gapR = hi.v - (c + half);
  if (gapL <= 0 || gapR <= 0) return null;
  const mid = (lo.v + hi.v) / 2;
  return { delta: mid - c, lo: lo.v, hi: hi.v, mid };
}

export function snapMove(
  proposed: { x: number; y: number },
  box: Box,
  targets: AlignTargets,
  threshold: number,
  enabled: boolean
): SnapMoveResult {
  const result: SnapMoveResult = {
    x: proposed.x,
    y: proposed.y,
    guidesX: [],
    guidesY: [],
    spacing: null,
    peerBox: null,
  };
  if (!enabled) return result;

  const anchorsX = [box.cx - box.w / 2, box.cx, box.cx + box.w / 2];
  const anchorsY = [box.cy - box.h / 2, box.cy, box.cy + box.h / 2];

  // Gap-center candidates compete with line snaps by distance.
  const spacingX = spacingCandidate(targets.sizes, { ...box, cx: proposed.x }, "x", 0, targets.bounds.w);
  const spacingY = spacingCandidate(targets.sizes, { ...box, cy: proposed.y }, "y", 0, targets.bounds.h);

  const nx = nearest(targets.xs, anchorsX.map((a) => proposed.x + a - box.cx));
  const ny = nearest(targets.ys, anchorsY.map((a) => proposed.y + a - box.cy));

  if (spacingX && (!nx || Math.abs(spacingX.delta) < Math.abs(nx.delta))) {
    if (Math.abs(spacingX.delta) <= threshold * 1.5) {
      result.x = proposed.x + spacingX.delta;
      result.guidesX = [spacingX.lo, spacingX.mid, spacingX.hi];
      result.spacing = { axis: "x", lo: spacingX.lo, hi: spacingX.hi, mid: spacingX.mid };
    }
  } else if (nx && Math.abs(nx.delta) <= threshold) {
    result.x = proposed.x + nx.delta;
    result.guidesX = [nx.line];
  }

  if (spacingY && (!ny || Math.abs(spacingY.delta) < Math.abs(ny.delta))) {
    if (Math.abs(spacingY.delta) <= threshold * 1.5) {
      result.y = proposed.y + spacingY.delta;
      result.guidesY = [spacingY.lo, spacingY.mid, spacingY.hi];
      result.spacing = { axis: "y", lo: spacingY.lo, hi: spacingY.hi, mid: spacingY.mid };
    }
  } else if (ny && Math.abs(ny.delta) <= threshold) {
    result.y = proposed.y + ny.delta;
    result.guidesY = [ny.line];
  }

  return result;
}

/** Nudges a scale so the visual width or height matches a peer exactly. */
export function snapScaleToPeer(
  natW: number,
  natH: number,
  scale: number,
  targets: AlignTargets,
  threshold: number,
  enabled: boolean
): { scale: number; peer: AlignTargets["sizes"][number] | null } {
  if (!enabled || natW <= 0 || natH <= 0) return { scale, peer: null };
  const w = natW * scale;
  const h = natH * scale;
  let best: { scale: number; peer: AlignTargets["sizes"][number] } | null = null;
  for (const p of targets.sizes) {
    const dw = Math.abs(p.w - w);
    if (dw <= threshold && (!best || dw < Math.abs(best.peer.w - w))) {
      best = { scale: p.w / natW, peer: p };
    }
    const dh = Math.abs(p.h - h);
    if (dh <= threshold && (!best || dh < Math.abs(best.peer.h - h))) {
      best = { scale: p.h / natH, peer: p };
    }
  }
  return best ?? { scale, peer: null };
}

/** Free-resize snapping: match width and/or height to peers independently. */
export function snapSizeToPeers(
  w: number,
  h: number,
  targets: AlignTargets,
  threshold: number,
  enabled: boolean
): { w: number; h: number; peer: AlignTargets["sizes"][number] | null } {
  if (!enabled) return { w, h, peer: null };
  let outW = w;
  let outH = h;
  let peer: AlignTargets["sizes"][number] | null = null;
  let bestW = threshold;
  let bestH = threshold;
  for (const p of targets.sizes) {
    const dw = Math.abs(p.w - w);
    if (dw <= bestW) {
      bestW = dw;
      outW = p.w;
      peer = p;
    }
    const dh = Math.abs(p.h - h);
    if (dh <= bestH) {
      bestH = dh;
      outH = p.h;
      peer = p;
    }
  }
  return { w: outW, h: outH, peer };
}
