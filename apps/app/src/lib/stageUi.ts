/**
 * Shared sizing for stage affordances the user manipulates directly
 * (selection handles, rotation knob, crop handles, motion-path dots/labels).
 *
 * These used to be sized in project pixels, so a 4K or vertical project made
 * them microscopic, while a small preview made them huge relative to the
 * picture. They are now sized in CSS pixels and scaled by the stage's shorter
 * displayed edge, which keeps their visual weight consistent across landscape,
 * square and vertical projects: smaller stages get slightly smaller controls,
 * large stages slightly larger ones (clamped so they never become unusable).
 *
 * The edge-to-scale curve is deliberately gentle (square root, and only a
 * narrow clamp): a big square stage is noticeably larger than a small vertical
 * one, but affordances must not grow at the same rate as the picture or the
 * square preview looks cartoonishly chunky.
 */
export interface StageUiMetrics {
  /** CSS pixels per project unit, before the affordance multiplier. */
  unitsPerPx: number;
  /** Affordance multiplier based on the displayed short edge (0.85–1.05). */
  scale: number;
  /** Project units per scaled UI pixel (`unitsPerPx * scale`). */
  uiUnit: number;
}

/** Displayed short edge, in CSS px, at which affordances use their base size. */
const REFERENCE_SHORT_EDGE = 480;

export function stageUiMetrics(canvas: HTMLCanvasElement, projectWidth: number): StageUiMetrics {
  const rect = canvas.getBoundingClientRect();
  const width = rect.width > 0 ? rect.width : 0;
  const unitsPerPx = width > 0 && projectWidth > 0 ? projectWidth / width : 1;
  const shortEdge = width > 0 && rect.height > 0 ? Math.min(width, rect.height) : REFERENCE_SHORT_EDGE;
  const raw = Math.sqrt(shortEdge / REFERENCE_SHORT_EDGE);
  const scale = Math.min(1.05, Math.max(0.85, raw));
  return { unitsPerPx, scale, uiUnit: unitsPerPx * scale };
}
