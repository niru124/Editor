# Timeline

The timeline is the bottom panel. Time flows left to right; tracks stack top to
bottom. **First track renders at the back** (bottom of the layer stack), later
tracks render on top — reordering tracks changes layering.

## Tracks

- **Add**: click `+ Add track` at the bottom.
- **Reorder ("shuffle")**: drag a track's name cell vertically. A blue insertion
  bar shows the drop position.
- **Rename**: double-click the name cell, type, `Enter` (or `Esc` to cancel).
- Track order is part of the project file, so it survives save/load.

## Clips

Clips are colored by plugin family: text = blue, shapes = purple,
images = green, video = pink.

- **Move**: drag the body. Horizontal = time, vertical = across tracks.
  The clip floats as a ghost while dragging and commits on release.
- **Trim**: drag either edge handle. Minimum duration is 0.1s. Trimming a
  **video's front edge removes that portion of the source** (the in-point
  advances — dragging the edge back restores it); trimming the end drops the
  tail. Splitting a video continues the second half mid-source.
- **Select**: click (Ctrl/Cmd-click for multi-select). The preview draws a
  dashed bounding box with corner handles.
- **Split / duplicate / delete**: toolbar scissors/copy/trash buttons or
  [shortcuts](./keyboard-shortcuts.md) (`S`, `Ctrl/Cmd+D`, `Del`).

## Toolbar

Play/Pause (`▶`/`⏸` symbols), Reset, Cut at playhead, Duplicate, Delete,
Undo/Redo, time readout, zoom `-`/`+`/`Fit`.

## Snapping

While dragging or trimming, times magnetize to:

- other clips' start/end edges (all tracks),
- the playhead,
- timeline start (`0`) and end.

A golden guide line marks an active snap. With nothing near, positions fall
back to whole-frame snapping (`1/fps` grid). Dragging past the visible area
auto-scrolls the timeline.

## Ruler & zoom

- Click or drag the ruler to scrub.
- Tick spacing adapts to zoom; `-`/`+` change pixels-per-second, `Fit` fits the
  whole composition in view.
- The red playhead auto-follows during playback.
