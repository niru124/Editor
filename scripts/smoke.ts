import { clipsAtTime, createRegistry, getEasing, projectDuration, Renderer } from "@vedit/engine";
import { registerCorePlugins } from "@vedit/plugins-core";
import { parseProject } from "@vedit/schema";
import { makeDemoProject } from "../apps/app/src/demo-project.js";

function stubCtx(): CanvasRenderingContext2D {
  const calls: string[] = [];
  const fn = () => undefined;
  return new Proxy(
    { __calls: calls },
    {
      get(target, prop) {
        if (prop === "__calls") return target.__calls;
        target.__calls.push(String(prop));
        if (prop === "measureText") return () => ({ width: 42 });
        return fn;
      },
      set() {
        return true;
      },
    }
  ) as unknown as CanvasRenderingContext2D;
}

const registry = createRegistry();
registerCorePlugins(registry);
const renderer = new Renderer(registry);
const project = parseProject(makeDemoProject());

const dur = projectDuration(project);
console.log("duration:", dur);
if (dur !== 8) throw new Error(`expected duration 8, got ${dur}`);

const activeAt2 = clipsAtTime(project, 2);
console.log("active clips @2s:", activeAt2.map((a) => a.clip.id).join(", "));
if (activeAt2.length !== 5) throw new Error("expected 5 active clips at t=2");

const ctx = stubCtx();
renderer.renderFrame(ctx, project, 2);
const calls = (ctx as unknown as { __calls: string[] }).__calls;
console.log("draw calls @2s:", calls.length);
if (!calls.includes("fillText")) throw new Error("expected text drawing");
if (calls.length < 10) throw new Error("too few draw calls");

const titleClip = project.tracks.find((t) => t.id === "t_title")!.clips[0]!;
const trEarly = renderer.evaluateTransform(titleClip, 0.05);
const trMid = renderer.evaluateTransform(titleClip, 0.35);
const trLate = renderer.evaluateTransform(titleClip, 2);
console.log("title opacity early/mid/late:", trEarly.opacity.toFixed(3), trMid.opacity.toFixed(3), trLate.opacity.toFixed(3));
if (!(trEarly.opacity < trMid.opacity && trMid.opacity < 1)) throw new Error("fadeIn not ramping");
if (trLate.opacity !== 1) throw new Error("fadeIn should be complete");
if (!(trLate.y < trEarly.y)) throw new Error("slideIn should move clip up");

const circleClip = project.tracks.find((t) => t.id === "t_accent")!.clips[0]!;
const yA = renderer.evaluateTransform(circleClip, 0).y;
const yB = renderer.evaluateTransform(circleClip, 3.2).y;
console.log("circle y @0 vs @3.2:", yA, yB);
if (yA === yB) throw new Error("keyframes not interpolating");

renderer.renderFrame(ctx, project, 9);
const warningsAfterEnd = (ctx as unknown as { __calls: string[] }).__calls.length;
console.log("draw calls beyond end:", warningsAfterEnd);

// Parametric curve: easings (Advanced easing panel output)
const approx = (a: number, b: number, eps = 1e-4) => Math.abs(a - b) < eps;
const cubicIn = getEasing("curve:cubic:in:1");
const cubicOut = getEasing("curve:cubic:out:1");
const cubicInOut = getEasing("curve:cubic:inout:1");
if (!approx(cubicIn(0.25), 0.015625)) throw new Error("cubic in wrong");
if (!approx(cubicOut(0.25), 0.578125)) throw new Error("cubic out wrong");
if (!approx(cubicInOut(0.5), 0.5)) throw new Error("inout midpoint wrong");
if (!(cubicIn(0) === 0 && cubicOut(1) === 1)) throw new Error("endpoints must be exact");
if (getEasing("curve:sine:inout:1")(0.5) !== 0.5) throw new Error("sine inout midpoint wrong");

const stepped = getEasing("curve:quad:in:1:step4");
if (!approx(stepped(0.9), 0.75, 1e-9)) throw new Error(`step quantize wrong: ${stepped(0.9)}`);
const smooth = getEasing("curve:quad:in:1");
if (approx(smooth(0.9), stepped(0.9), 1e-3)) throw new Error("step wrapper had no effect");

const back = getEasing("curve:back:out:1");
if (back(0.8) <= 1) throw new Error("back should overshoot past 1");
if (getEasing("curve:elastic:out:1")(1) !== 1) throw new Error("elastic must settle at 1");
const expo = getEasing("curve:expo:in:2");
if (!(expo(0) === 0 && expo(1) === 1)) throw new Error("expo endpoints wrong");
const bounce = getEasing("curve:bounce:out:1");
if (!approx(bounce(0.2), 7.5625 * 0.04, 1e-9)) throw new Error("bounce first arc wrong");
if (getEasing("curve:nosuchfamily:in:1")(0.5) !== 0.5) {
  throw new Error("unknown family should fall back to linear");
}
console.log("parametric curve easings OK");

console.log("\nSMOKE TEST PASSED");
