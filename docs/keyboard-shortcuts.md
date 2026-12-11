# Keyboard Shortcuts

Playback and editing work when focus is not inside a text input.

## Playback

| Key | Action |
| --- | --- |
| `Space` | Play / pause |
| Drag ruler | Scrub to time |

## Editing

| Key | Action |
| --- | --- |
| `S` | Split selected clip at the playhead (keyframes re-timed on the right half) |
| `M` | Add a timeline marker at the playhead (drag on ruler to move; double-click renames) |
| `C` | Toggle crop handles on the selected element. Cropping pins the source content in place: dragging one edge moves only that edge (the opposite side and the frame never shift), and the dashed selection box always wraps the true visible window |
| `Ctrl/Cmd + D` | Duplicate selected clip right after itself and select the copy |
| `Delete` / `Backspace` | Delete selected clip |

## History

| Key | Action |
| --- | --- |
| `Ctrl/Cmd + Z` | Undo |
| `Ctrl/Cmd + Shift + Z` or `Ctrl/Cmd + Y` | Redo |

History is a 40-step snapshot stack. It covers: clip moves, trims, splits,
deletes, duplicates, asset add/remove, track add/reorder/rename, group ops.
Loading a `.vproj` resets history.

## Timeline mouse

| Action | Result |
| --- | --- |
| Click clip | Select (blue ring; canvas shows dashed bounding box) |
| Ctrl/Cmd + click clip | Toggle clip in/out of the multi-selection (dashed outline on non-primary picks); does not start a drag |
| `All` button on track header | Select every clip in that track |
| Drag clip body | Move in time; drag vertically to move across tracks |
| Drag clip left/right edge | Trim (minimum 0.1s) |
| Double-click track name | Rename track |
| Drag track name up/down | Reorder track (blue insertion bar) |
| Click ruler / drag | Seek |
| `-` / `+` / `Fit` buttons | Zoom timeline (pixels per second) |

## Preview

| Action | Result |
| --- | --- |
| Click an element | Selects it (topmost wins); highlights it in the timeline |
| Drag element | Moves it with **alignment snapping**: canvas center/edges, peer centers/edges, equal-spacing between neighbours (orange ticks); red guide lines show the active snap; **Alt** disables snapping while held |
| Corner-scale element | Keeps the image/video **aspect ratio**, expanding exactly as intended; **Shift** = free distortion. Width/height snap to match another element exactly (purple outline flashes on the matched peer) |
| Side handles | Stretch from that one side (image distorts on that axis only); opposite side stays anchored |
| Rotate element | Hard angles 0°/90°/180°/270° snap within ±3° with a dashed guide + degree readout; **Shift** = fine 15° ruler |
