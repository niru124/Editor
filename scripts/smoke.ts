import { clipsAtTime, createRegistry, getEasing, projectDuration, Renderer } from "@vedit/engine";
import type { AnimationApplyCtx, AnimatableTarget } from "@vedit/engine";
import { registerCorePlugins } from "@vedit/plugins-core";
import { parseProject } from "@vedit/schema";
import { makeDemoProject } from "../apps/app/src/demo-project.js";

function stubCtx(): CanvasRenderingContext2D {
  const calls: string[] = [];
  const fn = () => undefined;
  const assigned: Record<string, unknown> = {};
  return new Proxy(
    { __calls: calls },
    {
      get(target, prop) {
        if (prop === "__calls") return target.__calls;
        if (prop in assigned) return assigned[prop as string];
        target.__calls.push(String(prop));
        if (prop === "measureText") return () => ({ width: 42 });
        return fn;
      },
      set(_target, prop, value) {
        assigned[prop as string] = value;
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

// AnimationApplyCtx: snippet animations receive {props, clip, stage}; a props
// mutation must reach element.draw in the SAME frame (same object, not a copy);
// legacy 3-arg plugins and throwing plugins must keep working.
{
  let probeCtx: AnimationApplyCtx | undefined;
  let seenProbeValue: unknown;
  let seenTransformX = Number.NaN;
  const probeRegistry = createRegistry();
  probeRegistry.registerElement({
    id: "probe.el",
    label: "Probe",
    defaults: { fill: "#ffffff" },
    draw(_frame, props: Record<string, unknown>, transform: { x: number }) {
      seenProbeValue = props.__probe;
      seenTransformX = transform.x;
    },
  } as never);
  probeRegistry.registerAnimation({
    id: "probe.ctx",
    label: "Probe ctx",
    defaults: {},
    apply(p: number, _params: unknown, target: AnimatableTarget, actx?: AnimationApplyCtx) {
      probeCtx = actx;
      target.x += 7;
      if (actx) actx.props.__probe = p;
    },
  } as never);
  probeRegistry.registerAnimation({
    id: "probe.legacy",
    label: "Probe legacy 3-arg",
    defaults: {},
    apply(_p: number, _params: unknown, target: AnimatableTarget) {
      target.y += 3;
    },
  } as never);
  probeRegistry.registerAnimation({
    id: "probe.throws",
    label: "Probe throws",
    defaults: {},
    apply() {
      throw new Error("probe boom");
    },
  } as never);
  const probeRenderer = new Renderer(probeRegistry);
  const probeProject = parseProject(makeDemoProject());
  probeProject.tracks.push({
    id: "t_probe",
    name: "Probe",
    clips: [
      {
        id: "probe_clip",
        plugin: "probe.el",
        name: "Probe",
        start: 0,
        duration: 4,
        props: {},
        transform: { x: 100, y: 50, scale: 1, rotation: 0, opacity: 1, anchor: "center" },
        animations: [
          { id: "a1", plugin: "probe.ctx", params: {}, start: 0, duration: 2, easing: "linear" },
          { id: "a2", plugin: "probe.legacy", params: {}, start: 0, duration: 2, easing: "linear" },
          { id: "a3", plugin: "probe.throws", params: {}, start: 0, duration: 2, easing: "linear" },
        ],
        keyframes: {},
      },
    ] as never,
  });
  probeRenderer.renderFrame(ctx, probeProject, 1); // p = 0.5 for all three
  if (!probeCtx) throw new Error("AnimationApplyCtx was not passed (ctx undefined)");
  if (probeCtx.clip.id !== "probe_clip") throw new Error(`ctx.clip wrong: ${probeCtx.clip.id}`);
  if (probeCtx.stage.width !== probeProject.meta.width || probeCtx.stage.height !== probeProject.meta.height) {
    throw new Error(`ctx.stage wrong: ${probeCtx.stage.width}x${probeCtx.stage.height}`);
  }
  if (seenProbeValue !== 0.5) {
    throw new Error(`props mutation did not reach draw same-frame (seen=${String(seenProbeValue)})`);
  }
  if (!approx(seenTransformX, 107)) throw new Error(`ctx target mutation lost (x=${seenTransformX})`);
  console.log("AnimationApplyCtx props/stage OK (throwing plugin isolated)");
}

// Grade + blend: renderer applies ctx.filter / globalCompositeOperation
// around the element draw; old-shaped clips parse with blendMode "normal".
{
  const legacyBlend = project.tracks[0]!.clips[0]!.blendMode;
  if (legacyBlend !== undefined && legacyBlend !== "normal") {
    throw new Error("blendMode default should be normal for legacy clips");
  }
  let seenFilter = "";
  let seenComposite = "";
  const gradeRegistry = createRegistry();
  gradeRegistry.registerElement({
    id: "probe.grade-el",
    label: "Probe grade",
    defaults: {},
    draw(frame: { ctx: CanvasRenderingContext2D }) {
      seenFilter = String(frame.ctx.filter ?? "");
      seenComposite = String(frame.ctx.globalCompositeOperation ?? "");
    },
  } as never);
  const gradeRenderer = new Renderer(gradeRegistry);
  const gradeProject = parseProject(makeDemoProject());
  gradeProject.tracks.push({
    id: "t_grade",
    name: "Grade",
    clips: [
      {
        id: "grade_clip",
        plugin: "probe.grade-el",
        name: "Grade",
        start: 0,
        duration: 4,
        props: {},
        transform: { x: 100, y: 50, scale: 1, rotation: 0, opacity: 1, anchor: "center" },
        animations: [],
        keyframes: {},
        grade: { brightness: 1.5, contrast: 1.2, saturation: 0.5, hueRotate: 90 },
        blendMode: "multiply",
      },
    ] as never,
  });
  gradeRenderer.renderFrame(ctx, gradeProject, 1);
  if (!seenFilter.includes("brightness(1.5)")) throw new Error(`grade filter not applied (filter=${seenFilter})`);
  if (!seenFilter.includes("contrast(1.2)")) throw new Error(`contrast missing (filter=${seenFilter})`);
  if (!seenFilter.includes("saturate(0.5)")) throw new Error(`saturation missing (filter=${seenFilter})`);
  if (!seenFilter.includes("hue-rotate(90deg)")) throw new Error(`hue missing (filter=${seenFilter})`);
  if (seenComposite !== "multiply") throw new Error(`blend mode not applied (composite=${seenComposite})`);
  console.log("grade/blend OK");
}

// Track visibility/audibility: hidden tracks leave clipsAtTime (render +
// hit-test + align); muted/solo-suppressed tracks report trackAudible=false.
{
  const proj2 = parseProject(makeDemoProject());
  const before = clipsAtTime(proj2, 2).length;
  const victim = proj2.tracks.find((t) => t.clips.some((c) => c.id === "c_title"));
  if (!victim) throw new Error("demo project missing c_title track");
  victim.hidden = true;
  const after = clipsAtTime(proj2, 2);
  if (after.length >= before) throw new Error("hidden track clips still active");
  if (after.some((a) => a.clip.id === "c_title")) throw new Error("hidden clip still active");

  const audibleSeq: boolean[] = [];
  const reg2 = createRegistry();
  reg2.registerElement({
    id: "probe.audible-el",
    label: "Probe audible",
    defaults: {},
    draw(frame: { trackAudible?: boolean }) {
      audibleSeq.push(frame.trackAudible === true);
    },
  } as never);
  const mkClip = (id: string) => ({
    id,
    plugin: "probe.audible-el",
    start: 0,
    duration: 4,
    props: {},
    transform: { x: 10, y: 10, scale: 1, rotation: 0, opacity: 1, anchor: "center" },
    animations: [],
    keyframes: {},
  });
  const proj3 = parseProject(makeDemoProject());
  proj3.tracks = [
    { id: "ta", name: "A", muted: true, clips: [mkClip("ca")] },
    { id: "tb", name: "B", clips: [mkClip("cb")] },
    { id: "tc", name: "C", solo: true, clips: [mkClip("cc")] },
  ] as never;
  new Renderer(reg2).renderFrame(ctx, proj3, 1);
  // Draw order = track order: muted A=false, B suppressed by C's solo=false, solo C=true.
  if (JSON.stringify(audibleSeq) !== JSON.stringify([false, false, true])) {
    throw new Error(`trackAudible sequence wrong: ${JSON.stringify(audibleSeq)}`);
  }
  // Hidden tracks must not DRAW either (renderFrame has its own track loop).
  const proj4 = parseProject(makeDemoProject());
  proj4.tracks = [
    { id: "th1", name: "Hidden", hidden: true, clips: [mkClip("ch1")] },
    { id: "th2", name: "Visible", clips: [mkClip("ch2")] },
  ] as never;
  const beforeDraws = audibleSeq.length;
  new Renderer(reg2).renderFrame(ctx, proj4, 1);
  if (audibleSeq.length !== beforeDraws + 1) {
    throw new Error("hidden track clip was drawn by renderFrame");
  }
  // A hidden solo track must not suppress audio on normal tracks.
  const proj5 = parseProject(makeDemoProject());
  proj5.tracks = [
    { id: "ths", name: "HiddenSolo", hidden: true, solo: true, clips: [mkClip("chs")] },
    { id: "thn", name: "Normal", clips: [mkClip("chn")] },
  ] as never;
  audibleSeq.length = 0;
  new Renderer(reg2).renderFrame(ctx, proj5, 1);
  if (JSON.stringify(audibleSeq) !== JSON.stringify([true])) {
    throw new Error(`hidden solo suppressed normal track: ${JSON.stringify(audibleSeq)}`);
  }
  console.log("track hidden/audible OK");
}

// Markers: legacy projects parse with an empty markers list.
{
  const mp = parseProject(makeDemoProject());
  if (!Array.isArray(mp.markers) || mp.markers.length !== 0) {
    throw new Error("legacy project should parse with markers=[]");
  }
  console.log("markers schema OK");
}

// Blur region element: registered, bounds sane, draws without throwing on a
// stub ctx (no getTransform → early return; real backing blur is browser-only).
{
  const el = registry.getElement("effect.blurRegion");
  if (!el) throw new Error("effect.blurRegion not registered");
  const b = el.bounds!({ width: 320, height: 180 });
  if (b.w !== 320 || b.h !== 180) throw new Error(`blurRegion bounds wrong: ${JSON.stringify(b)}`);
  const bp = parseProject(makeDemoProject());
  bp.tracks.push({
    id: "t_blur",
    name: "Blur",
    clips: [
      {
        id: "blur_clip",
        plugin: "effect.blurRegion",
        name: "Blur region",
        start: 0,
        duration: 4,
        props: { width: 320, height: 180, blurType: "gaussian", blurAmount: 12, feather: 8 },
        transform: { x: 640, y: 360, scale: 1, rotation: 0, opacity: 1, anchor: "center" },
        animations: [],
        keyframes: {},
      },
    ] as never,
  });
  renderer.renderFrame(ctx, bp, 1);
  console.log("blur region OK");
}

console.log("\nSMOKE TEST PASSED");
