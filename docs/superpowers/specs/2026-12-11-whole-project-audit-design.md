# Design: Whole-project audit + finish custom motions (Approach C)

**Date:** 2026-12-11 · **Status:** draft for approval · **Branch:** `feat/audit-custom-motions` (off `main` @ `87b841a`)

## Intent and why

A whole-project audit (2026-12-11) found a healthy monorepo — `schema ← engine ← plugins-core ← app`,
129 tracked files, clean git history — with three problems worth a single coordinated pass:

1. **The working tree does not typecheck.** `pnpm typecheck` fails with 38 errors, all in
   untracked WIP for a "custom motions" feature (`components/motion/MotionPanel.tsx` +
   `lib/customMotions.ts`, `lib/motionCode.ts`, `lib/motionSliders.ts`, `lib/motionCodeExamples.ts`).
   Tracked code at HEAD is clean; the WIP is not lost, but it is also not wired to anything —
   no store actions, no engine export, no panel mounting, no stage overlay, no CSS.
2. **Nothing automated guards the build.** No CI, no lint/format script, and `scripts/smoke.ts`
   is not referenced by any `package.json` script. This is how an unclosed brace in the single
   3,362-line `styles.css` once silently killed all timeline styles (previous session), and how
   today's typecheck breakage accumulated unnoticed.
3. **Monolith files concentrate risk.** `styles.css` (3,362 lines), `store.ts` (1,469),
   `RightDock.tsx` (961), `Timeline.tsx` (847), `exportVideo.ts` (834). The two worst offenders
   are the ones this project touches most.

The user picked **Approach C**: stabilization (A) + structural refactor (B) + finishing the
custom-motions feature. This document designs all three as one phased project where every phase
ends green (typecheck + build + smoke).

## Goals

- `main` (via the feature branch) typechecks, builds, and passes the smoke test at every phase gate.
- Custom motions feature works end-to-end in the editor:
  - **My Motions** — save a clip's keyframes as a reusable relative template; apply to any clip.
  - **Motion recording** — record pointer movement over the stage into x/y keyframes.
  - **Pick mode** — "set by moving clip": drag/scale/rotate on stage writes into picked keys live.
  - **Motion rails/sliders** — line/arc rails drawn on stage; "Animate along" bakes the rail
    path (chained if linked, optional return pass) into x/y keyframes.
  - **Custom code motions** — user JS snippets (`fn(p, t, props, ctx)`) compiled to animation
    plugins that can drive transform *and* live element props; saved, applied, deleted.
- Scratch/debug files removed from `apps/app/`; root README added; `docs/architecture.md`
  drift fixed (`structuredClone` → `cloneProject`, per the OOM fix in `37d2692`).
- Automated guardrails: `pnpm test` runs typecheck + smoke; CI runs both on push/PR;
  lint/format enforced (tool choice left to builder — Biome preferred, zero-config).
- `styles.css` split by area; `store.ts` split into slices — with the new motion slice born
  separate rather than added to the monolith and split later.

## Non-goals

- No `.vproj` schema change. Motion templates and code snippets persist in `localStorage`,
  exactly like custom text styles / custom shapes / custom animations already do. Applied code
  motions become `clip.animations[]` entries (`user.motion.<id>`); full fidelity on machines
  without the snippet matches the existing custom-animation precedent — documented, not solved.
- No new editor features beyond wiring what the WIP panel already implements.
- No dependency swaps (React 19, Vite 7, Zustand 5 stay).
- No visual redesign. CSS split must be behavior-identical; checked per phase.

## Anti-goals (failure looks like)

- Breaking existing user animation snippets (`wrapAsAnimationPlugin`, 3-arg `apply`) while
  adding the 4-arg ctx — engine change must be backward compatible.
- A CSS-split regression (the historical failure mode: silently dead rules). Each stylesheet
  extraction is its own commit, verified visually + by a CSS-parse check in CI.
- Losing the untracked WIP. First commit on the branch is a snapshot of it as-is.

## Constraints

- pnpm workspace, Node ≥ 20; typecheck is strict with `noUncheckedIndexedAccess`.
- Store convention (existing): project mutated in place, `rev` bumped per action,
  `pushHistory()` *before* mutation for undo. `setClipKeyframes` follows the panel's existing
  usage: panel calls `pushHistory()` itself around batches, so the raw writer must not push.
- Determinism: engine rendering stays a pure function of `(project, t)`; code-motion snippets
  run inside the existing per-frame try/catch isolation in `Renderer.evaluateTransform`.
- Dependency direction preserved: `schema ← engine ← plugins-core ← app`. Engine gains types
  only; no app imports leak in.
- No circular imports: `lib/render.ts` owns the `registry` singleton and imports `store.ts`;
  the store must not import `render.ts`. Registry access for motion-code sync goes through an
  injected setter — the same pattern as `setSvgRasterizer` (main.tsx) and
  `registerEaseResolver` (motionSliders.ts).

## Approaches considered

The user chose between A (stabilize only), B (A + refactor), and C (all + finish motions) on
2026-12-11 and picked **C**. Within C, three ordering options were considered:

1. **Snapshot → engine → store slice → stage wiring → panel mounting/CSS → guardrails → refactor**
   (chosen). Each commit after the snapshot moves toward green; refactor happens last, on a
   working feature, in small verified steps.
2. *Refactor first, feature second* — rejected: splitting `store.ts` before adding the motion
   slice means touching it twice, and the feature stays broken longest.
3. *Feature-first big-bang, refactor after* — rejected: one giant unreviewable diff; the CSS
   and store splits are exactly the changes that need small, revertible commits.

## The parts of the how, as decided

### Phase 0 — Preserve & branch
- `git checkout -b feat/audit-custom-motions`; first commit snapshots all untracked WIP
  (motion files + scratch `.mjs`) with a `wip:` message. Typecheck is expected red at this point.
- Delete the 14 scratch files in `apps/app/` (`bisect*.mjs`, `frames*.mjs`, `probe.mjs`,
  `matrix.mjs`, `napiq.mjs`, `proxytest.mjs`, `samplefire.mjs`, `scratchlog.mjs`, `domtest.mjs`)
  and the root `session-ses_fd1f.md`; gitignore scratch patterns. (Separate commit from the
  snapshot; builder's call whether before or after it, but before Phase 1.)

### Phase 1 — Engine: `AnimationApplyCtx`
- `packages/engine/src/types.ts`: add
  `AnimationApplyCtx { props: Record<string, unknown>; clip: Clip; stage: { width; height } }`
  and extend `AnimationPlugin.apply(progress01, params, target, ctx?)`.
- `Renderer.evaluateTransform(clip, localTime, opts?)`: new optional third parameter
  `{ props?, stage?, project? }` (exact shape builder's call, must keep all current callers —
  `MotionPathOverlay`, `MotionPathSection`, smoke — compiling unchanged). When `props` is
  supplied, animations receive it as `ctx.props`; `ctx.clip` is the clip; `ctx.stage` from opts
  or a sane default (1280×720, matching motionCode.ts's existing fallback).
- `renderClip`: build `props = { ...element.defaults, ...clip.props }` **before**
  `evaluateTransform`, pass that object in, and draw with the same object — so a snippet's
  `props.blur = …` mutates what `element.draw` sees in the same frame. This is the one
  behavior-visible change; built-in plugins that ignore ctx are unaffected.
- Custom-animation wrapper (`plugins-core/src/customAnimations.ts`) untouched: its `apply`
  simply ignores the 4th argument.
- **Fidelity scope** (user decision): faithful props/stage are guaranteed on the `renderClip`
  draw path (preview + export). Gizmo bounds, hit-test, multi-box and app-side
  `evaluateTransform` callers keep using base (unmutated) props — accepted divergence,
  documented in the panel hint and docs. A snippet that drives `t.*` from `props`/`ctx.stage`
  can therefore draw correctly while its gizmo sits at the base pose; snippets driving only
  `t.*` from `p` are fully consistent everywhere. Passing real stage size into internal
  renderer callers that already have the project is free and should be done; passing mutated
  props there is out of scope.
- Smoke test extension: register a probe animation that mutates `ctx.props` and asserts the
  draw received it; assert a legacy 3-arg plugin still applies.

### Phase 2 — Store motion slice
New slice file (e.g. `apps/app/src/lib/motionStoreSlice.ts`, composed into `store.ts` — layout
is builder's call, isolation is not) implementing exactly what `MotionPanel.tsx` already calls:

State: `customMotions: MotionTemplate[]`, `motionCodes: MotionCodeSnippet[]`,
`motionSliders: MotionSlider[]`, `motionPick: MotionPick | null`, `recordingMotion: boolean` —
hydrated from the existing localStorage loaders in `customMotions.ts` / `motionCode.ts`.

Actions (signatures reverse-engineered from panel call sites — the panel is the spec):
- `setClipKeyframes(clipId, prop, keys | null)` — raw writer, **no** `pushHistory` (panel pushes).
- `shiftClipKeyframes(clipId, deltaSeconds)` — shifts all tracks of a clip by the delta.
- `saveCustomMotion(name, relativeTracks) → void`, `applyCustomMotion(id)` (pushes history,
  converts via `toAbsoluteTracks` against each selected clip's base), `deleteCustomMotion(id)`.
- `saveMotionCode(name, code, returnPass) → boolean` (false if compile fails — panel relies on
  the return value), `applyMotionCode(id, duration)` (**primary selected clip only** — the
  panel button says "the selected clip" and disables without one; differs from
  `applyCustomMotion` which applies to all selected clips; pushes history, adds
  `{ plugin: "user.motion.<id>", start: 0, duration, easing: "linear", params: {} }` — exact
  Animation record shape per schema), `deleteMotionCode(id)` (also unregisters).
- `addMotionSlider(clipId, kind, origin, canvasW)`, `updateMotionSlider(slider)`,
  `removeMotionSlider(id)`, `animateAlongSliders(ids, { duration, easing, returnPass })`
  (pushes history once; resolves sliders for the selected clip; uses `buildPathKeys` with
  `t0 = 0` — panel inspected: keys are clip-local).
- `setMotionPick(pick | null)`, `setRecordingMotion(bool)` — plain setters (panel also writes
  these via `useEditor.setState`, which must keep working, so they are plain fields).

Init wiring in `main.tsx` (existing boot sequence there): after registry creation,
register the ease resolver for motionSliders (`registerEaseResolver(getEasing)`), inject the
registry into the motion slice setter, and `syncMotionRegistry(savedCodes, registry)`.
Save/delete actions re-sync through the injected registry (unregister-then-register, per
`syncMotionRegistry`).

### Phase 3 — Stage wiring (StageView)
Currently nothing on stage knows about pick mode, recording, or rails. Add, following the
`MotionPathOverlay` precedent (transparent overlay canvas, pure-math helpers in `lib/`):
- **Pick routing**: when `motionPick` is armed, stage gestures route through
  `routeMotionPick(pick, gestureMode, patch)`; on a match, write the returned
  `(prop, idx, v)` triples via `setClipKeyframes` (history pushed once per gesture) and
  swallow the normal base-transform write; on no-match, swallow the gesture entirely
  (per `routeMotionPick` docs). Builder's-call resolutions from the builder check:
  while armed, suppress the free-resize corner/edge conversion for scale picks (use the
  plain scale gesture — corner-resize patches carry `transform.scale = 1` and would route
  to a constant); route the post-snap patch (the one that would actually commit); guard on
  `pick.clipId` === gesture target — a drag starting on a different clip falls through to
  normal editing and clears the pick, never writing keys to the wrong clip. Opacity picks
  have no stage gesture (`routeMotionPick` returns null): do not arm pick for opacity
  (panel copy/UI adjustment in Phase 4).
- **Recording**: while `recordingMotion` is true (including the 3s ready countdown), stage
  pointerdown still selects the hit clip (choreography-by-clicking is an advertised panel
  feature) but **never** creates a gesture and never pushes history; double-click text edit
  and context-menu selection are suppressed for the duration. The panel drives
  `updateTransform` directly from its own window pointermove.
- **Rails overlay**: draw each selected clip's rails (handles from `sliderHandles`, scaled
  via `stageUiMetrics` like other affordances), drag handles through `reshapeSlider`,
  commit via `updateMotionSlider`. Off-canvas handle affordance follows the existing
  motion-path pattern (edge handle when the real one is off-stage). **Visibility gate**
  (user decision): rails render only while the Animations/Motion panel is open and the
  clip is selected — everyday stage editing is untouched when the panel is closed; rail
  handles take pointer priority only in that gated mode.
- **Drag-along-rail** (user decision, in scope): with the panel open, dragging the clip
  body near one of its rails slides the clip along the nearest rail within a grab
  threshold (builder sets it via `stageUiMetrics`, e.g. ~24 UI px): the element follows
  the rail live (`projectToSlider`), and x/y keys are upserted at the playhead's
  clip-local time (creating tracks if absent, following the store's existing path-key
  upsert precedent); history pushed once per drag. If the playhead is outside the clip,
  the clip still slides along the rail but no keys are written (base transform only).

### Phase 4 — Panel mounting + CSS
- `MotionPanel` is mounted nowhere today. `PanelId "motion"` in the left rail already means
  *Motion Path* (`MotionPathPanel`). Decision: the custom-motions panel joins the
  **Animations** left panel as a section (it is animation authoring, shares
  `anim-group`/`custom-list` styling the WIP already uses), with a command-palette entry in
  `lib/commands.ts` per the architecture convention ("every feature ships with a palette
  entry"). Builder may alternatively add a new `PanelId`; either way the palette entry and
  `docs/` note are required.
- CSS: audit every class in `MotionPanel.tsx`/`MotionPreview.tsx` against `styles.css`;
  missing today include `mtn-code`, `mtn-chain`, `mtn-slider-row`, `mtn-playline`,
  `mtn-ex-chip` and friends — add them (in the new motion stylesheet if Phase 6 lands first,
  else in `styles.css` and moved during the split).

### Phase 5 — Guardrails & docs (Approach A remainder)
- Root `package.json`: `"test": "pnpm typecheck && pnpm smoke"`, `"smoke"` script bundling
  `scripts/smoke.ts` with esbuild and running it (the header/docs already describe this flow;
  make it one command). Extend smoke per Phase 1.
- GitHub Actions workflow: install (pnpm cache), typecheck, test, build, and a CSS parse
  check (the linter's CSS handling or a tiny node parse) so an unclosed brace fails CI loudly.
- Lint/format: Biome (single binary, no config sprawl) — or ESLint+Prettier if builder prefers.
  Scope decision (builder's call): **touched-files only, no repo-wide reformat** — `pnpm lint`
  passes on files touched by this project and CI is green without a mass-format diff landing
  ahead of the Phase 6 refactor. Mechanism is builder's choice (config ignores for legacy
  violations, scoped invocation, etc.). Note: `motionCode.ts` already carries an
  `eslint-disable` comment for `no-new-func`; reconcile with the chosen linter.
- Root `README.md`: what VEdit is, quickstart (`pnpm install`, `pnpm dev`), links to `docs/`.
- Fix `docs/architecture.md`: undo snapshots use `cloneProject` (string-sharing), not
  `structuredClone`; add custom-motions section pointer.

### Phase 6 — Structural refactor (Approach B)
In small, individually-verified commits, after the feature works:
- **CSS split**: extract `styles.css` into per-area stylesheets (timeline, stage, docks,
  panels-*, motion) imported from `main.tsx` in cascade order. Cascade order is load-bearing —
  keep the current source order across files. Visual check per extraction against the running app.
- **Store split**: extract slices (playback, timeline/clips, assets/media, history, motion,
  persistence) from `store.ts` into composed Zustand slices. No behavior change; `rev` +
  in-place mutation convention preserved. `findClip` and helpers stay exported from `store.ts`
  (panel and others import them from there).

### Verification gates (every phase)
Gate decision (user decision): **builder evidence closes phases** — typecheck/build/smoke/
CSS-parse output is sufficient to mark a phase green; the user spot-checks at milestones and
before merge rather than gating every extraction. `pnpm typecheck` clean · `pnpm build` clean ·
smoke passes · manual checklist run by the builder for UI phases:
open editor → select clip → Animations panel shows Motion section → save template from a
keyframed clip → apply to another clip → record a drag → pick a key and drag on stage →
add line + arc rail, animate along, animate linked chain → save code snippet
(`t.rotation = p * 360`), apply, confirm rotation + a `props.` mutation (e.g. blur on a rect)
take effect in preview and export → undo/redo across each mutation type.

## What's left to the builder

- Exact slice/file layout for the store split and CSS filenames (constraints above are binding).
- `evaluateTransform` opts shape; whether `ctx.props` is the merged props object (decided: yes)
  and how bounds-dependent plugins interact (builder verifies `element.bounds` call sites).
- Linter choice (Biome recommended) and CI exact steps.
- Whether `MotionPanel` mounts inside Animations panel or as its own `PanelId` (either accepted;
  palette entry mandatory).
- Commit granularity within phases, subject to: WIP snapshot first, one concern per commit,
  each phase gate green before the next phase starts.

## Builder-check resolutions (2026-12-11)

A fresh builder subagent reviewed this doc against the codebase and raised 8 questions.
Disposition (user decisions marked *):

1. *Drag-along-rail in scope — Phase 3 includes it with the semantics above.
2. Pick routing: suppress free-resize conversion while armed; post-snap patch; clipId guard
   with fall-through + clear; opacity pick not armed. (Builder's call, written into Phase 3.)
3. Recording: selection allowed, gesture/history never created while `recordingMotion`
   (incl. ready phase); text-edit/context-menu suppressed. (Builder's call, Phase 3.)
4. *ctx fidelity divergence accepted + documented; stage passed where free. (Phase 1.)
5. *Rails visible only with panel open + clip selected; priority only in gated mode. (Phase 3.)
6. Lint/format: touched-files scope, no mass reformat. (Builder's call, Phase 5.)
7. *Builder evidence closes phases; user spot-checks milestones. (Verification gates.)
8. `applyMotionCode` targets the primary clip only (already answered by panel copy). (Phase 2.)

## Risks / open questions

- **Props mutation semantics**: snippets mutating `props` affect only the current frame's draw
  (props object rebuilt per frame from `clip.props`) — correct and deterministic, but a snippet
  expecting persistent props mutation across frames will be surprised. Matches how `params`
  already work; document in panel hint text (already partially there).
- **`applyMotionCode` duration vs clip duration**: panel applies for `genDur` regardless of clip
  length; renderer already skips animations outside `[start, start+duration]`. Accepted as-is.
- **Stage gesture conflicts** (pick vs gizmo move/scale/rotate): gestureMode strings come from
  the existing gizmo patch pipeline; builder must map them without breaking normal transform
  editing when pick is disarmed. This is the riskiest wiring in Phase 3 — verify disarmed
  behavior first.
