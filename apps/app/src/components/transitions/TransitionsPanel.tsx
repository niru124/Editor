import { registry } from "../../lib/render";
import { listEasings } from "@vedit/engine";
import type { TransitionCategory, TransitionPlugin } from "@vedit/engine";
import { useEditor } from "../../store";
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

        <p className="anim-hint">
          Rendering is deterministic — scrubbing and export replay every transition frame-exact.
        </p>
      </div>
    </aside>
  );
}
