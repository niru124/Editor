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
images = green, video = pink, audio = peach.

- **Move**: drag the body. Horizontal = time, vertical = across tracks.
  The clip floats as a ghost while dragging and commits on release.
- **Trim**: drag either edge handle. Minimum duration is 0.1s. Trimming a
  **video's front edge removes that portion of the source** (the in-point
  advances — dragging the edge back restores it); trimming the end drops the
  tail. Splitting a video continues the second half mid-source. Audio clips
  behave the same, scaled by playback speed.
- **Media previews**: images show their thumbnail; videos render a filmstrip
  whose tile count grows/shrinks with timeline zoom (12 source frames are
  captured once per asset, spread across its duration — trims reveal exactly
  what content sits under each edge); audio clips draw decoded waveforms,
  also windowed by trim/speed so you see what is being cut.
- **Select**: click (Ctrl/Cmd-click for multi-select). The preview draws a
  dashed bounding box with corner handles.
- **Split / duplicate / delete**: toolbar scissors/copy/trash buttons or
  [shortcuts](./keyboard-shortcuts.md) (`S`, `Ctrl/Cmd+D`, `Del`).

## Groups

Ctrl/Cmd/Shift-click to multi-select clips (timeline or canvas — the stage
draws dashed boxes around non-primary members, and the topbar shows an
"N clips selected" chip), then right-click → **Group**. Grouped clips act as
one element:

- Clicking any member selects the whole group.
- Dragging moves every member; scale/rotate gestures pivot on the grabbed
  clip and orbit/scale the rest about it (per-member scale and rotation
  accumulate the delta).
- Delete removes the whole group; Properties → Transform edits apply
  group-wide.
- Right-click → **Ungroup** dissolves it. The Group item is grayed out
  unless more than one clip is selected.

Group membership is plain data (`clip.groupId`), so it round-trips through
`.vproj` and survives undo/redo snapshots.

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
