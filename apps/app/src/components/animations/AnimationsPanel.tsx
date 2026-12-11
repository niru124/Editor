import { useEffect, useRef, useState } from "react";
import type { CustomAnim } from "@vedit/schema";
import type { AnimationAmount } from "@vedit/engine";
import { registry } from "../../lib/render";
import { useEditor } from "../../store";
import { addPresetToClip, BATCH_SCOPES, resolveBatchScope, type BatchScope } from "../../lib/batch";
import { listAnimationSnippets, removeAnimationSnippet, saveAnimationSnippet } from "../../lib/userPlugins";
import { ANIMATION_SAMPLES } from "../../lib/animationSamples";
import CurveEditor from "./CurveEditor";
import AnimationPreview from "./AnimationPreview";
import MotionPanel from "../motion/MotionPanel";

function fmtAmount(v: number, amt: AnimationAmount): string {
  const n = amt.step < 1 ? v.toFixed(2) : String(Math.round(v));
  return amt.unit ? `${n}${amt.unit}` : n;
}

const GROUPS = [
  { id: "quick", label: "Quick animate" },
  { id: "in", label: "In" },
  { id: "out", label: "Out" },
  { id: "loop", label: "Loop" },
  { id: "custom", label: "Custom (code)" },
] as const;

const RECORD_MS = 3000;

function rid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

function stageMetrics(): { cx: number; cy: number; scale: number } | null {
  const canvas = document.getElementById("stage") as HTMLCanvasElement | null;
  if (!canvas) return null;
  const r = canvas.getBoundingClientRect();
  const st = useEditor.getState();
  const projectW = st.project?.meta.width ?? 1280;
  return {
    cx: r.left + r.width / 2,
    cy: r.top + r.height / 2,
    scale: projectW / Math.max(1, r.width),
  };
}

export default function AnimationsPanel({ onClose }: { onClose?: () => void }) {
  const selectedClipId = useEditor((s) => s.selectedClipId);
  const selectedIds = useEditor((s) => s.selectedClipIds);
  const project = useEditor((s) => s.project);
  const rev = useEditor((s) => s.rev);
  void rev;

  const [recording, setRecording] = useState(false);
  const [recordLeft, setRecordLeft] = useState(0);
  const [editingDef, setEditingDef] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const samplesRef = useRef<{ t: number; x: number; y: number }[]>([]);
  const rafRef = useRef<number | null>(null);
  const stopRef = useRef<(() => void) | null>(null);

  const allClips = project?.tracks.flatMap((t) => t.clips) ?? [];
  const selectedClip = selectedClipId
    ? allClips.find((c) => c.id === selectedClipId)
    : undefined;
  const listedClips =
    selectedIds.length > 1 ? allClips.filter((c) => selectedIds.includes(c.id)) : selectedClip ? [selectedClip] : [];
  const customAnims = project?.customAnims ?? [];
  const editing = customAnims.find((a) => a.id === editingDef) ?? null;

  function addPreset(pluginId: string, label: string, group: string): void {
    const st = useEditor.getState();
    if (!st.project) return;
    const targets = st.selectedClipIds.length > 1 ? st.selectedClipIds : st.selectedClipId ? [st.selectedClipId] : [];
    if (targets.length === 0) return;
    st.pushHistory();
    for (const clipId of targets) {
      addPresetToClip(clipId, pluginId, group);
    }
    void label;
  }

  function startRecording(): void {
    const st = useEditor.getState();
    if (!st.selectedClipId) return;
    const metrics = stageMetrics();
    if (!metrics) return;
    const t0 = performance.now();
    samplesRef.current = [];
    setRecording(true);
    setRecordLeft(RECORD_MS / 1000);

    const onMove = (e: PointerEvent): void => {
      const elapsed = performance.now() - t0;
      if (elapsed > RECORD_MS) return;
      samplesRef.current.push({
        t: elapsed,
        x: (e.clientX - metrics.cx) * metrics.scale,
        y: (e.clientY - metrics.cy) * metrics.scale,
      });
    };
    const onTick = (): void => {
      const left = RECORD_MS - (performance.now() - t0);
      setRecordLeft(Math.max(0, left / 1000));
      if (left <= 0) finish();
      else rafRef.current = requestAnimationFrame(onTick);
    };
    const finish = (): void => {
      window.removeEventListener("pointermove", onMove);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      stopRef.current = null;
      setRecording(false);
      buildCustomFromSamples();
    };
    window.addEventListener("pointermove", onMove);
    stopRef.current = finish;
    rafRef.current = requestAnimationFrame(onTick);
  }

  function stopRecording(): void {
    stopRef.current?.();
  }

  function buildCustomFromSamples(): void {
    const st = useEditor.getState();
    const clipId = st.selectedClipId;
    if (!clipId) return;
    const samples = samplesRef.current;
    if (samples.length < 4) return;
    const total = samples[samples.length - 1]!.t;
    if (total < 150) return;
    const duration = Math.max(0.3, total / 1000);
    const x0 = samples[0]!.x;
    const y0 = samples[0]!.y;
    const step = Math.max(1, Math.floor(samples.length / 24));
    const picked = samples.filter((_, i) => i % step === 0);
    picked.push(samples[samples.length - 1]!);
    const keysFor = (axis: "x" | "y") =>
      picked.map((s) => ({
        t: Number((s.t / total).toFixed(3)),
        v: Number((axis === "x" ? s.x - x0 : s.y - y0).toFixed(1)),
      }));
    const def: CustomAnim = {
      id: rid("cust"),
      name: `Mouse move ${new Date().toLocaleTimeString()}`,
      duration,
      curves: { x: { keys: keysFor("x") }, y: { keys: keysFor("y") } },
    };
    st.addCustomAnim(def);
    st.addAnimationToClip(clipId, {
      id: rid("a"),
      plugin: "anim.custom",
      params: { curves: def.curves },
      start: 0,
      duration,
      easing: "linear",
    });
  }

  function applyCustom(def: CustomAnim): void {
    const st = useEditor.getState();
    if (!st.selectedClipId) return;
    st.addAnimationToClip(st.selectedClipId, {
      id: rid("a"),
      plugin: "anim.custom",
      params: { curves: def.curves },
      start: 0,
      duration: def.duration,
      easing: "linear",
    });
  }

  /** Delete a user-authored code animation from its owning snippet, with confirmation. */
  function deleteUserAnimation(pluginId: string, label: string): void {
    const bareId = pluginId.slice("user.".length);
    const owning = listAnimationSnippets().find((s) =>
      new RegExp(`id\\s*:\\s*["']${bareId}["']`).test(s.code)
    );
    if (!owning) {
      window.alert(
        `"${label}" is registered by plugin code (vedit.plugins.js or the plugins editor) — remove it there instead.`
      );
      return;
    }
    if (
      !window.confirm(
        `Really delete the animation "${label}"?\n\nIt disappears from the panel. Clips already using it keep their saved settings but will play without it.`
      )
    ) {
      return;
    }
    removeAnimationSnippet(owning.id);
    useEditor.setState((s) => ({ rev: s.rev + 1 }));
  }

  function runCustomCode(raw: string): void {
    if (!raw.trim()) return;
    const result = saveAnimationSnippet(raw);
    if (result.ok) {
      setCode("");
      setCodeError(null);
      useEditor.setState((s) => ({ rev: s.rev + 1 }));
    } else {
      setCodeError(result.error ?? "Unknown error");
    }
  }

  function uploadCustomCode(files: FileList | null): void {
    if (!files || files.length === 0) return;
    void (async () => {
      for (const file of Array.from(files)) {
        runCustomCode(await file.text());
      }
    })();
  }

  const clipDur = selectedClip?.duration ?? 0;

  return (
    <aside className="anim-panel">
      <div className="panel-head">
        <span>Animations</span>
        <span className="panel-head-actions">
          {recording && <em className="rec-dot">REC {recordLeft.toFixed(1)}s</em>}
          {onClose && (
            <button className="dock-collapse" title="Hide panel" onClick={onClose}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
                <path d="M15 6l-6 6 6 6" />
              </svg>
            </button>
          )}
        </span>
      </div>

      <div className="anim-scroll">
        <BatchSection />

        {GROUPS.map((g) => {
          const anims = registry.listAnimations().filter((a) => a.group === g.id);
          if (anims.length === 0) return null;
          return (
            <section key={g.id} className="anim-group">
              <header className="group-title">{g.label}</header>
              <div className="bg-grid tr-grid">
                {anims.map((a) => {
                  const isUser = a.id.startsWith("user.");
                  return (
                    <div key={a.id} className="tr-card-wrap">
                      <button
                        className={`bg-card tr-card${selectedClipId ? "" : " disabled"}`}
                        disabled={!selectedClipId}
                        title={`Add ${a.label}${isUser ? " (your code — saved across projects)" : ""}`}
                        onClick={() => addPreset(a.id, a.label, g.id)}
                      >
                        <AnimationPreview id={a.id} />
                        <strong>{a.label}</strong>
                        {a.loop ? <em>loops</em> : null}
                      </button>
                      {isUser && (
                        <button
                          className="tstyle-del bg-bookmark"
                          title={`Delete "${a.label}" (removes its saved code)`}
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteUserAnimation(a.id, a.label);
                          }}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}

        <section className="anim-group">
          <header className="group-title">Recorded (mouse)</header>
          <div className="anim-custom-actions">
            {!recording ? (
              <button disabled={!selectedClipId} onClick={startRecording}>
                Record mouse move (3s)
              </button>
            ) : (
              <button className="rec-active" onClick={stopRecording}>
                Stop ({recordLeft.toFixed(1)}s)
              </button>
            )}
          </div>
          {customAnims.length === 0 ? (
            <p className="anim-empty">
              Record mouse movement or edit curves to create a custom animation.
            </p>
          ) : (
            <ul className="custom-list">
              {customAnims.map((def) => (
                <li key={def.id} className="custom-item custom-def">
                  <div className="custom-row">
                    <span className="custom-name" title={def.name}>
                      {def.name}
                    </span>
                    <button title="Apply to clip" disabled={!selectedClipId} onClick={() => applyCustom(def)}>
                      Add
                    </button>
                    <button title="Edit curves" onClick={() => setEditingDef(def.id === editingDef ? null : def.id)}>
                      Graph
                    </button>
                    <button
                      title="Delete"
                      onClick={() => {
                        useEditor.getState().removeCustomAnim(def.id);
                      }}
                    >
                      ×
                    </button>
                  </div>
                  <label className="anim-amount">
                    <span>
                      Duration <em>{def.duration.toFixed(2)}s</em>
                    </span>
                    <input
                      type="range"
                      min={0.3}
                      max={10}
                      step={0.1}
                      value={def.duration}
                      onPointerDown={() => useEditor.getState().pushHistory()}
                      onChange={(e) =>
                        useEditor.getState().updateCustomAnim({ ...def, duration: Number(e.target.value) })
                      }
                    />
                  </label>
                </li>
              ))}
            </ul>
          )}
          {editing && (
            <CurveEditor
              def={editing}
              onChange={(next: CustomAnim) => useEditor.getState().updateCustomAnim(next)}
            />
          )}
        </section>

        <section className="anim-group">
          <header className="group-title">Custom (code)</header>
          <input
            ref={codeRef}
            type="file"
            accept=".js,text/javascript"
            multiple
            hidden
            onChange={(e) => {
              void uploadCustomCode(e.target.files);
              e.target.value = "";
            }}
          />
          <button className="seg-btn shape-import-btn" onClick={() => codeRef.current?.click()}>
            Upload .js file…
          </button>
          <textarea
            className="shape-paste plugins-code-inline"
            rows={9}
            spellCheck={false}
            placeholder="…or paste vedit.registerAnimation({ id, name, apply }) code — pick a Samples example below to start"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <button
            className="seg-btn"
            disabled={!code.trim()}
            title="Run now and keep for all projects"
            onClick={() => runCustomCode(code)}
          >
            Run &amp; save
          </button>
          <label className="field">
            <span>Samples</span>
            <select
              value=""
              onChange={(e) => {
                const sample = ANIMATION_SAMPLES.find((s) => s.id === e.target.value);
                if (sample) {
                  setCode(sample.code);
                  setCodeError(null);
                }
                e.target.value = "";
              }}
            >
              <option value="">Load an example…</option>
              {ANIMATION_SAMPLES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          {codeError && <p className="plugins-error">{codeError}</p>}
          <p className="anim-hint">
            apply(p, params, target) moves target.x / target.y / target.scale /
            target.rotation / target.opacity with p sweeping 0→1. Saved snippets
            persist across projects and appear above with live previews — hover a
            card to delete it.
          </p>
        </section>

        <section className="anim-group">
          <header className="group-title">
            {listedClips.length > 1 ? `Applied — ${listedClips.length} clips` : "Applied to clip"}
          </header>
          {listedClips.length === 0 ? (
            <p className="anim-empty">Select a clip to see and edit its animations.</p>
          ) : (
            listedClips.map((clip) => (
              <div key={clip.id} className="applied-clip">
                {listedClips.length > 1 && (
                  <p className="applied-clip-name">{clip.name ?? clip.plugin}</p>
                )}
                {clip.animations.length === 0 ? (
                  <p className="anim-empty">No animations on this clip yet.</p>
                ) : (
                  <ul className="custom-list">
                    {clip.animations.map((a) => {
                      const plugin = registry.getAnimation(a.plugin);
                      const amt = plugin?.amount;
                      const cur = Number(a.params?.[amt?.key ?? ""]);
                      const val = Number.isFinite(cur)
                        ? cur
                        : (plugin?.defaults as Record<string, number> | undefined)?.[amt?.key ?? ""];
                      return (
                        <li key={a.id} className="custom-item anim-applied">
                          <div className="custom-row">
                            <span className="custom-name">{plugin?.label ?? a.plugin}</span>
                            <span className="custom-meta">
                              {a.start.toFixed(2)}s +{a.duration.toFixed(2)}s
                            </span>
                            <button
                              title="Remove"
                              onClick={() =>
                                useEditor.getState().removeAnimationFromClip(clip.id, a.id)
                              }
                            >
                              ×
                            </button>
                          </div>
                          {amt && (
                            <label className="anim-amount">
                              <span>
                                {amt.label} <em>{fmtAmount(val ?? 0, amt)}</em>
                              </span>
                              <input
                                type="range"
                                min={amt.min}
                                max={amt.max}
                                step={amt.step}
                                value={val ?? amt.min}
                                onPointerDown={() => useEditor.getState().pushHistory()}
                                onChange={(e) =>
                                  useEditor
                                    .getState()
                                    .updateClipAnimParam(clip.id, a.id, amt.key, Number(e.target.value))
                                }
                              />
                            </label>
                          )}
                          {!plugin?.loop && (
                            <label className="anim-amount">
                              <span>
                                Length <em>{a.duration.toFixed(2)}s</em>
                              </span>
                              <input
                                type="range"
                                min={0.1}
                                max={5}
                                step={0.05}
                                value={a.duration}
                                onPointerDown={() => useEditor.getState().pushHistory()}
                                onChange={(e) =>
                                  useEditor
                                    .getState()
                                    .updateClipAnimDuration(clip.id, a.id, Number(e.target.value))
                                }
                              />
                            </label>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            ))
          )}
          {selectedClip && <p className="anim-hint">Clip length: {clipDur.toFixed(2)}s</p>}
        </section>

        <MotionPanel />
      </div>
    </aside>
  );
}

function BatchSection() {
  const project = useEditor((s) => s.project);
  const rev = useEditor((s) => s.rev);
  void rev;
  const selectedIds = useEditor((s) => s.selectedClipIds);
  const selectedClipId = useEditor((s) => s.selectedClipId);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [scope, setScope] = useState<BatchScope>("selected");
  const [trackId, setTrackId] = useState<string>("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [lastCount, setLastCount] = useState<number | null>(null);
  const pickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (lastCount === null) return;
    const t = window.setTimeout(() => setLastCount(null), 2600);
    return () => window.clearTimeout(t);
  }, [lastCount]);

  useEffect(() => {
    if (!pickerOpen) return;
    const onDown = (e: PointerEvent): void => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    window.addEventListener("pointerdown", onDown);
    return () => window.removeEventListener("pointerdown", onDown);
  }, [pickerOpen]);

  function togglePicked(id: string): void {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const tracks = project?.tracks ?? [];
  const selectedTrack = selectedClipId
    ? tracks.find((t) => t.clips.some((c) => c.id === selectedClipId))
    : undefined;
  const effectiveTrack =
    trackId && tracks.some((t) => t.id === trackId)
      ? trackId
      : (selectedTrack?.id ?? tracks[0]?.id ?? "");

  function countAdditions(source: typeof project, ids: string[]): number {
    if (!source || picked.size === 0) return 0;
    const targets = resolveBatchScope(source, scope, { trackId: effectiveTrack, selectedIds: ids });
    let n = 0;
    for (const clip of targets) {
      for (const pid of picked) {
        if (!clip.animations.some((a) => a.plugin === pid)) n++;
      }
    }
    return n;
  }

  const pending = countAdditions(project, selectedIds);

  function apply(): void {
    const st = useEditor.getState();
    if (!st.project || picked.size === 0) return;
    const targets = resolveBatchScope(st.project, scope, {
      trackId: effectiveTrack,
      selectedIds: st.selectedClipIds,
    }).filter((c) => [...picked].some((p) => !c.animations.some((a) => a.plugin === p)));
    if (targets.length === 0) return;
    st.pushHistory();
    let n = 0;
    for (const clip of targets) {
      for (const pid of picked) {
        if (clip.animations.some((a) => a.plugin === pid)) continue;
        const group = registry.getAnimation(pid)?.group ?? "in";
        if (addPresetToClip(clip.id, pid, group)) n++;
      }
    }
    setLastCount(n);
    setPicked(new Set());
  }

  const pickedLabels = registry
    .listAnimations()
    .filter((a) => picked.has(a.id))
    .map((a) => a.label);

  return (
    <section className="anim-group batch-section">
      <header className="group-title">Batch apply</header>
      <div className="batch-dropdown" ref={pickerRef}>
        <button
          className={`batch-dropdown-btn${picked.size > 0 ? " active" : ""}`}
          onClick={() => setPickerOpen((v) => !v)}
        >
          <span>
            {picked.size === 0
              ? "Pick animations…"
              : picked.size <= 2
                ? pickedLabels.join(", ")
                : `${picked.size} presets picked`}
          </span>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
            <path d={pickerOpen ? "M6 9l6 6 6-6" : "M9 6l6 6-6 6"} />
          </svg>
        </button>
        {pickerOpen && (
          <div className="batch-popover">
            {GROUPS.map((g) => {
              const anims = registry.listAnimations().filter((a) => a.group === g.id);
              if (anims.length === 0) return null;
              return (
                <div key={g.id} className="batch-preset-group">
                  <span className="batch-preset-label">{g.label}</span>
                  <div className="anim-grid">
                    {anims.map((a) => (
                      <button
                        key={a.id}
                        title={picked.has(a.id) ? "Remove from batch" : "Add to batch"}
                        className={`anim-chip${picked.has(a.id) ? " picked" : ""}`}
                        onClick={() => togglePicked(a.id)}
                      >
                        {a.label}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      <div className="batch-scopes">
        {BATCH_SCOPES.map((s) => (
          <button
            key={s.id}
            className={`seg-btn${scope === s.id ? " active" : ""}`}
            onClick={() => setScope(s.id)}
          >
            {s.label}
          </button>
        ))}
      </div>
      {scope === "track" && (
        <label className="batch-field">
          <span>Track</span>
          <select value={effectiveTrack} onChange={(e) => setTrackId(e.target.value)}>
            {tracks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name ?? t.id}
              </option>
            ))}
          </select>
        </label>
      )}
      <button className="batch-apply primary" disabled={pending === 0} onClick={apply}>
        Apply {pending} addition{pending === 1 ? "" : "s"}
      </button>
      {lastCount !== null && (
        <p className="anim-hint">Added {lastCount} animation{lastCount === 1 ? "" : "s"} (existing skipped).</p>
      )}
      <p className="anim-hint">Pick several presets, then Ctrl/Cmd/Shift-click clips on the timeline or canvas to batch-apply.</p>
    </section>
  );
}
