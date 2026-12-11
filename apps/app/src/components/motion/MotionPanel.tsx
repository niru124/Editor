import type { Clip, Keyframe } from "@vedit/schema";
import { useEffect, useRef, useState } from "react";
import {
  buildMotionTracks,
  EASING_OPTIONS,
  evalMotionTrack,
  MOTION_PROP_LABELS,
  MOTION_PROP_UNITS,
  MOTION_PROPS,
  type MotionPickPair,
  type MotionProp,
  type MotionSample,
  type MotionTracks,
  type RecAxis,
  resolveKeyTiming,
  toAbsoluteTracks,
  toRelativeTracks,
  trackSpan,
} from "../../lib/customMotions";
import { FULL_REFERENCE_NAME, MOTION_CODE_EXAMPLES } from "../../lib/motionCodeExamples";
import type { MotionSlider } from "../../lib/motionSliders";
import { renderer } from "../../lib/render";
import { findClip, useEditor } from "../../store";
import MotionPreview from "./MotionPreview";

const SNAP = 0.05;

/**
 * Runtime identities for keyframes: indices shift every time the track
 * re-sorts, so retiming drags locate their key by stamp instead of index —
 * otherwise edits start hitting neighbouring keys and keys appear to
 * vanish.
 */
const keyStamps = new WeakMap<object, number>();
let stampSeq = 0;
export function stampOf(k: object): number {
  let s = keyStamps.get(k);
  if (s === undefined) {
    s = ++stampSeq;
    keyStamps.set(k, s);
  }
  return s;
}

const SHORT_LABELS: Record<MotionProp, string> = {
  x: "X",
  y: "Y",
  scale: "Zoom",
  rotation: "Rotate",
  opacity: "Opacity",
};

interface SelKey {
  prop: MotionProp;
  idx: number;
}

const REC_AXES: { id: RecAxis; label: string; hint: string }[] = [
  { id: "x", label: "X only", hint: "Captures horizontal motion — vertical jitter is ignored." },
  { id: "y", label: "Y only", hint: "Captures vertical motion — horizontal jitter is ignored." },
  { id: "xy", label: "X + Y", hint: "Captures the full 2D path of the cursor." },
];

function stageMetrics(): { scale: number } | null {
  const canvas = document.getElementById("stage") as HTMLCanvasElement | null;
  if (!canvas) return null;
  const r = canvas.getBoundingClientRect();
  const st = useEditor.getState();
  const projectW = st.project?.meta.width ?? 1280;
  return { scale: projectW / Math.max(1, r.width) };
}

function getTrack(clip: Clip, prop: string): Keyframe[] {
  return clip.keyframes[prop] ?? clip.keyframes[`transform.${prop}`] ?? [];
}

function snapT(t: number): number {
  return Math.round(t / SNAP) * SNAP;
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function valueStep(prop: MotionProp): number {
  switch (prop) {
    case "x":
    case "y":
      return 10;
    case "scale":
      return 0.05;
    case "rotation":
      return 5;
    case "opacity":
      return 0.05;
  }
}

function valueBounds(prop: MotionProp): { min?: number; max?: number } {
  if (prop === "opacity") return { min: 0, max: 1 };
  if (prop === "scale") return { min: 0.01 };
  return {};
}

function formatVal(prop: MotionProp, v: number): string {
  const n = prop === "x" || prop === "y" || prop === "rotation" ? String(Math.round(v)) : v.toFixed(2);
  return `${n}${MOTION_PROP_UNITS[prop]}`;
}

export default function MotionPanel({ onClose }: { onClose?: () => void }) {
  const project = useEditor((s) => s.project);
  const selectedClipId = useEditor((s) => s.selectedClipId);
  const selectedIds = useEditor((s) => s.selectedClipIds);
  const customMotions = useEditor((s) => s.customMotions);
  const motionCodes = useEditor((s) => s.motionCodes);
  const motionSliders = useEditor((s) => s.motionSliders);
  const rev = useEditor((s) => s.rev);
  void rev;

  const [sel, setSel] = useState<SelKey | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const previewRaf = useRef(0);
  const [recording, setRecording] = useState(false);
  const [recLeft, setRecLeft] = useState(0);
  const [recPhase, setRecPhase] = useState<"idle" | "ready" | "rec">("idle");
  const [recLen, setRecLen] = useState(6);
  const [recAxis, setRecAxis] = useState<RecAxis>("xy");
  const recRaf = useRef(0);
  const recStop = useRef<(() => void) | null>(null);
  const recAxisRef = useRef<RecAxis>(recAxis);
  /** One bucket per element touched during the session — sequential steps. */
  type RecBucket = {
    clipId: string;
    baseX: number;
    baseY: number;
    origin: { x: number; y: number };
    samples: MotionSample[];
  };
  const recBuckets = useRef<Map<string, RecBucket>>(new Map());
  const recPhaseRef = useRef<"idle" | "ready" | "rec">("idle");
  const recStartWall = useRef(0);
  const recT0Project = useRef(0);
  const recLenRef = useRef(recLen);
  const [pickArmed, setPickArmed] = useState(false);
  const [genDur, setGenDur] = useState(1);
  const [genEase, setGenEase] = useState("easeInOut");
  const [genReturn, setGenReturn] = useState(false);
  const [codeName, setCodeName] = useState("");
  const [codeText, setCodeText] = useState("");
  const [newTrackLen, setNewTrackLen] = useState(1);

  const allClips = project?.tracks.flatMap((t) => t.clips) ?? [];
  const clip = selectedClipId ? allClips.find((c) => c.id === selectedClipId) : undefined;

  function stopPreview(): void {
    if (previewRaf.current) {
      cancelAnimationFrame(previewRaf.current);
      previewRaf.current = 0;
    }
    setPreviewing(false);
  }

  useEffect(() => {
    return () => {
      stopPreview();
      recStop.current?.();
      useEditor.setState({ motionPick: null, recordingMotion: false });
    };
  }, []);
  useEffect(() => {
    if (!clip) {
      stopPreview();
      recStop.current?.();
      useEditor.getState().setMotionPick(null);
    }
  }, [clip]);
  // Picking is bound to one selected key — reselecting anything disarms it.
  useEffect(() => {
    useEditor.getState().setMotionPick(null);
    setPickArmed(false);
  }, [sel?.prop, sel?.idx]);

  function startRecording(): void {
    if (!clip || recording) return;
    const metrics = stageMetrics();
    if (!metrics) return;
    const scale = metrics.scale;
    if (previewing) stopPreview();
    const st = useEditor.getState();
    st.pushHistory();
    recAxisRef.current = recAxis;
    recLenRef.current = recLen;
    recBuckets.current.clear();
    recT0Project.current = st.time;
    recPhaseRef.current = "ready";
    setRecording(true);
    setRecPhase("ready");
    setRecLeft(3);
    st.setRecordingMotion(true);
    recStop.current = null;

    // 3-second get-ready countdown so the user can position the mouse.
    const readyMs = 3000;
    const readyStart = performance.now();

    const beginCapture = (): void => {
      recPhaseRef.current = "rec";
      setRecPhase("rec");
      recStartWall.current = performance.now();
      window.addEventListener("pointermove", onMove);

      const loop = (): void => {
        if (recPhaseRef.current !== "rec") return;
        const elapsed = (performance.now() - recStartWall.current) / 1000;
        setRecLeft(elapsed);
        if (recLenRef.current > 0 && elapsed >= recLenRef.current) {
          finish();
          return;
        }
        recRaf.current = requestAnimationFrame(loop);
      };
      recRaf.current = requestAnimationFrame(loop);
    };

    const tickReady = (): void => {
      if (recPhaseRef.current !== "ready") return;
      const left = Math.ceil((readyMs - (performance.now() - readyStart)) / 1000);
      if (left <= 0) {
        beginCapture();
        return;
      }
      setRecLeft(left);
      recRaf.current = requestAnimationFrame(tickReady);
    };
    recRaf.current = requestAnimationFrame(tickReady);

    function onMove(e: PointerEvent): void {
      if (recPhaseRef.current !== "rec") return;
      const sst = useEditor.getState();
      const targetId = sst.selectedClipId;
      if (!targetId || !sst.project) return;
      const found = findClip(sst.project, targetId);
      if (!found) return;
      let bucket = recBuckets.current.get(targetId);
      if (!bucket) {
        bucket = {
          clipId: targetId,
          baseX: found.clip.transform.x,
          baseY: found.clip.transform.y,
          origin: { x: e.clientX, y: e.clientY },
          samples: [],
        };
        recBuckets.current.set(targetId, bucket);
      }
      const elapsed = performance.now() - recStartWall.current;
      const dx = (e.clientX - bucket.origin.x) * scale;
      const dy = (e.clientY - bucket.origin.y) * scale;
      const s = {
        t: elapsed,
        x: recAxisRef.current === "y" ? 0 : dx,
        y: recAxisRef.current === "x" ? 0 : dy,
      };
      bucket.samples.push(s);
      useEditor.getState().updateTransform(targetId, {
        x: recAxisRef.current === "y" ? bucket.baseX : bucket.baseX + s.x,
        y: recAxisRef.current === "x" ? bucket.baseY : bucket.baseY + s.y,
      });
    }

    function finish(): void {
      window.removeEventListener("pointermove", onMove);
      if (recRaf.current) cancelAnimationFrame(recRaf.current);
      recRaf.current = 0;
      recStop.current = null;
      recPhaseRef.current = "idle";
      setRecording(false);
      setRecPhase("idle");
      useEditor.getState().setRecordingMotion(false);
      commitSession();
    }
    recStop.current = finish;
  }

  function stopRecording(): void {
    recStop.current?.();
  }

  /**
   * Write every touched element's captured path as keyframes on the SHARED
   * project timeline, so playback reproduces the exact step-by-step order.
   */
  function commitSession(): void {
    const st = useEditor.getState();
    if (!st.project) return;
    const anchor = recT0Project.current;
    let winLo = Infinity;
    let winHi = -Infinity;
    for (const bucket of recBuckets.current.values()) {
      const found = findClip(st.project, bucket.clipId);
      if (!found) continue;
      const c = found.clip;
      // Snap this element's live-followed pose back to where its step began.
      st.updateTransform(c.id, { x: bucket.baseX, y: bucket.baseY });
      const built = buildMotionTracks(bucket.samples, {
        axis: recAxisRef.current,
        maxDuration: c.duration,
      });
      if (!built) continue;
      const offset = round3(anchor - c.start);
      const abs = toAbsoluteTracks(built.tracks, {
        ...c.transform,
        x: bucket.baseX,
        y: bucket.baseY,
      });
      for (const [prop, keys] of Object.entries(abs)) {
        const shifted = keys.map((k) => ({ ...k, t: round3(k.t + offset) })).filter((k) => k.t >= 0);
        if (shifted.length > 1) st.setClipKeyframes(c.id, prop, shifted);
      }
      const written = Object.values(abs)[0];
      if (written && written.length > 0) {
        winLo = Math.min(winLo, Math.max(0, c.start + written[0]!.t + offset));
        winHi = Math.max(winHi, c.start + written[written.length - 1]!.t + offset);
      }
    }
    recBuckets.current.clear();
    if (Number.isFinite(winLo) && Number.isFinite(winHi)) {
      launchPreview(Math.max(0, winLo - 0.05), winHi + 0.25);
    }
  }

  function launchPreview(lo: number, hi: number): void {
    const st = useEditor.getState();
    if (hi <= lo) return;
    if (st.playing) st.setPlaying(false);
    if (previewRaf.current) cancelAnimationFrame(previewRaf.current);
    const spanMs = Math.max(250, (hi - lo) * 1000);
    const t0 = performance.now();
    setPreviewing(true);
    const tick = (): void => {
      const elapsed = (performance.now() - t0) % spanMs;
      useEditor.getState().setTime(lo + elapsed / 1000);
      previewRaf.current = requestAnimationFrame(tick);
    };
    previewRaf.current = requestAnimationFrame(tick);
  }

  /** Preview window covers keyframe tracks AND applied animations (code). */
  function startPreview(): void {
    if (!clip || !project) return;
    let lo = Infinity;
    let hi = -Infinity;
    const span = trackSpan(clip.keyframes);
    if (Number.isFinite(span.max) && span.max > 0) {
      lo = Math.min(lo, span.min);
      hi = Math.max(hi, span.max);
    }
    for (const a of clip.animations) {
      lo = Math.min(lo, a.start);
      hi = Math.max(hi, a.start + a.duration);
    }
    if (!Number.isFinite(hi)) return;
    launchPreview(clip.start + Math.max(0, lo - 0.05), clip.start + hi + 0.25);
  }

  function enableTrack(prop: MotionProp): void {
    if (!clip) return;
    const st = useEditor.getState();
    st.pushHistory();
    const base = clip.transform[prop];
    // Span of the starter keys honors the user's chosen track length,
    // clamped to whatever clip remains.
    const endT = clip.duration > 0 ? Math.min(newTrackLen, clip.duration) : newTrackLen;
    st.setClipKeyframes(clip.id, prop, [
      { t: 0, v: base, easing: "easeInOut" },
      { t: round3(Math.max(0.05, endT)), v: base },
    ]);
  }

  /**
   * Select a key AND park the playhead on it — the canvas then shows exactly
   * the pose this key controls, so canvas-drag edits give instant live
   * feedback (and the drag is visually constrained to that key's axis).
   */
  function selectKey(prop: MotionProp, idx: number): void {
    setSel({ prop, idx });
    if (!clip || !project) return;
    const k = getTrack(clip, prop)[idx];
    if (!k) return;
    stopPreview();
    const t = clamp(k.t, 0, Math.max(0, clip.duration - 0.01));
    useEditor.getState().setTime(clip.start + t);
  }

  function disableTrack(prop: MotionProp): void {
    if (!clip) return;
    const keys = getTrack(clip, prop);
    if (
      keys.length > 2 &&
      !window.confirm(`Remove the ${MOTION_PROP_LABELS[prop]} track (${keys.length} keys)?`)
    ) {
      return;
    }
    useEditor.getState().pushHistory();
    useEditor.getState().setClipKeyframes(clip.id, prop, null);
    setSel((cur) => (cur?.prop === prop ? null : cur));
  }

  function addKeyAt(prop: MotionProp, tRaw: number): void {
    if (!clip) return;
    const st = useEditor.getState();
    const keys = [...getTrack(clip, prop)];
    const base = clip.transform[prop];
    const v = evalMotionTrack(keys, tRaw, base);
    const key: Keyframe = { t: round3(snapT(Math.max(0, tRaw))), v, easing: "easeInOut" };
    st.pushHistory();
    keys.push(key);
    keys.sort((a, b) => a.t - b.t);
    st.setClipKeyframes(clip.id, prop, keys);
    selectKey(prop, keys.indexOf(key));
  }

  function updateKey(prop: MotionProp, idx: number, patch: Partial<Keyframe>): void {
    if (!clip) return;
    const keys = [...getTrack(clip, prop)];
    const target = keys[idx];
    if (!target) return;
    const myStamp = stampOf(target);
    const edited: Keyframe = { ...target, ...patch };
    if (edited.easing === undefined) delete edited.easing;
    if (prop === "opacity") edited.v = clamp(edited.v, 0, 1);
    if (prop === "scale") edited.v = Math.max(0.01, edited.v);
    if (patch.t !== undefined) {
      // Retiming must never stack onto a neighbour (which reads as the key
      // vanishing) — nudge to a free slot instead.
      edited.t = resolveKeyTiming(keys, idx, edited.t, SNAP);
    } else {
      edited.t = Math.max(0, edited.t);
    }
    // Carry the runtime identity over to the replacement object.
    keyStamps.set(edited, myStamp);
    keys[idx] = edited;
    keys.sort((a, b) => a.t - b.t);
    for (const k of keys) stampOf(k);
    useEditor.getState().setClipKeyframes(clip.id, prop, keys);
    setSel((cur) =>
      cur && cur.prop === prop && cur.idx === idx
        ? { prop, idx: keys.findIndex((k) => stampOf(k) === myStamp) }
        : cur,
    );
  }

  function deleteKey(prop: MotionProp, idx: number): void {
    if (!clip) return;
    const keys = getTrack(clip, prop);
    if (keys.length <= 1) {
      disableTrack(prop);
      return;
    }
    useEditor.getState().pushHistory();
    const next = keys.filter((_, i) => i !== idx);
    useEditor.getState().setClipKeyframes(clip.id, prop, next);
    setSel((cur) => (cur?.prop === prop ? null : cur));
  }

  function armPick(): void {
    if (!selKey || !clip) return;
    // Live dragging needs the playhead parked on this key and no preview
    // loop stealing the playhead.
    stopPreview();
    selectKey(selKey.prop, selKey.idx);
    const pairs: MotionPickPair[] = [{ prop: selKey.prop, idx: selKey.idx }];
    // With both position tracks enabled, a drag captures the complete 2D
    // move: pair the selected key with its nearest sibling on the other axis.
    if (selKey.prop === "x" || selKey.prop === "y") {
      const other = selKey.prop === "x" ? "y" : "x";
      const keys = getTrack(clip, other);
      if (keys.length > 0) {
        let best = 0;
        let bd = Infinity;
        keys.forEach((k, i) => {
          const d = Math.abs(k.t - selKey.key.t);
          if (d < bd) {
            bd = d;
            best = i;
          }
        });
        pairs.push({ prop: other, idx: best });
      }
    }
    useEditor.getState().setMotionPick({ clipId: clip.id, pairs });
    setPickArmed(true);
  }

  function disarmPick(): void {
    useEditor.getState().setMotionPick(null);
    setPickArmed(false);
  }

  function useCurrentPose(): void {
    if (!selKey || !clip) return;
    const st = useEditor.getState();
    // Capture the pose the user actually sees (keys applied at the playhead),
    // not the untouched base transform.
    const local = clamp(st.time - clip.start, 0, Math.max(0, clip.duration));
    const tr = renderer.evaluateTransform(clip, local);
    st.pushHistory();
    updateKey(selKey.prop, selKey.idx, { v: tr[selKey.prop] });
  }

  function addRail(kind: "line" | "arc"): void {
    if (!clip || !project) return;
    const st = useEditor.getState();
    // Anchor the rail at the element's current evaluated position.
    const local = clamp(st.time - clip.start, 0, Math.max(0, clip.duration));
    const tr = renderer.evaluateTransform(clip, local);
    st.addMotionSlider(clip.id, kind, { x: tr.x, y: tr.y }, project.meta.width);
  }
  /** Scale every key so the animation spans exactly `targetMax` seconds. */
  function stretchSpan(targetMax: number): void {
    if (!clip) return;
    const span = trackSpan(clip.keyframes);
    if (!Number.isFinite(span.max) || span.max <= 1e-6 || targetMax <= 0) return;
    const f = targetMax / span.max;
    const st = useEditor.getState();
    st.pushHistory();
    for (const prop of Object.keys(clip.keyframes)) {
      const keys = (clip.keyframes[prop] ?? []).map((k) => ({ ...k, t: round3(k.t * f) }));
      st.setClipKeyframes(clip.id, prop, keys);
    }
  }

  function fitEndToClip(): void {
    if (!clip || clip.duration <= 0) return;
    stretchSpan(clip.duration);
  }

  function clearAll(): void {
    if (!clip) return;
    const props = Object.keys(clip.keyframes);
    if (props.length === 0) return;
    if (!window.confirm(`Clear all motion keys on "${clip.name ?? clip.plugin}"?`)) return;
    useEditor.getState().pushHistory();
    for (const prop of props) {
      useEditor.getState().setClipKeyframes(clip.id, prop, null);
    }
    setSel(null);
  }

  function saveTemplate(): void {
    if (!clip) return;
    const abs: MotionTracks = {};
    for (const prop of MOTION_PROPS) {
      const keys = getTrack(clip, prop);
      if (keys.length > 0) abs[prop] = keys;
    }
    if (Object.keys(abs).length === 0) return;
    const suggested =
      clip.name && !/^(clip|image|video|text)/i.test(clip.name) ? `${clip.name} motion` : "My motion";
    const name = window.prompt("Motion template name", suggested)?.trim();
    if (!name) return;
    const rel = toRelativeTracks(abs, clip.transform);
    useEditor.getState().saveCustomMotion(name, rel);
  }

  function applyTemplate(id: string): void {
    useEditor.getState().applyCustomMotion(id);
    startPreview();
  }

  function deleteTemplate(id: string, name: string): void {
    if (
      !window.confirm(
        `Really delete "${name}"? Clips keep their applied keyframes — only the template goes away.`,
      )
    ) {
      return;
    }
    useEditor.getState().deleteCustomMotion(id);
  }

  const enabledProps = clip ? MOTION_PROPS.filter((p) => getTrack(clip, p).length > 0) : [];
  const span = clip ? trackSpan(clip.keyframes) : { min: 0, max: 0 };
  const hasKeys = clip ? Object.keys(clip.keyframes).length > 0 : false;
  const viewSpan = Math.max(span.max, 0.5);
  const totalKeys = clip ? Object.values(clip.keyframes).reduce((n, kfs) => n + kfs.length, 0) : 0;
  const pastClipEnd = clip ? span.max > clip.duration + 1e-6 : false;
  const selKey =
    sel && clip && getTrack(clip, sel.prop)[sel.idx]
      ? { ...sel, key: getTrack(clip, sel.prop)[sel.idx]! }
      : null;
  const multiTargets = selectedIds.length > 1 ? selectedIds.length : 0;
  const clipRails = clip ? motionSliders.filter((s) => s.clipId === clip.id) : [];
  const linkedCount = clipRails.filter((r) => r.linked).length;
  const armedHint = (() => {
    if (!selKey || !clip) return "";
    if (selKey.prop === "x") {
      return getTrack(clip, "y").length > 0
        ? "The clip follows your drag live — the move writes into both X and Y keys."
        : "The clip follows your drag live, horizontally only — vertical movement is locked.";
    }
    if (selKey.prop === "y") {
      return getTrack(clip, "x").length > 0
        ? "The clip follows your drag live — the move writes into both X and Y keys."
        : "The clip follows your drag live, vertically only — horizontal movement is locked.";
    }
    if (selKey.prop === "scale")
      return "Grab a corner or the scale handles — the zoom writes into this key live.";
    if (selKey.prop === "rotation") return "Use the rotate handle — the angle writes into this key live.";
    return "";
  })();

  return (
    <aside className="anim-panel">
      <div className="panel-head">
        <span>Motion</span>
        <span className="panel-head-actions">
          {recording && (
            <em className="rec-dot">
              {recPhase === "ready" ? `READY ${Math.ceil(recLeft)}…` : `REC ${recLeft.toFixed(1)}s`}
            </em>
          )}
          {previewing && <em className="rec-dot">LOOP</em>}
          {onClose && (
            <button className="dock-collapse" title="Hide panel" onClick={onClose}>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
              >
                <path d="M15 6l-6 6 6 6" />
              </svg>
            </button>
          )}
        </span>
      </div>

      <div className="anim-scroll">
        {!project ? (
          <p className="anim-empty">Open a project to animate clips.</p>
        ) : (
          <>
            <section className="anim-group">
              <header className="group-title">Animate selected clip</header>
              {!clip ? (
                <p className="anim-empty">
                  Select a clip on the canvas or timeline, then keyframe its position, zoom, rotation and
                  opacity.
                </p>
              ) : (
                <>
                  <p className="mtn-summary">
                    <strong>{clip.name ?? clip.plugin}</strong> · {enabledProps.length} track
                    {enabledProps.length === 1 ? "" : "s"} · {totalKeys} key{totalKeys === 1 ? "" : "s"}
                    {multiTargets > 0 && (
                      <span className="custom-meta"> · applying affects {multiTargets} clips</span>
                    )}
                  </p>

                  <div className="grid-2 mtn-gen-fields">
                    <MiniNum
                      label="New track length (s)"
                      value={newTrackLen}
                      step={0.25}
                      min={0.05}
                      onCommit={(v) => setNewTrackLen(Math.max(0.05, v))}
                    />
                  </div>

                  {MOTION_PROPS.map((prop) => (
                    <TrackRow
                      key={prop}
                      clip={clip}
                      prop={prop}
                      viewSpan={viewSpan}
                      sel={sel}
                      onSelect={(s) => (s ? selectKey(s.prop, s.idx) : setSel(null))}
                      onEnable={() => enableTrack(prop)}
                      onDisable={() => disableTrack(prop)}
                      onAddKey={(t) => addKeyAt(prop, t)}
                      onUpdateKey={(idx, patch) => updateKey(prop, idx, patch)}
                      onDeleteKey={(idx) => deleteKey(prop, idx)}
                    />
                  ))}

                  {hasKeys && (
                    <div className="mtn-global">
                      <div className="grid-2">
                        <MiniNum
                          label="Delay (first key)"
                          value={Math.max(0, span.min)}
                          step={0.05}
                          min={0}
                          onCommit={(v) =>
                            useEditor.getState().shiftClipKeyframes(clip.id, v - Math.max(0, span.min))
                          }
                        />
                        <MiniNum
                          label="Animation length (end key)"
                          value={Math.max(span.max, SNAP)}
                          step={0.1}
                          min={SNAP}
                          onCommit={(v) => stretchSpan(Math.max(SNAP, v))}
                        />
                      </div>
                      <p className="anim-hint">
                        Keys span {span.min.toFixed(2)}s – {span.max.toFixed(2)}s · clip{" "}
                        {clip.duration.toFixed(2)}s
                        {pastClipEnd && (
                          <em className="mtn-warn"> · keys past the clip end have no effect</em>
                        )}
                      </p>
                      <div className="mtn-actions">
                        <button
                          className={previewing ? "rec-active" : ""}
                          onClick={() => (previewing ? stopPreview() : startPreview())}
                        >
                          {previewing ? "Stop preview" : "Preview loop"}
                        </button>
                        <button
                          title="Scale keys so the last one lands on the clip end"
                          onClick={fitEndToClip}
                        >
                          Fit end to clip
                        </button>
                        <button className="danger" onClick={clearAll}>
                          Clear all
                        </button>
                      </div>
                    </div>
                  )}

                  {selKey && (
                    <div className="mtn-keyeditor">
                      <header>
                        {SHORT_LABELS[selKey.prop]} key #{selKey.idx + 1}
                      </header>
                      <div className="grid-2">
                        <MiniNum
                          label="Time (s)"
                          value={selKey.key.t}
                          step={0.05}
                          min={0}
                          onCommit={(v) => updateKey(selKey.prop, selKey.idx, { t: round3(v) })}
                        />
                        <MiniNum
                          label={`Value (${MOTION_PROP_UNITS[selKey.prop] || "—"})`}
                          value={selKey.key.v}
                          step={valueStep(selKey.prop)}
                          {...valueBounds(selKey.prop)}
                          onCommit={(v) => updateKey(selKey.prop, selKey.idx, { v })}
                        />
                      </div>
                      <label className="field">
                        <span>Easing toward next key</span>
                        <select
                          value={selKey.key.easing ?? "linear"}
                          onChange={(e) => {
                            useEditor.getState().pushHistory();
                            updateKey(selKey.prop, selKey.idx, { easing: e.target.value });
                          }}
                        >
                          {EASING_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className="mtn-actions">
                        <button
                          className={pickArmed ? "rec-active" : ""}
                          disabled={selKey.prop === "opacity"}
                          title={
                            selKey.prop === "opacity"
                              ? "Opacity has no stage gesture to pick from — edit the value directly"
                              : "Arm canvas picking: dragging the clip writes this key"
                          }
                          onClick={() => (pickArmed ? disarmPick() : armPick())}
                        >
                          {pickArmed ? "◉ Following drag…" : "Set by moving clip"}
                        </button>
                        <button
                          title="Copy the clip's current pose value into this key"
                          onClick={useCurrentPose}
                        >
                          Use current pose
                        </button>
                        <button className="danger" onClick={() => deleteKey(selKey.prop, selKey.idx)}>
                          Delete key
                        </button>
                        <button onClick={() => setSel(null)}>Done</button>
                      </div>
                      {pickArmed && <p className="anim-hint">{armedHint}</p>}
                    </div>
                  )}
                </>
              )}
            </section>

            <section className="anim-group">
              <header className="group-title">Record mouse move</header>
              <div className="batch-scopes">
                {REC_AXES.map((a) => (
                  <button
                    key={a.id}
                    className={`seg-btn${recAxis === a.id ? " active" : ""}`}
                    title={a.hint}
                    onClick={() => setRecAxis(a.id)}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
              <p className="anim-hint">{REC_AXES.find((a) => a.id === recAxis)?.hint}</p>
              <div className="grid-2">
                <MiniNum
                  label="Max length (s)"
                  value={recLen}
                  step={1}
                  min={0}
                  onCommit={(v) => setRecLen(Math.max(0, v))}
                />
              </div>
              <div className="anim-custom-actions">
                {!recording ? (
                  <button
                    disabled={!clip}
                    title="3s to get ready, then move the mouse — the selected clip follows live"
                    onClick={startRecording}
                  >
                    ● Record{recLen > 0 ? ` (max ${recLen}s)` : ""}
                  </button>
                ) : recPhase === "ready" ? (
                  <button className="rec-active">Get ready… {Math.ceil(recLeft)}</button>
                ) : (
                  <button className="rec-active" onClick={stopRecording}>
                    ■ Stop ({recLeft.toFixed(1)}s)
                  </button>
                )}
              </div>
              {recPhase === "ready" && (
                <p className="anim-hint">Get ready… capture starts in {Math.ceil(recLeft)}s.</p>
              )}
              {recPhase === "rec" && (
                <p className="anim-hint">
                  Move the mouse — the selected clip follows live. Click OTHER elements mid-recording to
                  choreograph them into the same sequence; timing is preserved step by step.
                </p>
              )}
            </section>

            <section className="anim-group">
              <header className="group-title">Sliders (canvas rails)</header>
              <p className="anim-hint">
                Draw a rail, then drag the element along it — it slides on the rail and keys land at the
                playhead. Rails rotate to any angle; mark several as linked to animate one continuous route.
              </p>
              <div className="anim-custom-actions">
                <button
                  disabled={!clip}
                  title="Straight rail — set any angle below"
                  onClick={() => addRail("line")}
                >
                  + Line rail
                </button>
                <button
                  disabled={!clip}
                  title="Curved rail around a center point"
                  onClick={() => addRail("arc")}
                >
                  + Arc rail
                </button>
              </div>
              {clip && (
                <>
                  <div className="grid-2 mtn-gen-fields">
                    <MiniNum
                      label="Route length (s)"
                      value={genDur}
                      step={0.1}
                      min={0.1}
                      onCommit={(v) => setGenDur(Math.max(0.1, v))}
                    />
                    <label className="field">
                      <span>Easing</span>
                      <select value={genEase} onChange={(e) => setGenEase(e.target.value)}>
                        {EASING_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <label
                    className="mtn-chain"
                    title="Animate to the end, then come back to the original pose"
                  >
                    <input
                      type="checkbox"
                      checked={genReturn}
                      onChange={(e) => setGenReturn(e.target.checked)}
                    />
                    Return to start (there &amp; back)
                  </label>
                  {clipRails.length === 0 ? (
                    <p className="anim-empty">No rails yet — add one and drag the element along it.</p>
                  ) : (
                    <ul className="custom-list">
                      {clipRails.map((s) => (
                        <SliderRow
                          key={s.id}
                          s={s}
                          genDur={genDur}
                          genEase={genEase}
                          genReturn={genReturn}
                          onAnimated={startPreview}
                        />
                      ))}
                    </ul>
                  )}
                  {linkedCount >= 2 && (
                    <button
                      className="batch-apply primary"
                      title="Animate along all linked rails as one continuous route"
                      onClick={() => {
                        useEditor.getState().animateAlongSliders(
                          clipRails.filter((r) => r.linked).map((r) => r.id),
                          { duration: genDur * linkedCount, easing: genEase, returnPass: genReturn },
                        );
                        startPreview();
                      }}
                    >
                      Animate linked chain ({linkedCount})
                    </button>
                  )}
                </>
              )}
            </section>

            <section className="anim-group">
              <header className="group-title">Custom code</header>
              <p className="anim-hint">
                JavaScript run every frame. <code>p</code> = progress 0→1, <code>t</code> = transform (
                <code>t.x t.y t.scale t.rotation t.opacity</code> — zoom is scale), <code>props</code> = live
                element properties (
                <code>
                  props.width props.height props.radius props.blur props.fill props.fontSize props.strokeWidth
                  …
                </code>
                ), <code>ctx.stage</code> &amp; <code>ctx.clip</code>. Prop/stage mutations affect preview and
                export rendering; the selection gizmo uses the clip&apos;s base pose, so drive{" "}
                <code>t.*</code> from <code>p</code> for handles to track exactly.
              </p>
              <div className="grid-2">
                <label className="field">
                  <span>Name</span>
                  <input
                    value={codeName}
                    placeholder="My motion"
                    onChange={(e) => setCodeName(e.target.value)}
                  />
                </label>
                <label className="mtn-chain" title="Progress runs there and back to the original pose">
                  <input
                    type="checkbox"
                    checked={genReturn}
                    onChange={(e) => setGenReturn(e.target.checked)}
                  />
                  Return to start
                </label>
              </div>
              <textarea
                className="mtn-code"
                spellCheck={false}
                rows={6}
                value={codeText}
                placeholder={`// spin while zooming in\nt.rotation = p * 360;\nt.scale = 1 + p * 0.5;\nprops.blur = (1 - p) * 8;`}
                onChange={(e) => setCodeText(e.target.value)}
              />
              <div className="mtn-ex-row">
                <span className="custom-meta">Examples:</span>
                {MOTION_CODE_EXAMPLES.map((ex) => (
                  <button
                    key={ex.name}
                    className="anim-chip mtn-ex-chip"
                    title={ex.blurb}
                    onClick={() => {
                      setCodeText(ex.code);
                      if (!codeName.trim())
                        setCodeName(ex.name === FULL_REFERENCE_NAME ? "My motion" : ex.name);
                    }}
                  >
                    {ex.name}
                  </button>
                ))}
                <button
                  className="anim-chip"
                  title="Copy the full field reference to the clipboard — paste it into any LLM chat"
                  onClick={() => {
                    const ref = MOTION_CODE_EXAMPLES.find((ex) => ex.name === FULL_REFERENCE_NAME);
                    if (!ref) return;
                    void navigator.clipboard?.writeText(ref.code).catch(() => {});
                    window.alert("Full reference copied — paste it into your LLM chat.");
                  }}
                >
                  Copy for LLM
                </button>
              </div>
              <button
                className="batch-apply primary"
                disabled={!codeName.trim() || !codeText.trim()}
                title="Compile + save to My code motions"
                onClick={() => {
                  if (useEditor.getState().saveMotionCode(codeName, codeText, genReturn)) {
                    setCodeName("");
                    setCodeText("");
                  }
                }}
              >
                Save script
              </button>

              {motionCodes.length === 0 ? (
                <p className="anim-empty">No saved scripts yet.</p>
              ) : (
                <ul className="custom-list">
                  {motionCodes.map((m) => (
                    <li key={m.id} className="custom-item">
                      <div className="custom-row">
                        <span className="custom-name" title={m.name}>
                          {m.returnPass ? "⇄ " : ""}
                          {m.name}
                        </span>
                        <button
                          disabled={!clip}
                          title={`Apply to the selected clip for ${genDur.toFixed(2)}s`}
                          onClick={() => {
                            useEditor.getState().applyMotionCode(m.id, genDur);
                            startPreview();
                          }}
                        >
                          Apply
                        </button>
                        <button title="Delete" onClick={() => useEditor.getState().deleteMotionCode(m.id)}>
                          ×
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="anim-group">
              <header className="group-title">Save as template</header>
              <button
                className="batch-apply primary"
                disabled={!clip || !hasKeys}
                title="Store this clip's keyframes as a reusable motion"
                onClick={saveTemplate}
              >
                Save current keys as template
              </button>
              <p className="anim-hint">
                Templates store offsets from each item&apos;s current pose, so &quot;slide in&quot; or
                &quot;zoom 1.5×&quot; works on any clip. Click a saved card to apply it to every selected
                clip.
              </p>
            </section>

            <section className="anim-group">
              <header className="group-title">
                My motions{" "}
                {customMotions.length > 0 && <span className="custom-meta">({customMotions.length})</span>}
              </header>
              {customMotions.length === 0 ? (
                <p className="anim-empty">No saved motions yet — build keys above and save one.</p>
              ) : (
                <div className="bg-grid tr-grid mtn-grid">
                  {customMotions.map((tpl) => (
                    <div key={tpl.id} className="tr-card-wrap">
                      <button
                        className={`bg-card tr-card${clip ? "" : " disabled"}`}
                        disabled={!clip}
                        title={`Apply "${tpl.name}" to the selected clip${multiTargets ? "s" : ""}`}
                        onClick={() => applyTemplate(tpl.id)}
                      >
                        <MotionPreview template={tpl} />
                        <strong>{tpl.name}</strong>
                        <em>
                          {MOTION_PROPS.filter((p) => tpl.tracks[p]?.length)
                            .map((p) => SHORT_LABELS[p])
                            .join(" · ") || "motion"}{" "}
                          · {tpl.duration.toFixed(2)}s
                        </em>
                      </button>
                      <button
                        className="tstyle-del bg-bookmark"
                        title={`Delete "${tpl.name}"`}
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteTemplate(tpl.id, tpl.name);
                        }}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </aside>
  );
}

function TrackRow(props: {
  clip: Clip;
  prop: MotionProp;
  viewSpan: number;
  sel: SelKey | null;
  onSelect: (sel: SelKey | null) => void;
  onEnable: () => void;
  onDisable: () => void;
  onAddKey: (t: number) => void;
  onUpdateKey: (idx: number, patch: Partial<Keyframe>) => void;
  onDeleteKey: (idx: number) => void;
}) {
  const { clip, prop, viewSpan } = props;
  const keys = getTrack(clip, prop);
  const enabled = keys.length > 0;
  const stripRef = useRef<HTMLDivElement>(null);

  /** Freshly-read keyframes so drags can relocate their key after re-sorts. */
  const liveKeys = (): Keyframe[] => {
    const st = useEditor.getState();
    const c = st.project ? findClip(st.project, clip.id)?.clip : null;
    return c ? getTrack(c, prop) : [];
  };

  const ticks: number[] = [];
  if (enabled) {
    const step = viewSpan > 4 ? 1 : 0.5;
    for (let t = 0; t <= viewSpan + 1e-6; t += step) ticks.push(round3(t));
  }

  function timeFromEvent(e: React.PointerEvent | React.MouseEvent): number {
    const rect = stripRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return 0;
    return ((e.clientX - rect.left) / rect.width) * viewSpan;
  }

  return (
    <div className={`mtn-row${enabled ? " on" : ""}`}>
      <div className="mtn-row-head">
        <button
          className={`mtn-dot${enabled ? " on" : ""}`}
          title={
            enabled ? `Disable ${MOTION_PROP_LABELS[prop]} track` : `Animate ${MOTION_PROP_LABELS[prop]}`
          }
          onClick={() => (enabled ? props.onDisable() : props.onEnable())}
        />
        <span className="mtn-label">{MOTION_PROP_LABELS[prop]}</span>
        {enabled && (
          <span className="custom-meta">
            {formatVal(prop, keys[0]!.v)} → {formatVal(prop, keys[keys.length - 1]!.v)}
          </span>
        )}
        {enabled && (
          <button
            className="mtn-addkey"
            title="Add key at playhead"
            onClick={() => {
              const st = useEditor.getState();
              props.onAddKey(clamp(st.time - clip.start, 0, viewSpan));
            }}
          >
            + Key
          </button>
        )}
      </div>

      {enabled && (
        <>
          <div
            className="mtn-strip"
            ref={stripRef}
            title="Click to add a key · drag diamonds to retiming"
            onPointerDown={(e) => {
              if (e.target !== e.currentTarget) return;
              props.onAddKey(timeFromEvent(e));
            }}
          >
            {ticks.map((t) => (
              <i key={t} className="mtn-tick" style={{ left: `${(t / viewSpan) * 100}%` }} />
            ))}
            <PlayheadLine clipStart={clip.start} viewSpan={viewSpan} />
            {keys.map((k, i) => (
              <KeyDiamond
                key={stampOf(k)}
                k={k}
                prop={prop}
                viewSpan={viewSpan}
                liveKeys={liveKeys}
                selected={props.sel?.prop === prop && props.sel?.idx === i}
                onSelect={() => props.onSelect({ prop, idx: i })}
                onRetiming={(idx, t) => props.onUpdateKey(idx, { t: round3(t) })}
              />
            ))}
          </div>
          <div className="mtn-scale">
            <span>0s</span>
            <span>{viewSpan.toFixed(2)}s</span>
          </div>
        </>
      )}
    </div>
  );
}

function KeyDiamond(props: {
  k: Keyframe;
  prop: MotionProp;
  viewSpan: number;
  liveKeys: () => Keyframe[];
  selected: boolean;
  onSelect: () => void;
  onRetiming: (idx: number, t: number) => void;
}) {
  const myStamp = stampOf(props.k);

  function onPointerDown(e: React.PointerEvent<HTMLButtonElement>): void {
    e.stopPropagation();
    const btn = e.currentTarget;
    try {
      btn.setPointerCapture(e.pointerId);
    } catch {
      /* pointer capture unavailable in some environments */
    }
    const startX = e.clientX;
    const baseT = props.k.t;
    let pushed = false;
    let moved = false;

    const onMove = (ev: PointerEvent): void => {
      const dx = ev.clientX - startX;
      if (!moved && Math.abs(dx) < 3) return;
      moved = true;
      // Relocate the dragged key by identity — its index shifts every time
      // the track re-sorts underneath us.
      const live = props.liveKeys();
      const idxNow = live.findIndex((kk) => stampOf(kk) === myStamp);
      if (idxNow < 0) {
        cleanup();
        return;
      }
      if (!pushed) {
        useEditor.getState().pushHistory();
        pushed = true;
      }
      const spanPx = btn.parentElement?.getBoundingClientRect().width ?? 1;
      const dt = (dx / spanPx) * props.viewSpan;
      props.onRetiming(idxNow, Math.max(0, snapT(baseT + dt)));
    };
    const cleanup = (): void => {
      btn.removeEventListener("pointermove", onMove);
      btn.removeEventListener("pointerup", onUp);
    };
    const onUp = (): void => {
      cleanup();
      if (!moved) props.onSelect();
    };
    btn.addEventListener("pointermove", onMove);
    btn.addEventListener("pointerup", onUp);
  }

  const hasEasing = (props.k.easing ?? "linear") !== "linear";

  return (
    <button
      className={`mtn-key${props.selected ? " selected" : ""}`}
      style={{ left: `${clamp((props.k.t / props.viewSpan) * 100, 0, 100)}%` }}
      title={`t=${props.k.t.toFixed(2)}s · ${formatShort(props.prop, props.k.v)}${hasEasing ? ` · ${props.k.easing}` : ""}`}
      onPointerDown={onPointerDown}
    />
  );
}

function formatShort(prop: MotionProp, v: number): string {
  return prop === "x" || prop === "y" || prop === "rotation" ? String(Math.round(v)) : v.toFixed(2);
}

function PlayheadLine({
  clipStart,
  viewSpan,
}: {
  clipStart: number;
  viewSpan: number;
}): React.ReactElement | null {
  const time = useEditor((s) => s.time);
  const pct = ((time - clipStart) / viewSpan) * 100;
  if (pct < -1 || pct > 101) return null;
  return <i className="mtn-playline" style={{ left: `${clamp(pct, 0, 100)}%` }} />;
}

function MiniNum(props: {
  label: string;
  value: number;
  step?: number;
  min?: number;
  max?: number;
  onCommit: (v: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const dirty = useRef(false);
  return (
    <label className="field">
      <span>{props.label}</span>
      <input
        type="number"
        step={props.step ?? 1}
        min={props.min}
        max={props.max}
        value={draft ?? String(Math.round(props.value * 100) / 100)}
        onChange={(e) => {
          setDraft(e.target.value);
          const v = Number(e.target.value);
          if (Number.isFinite(v)) {
            if (!dirty.current) {
              dirty.current = true;
              useEditor.getState().pushHistory();
            }
            props.onCommit(v);
          }
        }}
        onBlur={() => {
          setDraft(null);
          dirty.current = false;
        }}
      />
    </label>
  );
}

function SliderRow({
  s,
  genDur,
  genEase,
  genReturn,
  onAnimated,
}: {
  s: MotionSlider;
  genDur: number;
  genEase: string;
  genReturn: boolean;
  onAnimated?: () => void;
}) {
  const upd = (patch: Partial<MotionSlider>): void =>
    useEditor.getState().updateMotionSlider({ ...s, ...patch });
  return (
    <li className="custom-item mtn-slider-row">
      <div className="custom-row">
        <span className="custom-name">{s.kind === "line" ? "Line rail" : "Arc rail"}</span>
        <label className="mtn-chain" title="Link rails together into one continuous route">
          <input type="checkbox" checked={s.linked} onChange={(e) => upd({ linked: e.target.checked })} />
          link
        </label>
        <button
          title={`Animate along this rail over ${genDur.toFixed(2)}s${genReturn ? " (there & back)" : ""}`}
          onClick={() => {
            useEditor
              .getState()
              .animateAlongSliders([s.id], { duration: genDur, easing: genEase, returnPass: genReturn });
            onAnimated?.();
          }}
        >
          Animate
        </button>
        <button title="Delete rail" onClick={() => useEditor.getState().removeMotionSlider(s.id)}>
          ×
        </button>
      </div>
      <div className="grid-2 mtn-slider-fields">
        {s.kind === "line" ? (
          <>
            <MiniNum label="Angle °" value={s.rotation} step={5} onCommit={(v) => upd({ rotation: v })} />
            <MiniNum
              label="Length px"
              value={s.length}
              step={20}
              min={8}
              onCommit={(v) => upd({ length: Math.max(8, v) })}
            />
          </>
        ) : (
          <>
            <MiniNum
              label="Radius px"
              value={s.radius}
              step={10}
              min={8}
              onCommit={(v) => upd({ radius: Math.max(8, v) })}
            />
            <MiniNum label="Sweep °" value={s.sweep} step={15} onCommit={(v) => upd({ sweep: v })} />
          </>
        )}
      </div>
    </li>
  );
}
