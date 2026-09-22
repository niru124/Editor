/**
 * Ready-to-tweak sample code for custom animations (Animations panel →
 * Custom (code) → Samples). Every apply() must stay a pure function of `p`
 * so scrubbing/export stay deterministic.
 *
 * The animation contract:
 *   vedit.registerAnimation({
 *     id: "my-id",            // unique; becomes the "user.my-id" preset
 *     name: "My Animation",   // card label
 *     group: "in",            // quick | in | out | loop | custom
 *     loop: false,            // true = repeats while the clip plays
 *     amount: { key, label, min, max, step, unit },  // optional slider
 *     defaults: { distance: 120 },                   // default params
 *     apply(p, params, target) {
 *       // p = eased progress 0→1 across the animation's duration.
 *       // Mutate target.x / target.y (px), target.scale,
 *       // target.rotation (deg) and target.opacity (multiplier).
 *     },
 *   });
 */

export interface AnimationSample {
  id: string;
  name: string;
  code: string;
}

export const ANIMATION_SAMPLES: AnimationSample[] = [
  {
    id: "float-up",
    name: "Float up + fade (basics)",
    code: `// Beginner: rise into place while fading in.
// group "in" starts at the clip head; opacity multiplies, so *= fades.
vedit.registerAnimation({
  id: "my-float-up",
  name: "My Float Up",
  group: "in",
  amount: { key: "distance", label: "Distance", min: 0, max: 400, step: 5, unit: "px" },
  defaults: { distance: 120 },
  apply(p, params, target) {
    target.y -= params.distance * (1 - p);
    target.opacity *= Math.min(1, p * 2);
  },
});`,
  },
  {
    id: "overshoot-pop",
    name: "Overshoot pop",
    code: `// Entry with a springy overshoot: the classic easeOutBack curve is
// just math on p — scale past 1, then settle back to exactly 1 at p = 1.
vedit.registerAnimation({
  id: "my-overshoot-pop",
  name: "My Overshoot Pop",
  group: "quick",
  amount: { key: "from", label: "Zoom from", min: 0.05, max: 0.95, step: 0.05 },
  defaults: { from: 0.3 },
  apply(p, params, target) {
    const c1 = 1.70158;
    const q = p - 1;
    const back = 1 + q * q * ((c1 + 1) * q + c1); // 0 → 1 with overshoot
    target.scale *= params.from + (1 - params.from) * back;
    target.opacity *= Math.min(1, p * 3);
  },
});`,
  },
  {
    id: "heartbeat",
    name: "Heartbeat (loop + slider)",
    code: `// Looping pulse with a user-tunable slider: "amount" exposes one
// param in the panel; params.beat always falls back to the default.
vedit.registerAnimation({
  id: "my-heartbeat",
  name: "My Heartbeat",
  group: "loop",
  loop: true,
  amount: { key: "beat", label: "Beat", min: 0, max: 0.6, step: 0.01 },
  defaults: { beat: 0.18 },
  apply(p, params, target) {
    // Double-thump: two sine bumps per cycle.
    const thump = Math.max(0, Math.sin(p * Math.PI * 2)) ** 2
      + 0.6 * Math.max(0, Math.sin(p * Math.PI * 4 + 1)) ** 2;
    target.scale *= 1 + params.beat * thump;
  },
});`,
  },
  {
    id: "orbit",
    name: "Orbit drift (loop)",
    code: `// Gentle circular drift that loops seamlessly: p = 0 and p = 1 land
// on the same spot, so there is no visible jump when it repeats.
vedit.registerAnimation({
  id: "my-orbit",
  name: "My Orbit",
  group: "loop",
  loop: true,
  amount: { key: "radius", label: "Radius", min: 0, max: 200, step: 2, unit: "px" },
  defaults: { radius: 40 },
  apply(p, params, target) {
    const a = p * Math.PI * 2;
    target.x += Math.cos(a) * params.radius;
    target.y += Math.sin(a) * params.radius * 0.6;
  },
});`,
  },
  {
    id: "glitch-shake",
    name: "Glitch shake (exit)",
    code: `// Chaotic exit: deterministic pseudo-random offsets from p (never
// Math.random() — the same frame must render identically every time),
// fading out as it falls apart.
vedit.registerAnimation({
  id: "my-glitch-shake",
  name: "My Glitch Shake",
  group: "out",
  amount: { key: "power", label: "Power", min: 0, max: 60, step: 1, unit: "px" },
  defaults: { power: 18 },
  apply(p, params, target) {
    const rnd = (n) => {
      const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
      return x - Math.floor(x);
    };
    const step = Math.floor(p * 12);
    target.x += (rnd(step) - 0.5) * 2 * params.power * p;
    target.y += (rnd(step + 50) - 0.5) * 2 * params.power * p;
    target.opacity *= 1 - p * p;
  },
});`,
  },
  {
    id: "swirl-out",
    name: "Swirl out (exit)",
    code: `// Spin + shrink + fade exit. Rotation adds degrees; scale and
// opacity multiply so they compose with any other animation.
vedit.registerAnimation({
  id: "my-swirl-out",
  name: "My Swirl Out",
  group: "out",
  amount: { key: "spins", label: "Spins", min: 0.25, max: 3, step: 0.25 },
  defaults: { spins: 1 },
  apply(p, params, target) {
    target.rotation += 360 * params.spins * p;
    target.scale *= 1 - p * 0.9;
    target.opacity *= 1 - p;
  },
});`,
  },
];
