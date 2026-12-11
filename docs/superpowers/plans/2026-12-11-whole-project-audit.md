# Whole-Project Audit + Custom Motions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stabilize the repo (green typecheck/build/smoke + CI guardrails), finish the half-wired custom-motions feature end-to-end (engine ctx, store slice, stage interactions, panel), then split the two monolith files (`styles.css`, `store.ts`) in verified steps.

**Architecture:** Phased, one concern per commit, every phase ends green. The engine gains an optional 4th `apply` argument (`AnimationApplyCtx`) with zero breakage for existing 3-arg plugins; the app gains a motion store slice implementing exactly the interface `MotionPanel.tsx` already calls; stage interactions follow the existing `MotionPathOverlay` + pure-`lib/`-helpers precedent.

**Tech Stack:** TypeScript (strict, `noUncheckedIndexedAccess`), React 19, Zustand 5, Vite 7, pnpm 11 workspaces, esbuild (smoke bundling), Biome (new devDependency, Task 7), GitHub Actions (new, Task 7).

**Spec:** `docs/superpowers/specs/2026-12-11-whole-project-audit-design.md`

## Global Constraints

- Work on branch `feat/audit-custom-motions` off `main` @ `87b841a`. First commit snapshots the untracked WIP as-is (typecheck expected red); every commit after Task 2 must be green.
- Gate after every task: `pnpm typecheck` clean, `pnpm build` clean, smoke passes (`node_modules/.bin/esbuild scripts/smoke.ts --bundle --platform=node --format=esm --outfile=/tmp/opencode/vedit-smoke.mjs && node /tmp/opencode/vedit-smoke.mjs`). Builder evidence closes phases; user spot-checks milestones (spec decision #7).
- No `.vproj` schema change. Motion templates/codes persist in localStorage via the existing loaders in `lib/customMotions.ts` / `lib/motionCode.ts`.
- Engine backward compatibility: existing 3-arg `AnimationPlugin.apply` (incl. `wrapAsAnimationPlugin` in plugins-core) must keep working unchanged.
- Store convention: mutate in place, bump `rev`; `pushHistory()` once before a mutation — **except** `setClipKeyframes`, a raw writer that never pushes (the panel pushes around batches).
- No circular imports: `store.ts` must not import `lib/render.ts` (render imports store). Registry access for motion code goes through an injected setter, following the `setSvgRasterizer` / `registerEaseResolver` precedents.
- Dependency direction preserved: `schema ← engine ← plugins-core ← app`.
- Lint/format scope: touched files only (Task 7); no repo-wide reformat commit.

## Review Focus

- **Pick mode on a media clip (image/video)**: corner-dragging must write the real scale value into the picked key — never a constant `v=1`, never keys on the wrong clip. (Task 4; verify with an image clip.)
- **Recording while clicking other elements**: selection changes, but no stage gesture/history fights the recorder; transform follows only the panel's pointermove. (Task 4.)
- **Snippet using `ctx.props`/`ctx.stage` to drive `t.*`**: draws correctly in preview/export; gizmo may sit at base pose — accepted divergence, must be documented in panel hint, and the clip must remain grabbable via the timeline. (Tasks 1, 6.)
- **CSS extraction changing cascade order**: a rule that used to win silently loses → dead styles (the historical `styles.css` brace failure mode). Extract in source order, parse-check in CI. (CI parse in Task 6, extraction in Task 7.)
- **Undo granularity for motion ops**: one user gesture = one history step (apply template, animate-along, drag-along, pick-write); `setClipKeyframes` batches must not push per-key. (Tasks 2, 4, 5.)

## File Structure

- `packages/engine/src/types.ts` — add `AnimationApplyCtx`; extend `AnimationPlugin.apply`.
- `packages/engine/src/renderer.ts` — thread ctx through `evaluateTransform` + `renderClip`.
- `scripts/smoke.ts` — probe-animation assertions for ctx props + legacy 3-arg plugin.
- `apps/app/src/lib/motionStoreSlice.ts` (create) — motion slice: state, actions, registry injection. Composed into `store.ts`.
- `apps/app/src/store.ts` — compose motion slice; `EditorState` gains motion fields.
- `apps/app/src/main.tsx` — boot wiring: ease resolver, registry injection, `syncMotionRegistry`.
- `apps/app/src/components/StageView.tsx` — pick routing, recording suppression.
- `apps/app/src/components/motion/MotionRailsOverlay.tsx` (create) — rails drawing + handle drag + drag-along, gated on panel open. Mounted from `StageView`.
- `apps/app/src/components/animations/AnimationsPanel.tsx` — mount `MotionPanel` as a section.
- `apps/app/src/lib/commands.ts` — palette entry for the motion panel.
- `apps/app/src/styles.css` → split in Task 7 into per-area files under `apps/app/src/styles/`; removed or kept as import barrel per builder choice there.
- `package.json` (root) — `smoke`/`test`/`lint` scripts. `apps/app/package.json` unchanged unless scripts land there.
- `.github/workflows/ci.yml` (create), `biome.json` (create), `README.md` (create, root).
- `docs/architecture.md` — fix `structuredClone` drift; note motion slice + ctx.

---

### Task 0: Branch, WIP snapshot, scratch cleanup

**Files:**
- Create branch `feat/audit-custom-motions`
- Add (snapshot): `apps/app/src/components/motion/MotionPanel.tsx`, `MotionPreview.tsx`, `apps/app/src/lib/customMotions.ts`, `motionCode.ts`, `motionCodeExamples.ts`, `motionSliders.ts`
- Delete: `apps/app/{bisect,bisect2,domtest,frames,frames2,frames3,frames4,frames5,matrix,napiq,probe,proxytest,samplefire,scratchlog}.mjs`, `session-ses_fd1f.md`
- Modify: `.gitignore` (scratch `*.mjs` at `apps/app/` root only — do not ignore `scripts/`)

**Interfaces:**
- Consumes: nothing.
- Produces: branch with WIP preserved in git history; clean `git status`.

- [ ] **Step 1:** Create the branch and snapshot the WIP motion files only:

```bash
git checkout -b feat/audit-custom-motions
git add apps/app/src/components/motion apps/app/src/lib/customMotions.ts apps/app/src/lib/motionCode.ts apps/app/src/lib/motionCodeExamples.ts apps/app/src/lib/motionSliders.ts
git commit -m "wip: snapshot custom-motions panel + libs (not yet wired; typecheck red until Tasks 1-2)"
```

- [ ] **Step 2:** Verify the expected red state is *only* the known errors: `pnpm typecheck` → 38 errors, all in `MotionPanel.tsx` / `motionCode.ts` (store methods + `AnimationApplyCtx` missing). Any other error = stop and investigate.
- [ ] **Step 3:** Delete the 14 scratch `.mjs` files and `session-ses_fd1f.md`; add gitignore entries (`/apps/app/*.mjs`, `/session-*.md` already present — verify). Commit: `chore: remove scratch debug scripts and session log`.
- [ ] **Step 4:** `git status --short` → empty. (Design doc + this plan are committed by the controller before execution starts; if not, commit them first on this branch.)

### Task 1: Engine `AnimationApplyCtx`

**Files:**
- Modify: `packages/engine/src/types.ts:61-69` (`AnimationPlugin`)
- Modify: `packages/engine/src/renderer.ts` (`evaluateTransform` ~487, `renderClip` ~413)
- Test: `scripts/smoke.ts`

**Interfaces:**
- Consumes: existing `AnimatableTarget`, `Clip`, `evaluateTransform(clip, localTime)` callers (MotionPathOverlay/Section, smoke) — all must compile unchanged.
- Produces:
  - `AnimationApplyCtx { props: Record<string, unknown>; clip: Clip; stage: { width: number; height: number } }` in engine types, exported via `index.ts` (`export *` already covers it).
  - `AnimationPlugin.apply(progress01, params, target, ctx?)` — 4th arg optional.
  - `Renderer.evaluateTransform(clip, localTime, opts?: { props?: Record<string, unknown>; stage?: { width: number; height: number } }): Transform`
  - In `renderClip`, the merged `props` object built before `evaluateTransform` is the same object passed to `element.draw` (snippet prop mutations land same-frame).

- [ ] **Step 1: Write the failing smoke assertions** in `scripts/smoke.ts` (appended before the final success log; follow the file's existing throw-on-mismatch style):
  - Register a probe animation plugin `probe.ctx` whose `apply(p, params, target, ctx)` sets `target.x += 7`, asserts/records `ctx.stage.width > 0`, `ctx.clip.id`, and mutates `ctx.props.__probe = p`.
  - Add an animation instance on a demo clip; render a frame; assert the draw-path props received `__probe` (capture via a wrapping element plugin or the stub ctx — builder chooses the capture point, assertion must prove same-object flow, not a copy).
  - Register a legacy 3-arg plugin; assert it still applies (target mutated as before).
  - Register a throwing plugin; assert `renderFrame` completes (existing isolation).
- [ ] **Step 2: Run smoke, confirm failure.** `esbuild` bundle + node run → throws on the new assertions (ctx undefined / props not shared).
- [ ] **Step 3: Implement.** Types first, then `evaluateTransform` builds ctx per animation (`props: opts?.props ?? { ...clip.props }` — builder verifies elements' defaults merge point in `renderClip` so ctx.props is the *merged* bag), passes `ctx.stage ?? { width: 1280, height: 720 }`. In `renderClip`: hoist `const props = { ...element.defaults, ...clip.props }` above `evaluateTransform`, pass `{ props, stage: { width: project.meta.width, height: project.meta.height } }`, keep using that `props` for `element.bounds`/`element.draw` as today.
- [ ] **Step 4: Pass + gates.** Smoke passes; `pnpm typecheck` still shows *only* the known Task-0 WIP errors (engine public API is backward compatible — zero new errors in tracked files); `pnpm build` clean.
- [ ] **Step 5: Commit** `feat(engine): AnimationApplyCtx — snippet animations can drive live props`.

### Task 2: Store motion slice + boot wiring

**Files:**
- Create: `apps/app/src/lib/motionStoreSlice.ts`
- Modify: `apps/app/src/store.ts` (compose slice into `EditorState` + `create()`), `apps/app/src/main.tsx` (boot wiring)
- Test: `pnpm typecheck` (the panel is the test — it compiles only when every signature matches)

**Interfaces:**
- Consumes: `MotionPanel.tsx` call sites (the spec — read them, do not guess); `customMotions.ts` (`loadCustomMotions`, `persistCustomMotions`, `makeMotionTemplate`, `toAbsoluteTracks`, `MotionTemplate`, `MotionTracks`); `motionCode.ts` (`loadMotionCodes`, `persistMotionCodes`, `makeMotionCode`, `compileMotionPlugin`, `syncMotionRegistry`, `MOTION_CODE_PREFIX`, `MAX_MOTION_CODE`); `motionSliders.ts` (`makeSlider`, `buildPathKeys`, `registerEaseResolver`, `MotionSlider`, `SliderKind`); engine `getEasing`, `Registry`; schema `Keyframe`, `Animation`.
- Produces (state fields on `EditorState`): `customMotions: MotionTemplate[]`, `motionCodes: MotionCodeSnippet[]`, `motionSliders: MotionSlider[]`, `motionPick: MotionPick | null`, `recordingMotion: boolean`.
- Produces (actions, exact signatures the panel already calls):
  - `setClipKeyframes(clipId: string, prop: string, keys: Keyframe[] | null): void` — raw writer, **never calls `pushHistory`**; `null`/empty deletes the track (follow `store.ts` keyframe cleanup precedent ~301).
  - `shiftClipKeyframes(clipId: string, deltaSeconds: number): void` — adds delta to every key `t` on every track, clamps `t ≥ 0`, sorts; pushes history once (panel's Delay field calls this directly without pushing).
  - `saveCustomMotion(name: string, tracks: MotionTracks): void` — `makeMotionTemplate` + persist; respects `MAX_CUSTOM_MOTIONS`.
  - `applyCustomMotion(id: string): void` — push history once; for **every** selected clip (`selectedClipIds`, falling back to primary): `toAbsoluteTracks(tpl.tracks, clip.transform)` merged over existing keyframes per-track (template wins per prop).
  - `deleteCustomMotion(id: string): void` — remove + persist. No history (library op, not project op — matches custom-style precedent; builder verifies).
  - `saveMotionCode(name: string, code: string, returnPass: boolean): boolean` — compile-check via `compileMotionPlugin(makeMotionCode(...))`; on failure return `false` (panel keeps the editor open); on success append + persist + re-sync registry; respect `MAX_MOTION_CODE` (reject or evict oldest — builder picks, panel shows count).
  - `applyMotionCode(id: string, duration: number): void` — push history; **primary clip only**; appends `{ id: rid("anim"), plugin: \`${MOTION_CODE_PREFIX}${id}\`, params: {}, start: 0, duration, easing: "linear" }` to `clip.animations`.
  - `deleteMotionCode(id: string): void` — remove + persist + `registry.unregisterAnimation(\`${MOTION_CODE_PREFIX}${id}\`)` via injected registry if attached.
  - `addMotionSlider(clipId: string, kind: SliderKind, origin: { x: number; y: number }, canvasW: number): void` — `makeSlider` + append. Session-scoped: no persistence, no history.
  - `updateMotionSlider(slider: MotionSlider): void` — replace by id. `removeMotionSlider(id: string): void` — filter out.
  - `animateAlongSliders(ids: string[], opts: { duration: number; easing: string; returnPass?: boolean }): void` — push history once; resolve sliders by id *in the order given* (chained route); primary clip = sliders' `clipId`; `buildPathKeys(route, { t0: 0, duration: opts.duration, easing: opts.easing, returnPass: opts.returnPass })`; merge returned x/y tracks over clip keyframes via the raw writer logic (no extra pushes).
  - `setMotionPick(pick: MotionPick | null): void`, `setRecordingMotion(v: boolean): void` — plain setters.
  - Module function `attachMotionRegistry(registry: Registry): void` — stores the injected registry in slice-module state; save/delete code actions re-sync through it when present. No store→render import.

- [ ] **Step 1: Confirm the failing baseline.** `pnpm typecheck` → the 38 known errors (Step 2 of Task 0 inventory). Read `MotionPanel.tsx` call sites listed in the spec to lock signatures before writing code.
- [ ] **Step 2: Implement the slice** in `motionStoreSlice.ts` as a Zustand slice creator composed into `store.ts`'s `create<EditorState>()(...)`. Hydrate `customMotions`/`motionCodes` from the localStorage loaders at creation. `pushHistory` access: the slice receives `get()` — call `get().pushHistory()` per the table above.
- [ ] **Step 3: Boot wiring in `main.tsx`** alongside the existing `initCustom*` calls: `registerEaseResolver((name) => getEasing(name))` (import `getEasing` from `@vedit/engine` — verify export), `attachMotionRegistry(registry)` (registry imported from `./lib/render` — main already imports from render-adjacent modules; verify no cycle), `syncMotionRegistry(loadMotionCodes(), registry)`.
- [ ] **Step 4: Gates.** `pnpm typecheck` → **zero errors** (this is the moment the tree goes green). `pnpm build` clean. Smoke passes.
- [ ] **Step 5: Commit** `feat(app): motion store slice — custom motions, code motions, rails state (panel compiles; unmounted until Task 6)`.

### Task 3: StageView — pick routing + recording suppression

**Files:**
- Modify: `apps/app/src/components/StageView.tsx` (gesture pipeline: pointerdown ~267, resize-mode conversion ~245-254, snap/commit ~348-379)
- Modify if needed: `apps/app/src/lib/gizmo.ts` (only if a mode flag is cleaner there — builder's call)
- Test: manual dev checklist (Step 4) + typecheck/build gates

**Interfaces:**
- Consumes: `routeMotionPick(pick, gestureMode, patch)` from `customMotions.ts`; store `motionPick`, `setMotionPick`, `recordingMotion`, `pushHistory`, `setClipKeyframes`.
- Produces: stage honors pick-arming and recording states without changing disarmed behavior.

- [ ] **Step 1: Map the current gesture flow** in StageView (pointerdown → mode derivation incl. corner/edge conversion → pointermove patch → snap → commit). Note exact line ranges in the commit message body.
- [ ] **Step 2: Recording suppression.** In pointerdown: if `recordingMotion` is true → still run hit-test selection (including cross-clip selection for choreography), then return without creating a gesture, setting pointer capture for a gesture, or calling `pushHistory`. Double-click text-edit and context-menu handlers early-return while recording. Verify no other pointermove path applies transforms while recording (panel owns moves then).
- [ ] **Step 3: Pick routing.** Where the gesture would commit: build `(gestureMode, patch)` from the post-snap patch; if `motionPick` armed:
  - target clip ≠ `pick.clipId` → clear pick (`setMotionPick(null)`), fall through to normal commit;
  - else call `routeMotionPick`; on match → `pushHistory()` once at gesture start (track a ref flag), write triples via `setClipKeyframes` during move, swallow the base-transform write; on null → swallow the gesture entirely (no base write, no history).
  - While armed, suppress the free-resize corner/edge conversion for the picked clip so scale picks receive a plain scale patch (spec decision). Move picks keep move mode; rotation keeps rotate.
- [ ] **Step 4: Manual verification** (`pnpm dev`): (a) disarmed: move/scale/rotate/crop a clip — unchanged. (b) Arm an x-key pick on a text clip: drag horizontally → key updates live, base transform unchanged; drag vertically with lone-x pick → swallowed. (c) Arm a scale pick on an **image** clip: corner drag → scale key changes by real factor, image size key behavior sane, no `v=1` constants. (d) Start recording: click another clip mid-countdown/recording → selection changes, clip does not fight the recorder; no extra undo steps (one Ctrl+Z returns to pre-recording state). (e) Drag a different clip while pick armed → pick clears, normal edit happens, no keys written to the picked clip.
- [ ] **Step 5: Commit** `feat(stage): pick-mode key routing + recording suppression in StageView`.

### Task 4: Rails overlay + drag-along

**Files:**
- Create: `apps/app/src/components/motion/MotionRailsOverlay.tsx`
- Modify: `apps/app/src/components/StageView.tsx` (mount overlay, gated)
- Modify if needed: `apps/app/src/lib/motionSliders.ts` (only additive helpers — `projectToSlider`/`distToSlider`/`sliderHandles`/`reshapeSlider` already exist)
- Test: manual dev checklist (Step 5) + a pure-logic smoke addition if the rail math is touched (Step 1 decides)

**Interfaces:**
- Consumes: store `motionSliders`, `selectedClipId`, `updateMotionSlider`, `removeMotionSlider`, `setClipKeyframes`, `pushHistory`; `sliderHandles`, `reshapeSlider`, `projectToSlider`, `distToSlider`, `sliderPoint` from `motionSliders.ts`; `stageUiMetrics` from `lib/stageUi.ts` (same scaling MotionPathOverlay uses); existing store path-key upsert helper (find the `addPathKey`-style helper used by motion-path editing in `store.ts` ~222-304 and reuse its semantics, or replicate exactly).
- Produces: rail drawing + handle reshape + drag-along-sliding, visible only when `activePanel === "animations" && leftPanelOpen` and a clip with rails is selected (spec decision #5).

- [ ] **Step 1:** Read `MotionPathOverlay.tsx` fully; mirror its overlay mounting, coordinate conversion (project px ↔ screen via canvas rect + `stageUiMetrics`), and pointer-capture patterns. No changes to `motionSliders.ts` math expected.
- [ ] **Step 2:** Create `MotionRailsOverlay`: SVG/DOM layer above canvas (same stacking approach as motion-path dots); for the selected clip's rails, draw path + start/end/(arc center) handles from `sliderHandles`, sizes via `stageUiMetrics`. Handles `stopPropagation` so gizmo doesn't also grab them *while gated on*.
- [ ] **Step 3:** Handle drag: pointerdown on handle → capture → `reshapeSlider(slider, handle, to, delta)` in project units → `updateMotionSlider` live; `pushHistory()` never (rails are session state, not project undo).
- [ ] **Step 4:** Drag-along: in StageView's move-gesture start (gated mode only), if the grabbed clip has rails and the grab point is within builder-chosen threshold of a rail (`distToSlider` ≤ threshold, nearest rail wins): enter slide mode — during move, project clip origin via `projectToSlider`, render clip at the rail point (live base transform via existing gesture rendering path... builder integrates with the gesture diff, not a second transform writer); on move and on release, upsert x/y keys at playhead clip-local time (create tracks if absent; if playhead outside `[0, clip.duration]`, slide visually but write no keys). `pushHistory()` once at slide start. Normal move otherwise.
- [ ] **Step 5: Manual verification:** (a) panel closed → no rails, stage editing identical to before, zero interference. (b) panel open, clip with line rail selected → rail + handles visible; drag end handle → rail reshapes, clip unaffected. (c) Drag clip body near rail → slides along it; keys appear at playhead time in Motion panel; scrubbing replays the slide. (d) Playhead outside clip → slides, no keys. (e) Two rails near grab point → nearest wins. (f) Arc rail drag-along follows the curve (no chord cutting).
- [ ] **Step 6: Commit** `feat(stage): motion rails overlay + drag-along-rail (gated on Animations panel open)`.

### Task 5: Panel mounting, CSS, palette entry

**Files:**
- Modify: `apps/app/src/components/animations/AnimationsPanel.tsx` (mount `MotionPanel` section)
- Modify: `apps/app/src/components/motion/MotionPanel.tsx` (opacity pick disarm; ctx fidelity hint — see spec Phase 4)
- Modify: `apps/app/src/styles.css` (add missing `mtn-*` classes)
- Modify: `apps/app/src/lib/commands.ts` (palette entry per architecture convention)
- Test: class audit script (Step 1) + manual checklist (Step 5) + gates

**Interfaces:**
- Consumes: `MotionPanel` default export (`{ onClose?: () => void }`).
- Produces: reachable Motion section in the Animations panel; all panel classes defined; Ctrl+K entry.

- [ ] **Step 1: Class audit.** Extract class names from `MotionPanel.tsx` + `MotionPreview.tsx`, diff against `styles.css`; the missing set must be empty after this task (known-missing today: `mtn-code`, `mtn-chain`, `mtn-slider-row`, `mtn-playline`, `mtn-ex-chip`, `mtn-ex-row`, `mtn-slider-fields` — builder confirms the full list from the audit, not this prose).
- [ ] **Step 2: Mount** `MotionPanel` inside `AnimationsPanel` (section after existing groups, same `anim-group` styling the WIP uses). No new `PanelId`.
- [ ] **Step 3: Panel adjustments:** (a) do not arm pick for opacity (no stage gesture exists — trace the arm call site ~468-498 and exclude/disable with hint text); (b) add the spec's fidelity note to the Custom code hint ("props/ctx drive drawing + export; gizmo uses base pose").
- [ ] **Step 4: CSS + palette.** Add missing classes to `styles.css` reusing existing variables/patterns (`--panel`, `--border`, `--accent`, `custom-list`, `batch-apply` precedents). Add `commands.ts` entry in the `buildCommands()` style: id `panel.motion.custom` (builder matches neighboring id style), title mentioning custom motions/code/rails, keywords incl. `record`, `rail`, `template`, `script`; run → open animations panel.
- [ ] **Step 5: Manual verification:** open Animations panel → Motion section renders styled (no unstyled text blocks). End-to-end: keyframe a clip → Save as template → apply to another clip (both selected → both move) · record a drag (two clips choreographed) → keys land in order · add line + arc rails → Animate, linked chain, return-pass · save code snippet `t.rotation = p * 360; props.blur = (1-p)*8` on a rect → apply → rotation + blur visible in preview, export a short MP4 and confirm both · delete snippet → clip keeps animation slot but plugin missing warns once (existing renderer warning) — acceptable, no crash. Undo after each mutating op = exactly one step back.
- [ ] **Step 6: Gates + commit** `feat(app): mount Motion panel in Animations + mtn-* styles + palette entry`.

### Task 6: Guardrails — test scripts, CI, lint, README, docs

**Files:**
- Modify: root `package.json` (`smoke`, `test`, `lint` scripts)
- Create: `.github/workflows/ci.yml`, `biome.json`, `README.md`
- Modify: `docs/architecture.md`, `docs/README.md` (smoke line)
- Test: run every new script locally exactly as CI will

**Interfaces:**
- Consumes: `scripts/smoke.ts` + esbuild devDependency (already in root devDeps).
- Produces: `pnpm smoke` (bundle+run), `pnpm test` (= typecheck + smoke), `pnpm lint` (touched-files scope), CI on push/PR.

- [ ] **Step 1: Scripts.** `smoke`: `esbuild scripts/smoke.ts --bundle --platform=node --format=esm --outfile=node_modules/.cache/vedit-smoke.mjs && node node_modules/.cache/vedit-smoke.mjs` (builder adjusts outfile path to something gitignored and cross-platform-stable). `test`: `pnpm typecheck && pnpm smoke`.
- [ ] **Step 2: Biome.** Add `@biomejs/biome` devDependency (root), minimal `biome.json`: formatter + linter on, `files.includes` scoped so untracked/scratch and legacy violations don't turn CI red (touched-files enforcement per spec decision #6 — mechanism builder's choice, outcome: no mass reformat diff, `pnpm lint` green, and files touched by *this* plan pass). Reconcile the `eslint-disable` comment in `motionCode.ts` (replace with Biome suppression if needed).
- [ ] **Step 3: CI** `.github/workflows/ci.yml`: checkout → pnpm setup (pin `pnpm@11.3.0` per root `packageManager`) → Node 20 → `pnpm install --frozen-lockfile` → `pnpm lint` → `pnpm typecheck` → `pnpm test` → `pnpm build`. CSS parse covered by Biome's CSS parsing on `styles.css`; if Biome CSS support proves insufficient, add the builder's tiny node CSS-parse step instead — a brace imbalance must fail CI (historical bug).
- [ ] **Step 4: Docs.** Root `README.md`: what VEdit is (one paragraph from `docs/README.md`), quickstart (`pnpm install`, `pnpm dev`, `pnpm test`), link to `docs/`. Fix `docs/architecture.md`: undo snapshots use `cloneProject` not `structuredClone` (line ~43); add motion slice + `AnimationApplyCtx` paragraph; fix `docs/README.md:33` smoke instructions to `pnpm smoke`.
- [ ] **Step 5: Gates + commit** `chore: test/smoke/lint scripts, CI, README, architecture doc fixes`. Verify `pnpm test` and `pnpm lint` pass locally from a clean shell.

### Task 7: CSS split

**Files:**
- Create: `apps/app/src/styles/{timeline,stage,docks,panels,motion,base}.css` (exact grouping builder's call — areas must follow existing section groupings in today's file)
- Modify: `apps/app/src/main.tsx` (import order = today's source order), `apps/app/src/styles.css` (deleted or reduced to barrel — builder picks one, not both)
- Test: gates per extraction + CI CSS parse (Task 6)

**Interfaces:**
- Consumes: today's single `styles.css` (3,362 lines) as the source of truth.
- Produces: identical cascade. **Import order must preserve current source order across files** — this is the load-bearing constraint (Review Focus).

- [ ] **Step 1:** Inventory `styles.css` section boundaries (comments/selector groups) and map each block to its target file *in current order*. Write the mapping into the commit message.
- [ ] **Step 2:** Extract area by area (base → stage → timeline → docks → panels → motion), one commit per area: move block verbatim, adjust `main.tsx` imports, run gates (`pnpm build` + CSS parse via CI step locally: `pnpm lint`), and spot-check that area in `pnpm dev` (builder evidence per spec decision #7 — typecheck/build/parse + targeted visual sanity, user spot-checks at milestone).
- [ ] **Step 3:** When `styles.css` is empty of rules, delete it (and the old import) in the final extraction commit. `git status` clean; full manual pass over every panel/timeline/stage surface in dev.
- [ ] **Step 4: Commit series** `refactor(css): extract <area> styles (behavior-identical)`.

### Task 8: Store split + branch finish

**Files:**
- Create: `apps/app/src/lib/store/` slices (playback, clips/timeline, assets, history, persistence, motion — grouping builder's call; motion slice from Task 2 already separate, move/keep as-is)
- Modify: `apps/app/src/store.ts` → composition root re-exporting `useEditor`, `findClip`, and all existing helper exports (import sites across app must not churn)
- Test: full gates + manual regression pass (Step 4)

**Interfaces:**
- Consumes: Tasks 2-5 final store shape.
- Produces: `store.ts` as thin composition; identical public API (`useEditor`, `findClip`, types).

- [ ] **Step 1:** Inventory `store.ts` (1,469 lines): state fields, actions, module helpers, exports. Map each to a slice; keep helpers (`findClip`, keyframe helpers) importable from `store.ts` via re-export so `MotionPanel`, `StageView`, etc. don't change imports.
- [ ] **Step 2:** Extract slice by slice (history+playback first — smallest; clips/timeline next; assets/persistence last), one commit per slice, gates after each. Preserve pushHistory/rev conventions exactly; the slice-creator pattern from Task 2 is the template.
- [ ] **Step 3:** Verify no behavior drift: `git diff` per extraction shows moves only (plus imports/composition).
- [ ] **Step 4: Final verification:** all gates + the Task 5 end-to-end manual checklist re-run on the finished branch + `pnpm dev` smoke of: load/save/recent projects, export with audio, undo/redo across timeline edits, media groups/folder import.
- [ ] **Step 5: Commit** `refactor(store): split into slices; store.ts is composition root`. Then present branch for user milestone spot-check before merge to `main`.

---

## Self-Review

**Spec coverage:** Phase 0 → Task 0. Phase 1 (engine ctx, fidelity scope) → Task 1. Phase 2 (motion slice, boot wiring) → Task 2. Phase 3 (pick, recording, rails, drag-along) → Tasks 3-4. Phase 4 (mounting, CSS audit, opacity, palette) → Task 5. Phase 5 (scripts, CI, lint, README, docs drift) → Task 6. Phase 6 (CSS split, store split) → Tasks 7-8. Builder-check resolutions #1-8 all landed in their owning tasks. No spec requirement left without a task.

**Step scan:** Steps name exact files/signatures/commands; code bodies appear only where the signature + test don't determine the result (none transcribed wholesale). Manual steps state the observable outcome, per the gates decision.

**Type consistency:** `AnimationApplyCtx` (Task 1) consumed by `motionCode.ts` (Task 2 compile) and the smoke probe (Task 1) — same name/shape. Store action signatures in Task 2 match every `MotionPanel.tsx` call site checked (`setClipKeyframes`, `shiftClipKeyframes`, `saveCustomMotion(name, rel)`, `applyCustomMotion(id)`, `saveMotionCode(...) → boolean`, `applyMotionCode(id, genDur)`, `addMotionSlider(clipId, kind, origin, canvasW)`, `updateMotionSlider(slider)`, `animateAlongSliders(ids, {duration, easing, returnPass})`). `evaluateTransform` opts shape defined once in Task 1, consumed unchanged by existing callers.

**Review Focus:** each of the 5 lines maps to a pinned verification — wrong-clip/constant-scale pick → Task 3 Step 4(c)(e); recording fight → Task 3 Step 4(d); props divergence grabbability → Task 5 Step 5 (timeline selection unaffected) + hint text Task 5 Step 3; CSS cascade → Task 7 order rule + Task 6 CI parse; undo granularity → Task 5 Step 5 one-step checks.

**Proportion:** Plan is long because the spec is three projects (stabilize/feature/refactor); tasks carry signatures and checks, not transcribed bodies. Acceptable per spec size.
