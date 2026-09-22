# Motion Path

PowerPoint-style motion paths: draw a line through waypoint breakpoints on
the canvas and the selected clip travels along it. Lives in the left rail's
**Motion Path** panel plus a canvas overlay — not in the Animations panel.

## Model

Waypoints are the clip's `x`/`y` keyframes sharing timestamps, so paths are
ordinary project data: they scrub, undo, round-trip through `.vproj`, and
replay frame-exact in video export. Each waypoint carries the **segment
easing** leaving it (Linear, Ease in/out/in-out, Overshoot, Undershoot,
Overshoot both ends, Spring, Spring out, Bounce, Smooth glide, Hold).
Overshoot/spring easings can briefly leave the drawn line — expected.

## Panel

- **Show path** toggles the overlay; **Add points** (or `P`) arms
  click-to-drop: scrub the playhead (waypoint times follow it), then click the
  canvas. Waypoints can also be dropped with **Point at playhead**.
- **Presets** — Slide in ←/→, Rise, Drop, Diagonal, Arc hop, Zigzag, Circle
  loop, Gentle drift, built around the object's current spot.
- **Waypoint list** — select (highlights on canvas), edit time/x/y plus
  zoom, rotation and opacity per waypoint (dimmed fields inherit the base
  transform — touch one to animate that prop), change the outgoing easing,
  delete. Drag dots on the canvas to move them;
  double-click a dot to delete it. Green = start, red = end, ghost ring =
  position at the playhead.

## Custom paths (code)

Anyone can add path presets with JavaScript — same trust model as custom
animations. In the panel's **Custom (code)** section, pick a **Samples**
example (sine weave, spiral-in, figure eight, stepped bounce, overshoot
sweep), tweak it, and **Run & save** — or upload a `.js` file. The API:

```js
vedit.registerMotionPath({
  id: "my-sine",
  name: "My Sine Wave",
  desc: "Weaves across",   // optional tooltip
  build(baseX, baseY, duration, stageW, stageH) {
    // baseX/baseY = object's current spot (stage px)
    // return [{ t, x, y, scale?, rotation?, opacity?, easing? }] —
    // t in clip-local seconds. scale/rotation/opacity are optional per
    // waypoint: set them to zoom, spin or fade along the path, or omit
    // them to leave that prop exactly as it is.
    return [{ t: 0, x: baseX, y: baseY, easing: "easeInOut" }];
  },
});
```

`build()` runs once per apply (loops and `Math.random()` are fine there);
the returned waypoints are validated, baked into the clip's keyframes, and
behave like hand-drawn paths. Snippets persist in localStorage and re-run at
boot, so bookmarked paths are available in every project. Hover a saved path
to delete its bookmark (paths registered by plugin code must be removed
there instead).
