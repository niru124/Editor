# Text Styles

The **Text panel** (left bar) ships 34 style presets across eight families —
Basic, Outline, Neon & Glow, Gradient, Caption, Fun, Thumbnail, Canva FX —
plus **My Styles**, the user-defined layer. Clicking a card drops a
`text.basic` clip at the playhead (last track when free, otherwise a new
"Text N" track) and selects it; edit the words, size, weight and color in the
Properties dock.

## What presets set

Beyond font family/weight/size/color, the renderer supports:

- **Stroke** — `strokeColor` + `strokeWidth`, painted behind the fill
  (outline / sticker / meme looks; transparent fill `#00000000` = hollow)
- **Shadow** — `shadowColor`, `shadowBlur`, `shadowOffsetX/Y` (glows, drops,
  VHS chromatic offset, lifted)
- **Gradients** — `gradientFrom`/`gradientTo`, two stops across the text block
  (gold, sunset, chrome, iridescent); optional `gradientAngle` in degrees
  through the block center (0 = left→right, 90 = top→bottom) — editable in
  Properties and the style builder; unset keeps the legacy vertical span
- **Background pill** — `bgColor` + padding/radius per line (caption bars,
  lower thirds, highlight)
- **Echo** — `echoCount` + `echoDx/Dy`, repeated fading copies behind the fill
  (Canva "Echo"; bounds grow to match so the selection box stays honest)
- **Photo fill** — `fillImageAssetId`: glyphs are knocked out of an image
  (offscreen composite, cover-fit, cached) and blitted as the fill
- Letter spacing and italic variants
- **Alignment** — `textAlign`: left / center / right / justify (justified
  lines stretch word gaps to the block width; the last line stays normal)
- **In-place editing** — double-click a text clip on the stage to edit it
  right there (font-matched overlay, canvas text hidden during editing);
  the Properties → Content field keeps working
- **Rotation** — presets may carry `rotation` (degrees), applied to the clip
  on insert (Red Marker −6°, Slanted −4°)

## Family notes

- **Thumbnail** (`presets-thumbnail.ts`) — YouTube-thumbnail treatments from
  the user's `text.png` reference: Red Marker, No More, Slop Serif.
- **Canva FX** (`presets-canva.ts`) — classic Canva text effects per
  designhub.co/canva-text-effects plus `text2.png` (Groovy Teal) and
  `text3.png` (Photo Fill): Highlight, Hollow, Lifted, 3D Layered, Echo,
  Photo Fill, Glitch Pop, Groovy Teal, Slanted, Spaced Caps.
  Curved text is the one Canva effect not yet modeled (needs per-character
  arc layout).

### Photo Fill (image knockout)

The **Photo Fill** preset fills letters with a picture:

1. On insert, the store resolves an asset — the selected image clip's asset,
   else the most recently imported image — into `props.fillImageAssetId`
   (preset flag `imageFill`).
2. Missing/unloaded images fall back to the flat fill; no crash.
3. Switch the picture anytime via **Properties → Image fill** (lists image
   assets; "None" returns to flat color).
4. Command palette: *Add photo-fill text (image knockout)* (`text.photo-fill`).

## My Styles (user-defined, extensible)

Any text clip's look can become a preset — no code required:

- **Build from scratch**: the **+** button in the Text panel header (or
  command `text.new-style`) opens the **style builder** — a modal with a live
  preview drawn by the real `text.basic` renderer and the full control set
  (font family/weight/size/italic/tracking, flat/gradient/hollow fill, stroke,
  shadow, background pill, echo). Name it and it lands in My Styles.
- **Save from a clip**: select a text clip → bookmark button in the Text
  panel header (or command `text.save-style`) → name it. Captures every style
  prop (stroke, shadow, gradient, pill, echo, photo-fill reference, …) except
  the words and `styleId`.
- **Use**: My Styles cards render at the top of the panel like built-ins;
  photo-fill references are re-validated against the current project on
  insert (dangling ids degrade to flat fill).
- **Delete**: the × on a card (hover).
- **Storage**: `localStorage["vedit.textStyles.custom"]`, capped at 50,
  newest first; tolerant parsing on load.

### Plugins (code-first)

Users can also register fonts and style presets **with JavaScript** — the
`</>` button opens the user-plugins editor (`vedit.registerFont` /
`vedit.registerTextStyle`), and `public/vedit.plugins.js` is a drop-in file
alternative. Plugin presets appear in a **Plugins** section and resolve
through `getTextPreset` like built-ins; see `docs/plugins.md → User scripts`.

This is the extension point for future style packs: ship more arrays in
`apps/app/src/lib/textStyles/` (one file per family) or persist more entries
in the same shape.

## Style identity

Every preset writes its id into the clip as `props.styleId` — the stable
identity for round-tripping and future style tooling. Per-text **animations**
have since shipped as a separate layer (`props.textAnimIn/Loop/Out`,
see `docs/text-animations.md`); they compose with any style without touching
`styleId`.

## Layout

- `apps/app/src/lib/textStyles/` — `types.ts` (contract + font stacks), one
  `presets-*.ts` per family, `index.ts` (registry: `TEXT_PRESETS`,
  `TEXT_CATEGORIES`, `getTextPreset`)
- `apps/app/src/lib/customStyles.ts` — My Styles persistence + preview
  synthesis
- `apps/app/src/components/text/TextStyleBuilder.tsx` — from-scratch builder
  modal (live `text.basic` preview, `buildStyleProps` gating)
- `apps/app/src/components/ColorPicker.tsx` — canvas color field (SV square,
  hue/alpha sliders, Catppuccin swatches, eyedropper, draft hex input) shared
  by the builder and the Properties dock
- `packages/plugins-core/src/text.ts` — the styled draw (stroke, shadow,
  gradient, pill, echo, image-fill knockout)
- Commands: `text.add`, `text.photo-fill`, `text.new-style`, `text.save-style`

Adding a built-in preset is a single array entry in the right family file
(`props` for canvas, `preview` CSS for the card).

## Color picker

`ColorField` (components/ColorPicker.tsx) replaced the native
`<input type="color">` everywhere: swatch button → popover with a
saturation/value canvas, hue + alpha sliders (8-digit hex out, e.g. pill
`#11111bee`), Catppuccin quick swatches, and a hex field with live
per-keystroke updates (Enter commits, Escape reverts). An eyedropper button
appears when the browser exposes the EyeDropper API. Patterns adopted from
freecut's property-controls picker, dependency-free.
