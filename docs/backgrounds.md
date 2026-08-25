# Backgrounds

The **Background** panel (rail, wallpaper icon) places full-bleed backdrops
on the background track (track 0 — rendered first, under everything, over
the project's base color). This is different from the timeline's
**Set as background** action, which pins one asset for its own clip.

## Scopes (like the Animations panel)

- **All** — covers every clip in the project.
- **Selected** — spans the selected clips' full extent.
- **Range** — explicit start/end (defaults around the playhead).

Applying resolves overlaps on the background track: fully covered clips are
removed, side overlaps trimmed, straddling clips split — so ranges compose
(aurora everywhere, then a gradient over just the selected span).

## Bookmarks (permanent, cross-project)

Every background card (gradient/animated presets, media, My Backgrounds) and
the custom solid/gradient pickers has a **bookmark** affordance. Bookmarked
backgrounds persist in IndexedDB (`vedit-db`, elements store) and appear
under **Saved backgrounds** in every project and after reloads:

- Recipes store the plugin + full props (media backgrounds store the image /
  video itself and re-import it on apply).
- Click a saved card to apply with the current scope; hover × removes it.

## Kinds

| Kind | Element | Notes |
| --- | --- | --- |
| **Solid** | `shape.rect` | Color presets + picker |
| **Gradient** | `bg.gradient` | Two stops; **orientation** (horizontal/vertical/diagonals), fine angle, drift oscillation + speed — all editable in Properties |
| **Animated** | `bg.aurora` / `bg.bubbles` / `bg.stars` / `bg.gradient (drift)` | Colors + speed/density in Properties |
| **Media** | `image.basic` / `video.basic` | Cover-fitted from the media library |
| **Custom (code)** | `bg.custom` | Your own animation code (below) |

**Blur** (Properties → Blur type): every background supports **Gaussian**
(radius px) and **Pixelate** (mosaic pixel size) with intensity. Images and
videos have the same controls.

Performance: the blur runs as a **single filter pass** over a padded scratch
canvas (not per draw call — a 160-star field costs one pass, not 160), and
the blurred result is **cached per signature** (backgrounds quantize time to
30fps steps; images key on asset/window/size). While paused or scrubbed, a
blurred background replays as one `drawImage`; during playback the cache
still absorbs every other frame.

All animated backgrounds are pure functions of clip-local time — scrubbing
and export are deterministic.

## Custom backgrounds (raw code)

Paste or upload JavaScript directly in the panel:

```js
vedit.registerBackground({
  id: "my-waves",
  name: "My Waves",
  draw(ctx, w, h, t) {
    ctx.fillStyle = "#11111b";
    ctx.fillRect(0, 0, w, h);
    // ...draw with t (seconds into the clip); keep it pure in t
  },
});
```

- **Run & save** evaluates immediately (errors shown inline) and persists the
  snippet (`localStorage["vedit.backgrounds.snippets"]`, cap 30); snippets
  re-run at every boot after plugin code.
- **Upload .js file…** runs the same path for whole files.
- Saved snippets are listed with delete (removal re-applies everything that
  remains). Registered backgrounds appear under **My Backgrounds** with live
  canvas previews and are applied as `bg.custom` clips.
- The plugins editor's `vedit.registerBackground` shares this registry.

## Engine notes

- Elements: `packages/plugins-core/src/backgrounds.ts` (gradient/aurora/
  bubbles/stars/custom), registry in `customBackgrounds.ts`.
- Placement surgery: `apps/app/src/lib/backgrounds.ts` (pure, headless-tested
  in `/tmp/opencode/bg-test.ts`).
- Background clips use topLeft anchoring at the stage origin and size to the
  project dimensions at apply time.
