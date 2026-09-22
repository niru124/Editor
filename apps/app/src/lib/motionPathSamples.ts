/**
 * Ready-to-tweak sample code for custom motion paths (Motion Path panel →
 * Custom (code) → Samples). build() runs once when you apply the preset, so
 * plain loops and Math.random() are fine here — the returned waypoints are
 * baked into the clip's keyframes and then scrub/export deterministically.
 *
 * The path contract:
 *   vedit.registerMotionPath({
 *     id: "my-sine",          // unique
 *     name: "My Sine Wave",   // preset button label
 *     desc: "Weaves across",  // tooltip (optional)
 *   build(baseX, baseY, duration, stageW, stageH) {
 *     // baseX/baseY = the object's current spot (stage px)
 *     // duration = clip length in seconds; stageW/stageH = canvas size
 *     // return [{ t, x, y, scale?, rotation?, opacity?, easing? }] —
 *     // t in clip-local seconds, easing = how it travels toward the NEXT
 *     // point ("linear", "easeInOut", "easeOutBack" overshoot, "hold"…).
 *     // scale/rotation/opacity are optional per waypoint: set them to zoom,
 *     // spin or fade along the path, omit them to leave that prop alone.
 *     return [{ t: 0, x: baseX, y: baseY, easing: "easeInOut" }];
 *   },
 * });
 */

export interface MotionPathSample {
  id: string;
  name: string;
  code: string;
}

export const MOTION_PATH_SAMPLES: MotionPathSample[] = [
  {
    id: "sine-wave",
    name: "Sine weave (basics)",
    code: `// Beginner: weave across the frame on a sine wave.
// Times spread evenly with a tiny helper; easings smooth each segment.
vedit.registerMotionPath({
  id: "my-sine-weave",
  name: "My Sine Weave",
  desc: "Weaves across on a sine wave",
  build(baseX, baseY, duration, stageW) {
    const pts = [];
    const n = 9;
    const span = Math.min(stageW * 0.7, 900);
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1);
      pts.push({
        t: duration * f,
        x: baseX - span / 2 + span * f,
        y: baseY + Math.sin(f * Math.PI * 2) * 140,
        easing: "easeInOut",
      });
    }
    return pts;
  },
});`,
  },
  {
    id: "spiral-in",
    name: "Spiral in",
    code: `// Settle onto the object's spot from a wide spiral — a classic
// logo-reveal move. Ends exactly on (baseX, baseY).
vedit.registerMotionPath({
  id: "my-spiral-in",
  name: "My Spiral In",
  desc: "Spirals onto the spot",
  build(baseX, baseY, duration) {
    const pts = [];
    const turns = 2.5;
    const n = 17;
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1);
      const r = 320 * (1 - f);            // shrink to zero
      const a = f * turns * Math.PI * 2;  // …while rotating
      pts.push({
        t: duration * f,
        x: baseX + Math.cos(a) * r,
        y: baseY + Math.sin(a) * r,
        easing: "linear",
      });
    }
    return pts;
  },
});`,
  },
  {
    id: "figure-eight",
    name: "Figure eight (loop)",
    code: `// Seamless looping eight: first and last points match, so it can
// cycle without a jump. Pair with a long clip for ambient motion.
vedit.registerMotionPath({
  id: "my-figure-eight",
  name: "My Figure Eight",
  desc: "Loops a figure eight",
  build(baseX, baseY, duration) {
    const pts = [];
    const n = 25;
    for (let i = 0; i < n; i++) {
      const a = (i / (n - 1)) * Math.PI * 2;
      pts.push({
        t: duration * (i / (n - 1)),
        x: baseX + Math.sin(a) * 220,
        y: baseY + Math.sin(a * 2) * 110,
        easing: "linear",
      });
    }
    return pts;
  },
});`,
  },
  {
    id: "bounce-steps",
    name: "Stepped bounce",
    code: `// Hop across in steps: "hold" easing parks the object at each
// waypoint, then it jumps to the next one — snappy and mechanical.
vedit.registerMotionPath({
  id: "my-stepped-bounce",
  name: "My Stepped Bounce",
  desc: "Hops across in steps",
  build(baseX, baseY, duration, stageW) {
    const pts = [];
    const n = 6;
    const span = Math.min(stageW * 0.6, 800);
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1);
      pts.push({
        t: duration * f,
        x: baseX - span / 2 + span * f,
        // arc high between steps, land on the line
        y: baseY - (i === 0 || i === n - 1 ? 0 : 120),
        easing: i === n - 1 ? "linear" : "hold",
      });
    }
    return pts;
  },
});`,
  },
  {
    id: "overshoot-sweep",
    name: "Overshoot sweep",
    code: `// Sweep past the spot and settle back: "easeOutBack" overshoots
// the waypoint, so aiming past the target reads as momentum.
// (The canvas line shows the waypoints; playback briefly leaves it.)
vedit.registerMotionPath({
  id: "my-overshoot-sweep",
  name: "My Overshoot Sweep",
  desc: "Sweeps past, then settles",
  build(baseX, baseY, duration, stageW) {
    return [
      { t: 0, x: baseX - stageW * 0.35, y: baseY + 60, easing: "easeIn" },
      { t: duration * 0.7, x: baseX + 90, y: baseY - 40, easing: "easeOutBack" },
      { t: duration, x: baseX, y: baseY, easing: "linear" },
    ];
  },
});`,
  },
  {
    id: "zoom-fade-sweep",
    name: "Zoom + fade sweep",
    code: `// Move, zoom and fade in one path: optional scale/rotation/opacity
// per waypoint ride the same segment easings as the position.
// Omit a prop to leave it exactly as it is.
vedit.registerMotionPath({
  id: "my-zoom-fade-sweep",
  name: "My Zoom Fade Sweep",
  desc: "Sweeps in while zooming and fading up",
  build(baseX, baseY, duration, stageW) {
    return [
      { t: 0, x: baseX - stageW * 0.3, y: baseY + 80, scale: 0.4, opacity: 0, easing: "easeOut" },
      { t: duration * 0.6, x: baseX + 60, y: baseY - 30, scale: 1.1, rotation: -8, opacity: 1, easing: "easeInOut" },
      { t: duration, x: baseX, y: baseY, scale: 1, rotation: 0, opacity: 1, easing: "linear" },
    ];
  },
});`,
  },
];
