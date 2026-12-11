# VEdit

A browser-based, plugin-driven video editor. Everything renders deterministically
from a single `.vproj` project file, so any frame at time `t` is always identical —
projects are fully reproducible and portable. Full details in [docs/](./docs/README.md).

## Quick start

```bash
pnpm install
pnpm dev        # http://localhost:5173
pnpm build      # production bundle
pnpm typecheck  # strict TS across all packages
pnpm test       # typecheck + headless engine smoke test
pnpm lint       # Biome (scoped to actively-developed files, see biome.jsonc)
```

Requires Node ≥ 20 and pnpm 11 (`packageManager` is pinned in `package.json`).

## Layout

- `packages/schema` — `.vproj` format (zod), parsing and migrations
- `packages/engine` — deterministic canvas renderer, plugin registry, easings/keyframes
- `packages/plugins-core` — built-in elements (text/image/video/shapes) and animations
- `apps/app` — the React + Zustand editor (Vite)
- `scripts/smoke.ts` — headless engine test (stub canvas ctx)

See [docs/architecture.md](./docs/architecture.md) for the render pipeline and state model.
