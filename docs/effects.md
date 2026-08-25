# Effects

Per-clip post-process effect stacks — a Canvas2D port of FreeCut's GPU effect
catalog (effect ids, param names, ranges and preset params are preserved
wherever the port allows). Effects live on the clip (`clip.effects[]`) as
data: `{ id, type: "fx.*", enabled, params }`, so they round-trip through
`.vproj` deterministically.

## Pipeline

When a clip has enabled effects, `Renderer.renderClip` paints it alone into a
padded region-local scratch canvas (axis-aligned bounds of its visual
footprint + 48px bleed), post-processes, and pastes the result back:

1. All `filterPart` contributions compose into **one** CSS-filter pass
   (brightness/contrast/saturation/grayscale/sepia/invert/hue/exposure).
2. Remaining effects run in stack order as in-place passes (overlays,
   channel compositing, pixel loops).

Determinism: every time term seeds off clip-local time (wrapped to keep
sin-hash precision), so paused/scrubbed/exported frames replay grain,
scanlines and glitch motion frame-exact. Playback advances them live.

## Catalog

| Category | Effects |
| --- | --- |
| Color | Brightness, Contrast, Saturation, Exposure, Grayscale, Sepia, Invert, Hue Shift, Temperature |
| Stylize | Vignette, Film Grain, Scanlines, Glow |
| Distort | RGB Split, Pixelate, Wave, Mirror |
| Blur | Motion Blur, Zoom Blur |
| Keying | Chroma Key (green/blue, tolerance/softness/spill suppression) |

Not portable to Canvas2D (omitted): barrel-warp CRT curvature, compute-pass
effects (pixel sort), LUT/curves wheels. The CRT/Retro TV presets reproduce
the look with scanlines + vignette + chromatic offset + grain instead.

## Look presets

Ported from FreeCut's `EFFECT_PRESETS`: **CRT, Retro TV, Glitch, Vintage,
Noir, Cold, Warm, Dramatic, Faded** — each appends a tuned stack of instances
to the selected clip (available in the Effects panel and Properties →
Effects → Look preset).

## UI

- **Effects panel** (left rail): categorized library; click to append to the
  selection; presets row.
- **Properties → Effects**: per-effect enable toggle, parameter sliders
  (driven by each plugin's `fields`), remove ×, add-select grouped by
  category, preset select.
- Ctrl+K: "Apply CRT look…", "Remove all effects from selected clip".

Implementation: `packages/plugins-core/src/effects.ts` (catalog + presets),
engine seam in `packages/engine/src/renderer.ts` (`paint` closure +
`effectBox`), schema field in `packages/schema/src/index.ts`
(`EffectInstanceSchema`, additive — version stays 1).
