import { useRef, useState } from "react";
import type { CustomAnim } from "@vedit/schema";
import { evalCurveNorm } from "@vedit/engine";

const TRACKS = ["x", "y", "scale", "rotation", "opacity"] as const;
type Track = (typeof TRACKS)[number];

const W = 560;
const H = 240;
const PAD_L = 34;
const PAD_B = 20;
const PAD_T = 12;

const PRESETS: { label: string; easing?: string }[] = [
  { label: "Linear" },
  { label: "Hold", easing: "hold" },
  { label: "In", easing: "easeIn" },
  { label: "Out", easing: "easeOut" },
  { label: "In-Out", easing: "easeInOut" },
  { label: "Overshoot", easing: "easeOutBack" },
  { label: "Spring", easing: "easeOutElastic" },
  { label: "Smooth", easing: "bezier(0.65,0,0.35,1)" },
];

interface DragState {
  kind: "key" | "handle";
  keyIndex: number;
  which?: 1 | 2;
}

export function parseBezier(easing: string | undefined):
  | { x1: number; y1: number; x2: number; y2: number }
  | null {
  if (!easing || !easing.startsWith("bezier(")) return null;
  const nums = easing
    .slice(7, -1)
    .split(",")
    .map((s) => Number(s.trim()));
  if (nums.length !== 4 || nums.some((n) => !Number.isFinite(n))) return null;
  return { x1: nums[0]!, y1: nums[1]!, x2: nums[2]!, y2: nums[3]! };
}

export default function CurveEditor({
  def,
  onChange,
}: {
  def: CustomAnim;
  onChange: (def: CustomAnim) => void;
}) {
  const [track, setTrack] = useState<Track>(() => {
    const present = TRACKS.filter((t) => def.curves[t]);
    return (present[0] ?? "x") as Track;
  });
  const [selKey, setSelKey] = useState<number | null>(null);
  const [scrub, setScrub] = useState(0);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<DragState | null>(null);

  const curve = def.curves[track] ?? { keys: [{ t: 0, v: 0 }] };
  const keys = [...curve.keys].sort((a, b) => a.t - b.t);

  function valueRange(): { min: number; max: number } {
    if (track === "scale" || track === "opacity") return { min: 0, max: 2 };
    let min = -100;
    let max = 100;
    if (keys.length > 0) {
      min = Math.min(...keys.map((k) => k.v));
      max = Math.max(...keys.map((k) => k.v));
      const pad = Math.max(10, (max - min) * 0.15);
      min -= pad;
      max += pad;
    }
    return { min, max };
  }

  const { min, max } = valueRange();
  const span = max - min || 1;

  const xPx = (t: number) => PAD_L + t * (W - PAD_L - 12);
  const yPx = (v: number) => H - PAD_B - ((v - min) / span) * (H - PAD_B - PAD_T);
  const pxToT = (px: number) =>
    Math.max(0, Math.min(1, (px - PAD_L) / (W - PAD_L - 12)));
  const pxToV = (py: number) => min + ((H - PAD_B - py) / (H - PAD_B - PAD_T)) * span;

  function svgPoint(e: { clientX: number; clientY: number }): { x: number; y: number } {
    const svg = svgRef.current!;
    const r = svg.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * W,
      y: ((e.clientY - r.top) / r.height) * H,
    };
  }

  function setKeys(nextKeys: typeof keys): void {
    const sorted = [...nextKeys].sort((a, b) => a.t - b.t);
    const curves = { ...def.curves, [track]: { keys: sorted } };
    onChange({ ...def, curves });
  }

  function updateKey(i: number, patch: Partial<{ t: number; v: number; easing: string | undefined }>): void {
    const next = keys.map((k, ki) => (ki === i ? { ...k, ...patch } : k));
    setKeys(next);
  }

  function addKeyAt(t: number, v: number): void {
    const next = [...keys, { t: Number(t.toFixed(3)), v: Number(v.toFixed(2)) }];
    setKeys(next);
    setSelKey(next.length - 1);
  }

  function deleteKey(i: number): void {
    if (keys.length <= 1) return;
    setKeys(keys.filter((_, ki) => ki !== i));
    setSelKey(null);
  }

  function ensureTrack(t: Track): void {
    if (def.curves[t]) return;
    const identity = t === "scale" || t === "opacity" ? 1 : 0;
    onChange({
      ...def,
      curves: { ...def.curves, [t]: { keys: [{ t: 0, v: identity }, { t: 1, v: identity }] } },
    });
    setTrack(t);
  }

  function onPointerDown(e: React.PointerEvent<Element>, kind: DragState["kind"], keyIndex: number, which?: 1 | 2): void {
    e.stopPropagation();
    drag.current = { kind, keyIndex, which };
    setSelKey(keyIndex);
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    window.addEventListener("pointermove", onWindowMove);
    window.addEventListener("pointerup", onWindowUp);
  }

  function onWindowMove(e: PointerEvent): void {
    const d = drag.current;
    if (!d) return;
    const pt = svgPoint(e);
    const t = pxToT(pt.x);
    const v = pxToV(pt.y);

    if (d.kind === "key") {
      const prevT = d.keyIndex > 0 ? keys[d.keyIndex - 1]!.t : 0;
      const nextT = d.keyIndex < keys.length - 1 ? keys[d.keyIndex + 1]!.t : 1;
      updateKey(d.keyIndex, {
        t: Number(Math.max(prevT + 0.01, Math.min(nextT - 0.01, t)).toFixed(3)),
        v: Number(v.toFixed(2)),
      });
      return;
    }

    const key = keys[d.keyIndex];
    const next = keys[d.keyIndex + 1];
    if (!key || !next) return;
    const dt = next.t - key.t;
    const dv = next.v - key.v;
    const b = parseBezier(key.easing) ?? { x1: 0.4, y1: 0, x2: 0.6, y2: 1 };
    const relX = dt === 0 ? 0 : (pt.x - xPx(key.t)) / (xPx(next.t) - xPx(key.t));
    const relY = dv === 0 ? 0 : (yPx(key.v + dv) - pt.y) / (yPx(key.v) - yPx(key.v + dv) || 1);
    const clampRel = (n: number) => Number(Math.max(-0.5, Math.min(1.5, n)).toFixed(3));
    const nextBezier =
      d.which === 1
        ? { ...b, x1: clampRel(relX), y1: clampRel(relY) }
        : { ...b, x2: clampRel(relX), y2: clampRel(relY) };
    updateKey(d.keyIndex, {
      easing: `bezier(${nextBezier.x1},${nextBezier.y1},${nextBezier.x2},${nextBezier.y2})`,
    });
  }

  function onWindowUp(): void {
    drag.current = null;
    window.removeEventListener("pointermove", onWindowMove);
    window.removeEventListener("pointerup", onWindowUp);
  }

  const pathD = (() => {
    const steps = 80;
    let d = "";
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const v = evalCurveNorm(keys, t);
      d += `${i === 0 ? "M" : "L"} ${xPx(t).toFixed(1)} ${yPx(v).toFixed(1)} `;
    }
    return d;
  })();

  const sel = selKey !== null ? keys[selKey] : null;
  const selNext = selKey !== null ? keys[selKey + 1] : null;
  const selBezier = sel ? parseBezier(sel.easing) : null;

  const handlePos = (() => {
    if (!sel || !selNext) return null;
    const b = parseBezier(sel.easing);
    if (!b) return null;
    const p = (fx: number, fy: number) => ({
      x: xPx(sel.t + fx * (selNext.t - sel.t)),
      y: yPx(sel.v + fy * (selNext.v - sel.v)),
    });
    return {
      p1: p(b.x1, b.y1),
      p2: p(b.x2, b.y2),
      start: { x: xPx(sel.t), y: yPx(sel.v) },
      end: { x: xPx(selNext.t), y: yPx(selNext.v) },
    };
  })();

  const liveValue = evalCurveNorm(keys, scrub);

  return (
    <div className="curve-editor">
      <div className="curve-tracks">
        {TRACKS.map((t) => (
          <button
            key={t}
            className={`chip${track === t ? " active" : ""}${def.curves[t] ? "" : " dim"}`}
            onClick={() => ensureTrack(t)}
          >
            {t}
          </button>
        ))}
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="curve-svg"
        onDoubleClick={(e) => {
          const pt = svgPoint(e);
          addKeyAt(pxToT(pt.x), Number(pxToV(pt.y).toFixed(2)));
        }}
      >
        <rect x={PAD_L} y={PAD_T} width={W - PAD_L - 12} height={H - PAD_B - PAD_T} className="curve-bg" />
        {[0.25, 0.5, 0.75].map((f) => (
          <line key={f} x1={xPx(f)} y1={PAD_T} x2={xPx(f)} y2={H - PAD_B} className="curve-grid" />
        ))}
        {[min + span * 0.25, min + span * 0.5, min + span * 0.75].map((v, i) => (
          <line key={i} x1={PAD_L} y1={yPx(v)} x2={W - 12} y2={yPx(v)} className="curve-grid" />
        ))}

        <line
          x1={xPx(scrub)}
          y1={PAD_T}
          x2={xPx(scrub)}
          y2={H - PAD_B}
          className="curve-playhead"
        />

        <path d={pathD} className="curve-line" />

        {keys.map((k, i) => (
          <circle
            key={`${k.t}-${i}`}
            cx={xPx(k.t)}
            cy={yPx(k.v)}
            r={selKey === i ? 6 : 4.5}
            className={`curve-key${selKey === i ? " active" : ""}`}
            onPointerDown={(e) => onPointerDown(e, "key", i)}
            onDoubleClick={(e) => {
              e.stopPropagation();
              deleteKey(i);
            }}
          />
        ))}

        {handlePos && (
          <>
            <line x1={handlePos.start.x} y1={handlePos.start.y} x2={handlePos.p1.x} y2={handlePos.p1.y} className="curve-stem" />
            <line x1={handlePos.end.x} y1={handlePos.end.y} x2={handlePos.p2.x} y2={handlePos.p2.y} className="curve-stem" />
            <circle
              cx={handlePos.p1.x}
              cy={handlePos.p1.y}
              r={5}
              className="curve-handle"
              onPointerDown={(e) => onPointerDown(e, "handle", selKey!, 1)}
            />
            <circle
              cx={handlePos.p2.x}
              cy={handlePos.p2.y}
              r={5}
              className="curve-handle"
              onPointerDown={(e) => onPointerDown(e, "handle", selKey!, 2)}
            />
          </>
        )}

        <text x={4} y={yPx(min + span * 0.5) + 3} className="curve-label">
          {track}
        </text>
      </svg>

      <div className="curve-presets">
        {PRESETS.map((p) => (
          <button
            key={p.label}
            disabled={sel === null || selKey === keys.length - 1}
            onClick={() => sel && updateKey(selKey!, { easing: p.easing })}
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="curve-footer">
        <label className="curve-scrub">
          scrub
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={scrub}
            onChange={(e) => setScrub(Number(e.target.value))}
          />
          <span className="curve-readout">
            {track} = {liveValue.toFixed(2)}
          </span>
        </label>
        <span className="curve-hint">double-click: add key · double-click key: delete · drag dots/handles</span>
      </div>
    </div>
  );
}
