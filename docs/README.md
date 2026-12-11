# VEdit Docs

A browser-based, plugin-driven video editor. Everything renders deterministically
from a single `.vproj` project file, so any frame at time `t` is always identical —
projects are fully reproducible and portable.

## Contents

| Doc | What it covers |
| --- | --- |
| [architecture.md](./architecture.md) | Monorepo layout, render pipeline, state model |
| [project-format.md](./project-format.md) | The `.vproj` file format (schema v1) |
| [plugins.md](./plugins.md) | Writing element & animation plugins |
| [timeline.md](./timeline.md) | Timeline: clips, tracks, snapping, zoom |
| [media-library.md](./media-library.md) | Import, groups, thumbnails, removal |
| [text-styles.md](./text-styles.md) | Text panel presets, style props, styleId hook |
| [text-animations.md](./text-animations.md) | Per-unit text motion: in/loop/out presets |
| [shapes.md](./shapes.md) | Shape elements, border options, custom SVG library |
| [backgrounds.md](./backgrounds.md) | Background panel: gradients, animated/media backdrops, scopes, custom code |
| [templates.md](./templates.md) | Layout templates: slots, predefined animations, save/share |
| [transitions.md](./transitions.md) | freecut-transition port: model, pipeline, presentation catalog |
| [animations.md](./animations.md) | Preset groups, custom animations, curve editor |
| [motion-path.md](./motion-path.md) | Canvas motion paths, waypoints, code presets |
| [keyboard-shortcuts.md](./keyboard-shortcuts.md) | Every shortcut |

## Quick start

```bash
pnpm install
pnpm dev        # http://localhost:5173
pnpm build      # production bundle
pnpm typecheck  # strict TS across all packages
pnpm test       # typecheck + headless engine smoke test (scripts/smoke.ts)
pnpm lint       # Biome, scoped to actively-developed files (see biome.jsonc)
```

## Feature status

- Working: canvas preview with selection overlay, multi-track timeline
  (drag/trim/split/duplicate/snap), media library (groups, folder import,
  search, thumbnails), undo/redo, track reorder/rename, `.vproj` save/load,
  image + video elements, fade/slide/scale/pop animations, layout templates
  (built-in presets, save/share, placeholder auto-fill), freecut-style
  transitions between clips on a track.
- Planned: properties panel, effects/transitions/text/Lottie plugin packs,
  audio, MP4 export via WebCodecs.
