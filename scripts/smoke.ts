import { clipsAtTime, createRegistry, projectDuration, Renderer } from "@vedit/engine";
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

console.log("\nSMOKE TEST PASSED");
