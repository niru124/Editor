import { registry } from "../../lib/render";
import { EFFECT_PRESETS } from "@vedit/plugins-core";
import type { EffectCategory, EffectPlugin } from "@vedit/engine";
import { useEditor } from "../../store";

/**
 * Effects panel — the post-process effect library (ported from FreeCut's
 * GPU catalog) grouped by category, plus one-click look presets that stack
 * several effects. Clicking an effect or preset appends it to the selected
 * clip; parameters live in the Properties dock under "Effects".
 */

const CATEGORY_LABELS: Record<EffectCategory, string> = {
  color: "Color",
  stylize: "Stylize",
  distort: "Distort",
  blur: "Blur",
  key: "Keying",
};

const CATEGORY_ORDER: EffectCategory[] = ["color", "stylize", "distort", "blur", "key"];

function groupedEffects(): [EffectCategory, EffectPlugin[]][] {
  const map = new Map<EffectCategory, EffectPlugin[]>();
  for (const fx of registry.listEffects()) {
    const list = map.get(fx.category) ?? [];
    list.push(fx);
    map.set(fx.category, list);
  }
  return CATEGORY_ORDER.filter((c) => map.has(c)).map((c) => [c, map.get(c)!]);
}

export default function EffectsPanel({ onClose }: { onClose?: () => void }) {
  const rev = useEditor((s) => s.rev);
  void rev;
  const selectedClipId = useEditor((s) => s.selectedClipId);

  const addToSelection = (fn: (clipId: string) => void): void => {
    const st = useEditor.getState();
    if (!st.project || !st.selectedClipId) return;
    fn(st.selectedClipId);
  };

  const addFx = (type: string): void =>
    addToSelection((clipId) => useEditor.getState().addEffectToClip(clipId, type));

  const addPreset = (presetId: string): void =>
    addToSelection((clipId) => useEditor.getState().applyEffectPreset(clipId, presetId));

  const openRightDock = (): void => useEditor.getState().setRightDockOpen(true);

  return (
    <aside className="anim-panel text-panel">
      <div className="panel-head">
        <span>Effects</span>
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
        {!selectedClipId && (
          <p className="anim-hint">Select a clip first — effects apply to the current selection.</p>
        )}

        <section className="anim-group">
          <header className="group-title">Look presets</header>
          <p className="anim-hint">Stacks of tuned effects — click to apply to the selected clip.</p>
          <div className="grid-2 fx-preset-grid">
            {EFFECT_PRESETS.map((p) => (
              <button
                key={p.id}
                className={`seg-btn${selectedClipId ? "" : " disabled"}`}
                disabled={!selectedClipId}
                title={`Apply ${p.name} preset`}
                onClick={() => {
                  addPreset(p.id);
                  openRightDock();
                }}
              >
                {p.name}
              </button>
            ))}
          </div>
        </section>

        {groupedEffects().map(([cat, list]) => (
          <section className="anim-group" key={cat}>
            <header className="group-title">{CATEGORY_LABELS[cat]}</header>
            <div className="grid-2 fx-lib-grid">
              {list.map((fx) => (
                <button
                  key={fx.id}
                  className={`seg-btn${selectedClipId ? "" : " disabled"}`}
                  disabled={!selectedClipId}
                  title={`Add ${fx.label}`}
                  onClick={() => {
                    addFx(fx.id);
                    openRightDock();
                  }}
                >
                  {fx.label}
                </button>
              ))}
            </div>
          </section>
        ))}

        <p className="anim-hint">
          Applied effects and their sliders live in Properties → Effects. Toggle the checkbox to
          compare, × to remove. Rendering stays deterministic — scrubbing replays grain/scanlines
          frame-exact.
        </p>
      </div>
    </aside>
  );
}
