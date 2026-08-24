# Shapes

Vector shapes and user-imported SVGs, drawn by the `shape.svg` element plugin
(`packages/plugins-core/src/shapeSvg.ts`). `shape.rect` / `shape.circle`
remain separate plugins.

## Shapes panel (left bar)

The rail's **Shapes** icon (or command `panel.shape`) opens the panel:

- **Shapes** — 10 built-ins: Triangle, Diamond, Pentagon, Hexagon, Star,
  Heart, Arrow, Speech Bubble, Cross, Burst. Click drops a `shape.svg` clip
  at the playhead (last free track, else a new "Shapes N" track).
- **My SVGs** — permanent user library: import `.svg` files (multi-select) or
  paste markup, stored in `localStorage["vedit.shapes.custom"]` (cap 40).
  Survives reloads and is available in every project; delete via the hover ×.
- Custom SVG colors live inside the markup; the clip sizes from the viewBox
  aspect on insert.

## Properties

- **Fill** — fill color for built-ins
- **Border color** — outline color (defaults to the fill)
- **Border (px)** — outline thickness in on-screen px
- **Outline toggle** — *Fill + border* or *Border only* (hollow shape)
- **Width / Height**

## Rendering notes

- Built-in paths are **normalized at load** so their geometry exactly fills
  the 0–100 viewBox (the freecut shapes invariant: path bounds ≡ declared
  size) — selection boxes hug the visible shape, and draw scales the path
  space to `width × height`.
- Built-ins trace **natively** on the canvas (absolute M/L/C/Z parser,
  `tracePath`) — crisp at any scale, fully deterministic, no rasterization.
  Paths with unsupported commands (arcs, quadratics, relatives) fall back to
  SVG rasterization.
- Custom SVGs rasterize offscreen at 2× (Blob → Image, LRU cache of 24);
  loading is async and the render loop paints the raster on the next frame.
  Nothing is painted until decode completes.
