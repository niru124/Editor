# Text Styles

The **Text panel** (left bar) ships 21 style presets across six families —
Basic, Outline, Neon & Glow, Gradient, Caption, Fun. Clicking a card drops a
`text.basic` clip at the playhead (last track when free, otherwise a new
"Text N" track) and selects it; edit the words, size, weight and color in the
Properties dock.

## What presets set

Beyond font family/weight/size/color, the renderer supports:

- **Stroke** — `strokeColor` + `strokeWidth`, painted behind the fill
  (outline / sticker / meme looks)
- **Shadow** — `shadowColor`, `shadowBlur`, `shadowOffsetX/Y` (glows, drops,
  VHS chromatic offset)
- **Gradients** — `gradientFrom`/`gradientTo`, two stops across the text block
  (gold, sunset, chrome, iridescent)
- **Background pill** — `bgColor` + padding/radius per line (caption bars,
  lower thirds)
- Letter spacing and italic variants

## Style identity

Every preset writes its id into the clip as `props.styleId`. This is the
stable hook for the upcoming **per-text animations** layer (a right-dock
section that will animate text on top of any style) — no data migration will
be needed.

Presets live in `apps/app/src/lib/textStyles.ts`; adding one is a single
array entry (`props` for canvas, `preview` CSS for the card).
