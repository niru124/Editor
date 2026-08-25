# Transitions

A freecut-style transition system ported to VEdit's Canvas2D engine: **31
presentations** across seven categories, attached to the *incoming* clip as
`clip.transitionIn` (additive schema field — `.vproj` version stays 1).

## Model

freecut uses cut-centered transitions that consume hidden handles around a
cut. VEdit's equivalent: the spec plays over the first `duration` seconds of
the owning clip and blends away its **outgoing neighbor** — the nearest
previous clip on the same track that is adjacent or overlapping. That clip is
force-rendered past its end during the window (hidden-handle extension:
videos freeze on their last frame, images/shapes hold). With no neighbor, the
transition blends from the project background.

```ts
clip.transitionIn = {
  presentation: "clockWipe",   // registry id (freecut names)
  duration: 0.8,               // seconds
  direction: "from-left",      // directional presentations only
  easing: "easeInOut",         // any registered easing name
  params: {},                  // presentation-specific (dip color, blur…)
}
```

## Pipeline

`Renderer.renderFrame` walks tracks in paint order; when an incoming clip's
window covers `t`, it composites:

1. `base` — snapshot of the stage before the incoming clip paints
2. `left` scene — base + extended outgoing neighbor
3. `right` scene — base + incoming clip
4. the presentation paints the blended full-frame composite, pasted back wholesale

Progress is eased by `spec.easing` and derived from clip-local time only, so
paused/scrubbed/exported frames replay exactly.

## Catalog

| Category | Presentations |
| --- | --- |
| Basic | Fade (equal-power cos²), Iris |
| Dissolve | Cross Dissolve (pixel-noise), Non-Additive, Additive, Blur Dissolve, Dip To Color |
| Motion | Push (directional), Flip (directional), Barn Door, Split |
| Wipe | Wipe (directional), Center, Band, Venetian Blinds, Radial fan, Clock, Spiral, X |
| Iris/Shape | Circle, Oval, Square, Diamond, Triangle, Pentagon, Hexagon, Star, Heart, Cross |
| Custom | Glitch (block scramble + RGB split), Pixelate, Chromatic |

GPU-only freecut presentations that need shaders (sparkles, smooth-cut warp,
liquid distort, lens warp zoom, light leak) are omitted; the rest keep their
freecut ids, categories, directions and default frame durations (÷30 →
seconds).

## UI

- **Transitions panel** (left rail): editor card for the selected clip
  (duration slider, direction select for directional presentations, easing
  select, remove) plus the categorized library — each card plays a live
  looping preview of the presentation between synthetic A/B scenes.
- **Timeline badge**: clips with a transition show opposing-arrows icon;
  click it to jump straight to the Transitions panel.
- **Applied strip** (topbar): chips for everything on the selected clip —
  its transition, animation count, background element, template placeholder —
  clicking one opens the managing panel.
- Ctrl+K: "Apply crossfade…", "Remove transition…", "Manage transition /
  animations on selected clip".

Implementation: catalog in `packages/plugins-core/src/transitions.ts`
(registered via `ALL_TRANSITIONS`), engine seam in
`packages/engine/src/renderer.ts` (`renderTrackTransition`), schema in
`packages/schema/src/index.ts` (`TransitionSpecSchema`).
