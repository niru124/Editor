import { useMemo, useState } from "react";
import { getEasing } from "@vedit/engine";
import { useEditor } from "../../store";

const FAMILIES = [
  "Linear",
  "Sine",
  "Quadratic",
  "Cubic",
  "Quartic",
  "Quintic",
  "Exponential",
  "Back",
  "Elastic",
  "Bounce",
] as const;

const MODES = [
  { id: "in", label: "Ease In" },
  { id: "inout", label: "Ease In Out" },
  { id: "out", label: "Ease Out" },
] as const;

const W = 220;
const H = 160;

function easingString(family: string, mode: string, intensity: number, step: number): string {
  const k = Math.round(intensity) / 100;
  const base = `curve:${family.toLowerCase()}:${mode}:${k}`;
  return step > 1 ? `${base}:step${Math.round(step)}` : base;
}

export default function AdvancedEasing() {
  const selectedClipId = useEditor((s) => s.selectedClipId);
  const project = useEditor((s) => s.project);
  const rev = useEditor((s) => s.rev);
  void rev;

  const [family, setFamily] = useState<string>("Cubic");
  const [mode, setMode] = useState<string>("inout");
  const [intensity, setIntensity] = useState(100);
  const [step, setStep] = useState(1);
  const [targetIdx, setTargetIdx] = useState(0);

  const selectedClip = selectedClipId
    ? project?.tracks.flatMap((t) => t.clips).find((c) => c.id === selectedClipId)
    : undefined;
  const anims = selectedClip?.animations ?? [];
  const target = anims[targetIdx] ?? null;

  const str = easingString(family, mode, intensity, step);

  const path = useMemo(() => {
    const fn = getEasing(str);
    const steps = 80;
    let d = "";
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const v = fn(t);
      const x = 10 + t * (W - 20);
      const y = H - 10 - v * (H - 20);
      d += `${i === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)} `;
    }
    return d;
  }, [str]);

  function apply(): void {
    const st = useEditor.getState();
    if (!st.selectedClipId || !target) return;
    st.pushHistory();
    const clip = st.project?.tracks
      .flatMap((t) => t.clips)
      .find((c) => c.id === st.selectedClipId);
    if (!clip) return;
    clip.animations = clip.animations.map((a) => (a.id === target.id ? { ...a, easing: str } : a));
    st.bump();
  }

  const disabled = !target;

  return (
    <section className="anim-group adv-easing">
      <header className="group-title">Advanced easing</header>

      {disabled && (
        <p className="anim-empty">
          Add an animation to the clip first, then fine-tune its easing here.
        </p>
      )}

      <div className="adv-layout">
        <div className="adv-families">
          {FAMILIES.map((f) => (
            <button
              key={f}
              className={`adv-family${family === f ? " active" : ""}`}
              onClick={() => setFamily(f)}
            >
              {f}
            </button>
          ))}
        </div>

        <div className="adv-center">
          <svg viewBox={`0 0 ${W} ${H}`} className="adv-svg">
            <rect x={10} y={10} width={W - 20} height={H - 20} className="curve-bg" />
            <line x1={10} y1={H / 2} x2={W - 10} y2={H / 2} className="curve-grid" />
            <line x1={W / 2} y1={10} x2={W / 2} y2={H - 10} className="curve-grid" />
            <path d={path} className="curve-line" />
            <rect
              x={10 - 4}
              y={H - 10 - 4}
              width={8}
              height={8}
              className="adv-diamond"
              transform={`rotate(45 ${10} ${H - 10})`}
            />
            <rect
              x={W - 10 - 4}
              y={10 - 4}
              width={8}
              height={8}
              className="adv-diamond"
              transform={`rotate(45 ${W - 10} ${10})`}
            />
          </svg>

          <div className="adv-modes">
            {MODES.map((m) => (
              <button
                key={m.id}
                className={`seg-btn${mode === m.id ? " active" : ""}`}
                onClick={() => setMode(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div className="adv-sliders">
          <label className="adv-slider">
            <span>
              Intensity <em>{Math.round(intensity)}%</em>
            </span>
            <input
              type="range"
              min={10}
              max={300}
              step={5}
              value={intensity}
              onChange={(e) => setIntensity(Number(e.target.value))}
            />
          </label>
          <label className="adv-slider">
            <span>
              Step <em>{Math.round(step)}</em>
            </span>
            <input
              type="range"
              min={1}
              max={20}
              step={1}
              value={step}
              onChange={(e) => setStep(Number(e.target.value))}
            />
          </label>
          {anims.length > 1 && (
            <label className="adv-slider">
              <span>Apply to</span>
              <select value={targetIdx} onChange={(e) => setTargetIdx(Number(e.target.value))}>
                {anims.map((a, i) => (
                  <option key={a.id} value={i}>
                    {i + 1}. {a.plugin}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button className="adv-apply" disabled={disabled} onClick={apply}>
            Apply easing
          </button>
          <code className="adv-code">{str}</code>
        </div>
      </div>
    </section>
  );
}
