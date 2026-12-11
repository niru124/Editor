# Architecture

## Monorepo layout

```
packages/
  schema/        @vedit/schema        zod schemas for .vproj, parse/migrate, types
  engine/        @vedit/engine        deterministic renderer (no UI deps)
  plugins-core/  @vedit/plugins-core  built-in elements & animations
apps/
  app/           @vedit/app           React + Zustand editor (Vite)
scripts/
  smoke.ts       headless engine test (esbuild-bundled, stub canvas ctx)
docs/
```

Dependency direction: `schema` ← `engine` ← `plugins-core` ← `app`.
The engine never imports app code; plugins only depend on engine types.

## Render pipeline

```
rAF loop (lib/render.ts)
  → useEditor.getState()            // read time/project imperatively
  → renderer.renderFrame(ctx, project, t, { playing, selectedClipId })
       ├ clipsAtTime(project, t)    // resolve active clips per track
       ├ evaluateTransform(clip)    // keyframes → base transform
       ├ animations.forEach(a => a.apply(easedProgress, params, target))
       └ element.draw(frameCtx, props, transform)
```

Determinism: same `(project, t)` always paints the same frame. Playback mode
(`playing`) is an exception by design — video elements advance in real time —
but paused/scrub/export rendering stays frame-exact.

## State model

One Zustand store (`apps/app/src/store.ts`):

- `project` — the live document. Mutated **in place** for speed; every action
  ends with `set({ rev: rev + 1 })` so React subscribers re-render.
- `rev` — change counter; components subscribe to it instead of deep clones.
- `past` / `future` — undo/redo stacks of `cloneProject(project)` snapshots
  (max 40; string-sharing clone — `structuredClone` would duplicate embedded
  base64 media per step and OOM larger projects). Actions call `pushHistory()`
  before mutating. Exception: `setClipKeyframes` is a raw writer that never
  pushes; its callers (Motion panel, stage pick routing) push once per gesture.
- Motion slice (`lib/motionStoreSlice.ts`, composed into the store): custom-motion
  templates, user code motions, and stage rails. Templates/snippets persist in
  localStorage like custom styles/shapes; rails are session-scoped. Code motions
  compile to animation plugins (`user.motion.<id>`) whose `apply` also receives
  `AnimationApplyCtx { props, clip, stage }` — `props` mutations reach
  `element.draw` in the same frame on the render path (gizmo/hit-test evaluate
  with base props; accepted divergence, noted in the panel hint).
- `time`, `playing`, `selectedClipId`, `pxPerSec` — playback/UI state.
- `selectedClipIds` — multi-selection (Ctrl/Cmd-click in the timeline, or the
  `All` button on a track header); single-select collapses to one entry.
- `activePanel` / `leftPanelOpen` / `rightDockOpen` — which left panel is
  active and whether the left/right docks are expanded.

## Conventions

- **Command palette**: every user-facing feature ships with an entry in
  `lib/commands.ts` (`buildCommands()`) — the Ctrl+K menu is the index of the
  editor.
- **Right-click menus** live in `components/timeline/ClipContextMenu.tsx`
  (generic item/submenu renderer); timeline clips and media cards feed it.
- **Canvas snapping** is pure math in `lib/align.ts` (targets, move/size snap,
  equal-spacing) drawn by a transparent overlay canvas in StageView — the
  engine's `renderFrame` stays free of UI concerns.

Per-frame updates (`time`) flow through the store but only re-render small
subscribed leaves (playhead, time label); the canvas reads state imperatively,
never through React props.

## Recent-projects persistence

freecut-style: recent projects live in **IndexedDB** (`vedit-db`, one atomic
record per project in the `projects` store), not localStorage — embedded
videos blow past localStorage's ~5MB quota. Each record holds the project
JSON plus meta (`name`, dimensions, `savedAt`) and an optional JPEG thumbnail
Blob captured from the stage canvas on save/autosave; the Home list reads
metas from that single store and sorts by `savedAt` (no second index to
drift). Legacy `localStorage` entries are migrated once, then removed.
`.vproj` file export is unchanged.

## Timeline drag pattern (from FreeCut)

Pointer capture on the clip block; during drag the store is **not** touched —
the DOM element translates directly and snap targets are computed from a ref.
On pointer-up one store commit lands the final `{ start, trackId }`.

## Video playback

Two modes inside `video.basic`:

- playing → the `<video>` plays in real time; resync if drift > 200ms
- paused/scrub → throttled seeking (waits for `seeked`, drift > 1/15s)

AssetStore converts embedded data URLs to blob URLs before feeding media
elements (Chromium cannot reliably decode large data-URI media).
