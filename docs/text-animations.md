# Text Animations

Per-unit motion for text clips — character- or word-level in/loop/out effects
layered on top of any text style. The model (and several presets) come from
freecut's text-motion system; durations are seconds instead of frames.

## Where

**Properties → Text animation** (text clips only), or command
`text.animate`. Three slots:

| Slot | Presets |
| --- | --- |
| **In** | Typewriter, Fade Up, Rise, Cascade, Pop, Wave In, Blur In, Slide In, **Subtitle Pop**, **Subtitle Bounce**, **Whip Up**, **Karaoke Fill** |
| **Loop** | Pulse, Wave, Shimmer, Swing, **Karaoke Sweep**, **Caption Jitter** |
| **Out** | Fade Down, Sink, Pop Out, Blur Out, Erase, **Subtitle Drop** |

The **subtitle** group is word-granular with speech-paced staggers —
captions that pop/bounce/whip in word by word like spoken captions.
**Karaoke Fill** highlights each word with a chosen color and *stays*
filled until the clip ends (the sing-along effect); its **Highlight**
color picker appears in Properties when the preset is selected.
**Karaoke Sweep** is the loop variant — a traveling lift/swell pulse moves
across the words once per cycle instead of persisting.

Every slot has **Duration** (per unit, seconds), **Stagger** (between unit
starts), **Intensity** (0–2 magnitude); In/Out also have **Order**
(forward / backward / random — deterministic seeded shuffle). Picking a
preset seeds the fields with its tuned defaults (e.g. Typewriter = instant
per-char steps, Pop = overshoot easing, Erase = backward order).

## How it works

- The renderer lays the text out into units (granularity comes from the In
  preset's unit — characters or words; Loop/Out reuse it) and evaluates each
  unit's motion channels: `alpha`, `dx`, `dy`, `scale`, `rotation`, `soften`
  (blur). Slots compose: alphas/scales multiply, offsets add; Loop starts
  after In completes.
- Travel distances are fontSize-relative, so presets look the same at any
  size. Background pills fade with their line's average alpha. Image-filled
  (photo knockout) blocks animate as a single unit; echo passes are skipped
  while animated.
- Everything is clip props (`textAnimIn` / `textAnimLoop` / `textAnimOut`),
  so it round-trips through `.vproj` with no schema change and stays
  deterministic — the same frame at time `t` always renders identically.
- Whole-clip transform animations (Animations panel) compose with text
  motion: the transform moves the clip, text motion animates its units.

## Engine notes

- Catalog + evaluator: `packages/plugins-core/src/textAnim.ts` (pure
  functions, headless-testable); painting: `paintAnimatedText` in
  `packages/plugins-core/src/text.ts`.
- Easings reuse the engine registry (`getEasing`), so advanced/custom
  easings work here too.
- Blur (`soften`) uses `ctx.filter` where available and degrades to no blur
  elsewhere.
