import { useEffect, useRef, useState } from "react";
import { registry } from "../../lib/render";
import { listEasings } from "@vedit/engine";
import type { TransitionCategory, TransitionPlugin } from "@vedit/engine";
import { useEditor } from "../../store";
import { saveTransitionSnippet } from "../../lib/userPlugins";
import TransitionPreview from "./TransitionPreview";

/**
 * Transitions panel — freecut's presentation catalog (fade, dissolves,
 * push/flip/barn-door motion, wipe variants, iris/shape reveals, glitch/
 * pixelate/chromatic) attached to the selected clip as its "transition in".
 * Over the first `duration` seconds of the clip the outgoing neighbor on
 * the same track blends away via the chosen presentation.
 */

const CATEGORY_ORDER: TransitionCategory[] = ["basic", "dissolve", "motion", "wipe", "iris", "shape", "custom"];

const CATEGORY_LABELS: Record<TransitionCategory, string> = {
  basic: "Basic",
  dissolve: "Dissolve",
  motion: "Motion",
  wipe: "Wipe",
  iris: "Iris",
  shape: "Shape",
  custom: "Custom",
};

const DIRECTION_LABELS: Record<string, string> = {
  "from-left": "From left",
  "from-right": "From right",
  "from-top": "From top",
  "from-bottom": "From bottom",
};

function groupedTransitions(): [TransitionCategory, TransitionPlugin[]][] {
  const map = new Map<TransitionCategory, TransitionPlugin[]>();
  for (const tr of registry.listTransitions()) {
    const list = map.get(tr.category) ?? [];
    list.push(tr);
    map.set(tr.category, list);
  }
  return CATEGORY_ORDER.filter((c) => map.has(c)).map((c) => [c, map.get(c)!]);
}

export default function TransitionsPanel({ onClose }: { onClose?: () => void }) {
  const rev = useEditor((s) => s.rev);
  void rev;
  const selectedClipId = useEditor((s) => s.selectedClipId);
  const project = useEditor((s) => s.project);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const clip = selectedClipId
    ? project?.tracks.flatMap((t) => t.clips).find((c) => c.id === selectedClipId) ?? null
    : null;
  const spec = clip?.transitionIn ?? null;
  const def = spec ? registry.getTransition(spec.presentation) : undefined;
  const st = useEditor.getState();

  const apply = (tr: TransitionPlugin): void => {
    if (!selectedClipId) return;
    st.applyTransitionIn(selectedClipId, tr.id, {
      duration: tr.defaultDurationFrames / 30,
      ...(tr.hasDirection && tr.directions?.length ? { direction: tr.directions[0] } : {}),
    });
  };

  const runCustomCode = (raw: string): void => {
    if (!raw.trim()) return;
    const result = saveTransitionSnippet(raw);
    if (result.ok) {
      setCode("");
      setCodeError(null);
      useEditor.setState((s) => ({ rev: s.rev + 1 }));
    } else {
      setCodeError(result.error ?? "Unknown error");
    }
  };

  const uploadCustomCode = async (files: FileList | null): Promise<void> => {
    if (!files || files.length === 0) return;
    for (const file of Array.from(files)) {
      runCustomCode(await file.text());
    }
  };

  return (
    <aside className="anim-panel text-panel">
      <div className="panel-head">
        <span>Transitions</span>
        <span className="panel-head-actions">
          {onClose && (
            <button className="dock-collapse" title="Hide panel" onClick={onClose}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
                <path d="M15 6l-6 6 6 6" />
              </svg>
            </button>
          )}
        </span>
      </div>

      <div className="text-scroll">
        {!clip ? (
          <p className="anim-hint">Select a clip first — a transition plays over its first seconds, blending away the previous clip on the same track.</p>
        ) : (
          <section className="anim-group">
            <header className="group-title">Selected clip</header>
            {spec && def ? (
              <>
                <div className="grid-2">
                  <span className="tr-name">{def.label}</span>
                  <button
                    className="seg-btn"
                    title="Remove transition"
                    onClick={() => st.removeTransitionIn(clip.id)}
                  >
                    Remove
                  </button>
                </div>
                {/* Plays with the clip's real duration/direction/easing. */}
                <TransitionPreview
                  id={spec.presentation}
                  params={spec.params}
                  direction={spec.direction ?? def.directions?.[0]}
                  easing={spec.easing}
                  durationMs={spec.duration * 1000}
                />
                <label className="field range-field">
                  <span>
                    Duration <em>{spec.duration.toFixed(2)}s</em>
                  </span>
                  <input
                    type="range"
                    min={0.1}
                    max={Math.max(0.2, Math.min(3, ((def.maxDurationFrames ?? 90) / 30)))}
                    step={0.05}
                    value={spec.duration}
                    onPointerDown={() => st.pushHistory()}
                    onChange={(e) => st.updateTransitionIn(clip.id, { duration: Number(e.target.value) })}
                  />
                </label>
                {def.hasDirection && def.directions?.length ? (
                  <label className="field">
                    <span>Direction</span>
                    <select
                      value={spec.direction ?? def.directions[0]}
                      onChange={(e) => st.updateTransitionIn(clip.id, { direction: e.target.value })}
                    >
                      {def.directions.map((d) => (
                        <option key={d} value={d}>
                          {DIRECTION_LABELS[d] ?? d}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                <label className="field">
                  <span>Easing</span>
                  <select
                    value={spec.easing}
                    onChange={(e) => st.updateTransitionIn(clip.id, { easing: e.target.value })}
                  >
                    {listEasings().map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            ) : (
              <p className="anim-hint">No transition — pick one below. It blends from the previous clip on this track (or the background when there is none).</p>
            )}
          </section>
        )}

        {groupedTransitions().map(([cat, list]) => (
          <section className="anim-group" key={cat}>
            <header className="group-title">{CATEGORY_LABELS[cat]}</header>
            <div className="bg-grid tr-grid">
              {list.map((tr) => (
                <div key={tr.id} className="tr-card-wrap">
                  <button
                    className={`bg-card tr-card${clip ? "" : " disabled"}`}
                    disabled={!clip}
                    title={`${tr.label}${tr.description ? ` — ${tr.description}` : ""}`}
                    onClick={() => apply(tr)}
                  >
                    <TransitionPreview id={tr.id} direction={tr.directions?.[0]} />
                    <strong>{tr.label}</strong>
                    {tr.hasDirection ? <em>directional</em> : null}
                  </button>
                </div>
              ))}
            </div>
          </section>
        ))}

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
            placeholder={`…or paste vedit.registerTransition({ id, name, apply }) code

vedit.registerTransition({
  id: "my-glow-slide",
  name: "Glow Slide",
  durationFrames: 24,
  hasDirection: true,
  directions: ["from-left", "from-right"],
  apply(t) {
    const x = Math.round((1 - t.progress) * t.width * (t.direction === "from-right" ? -1 : 1));
    t.ctx.drawImage(t.right, x, 0);
    t.ctx.globalAlpha = t.progress;
    t.ctx.drawImage(t.left, x + (t.direction === "from-right" ? -t.width : t.width), 0);
    t.ctx.globalAlpha = 0.35 * Math.sin(t.progress * Math.PI);
    const g = t.ctx.createLinearGradient(x, 0, x + 120, 0);
    g.addColorStop(0, "#89b4fa");
    g.addColorStop(1, "rgba(137,180,250,0)");
    t.ctx.fillStyle = g;
    t.ctx.fillRect(Math.min(x, x + 120), 0, 120, t.height);
    t.ctx.globalAlpha = 1;
  },
});`}
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <button
            className="seg-btn"
            disabled={!code.trim()}
            title="Run now and keep for future boots"
            onClick={() => runCustomCode(code)}
          >
            Run &amp; save
          </button>
          {codeError && <p className="plugins-error">{codeError}</p>}
          <p className="anim-hint">
            apply(t) receives the outgoing frame (t.left), incoming frame (t.right), eased
            t.progress, canvas size and t.direction. Snippets persist and re-run at boot — saved
            transitions appear under their category with live previews.
          </p>
        </section>

        <p className="anim-hint">
          Rendering is deterministic — scrubbing and export replay every transition frame-exact.
        </p>
      </div>
    </aside>
  );
}
