# Animations

Animations attach to clips and stack in order (see the "Applied to clip" list).
Each entry has a `start` offset, `duration` and `easing`. The Animations panel
(zap icon in the left rail) manages everything for the selected clip.

## Groups

| Group | Presets | Placement when added |
| --- | --- | --- |
| **Quick animate** | Fade in, Appear, Pop in, Revolve in | start 0 |
| **In** | Slide in left/right/up/down, Scale in | start 0 |
| **Out** | Fade out, Slide out left/right/up/down, Scale out, Spin out | end of clip |
| **Loop** | Pulse, Wave, Swing, Shimmer, Bounce, Spin | start 0, repeats until clip ends |

Loop animations repeat their cycle for as long as the clip is active
(`loop: true` on the plugin; the engine wraps progress instead of clamping).

## Custom animations

Two ways to create one, both saved with the project (`customAnims` in the
`.vproj`):

1. **Record mouse move (3s)** — move your pointer over the preview; the path is
   sampled into `x`/`y` curves (relative to where you started) and applied to
   the selected clip immediately.
2. **Graph editor** — press `Graph` on any custom animation.

## Curve editor (fine tuning)

ToonSquid-style value-over-time graph per track: `x`, `y`, `scale`,
`rotation`, `opacity` (dim chips don't have a curve yet — click to create one).

- **Drag keyframe dots** to change time and value.
- **Double-click empty graph** to add a key; **double-click a key** to delete it.
- **Bezier handles** — select a key and drag the two teal handles to fine-tune
  its outgoing segment (stored as `bezier(x1,y1,x2,y2)` easing, clamped to
  -0.5…1.5 vertically for overshoot/bounce).
- **Preset easings** for the selected segment: Linear, Hold (step), In, Out,
  In-Out, Overshoot, Spring, Smooth.
- **Scrub slider** previews the interpolated value at any point.

Values are deltas: `x`/`y`/`rotation` add to the transform, `scale`/`opacity`
multiply (1 = no change).

## Engine notes

- `AnimationPlugin` supports `group` (`quick | in | out | loop | custom`) and
  `loop`.
- Easings resolve from the registry plus inline `bezier(...)` strings
  (`getEasing` in `@vedit/engine`), including `hold` for step interpolation.
- Custom animations evaluate via `evalCurveNorm` — the same function the graph
  editor draws with, so what you see is what renders.
