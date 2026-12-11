/**
 * Copy-paste ready motion-code examples. The first entry is a COMPLETE field
 * reference — every available variable is listed (used or not) so it can be
 * handed to an LLM as context for writing new snippets.
 */

export interface MotionCodeExample {
  name: string;
  blurb: string;
  code: string;
}

export const FULL_REFERENCE_NAME = "FULL REFERENCE";

export const MOTION_CODE_EXAMPLES: MotionCodeExample[] = [
  {
    name: FULL_REFERENCE_NAME,
    blurb: "Every available field — copy this to an LLM as context",
    code: `// ═══ MOTION CODE — FULL FIELD REFERENCE ═══
// Runs EVERY frame. p goes 0→1 across the animation duration
// (or 0→1→0 when the snippet has "Return to start").
// Everything below is valid JS; unused lines are harmless.

// ── TRANSFORM TARGET ──────────────────────────────
t.x = t.x;           // position X, px (canvas coords, center-anchored)
t.y = t.y;           // position Y, px
t.scale = 1;         // zoom multiplier (1 = original size, 0.5 half, 2 double)
t.rotation = 0;      // degrees, clockwise
t.opacity = 1;       // 0..1

// ── LIVE ELEMENT PROPERTIES (ctx.props mirror) ────
// Keys depend on the element type — unknown keys are ignored safely.
//
// Images / Videos:
//   props.width, props.height          px size
//   props.radius                       rounded corners px
//   props.borderWidth, props.borderColor
//   props.shadowColor, props.shadowBlur
//   props.blurType                     "none" | "gaussian" | "pixelate"
//   props.blurAmount                   blur radius px (gaussian) / pixel size
//   props.blurCacheKey                 bump this string when animating blur!
// Rectangles:
//   props.width, props.height, props.fill (color), props.radius
// Text:
//   props.text                         the string itself (typewriter etc.)
//   props.fontSize, props.fontFamily, props.fontWeight
//   props.fill, props.strokeWidth, props.strokeColor
//   props.letterSpacing, props.lineHeight
//   props.shadowBlur, props.shadowColor
//   props.gradientFrom, props.gradientTo
//   props.bgColor, props.bgRadius
// Backgrounds: width, height, blurType/blurAmount like images.

props.width = props.width;     // px
props.height = props.height;   // px
props.radius = props.radius;   // corner radius px
props.fill = props.fill;       // color string "#89b4fa"
props.fontSize = props.fontSize;
props.strokeWidth = props.strokeWidth;
if (props.blurType !== undefined) {
  // Animating blur on images/videos: ALWAYS change blurCacheKey each
  // frame or the cached pixels will freeze at the first value.
  props.blurType = "gaussian";
  props.blurAmount = 0;
  props.blurCacheKey = "frame|" + p;
}

// ── CONTEXT ───────────────────────────────────────
const W = ctx.stage.width;     // project canvas width, px
const H = ctx.stage.height;    // project canvas height, px
const clip = ctx.clip;         // .id .plugin .name .start .duration
                               // .transform.x/.y/.scale/.rotation/.opacity
                               // (the untouched base pose)

// ── HELPERS ───────────────────────────────────────
// Math.* is available: sin/cos/abs/min/max/pow/PI…
const wave = Math.sin(p * Math.PI * 2); // -1..1 full cycle
void W; void H; void clip; void wave;

// ── EXAMPLE POSE (commented out) ──────────────────
// t.x += wave * 200;      // slide side to side
// t.scale = 1 + p * 0.5;  // zoom to 150%
// t.rotation = p * 360;   // full spin
// t.opacity = 1 - p;      // fade out`,
  },
  {
    name: "Spin & zoom",
    blurb: "Full spin while zooming to 150%",
    code: `t.rotation = p * 360;
t.scale = 1 + p * 0.5;`,
  },
  {
    name: "Blur reveal",
    blurb: "Sharpens from heavy gaussian blur",
    code: `props.blurType = "gaussian";
props.blurAmount = (1 - p) * 20;
props.blurCacheKey = "reveal|" + p.toFixed(3);
t.scale = 1 + (1 - p) * 0.15;
t.opacity = Math.min(1, p * 2);`,
  },
  {
    name: "Pulse opacity",
    blurb: "One smooth breathe in and out",
    code: `t.opacity = 0.35 + 0.65 * (1 - Math.abs(p * 2 - 1));`,
  },
  {
    name: "Bounce scale",
    blurb: "Overshoot then settle (back-out feel)",
    code: `const c1 = 1.70158, c3 = c1 + 1;
const back = 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
t.scale = 0.6 + 0.4 * back;`,
  },
  {
    name: "Wobble drift",
    blurb: "Diagonal figure-eight wander",
    code: `t.x += Math.sin(p * Math.PI * 2) * 120;
t.y += Math.sin(p * Math.PI * 4) * 60;
t.rotation = Math.sin(p * Math.PI * 2) * 8;`,
  },
  {
    name: "Typewriter",
    blurb: "Text appears character by character",
    code: `const full = String(props.text ?? "");
props.text = full.slice(0, Math.ceil(p * full.length));`,
  },
];
