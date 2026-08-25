# Shapes

Vector shapes and user-imported SVGs, drawn by the `shape.svg` element plugin
(`packages/plugins-core/src/shapeSvg.ts`). `shape.rect` / `shape.circle`
remain separate plugins.

## Shapes panel (left bar)

The rail's **Shapes** icon (or command `panel.shape`) opens the panel:

- **Shapes** — built-ins: 10 native paths (Triangle, Diamond, Pentagon,
  Hexagon, Star, Heart, Arrow, Speech Bubble, Cross, Burst) plus 6 stock
  SVGs (Rounded Square, Hand Outline, Ring Logo, Planet, Double-C,
  Flag Cursor). Click drops a `shape.svg` clip at the playhead (last free
  track, else a new "Shapes N" track).
- **My SVGs** — permanent user library: import `.svg` files (multi-select) or
  paste markup, stored in `localStorage["vedit.shapes.custom"]` (cap 40).
  Survives reloads and is available in every project; delete via the hover ×.
- Custom SVG colors live inside the markup; the clip sizes from the viewBox
  aspect on insert.

- **Images (PNG)** — import PNG files (multi-select); they land in the
  project's media library and appear as cards here. Click drops an
  `image.basic` clip at the playhead — full image powers apply: free
  resize/crop, rounded corners, plus **border** (color + thickness) and
  **drop shadow** (alpha-aware, so transparent PNGs get silhouette shadows)
  from Properties. The **bookmark icon** on a card saves the PNG permanently
  (IndexedDB, cross-project) — saved PNGs appear under **My PNGs (saved)**
  and can be dropped into any project; remove with the hover ×.

## Properties

- **Fill** — fill color for native-path built-ins
- **Border color** — outline color (defaults to the fill)
- **Border (px)** — outline thickness in on-screen px
- **Outline toggle** — *Fill + border* or *Border only* (hollow shape)
- **Width / Height**

Shapes resize exactly like images/videos: corner handles are ratio-locked
(Shift = free distortion), edge handles stretch one axis, and the opposite
side stays anchored (`shape.svg` is in the stage's FREE_RESIZE set).

Cropping is window-aware like images/videos too (`shape.svg` is in
`WINDOW_AWARE_ELEMENTS`): the visible window repaints at the element origin,
the pivot moves to the window center, and crop handles travel with the
content — borders and geometry reference the cropped frame.

Border controls work on **every** shape: native paths stroke natively, and
markup shapes (stock SVGs + imports) get a `<style>` override injected into
the markup before rasterization (`stroke` / `stroke-width` / `fill: none`
with `!important` on all paintable elements), so baked-in artwork colors no
longer block recoloring. With no border set, markup renders verbatim.

## Rendering notes

- Built-in paths are **normalized at load** so their geometry exactly fills
  the 0–100 viewBox (the freecut shapes invariant: path bounds ≡ declared
  size) — selection boxes hug the visible shape, and draw scales the path
  space to `width × height`.
- Built-ins with `path` trace **natively** on the canvas (absolute M/L/C/Z
  parser, `tracePath`) — crisp at any scale, fully deterministic, no
  rasterization. Paths with unsupported commands (arcs, quadratics,
  relatives) fall back to SVG rasterization.
- Markup shapes (stock + custom) rasterize at 2× into an LRU cache of 24.
  The app registers a **resvg-wasm** rasterizer at boot
  (`lib/svgRaster.ts`, `@vedit/resvg-wasm` via the plugin's
  `setSvgRasterizer` hook): once the WASM is ready, markup renders
  synchronously — no blank first frame, deterministic across browsers.
  Until then (or on failure) the browser Blob→Image decode path covers it.
- Path normalization is **svgpath + svg-path-bounds**–based: any path syntax
  (arcs, relatives, shorthand H/V/S/T, quadratics) is canonicalized to
  absolute M/L/C/Z filling the 0–100 viewBox, so most imported paths trace
  natively instead of rasterizing; bounds are true curve bounds.
