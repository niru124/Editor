# Animations

Animations attach to clips and stack in order (see the "Applied" list).
Each entry has a `start` offset, `duration` and `easing`. The Animations panel
(zap icon in the left rail) is always visible; with no clip selected the
preset chips and batch apply still work for track / media / all scopes.

## Groups

| Group | Presets | Placement when added |
| --- | --- | --- |
| **Quick animate** | Fade in, Appear, Pop in, Revolve in | start 0 |
| **In** | Slide in left/right/up/down, Scale in | start 0 |
| **Out** | Fade out, Slide out left/right/up/down, Scale out, Spin out | end of clip |
| **Loop** | Pulse, Wave, Swing, Shimmer, Bounce, Spin | start 0, repeats until clip ends |

Loop animations repeat their cycle for as long as the clip is active
(`loop: true` on the plugin; the engine wraps progress instead of clamping).

## Batch apply

The top of the Animations panel (always visible, even with no clip selected)
applies one preset to many clips in a single undoable step:

- **Animation** — a compact dropdown opens grouped preset chips (Quick /
  In / Out / Loop); toggle any number of presets and every picked one is
  applied in one go. The internal `anim.custom` graph carrier is excluded.
- **Scope** — `Selected` (the multi-selection), `Track` (defaults to the
  selected clip's track; change it in the dropdown), `Videos & images`, or
  `All clips`. The Apply button always shows how many additions the current
  scope × presets resolve to before you commit.
- **Apply** — pushes one history entry, then sizes each preset per clip exactly
  like a single click would (`addPresetToClip`: loop length clamped to the
  clip, In/Quick at start 0, Out at the clip's end). Clip × preset pairs that
  already exist are skipped; a hint confirms the count afterwards.

Build a multi-selection with Ctrl/Cmd-click in the timeline or the `All`
button on a track header. The "Applied" list at the bottom shows every clip in
a multi-selection (name-labelled groups), so batch results are visible per
clip — not just on the primary selection.

## Custom animations

Three ways to create one, all saved with the project (`customAnims` in the
`.vproj`):

1. **Record mouse move (3s)** — move your pointer over the preview; the path is
   sampled into `x`/`y` curves relative to the stage center and **rescaled
   from screen pixels to project units**, so the clip tracks your gesture 1:1
   regardless of how large the preview is displayed. Each custom animation has
   a **Duration slider** (0.3–10s) in the list; entries already applied to a
   clip can be re-timed independently with their own Length slider.
2. **Graph editor** — press `Graph` on any custom animation.
3. Applied entries also expose the generic Length slider in "Applied".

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

## Advanced easing

ToonSquid-style easing designer, living in the collapsible **right dock**
(Properties → Advanced easing), applied to the selected clip's animation
entries:

- **Family list** — Linear, Sine, Quadratic, Cubic, Quartic, Quintic,
  Exponential, Back, Elastic, Bounce.
- **Mode** — Ease In / Ease In Out / Ease Out segmented control under the graph.
- **Intensity** slider (10–300%) scales the family's character (exponent for
  powers, overshoot for Back, oscillation frequency for Elastic).
- **Step** slider (1–20) quantizes the curve into N stair steps (1 = smooth).
- The graph previews the exact curve; diamond handles mark the endpoints.
- **Apply easing** writes a persistent `curve:<family>:<mode>:<intensity>`
  (`:stepN` when stepped) string to the chosen animation entry — it round-trips
  through save/load and resolves in `getEasing` engine-side.

The right dock also hosts fine-tuning sections for the selected clip:
**Transform** (X, Y, scale, rotation, opacity), per-plugin **Style** (rect /
circle fill + geometry, text content/size/weight/color, image & video frame
size with 0 = natural), and more sections will land there over time.

## Engine notes

- `AnimationPlugin` supports `group` (`quick | in | out | loop | custom`) and
  `loop`.
- Easings resolve from the registry plus inline `bezier(...)` and parametric
  `curve:family:mode:intensity[:stepN]` strings (`getEasing` in
  `@vedit/engine`), including `hold` for step interpolation.
- Custom animations evaluate via `evalCurveNorm` — the same function the graph
  editor draws with, so what you see is what renders.
