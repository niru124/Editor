import { useEffect, useRef, useState } from "react";
import { AssetStore, type FrameContext, type Transform } from "@vedit/engine";
import { registry } from "../../lib/render";
import { useEditor } from "../../store";
import { ColorField } from "../ColorPicker";
import { BLACK, IMPACT, MARKER, MONO, ROUNDED, SANS, SCRIPT, SERIF } from "../../lib/textStyles";
import { listPluginFonts } from "../../lib/userPlugins";

/**
 * Style builder — compose a text style from scratch with a live preview
 * rendered by the real text.basic plugin, then save it into My Styles
 * (localStorage via store.addCustomStyle). No clip required.
 */

interface Draft {
  name: string;
  sample: string;
  fontFamily: string;
  fontWeight: string;
  fontSize: number;
  italic: boolean;
  letterSpacing: number;
  fill: string;
  gradientFrom: string;
  gradientTo: string;
  gradientAngle: number;
  hollow: boolean;
  strokeColor: string;
  strokeWidth: number;
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetX: number;
  shadowOffsetY: number;
  bgColor: string;
  bgPaddingX: number;
  bgPaddingY: number;
  bgRadius: number;
  echoCount: number;
  echoDx: number;
  echoDy: number;
}

const NEUTRAL: Draft = {
  name: "",
  sample: "Aa Bb",
  fontFamily: SANS,
  fontWeight: "700",
  fontSize: 64,
  italic: false,
  letterSpacing: 0,
  fill: "#cdd6f4",
  gradientFrom: "",
  gradientTo: "",
  gradientAngle: 90,
  hollow: false,
  strokeColor: "",
  strokeWidth: 4,
  shadowColor: "",
  shadowBlur: 12,
  shadowOffsetX: 0,
  shadowOffsetY: 4,
  bgColor: "",
  bgPaddingX: 18,
  bgPaddingY: 10,
  bgRadius: 12,
  echoCount: 0,
  echoDx: 8,
  echoDy: 8,
};

const FONT_OPTIONS: [string, string][] = [
  ["Sans", SANS],
  ["Black", BLACK],
  ["Impact", IMPACT],
  ["Serif", SERIF],
  ["Mono", MONO],
  ["Script", SCRIPT],
  ["Rounded", ROUNDED],
  ["Marker", MARKER],
];

export function buildStyleProps(d: Draft): Record<string, unknown> {
  const props: Record<string, unknown> = {
    fontFamily: d.fontFamily,
    fontWeight: d.fontWeight,
    fontSize: d.fontSize,
    fill: d.hollow ? "#00000000" : d.fill,
    lineHeight: 1.25,
    letterSpacing: d.letterSpacing,
  };
  if (d.italic) props.fontStyle = "italic";
  if (!d.hollow && d.gradientFrom && d.gradientTo) {
    props.gradientFrom = d.gradientFrom;
    props.gradientTo = d.gradientTo;
    props.gradientAngle = d.gradientAngle;
  }
  if (d.strokeColor && d.strokeWidth > 0) {
    props.strokeColor = d.strokeColor;
    props.strokeWidth = d.strokeWidth;
  }
  if (d.shadowColor && (d.shadowBlur > 0 || d.shadowOffsetX !== 0 || d.shadowOffsetY !== 0)) {
    props.shadowColor = d.shadowColor;
    props.shadowBlur = d.shadowBlur;
    props.shadowOffsetX = d.shadowOffsetX;
    props.shadowOffsetY = d.shadowOffsetY;
  }
  if (d.bgColor) {
    props.bgColor = d.bgColor;
    props.bgPaddingX = d.bgPaddingX;
    props.bgPaddingY = d.bgPaddingY;
    props.bgRadius = d.bgRadius;
  }
  if (d.echoCount > 0) {
    props.echoCount = d.echoCount;
    props.echoDx = d.echoDx;
    props.echoDy = d.echoDy;
  }
  return props;
}

export default function TextStyleBuilder() {
  const close = (): void => useEditor.getState().setTextBuilderOpen(false);
  const [d, setD] = useState<Draft>(NEUTRAL);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const patch = (p: Partial<Draft>): void => setD((prev) => ({ ...prev, ...p }));

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // Live preview through the real renderer — what you save is what played back.
  useEffect(() => {
    const cv = previewRef.current;
    const plugin = registry.getElement("text.basic");
    if (!cv || !plugin) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const w = cv.clientWidth || 320;
    const h = 150;
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    ctx.scale(dpr, dpr);
    ctx.fillStyle = "#181825"; // mantle
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#11111b"; // crust checker hint
    for (let x = 0; x < w; x += 16) {
      for (let y = (x / 16) % 2 === 0 ? 0 : 16; y < h; y += 32) {
        ctx.fillRect(x, y, 16, 16);
      }
    }
    const k = Math.min(1, 96 / Math.max(1, d.fontSize));
    const frame: FrameContext = {
      ctx,
      stage: { width: w, height: h },
      time: 0,
      localTime: 0,
      clipDuration: 4,
      assets: new AssetStore(),
      playing: false,
    };
    const props = { ...plugin.defaults, ...buildStyleProps({ ...d, fontSize: d.fontSize }) };
    const transform: Transform = { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1, anchor: "center" };
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(k, k);
    try {
      plugin.draw(frame, { ...props, text: d.sample.trim() || "Aa Bb" } as never, transform);
    } catch {
      // preview only — never break the modal over a draw hiccup
    }
    ctx.restore();
  }, [d]);

  const save = (): void => {
    const name = d.name.trim();
    if (!name) return;
    useEditor.getState().addCustomStyle(name, buildStyleProps(d));
    close();
  };

  return (
    <div
      className="builder-backdrop"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="builder-panel">
        <header className="builder-head">
          <span>New text style</span>
          <button className="dock-collapse" title="Close" onClick={close}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>

        <div className="builder-scroll">
          <canvas ref={previewRef} className="builder-preview" />

          <div className="builder-grid">
            <label className="field">
              <span>Style name</span>
              <input
                type="text"
                value={d.name}
                placeholder="My style"
                onChange={(e) => patch({ name: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Enter") save();
                }}
                autoFocus
              />
            </label>
            <label className="field">
              <span>Sample text</span>
              <input
                type="text"
                value={d.sample}
                onChange={(e) => patch({ sample: e.target.value })}
              />
            </label>
          </div>

          <header className="group-title">Font</header>
          <div className="builder-grid">
            <label className="field">
              <span>Family</span>
              <select value={d.fontFamily} onChange={(e) => patch({ fontFamily: e.target.value })}>
                {FONT_OPTIONS.map(([label, stack]) => (
                  <option key={label} value={stack}>
                    {label}
                  </option>
                ))}
                {listPluginFonts().map((f) => (
                  <option key={f.id} value={f.family}>
                    {f.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Weight</span>
              <select value={d.fontWeight} onChange={(e) => patch({ fontWeight: e.target.value })}>
                {["300", "400", "600", "700", "800"].map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Size</span>
              <input
                type="number"
                min={4}
                value={d.fontSize}
                onChange={(e) => patch({ fontSize: Math.max(4, Number(e.target.value) || 4) })}
              />
            </label>
            <label className="field">
              <span>Letter spacing</span>
              <input
                type="number"
                value={d.letterSpacing}
                onChange={(e) => patch({ letterSpacing: Number(e.target.value) || 0 })}
              />
            </label>
            <div className="field">
              <span>Slant</span>
              <button
                className={`seg-btn${d.italic ? " active" : ""}`}
                onClick={() => patch({ italic: !d.italic })}
              >
                Italic
              </button>
            </div>
          </div>

          <header className="group-title">Fill</header>
          <div className="builder-grid">
            <ColorField label="Color" value={d.hollow ? "#00000000" : d.fill} onChange={(v) => patch({ fill: v, hollow: v === "#00000000" })} />
            <div className="field">
              <span>Hollow (outline only)</span>
              <button
                className={`seg-btn${d.hollow ? " active" : ""}`}
                onClick={() => patch({ hollow: !d.hollow })}
              >
                {d.hollow ? "On" : "Off"}
              </button>
            </div>
            <ColorField label="Gradient from (optional)" value={d.gradientFrom || "#ffffff"} onChange={(v) => patch({ gradientFrom: v })} />
            <ColorField label="Gradient to (optional)" value={d.gradientTo || "#11111b"} onChange={(v) => patch({ gradientTo: v })} />
            {d.gradientFrom && d.gradientTo && (
              <>
                <label className="field">
                  <span>Gradient angle (°)</span>
                  <input
                    type="number"
                    step={5}
                    value={d.gradientAngle}
                    onChange={(e) => patch({ gradientAngle: Number(e.target.value) || 0 })}
                  />
                </label>
                <div className="field">
                  <span>Gradient</span>
                  <button className="seg-btn" onClick={() => patch({ gradientFrom: "", gradientTo: "" })}>
                    Clear gradient
                  </button>
                </div>
              </>
            )}
          </div>

          <header className="group-title">Stroke</header>
          <div className="builder-grid">
            <ColorField label="Stroke color" value={d.strokeColor || "#11111b"} onChange={(v) => patch({ strokeColor: v })} />
            <label className="field">
              <span>Stroke width</span>
              <input
                type="number"
                min={0}
                step={0.5}
                value={d.strokeWidth}
                onChange={(e) => patch({ strokeWidth: Math.max(0, Number(e.target.value) || 0) })}
              />
            </label>
            {d.strokeColor && (
              <div className="field">
                <span>Stroke</span>
                <button className="seg-btn" onClick={() => patch({ strokeColor: "" })}>
                  Clear stroke
                </button>
              </div>
            )}
          </div>

          <header className="group-title">Shadow</header>
          <div className="builder-grid">
            <ColorField label="Shadow color" value={d.shadowColor || "#11111b"} onChange={(v) => patch({ shadowColor: v })} />
            <label className="field">
              <span>Blur</span>
              <input
                type="number"
                min={0}
                value={d.shadowBlur}
                onChange={(e) => patch({ shadowBlur: Math.max(0, Number(e.target.value) || 0) })}
              />
            </label>
            <label className="field">
              <span>Offset X</span>
              <input
                type="number"
                value={d.shadowOffsetX}
                onChange={(e) => patch({ shadowOffsetX: Number(e.target.value) || 0 })}
              />
            </label>
            <label className="field">
              <span>Offset Y</span>
              <input
                type="number"
                value={d.shadowOffsetY}
                onChange={(e) => patch({ shadowOffsetY: Number(e.target.value) || 0 })}
              />
            </label>
            {d.shadowColor && (
              <div className="field">
                <span>Shadow</span>
                <button className="seg-btn" onClick={() => patch({ shadowColor: "" })}>
                  Clear shadow
                </button>
              </div>
            )}
          </div>

          <header className="group-title">Background pill</header>
          <div className="builder-grid">
            <ColorField label="Pill color" value={d.bgColor || "#11111bee"} onChange={(v) => patch({ bgColor: v })} />
            <label className="field">
              <span>Pad X</span>
              <input
                type="number"
                min={0}
                value={d.bgPaddingX}
                onChange={(e) => patch({ bgPaddingX: Math.max(0, Number(e.target.value) || 0) })}
              />
            </label>
            <label className="field">
              <span>Pad Y</span>
              <input
                type="number"
                min={0}
                value={d.bgPaddingY}
                onChange={(e) => patch({ bgPaddingY: Math.max(0, Number(e.target.value) || 0) })}
              />
            </label>
            <label className="field">
              <span>Radius</span>
              <input
                type="number"
                min={0}
                value={d.bgRadius}
                onChange={(e) => patch({ bgRadius: Math.max(0, Number(e.target.value) || 0) })}
              />
            </label>
            {d.bgColor && (
              <div className="field">
                <span>Pill</span>
                <button className="seg-btn" onClick={() => patch({ bgColor: "" })}>
                  Clear pill
                </button>
              </div>
            )}
          </div>

          <header className="group-title">Echo</header>
          <div className="builder-grid">
            <label className="field">
              <span>Copies</span>
              <input
                type="number"
                min={0}
                max={16}
                value={d.echoCount}
                onChange={(e) =>
                  patch({ echoCount: Math.max(0, Math.min(16, Math.round(Number(e.target.value) || 0))) })
                }
              />
            </label>
            <label className="field">
              <span>Step X</span>
              <input
                type="number"
                value={d.echoDx}
                onChange={(e) => patch({ echoDx: Number(e.target.value) || 0 })}
              />
            </label>
            <label className="field">
              <span>Step Y</span>
              <input
                type="number"
                value={d.echoDy}
                onChange={(e) => patch({ echoDy: Number(e.target.value) || 0 })}
              />
            </label>
          </div>
        </div>

        <footer className="builder-foot">
          <button className="seg-btn" onClick={close}>
            Cancel
          </button>
          <button className="primary" disabled={!d.name.trim()} onClick={save}>
            Save to My Styles
          </button>
        </footer>
      </div>
    </div>
  );
}
