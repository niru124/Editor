import { useState, useRef } from "react";
import type { BlendMode, Clip } from "@vedit/schema";
import {
  getTextAnimPreset,
  listTextAnimPresets,
  type TextAnimEffect,
  type TextAnimSlot,
} from "@vedit/plugins-core";
import { useEditor } from "../store";
import { ensureProcessedAudio, isProcessingAudio, processedAudioKey } from "../lib/noise";
import { ColorField } from "./ColorPicker";
import AdvancedEasing from "./animations/AdvancedEasing";

export default function RightDock() {
  const open = useEditor((s) => s.rightDockOpen);
  const width = useEditor((s) => s.rightDockWidth);
  const selectedClipId = useEditor((s) => s.selectedClipId);
  const dragging = useRef(false);

  const onHandleDown = (e: React.PointerEvent) => {
    e.preventDefault();
    dragging.current = true;
    const move = (ev: PointerEvent) => {
      if (!dragging.current) return;
      useEditor.getState().setRightDockWidth(window.innerWidth - ev.clientX);
    };
    const up = () => {
      dragging.current = false;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  if (!open) {
    return (
      <button
        className="dock-strip"
        title="Show properties"
        onClick={() => useEditor.getState().setRightDockOpen(true)}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
          <path d="M15 6l-6 6 6 6" />
        </svg>
        <span>Properties</span>
      </button>
    );
  }

  return (
    <aside className="right-dock" style={{ width }}>
      <div className="dock-resize" onPointerDown={onHandleDown} />
      <header className="dock-head">
        <span className="dock-title">Properties{selectedClipId ? "" : " — no clip selected"}</span>
        <button
          className="dock-collapse"
          title="Hide properties"
          onClick={() => useEditor.getState().setRightDockOpen(false)}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
            <path d="M9 6l6 6-6 6" />
          </svg>
        </button>
      </header>

      <div className="dock-scroll">
        <ClipInspector />
        <AdvancedSection />
      </div>
    </aside>
  );
}

function useSelectedClip(): Clip | null {
  const selectedClipId = useEditor((s) => s.selectedClipId);
  const project = useEditor((s) => s.project);
  const rev = useEditor((s) => s.rev);
  void rev;
  return selectedClipId
    ? project?.tracks.flatMap((t) => t.clips).find((c) => c.id === selectedClipId) ?? null
    : null;
}

function Section(props: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <section className="dock-section">
      <button className={`section-head${open ? " open" : ""}`} onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d={open ? "M6 9l6 6 6-6" : "M9 6l6 6-6 6"} />
        </svg>
        {props.title}
      </button>
      {open && <div className="section-body">{props.children}</div>}
    </section>
  );
}

function NumField(props: {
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

function RangeField(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  format?: (v: number) => string;
  onCommit: (v: number) => void;
}) {
  const fmt = props.format ?? ((v: number) => v.toFixed(2));
  return (
    <label className="field range-field">
      <span>
        {props.label} <em>{fmt(props.value)}</em>
      </span>
      <input
        type="range"
        min={props.min}
        max={props.max}
        step={props.step ?? 0.01}
        value={Math.min(props.max, Math.max(props.min, props.value))}
        onPointerDown={() => useEditor.getState().pushHistory()}
        onChange={(e) => props.onCommit(Number(e.target.value))}
      />
    </label>
  );
}

function AudioDenoiseField({ clip }: { clip: Clip }) {
  const rev = useEditor((s) => s.rev);
  void rev;
  const assetId = typeof clip.props.assetId === "string" ? clip.props.assetId : "";
  const asset = useEditor((s) => s.project?.assets.find((a) => a.id === assetId));
  const percent = Math.round(Math.max(0, Math.min(2, Number(clip.props.denoise ?? 0))) * 100);
  const working = !!asset && isProcessingAudio(processedAudioKey(asset.id, percent));

  const apply = (pct: number): void => {
    const clamped = Math.max(0, Math.min(200, pct));
    useEditor.getState().updateClipProps(clip.id, { denoise: clamped / 100 });
    if (asset) void ensureProcessedAudio(asset, Math.round(clamped));
  };

  return (
    <div className="field range-field denoise-field">
      <span>
        Noise reduction <em>{percent}%</em>
      </span>
      <div className="grid-2">
        <input
          type="number"
          min={0}
          max={200}
          step={5}
          value={percent}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v)) apply(v);
          }}
        />
        <button
          title="Reset noise reduction"
          onClick={() => apply(0)}
        >
          Off
        </button>
      </div>
      <input
        type="range"
        min={0}
        max={200}
        step={5}
        value={Math.min(200, percent)}
        onPointerDown={() => useEditor.getState().pushHistory()}
        onChange={(e) => apply(Number(e.target.value))}
      />
      {working && <p className="dock-hint">Processing noise profile…</p>}
    </div>
  );
}

function ClipInspector() {
  const clip = useSelectedClip();

  if (!clip) {
    return (
      <div className="dock-section">
        <p className="dock-empty">Select a clip on the timeline or canvas to edit its transform and style.</p>
      </div>
    );
  }

  const tr = clip.transform;

  return (
    <>
      {clip.plugin !== "audio.basic" && (
        <Section title="Transform">
          <div className="grid-2">
            <NumField label="X" value={tr.x} step={1} onCommit={(v) => useEditor.getState().applyTransformToSelection(clip.id, { x: v })} />
            <NumField label="Y" value={tr.y} step={1} onCommit={(v) => useEditor.getState().applyTransformToSelection(clip.id, { y: v })} />
            <NumField label="Scale" value={tr.scale} step={0.05} min={0.01} onCommit={(v) => useEditor.getState().applyTransformToSelection(clip.id, { scale: v })} />
            <NumField label="Rotation" value={tr.rotation} step={1} onCommit={(v) => useEditor.getState().applyTransformToSelection(clip.id, { rotation: v })} />
          </div>
          <label className="field range-field">
            <span>
              Opacity <em>{Math.round(tr.opacity * 100)}%</em>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(tr.opacity * 100)}
              onPointerDown={() => useEditor.getState().pushHistory()}
              onChange={(e) =>
                useEditor.getState().updateTransform(clip.id, { opacity: Number(e.target.value) / 100 })
              }
            />
          </label>
          <div className="grid-2">
            <button
              className={`seg-btn${tr.flipX ? " active" : ""}`}
              title="Flip horizontally"
              onClick={() => useEditor.getState().toggleFlip(clip.id, "x")}
            >
              Flip H
            </button>
            <button
              className={`seg-btn${tr.flipY ? " active" : ""}`}
              title="Flip vertically"
              onClick={() => useEditor.getState().toggleFlip(clip.id, "y")}
            >
              Flip V
            </button>
          </div>
          <div className="grid-2">
            <button
              className="seg-btn"
              title="Rotate 90° counter-clockwise"
              onClick={() => useEditor.getState().rotateClip90(clip.id, -1)}
            >
              ↺ 90°
            </button>
            <button
              className="seg-btn"
              title="Rotate 90° clockwise"
              onClick={() => useEditor.getState().rotateClip90(clip.id, 1)}
            >
              ↻ 90°
            </button>
          </div>
        </Section>
      )}

      <StyleSection clip={clip} />
      {clip.plugin !== "audio.basic" && <GradeSection clip={clip} />}
      {clip.plugin === "text.basic" && <TextAnimSection clip={clip} />}
      {clip.plugin.startsWith("bg.") && <BgSection clip={clip} />}
    </>
  );
}

const BLEND_OPTIONS: { value: string; label: string }[] = [
  { value: "normal", label: "Normal" },
  { value: "multiply", label: "Multiply" },
  { value: "screen", label: "Screen" },
  { value: "overlay", label: "Overlay" },
  { value: "darken", label: "Darken" },
  { value: "lighten", label: "Lighten" },
  { value: "color-dodge", label: "Color dodge" },
  { value: "color-burn", label: "Color burn" },
  { value: "hard-light", label: "Hard light" },
  { value: "soft-light", label: "Soft light" },
  { value: "difference", label: "Difference" },
  { value: "exclusion", label: "Exclusion" },
];

function GradeSection({ clip }: { clip: Clip }) {
  const rev = useEditor((s) => s.rev);
  void rev;
  const g = clip.grade ?? { brightness: 1, contrast: 1, saturation: 1, hueRotate: 0 };
  const st = useEditor.getState();
  const locked = !!st.project?.tracks.some((t) => t.locked && t.clips.some((c) => c.id === clip.id));
  const pct = (v: number): string => `${Math.round(v * 100)}%`;
  return (
    <Section title="Grade & blend">
      <fieldset
        disabled={locked}
        title={locked ? "Track is locked" : undefined}
        style={{ border: "none", padding: 0, margin: 0, minWidth: 0, display: "contents" }}
      >
      <RangeField
        label="Brightness"
        value={g.brightness}
        min={0}
        max={2}
        format={pct}
        onCommit={(v) => useEditor.getState().updateClipGrade(clip.id, { brightness: v })}
      />
      <RangeField
        label="Contrast"
        value={g.contrast}
        min={0}
        max={2}
        format={pct}
        onCommit={(v) => useEditor.getState().updateClipGrade(clip.id, { contrast: v })}
      />
      <RangeField
        label="Saturation"
        value={g.saturation}
        min={0}
        max={2}
        format={pct}
        onCommit={(v) => useEditor.getState().updateClipGrade(clip.id, { saturation: v })}
      />
      <RangeField
        label="Hue rotate"
        value={g.hueRotate}
        min={-180}
        max={180}
        step={1}
        format={(v) => `${Math.round(v)}°`}
        onCommit={(v) => useEditor.getState().updateClipGrade(clip.id, { hueRotate: v })}
      />
      <label className="field">
        <span>Blend mode</span>
        <select
          value={clip.blendMode ?? "normal"}
          onChange={(e) => {
            // Push on change (covers keyboard selection too, unlike pointerdown).
            st.pushHistory();
            useEditor.getState().setClipBlendMode(clip.id, e.target.value as BlendMode);
          }}
        >
          {BLEND_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <button
        className="seg-btn"
        title="Reset grade and blend to defaults"
        onClick={() => {
          st.pushHistory();
          st.updateClipGrade(clip.id, { brightness: 1, contrast: 1, saturation: 1, hueRotate: 0 });
          st.setClipBlendMode(clip.id, "normal");
        }}
      >
        Reset grade & blend
      </button>
      <p className="dock-hint">
        Note: text “soften” and blur effects use their own canvas filter and replace the grade on those
        elements while active.
      </p>
      </fieldset>
    </Section>
  );
}

const GRADIENT_ORIENTATIONS: [string, number][] = [
  ["Horizontal", 0],
  ["Vertical", 90],
  ["Diagonal ↘", 45],
  ["Diagonal ↗", 135],
];

function BgSection({ clip }: { clip: Clip }) {
  const update = (patch: Record<string, unknown>): void =>
    useEditor.getState().updateClipProps(clip.id, patch);
  const id = clip.plugin;
  const num = (key: string, label: string, step = 1, min = 0) => (
    <NumField
      label={label}
      value={Number(clip.props[key] ?? 0)}
      step={step}
      min={min}
      onCommit={(v) => update({ [key]: Math.max(min, v) })}
    />
  );
  const color = (key: string, label: string, fallback: string) => (
    <ColorField label={label} value={String(clip.props[key] ?? fallback)} onChange={(v) => update({ [key]: v })} />
  );

  if (id === "bg.gradient") {
    const angle = Number(clip.props.angle ?? 115);
    const known = GRADIENT_ORIENTATIONS.find(([, a]) => a === angle);
    return (
      <Section title="Gradient background">
        {color("colorA", "From", "#1e1e2e")}
        {color("colorB", "To", "#45475a")}
        <label className="field">
          <span>Orientation</span>
          <select
            value={known ? String(known[1]) : "custom"}
            onChange={(e) => {
              if (e.target.value !== "custom") {
                useEditor.getState().pushHistory();
                update({ angle: Number(e.target.value) });
              }
            }}
          >
            {GRADIENT_ORIENTATIONS.map(([label, a]) => (
              <option key={a} value={a}>
                {label}
              </option>
            ))}
            <option value="custom">Custom</option>
          </select>
        </label>
        <NumField label="Angle (°)" value={angle} step={5} onCommit={(v) => update({ angle: v })} />
        <div className="grid-2">
          {num("drift", "Drift (°)", 5)}
          {num("speed", "Speed", 0.01)}
        </div>
        <BlurFields clip={clip} update={update} />
      </Section>
    );
  }

  if (id === "bg.aurora") {
    return (
      <Section title="Aurora background">
        {color("colorA", "Base", "#181825")}
        {color("colorB", "Ribbons", "#94e2d5")}
        {color("colorC", "Ribbons 2", "#cba6f7")}
        <div className="grid-2">{num("speed", "Speed", 0.05)}</div>
        <BlurFields clip={clip} update={update} />
      </Section>
    );
  }

  if (id === "bg.bubbles") {
    return (
      <Section title="Bubbles background">
        {color("colorA", "Base", "#11111b")}
        {color("colorB", "Bubbles", "#89dceb")}
        <div className="grid-2">
          {num("count", "Count", 2)}
          {num("speed", "Speed", 0.05)}
        </div>
        <BlurFields clip={clip} update={update} />
      </Section>
    );
  }

  if (id === "bg.stars") {
    return (
      <Section title="Starfield background">
        {color("colorA", "Base", "#0b0b14")}
        {color("colorB", "Stars", "#cdd6f4")}
        <div className="grid-2">
          {num("count", "Count", 10)}
          {num("speed", "Speed", 0.05)}
        </div>
        <BlurFields clip={clip} update={update} />
      </Section>
    );
  }

  if (id === "bg.custom") {
    return (
      <Section title="Custom background">
        <BlurFields clip={clip} update={update} />
        <p className="dock-hint">Edit the code in Background → Custom (code).</p>
      </Section>
    );
  }

  return null;
}

const ANIM_SLOTS: { slot: TextAnimSlot; label: string }[] = [
  { slot: "in", label: "In" },
  { slot: "loop", label: "Loop" },
  { slot: "out", label: "Out" },
];

function animPropKey(slot: TextAnimSlot): string {
  return slot === "in" ? "textAnimIn" : slot === "loop" ? "textAnimLoop" : "textAnimOut";
}

function TextAnimSection({ clip }: { clip: Clip }) {
  const update = (patch: Record<string, unknown>): void =>
    useEditor.getState().updateClipProps(clip.id, patch);
  const getEffect = (slot: TextAnimSlot): TextAnimEffect | undefined =>
    clip.props[animPropKey(slot)] as TextAnimEffect | undefined;
  const setPreset = (slot: TextAnimSlot, id: string): void => {
    useEditor.getState().pushHistory();
    const def = id ? getTextAnimPreset(id) : undefined;
    update({ [animPropKey(slot)]: def ? { ...def.defaults, preset: def.id, seed: 0 } : undefined });
  };
  const patchEffect = (slot: TextAnimSlot, patch: Partial<TextAnimEffect>): void => {
    const cur = getEffect(slot);
    if (!cur) return;
    update({ [animPropKey(slot)]: { ...cur, ...patch } });
  };

  return (
    <Section title="Text animation">
      {ANIM_SLOTS.map(({ slot, label }) => {
        const cur = getEffect(slot);
        return (
          <div key={slot} className="anim-slot">
            <label className="field">
              <span>{label}</span>
              <select
                value={cur?.preset ?? ""}
                onChange={(e) => setPreset(slot, e.target.value)}
              >
                <option value="">None</option>
                {listTextAnimPresets(slot).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            {cur && (
              <div className="grid-2">
                <NumField
                  label="Dur (s)"
                  value={cur.duration}
                  step={0.05}
                  min={0.01}
                  onCommit={(v) => patchEffect(slot, { duration: Math.max(0.01, v) })}
                />
                <NumField
                  label="Stagger (s)"
                  value={cur.stagger}
                  step={0.01}
                  min={0}
                  onCommit={(v) => patchEffect(slot, { stagger: Math.max(0, v) })}
                />
                <NumField
                  label="Intensity"
                  value={cur.intensity}
                  step={0.1}
                  min={0}
                  max={2}
                  onCommit={(v) => patchEffect(slot, { intensity: Math.max(0, Math.min(2, v)) })}
                />
                {slot !== "loop" && (
                  <label className="field">
                    <span>Order</span>
                    <select
                      value={cur.order}
                      onChange={(e) => {
                        useEditor.getState().pushHistory();
                        patchEffect(slot, { order: e.target.value as TextAnimEffect["order"] });
                      }}
                    >
                      {["forward", "backward", "random"].map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            )}
            {cur && getTextAnimPreset(cur.preset)?.usesColor && (
              <ColorField
                label="Highlight"
                value={String(cur.color ?? getTextAnimPreset(cur.preset)?.defaults.color ?? "#f9e2af")}
                onChange={(v) => {
                  useEditor.getState().pushHistory();
                  patchEffect(slot, { color: v });
                }}
              />
            )}
          </div>
        );
      })}
      <p className="dock-hint">Per-character/word motion layered on any style.</p>
    </Section>
  );
}

function StyleSection({ clip }: { clip: Clip }) {
  const update = (patch: Record<string, unknown>) => useEditor.getState().updateClipProps(clip.id, patch);
  const commitNum = (key: string) => (v: number) => update({ [key]: v });
  const id = clip.plugin;

  if (id === "effect.blurRegion") {
    return (
      <Section title="Blur region">
        <div className="grid-2">
          <NumField label="Width" value={Number(clip.props.width ?? 320)} min={1} step={10} onCommit={commitNum("width")} />
          <NumField label="Height" value={Number(clip.props.height ?? 180)} min={1} step={10} onCommit={commitNum("height")} />
          <NumField
            label="Edge feather (px)"
            value={Number(clip.props.feather ?? 8)}
            min={0}
            step={1}
            onCommit={commitNum("feather")}
          />
        </div>
        <BlurFields clip={clip} update={update} />
        <p className="dock-hint">
          Blurs everything beneath this box. Place the region above the clip you want to obscure.
        </p>
      </Section>
    );
  }

  if (id === "shape.svg") {
    return (
      <Section title="Shape">
        <ColorField label="Fill" value={String(clip.props.fill ?? "#cba6f7")} onChange={(v) => update({ fill: v })} />
        <ColorField
          label="Border color"
          value={String(clip.props.strokeColor ?? clip.props.fill ?? "#11111b")}
          onChange={(v) => update({ strokeColor: v })}
        />
        <div className="grid-2">
          <NumField
            label="Border (px)"
            value={Number(clip.props.strokeWidth ?? 0)}
            min={0}
            step={1}
            onCommit={commitNum("strokeWidth")}
          />
          <div className="field">
            <span>Outline</span>
            <button
              className={`seg-btn${clip.props.strokeOnly ? " active" : ""}`}
              title="Stroke the outline only, no fill"
              onClick={() => {
                useEditor.getState().pushHistory();
                update({ strokeOnly: !clip.props.strokeOnly });
              }}
            >
              {clip.props.strokeOnly ? "Border only" : "Fill + border"}
            </button>
          </div>
        </div>
        <p className="dock-hint">
          Fill recolors built-in shapes. Border color/thickness override strokes
          on any shape — imported SVGs included (Border only hollows them).
        </p>
        <div className="grid-2">
          <NumField label="Width" value={Number(clip.props.width ?? 0)} min={1} onCommit={commitNum("width")} />
          <NumField label="Height" value={Number(clip.props.height ?? 0)} min={1} onCommit={commitNum("height")} />
        </div>
      </Section>
    );
  }

  if (id === "shape.rect") {
    return (
      <Section title="Rectangle">
        <ColorField label="Fill" value={String(clip.props.fill ?? "#000000")} onChange={(v) => update({ fill: v })} />
        <div className="grid-2">
          <NumField label="Width" value={Number(clip.props.width ?? 0)} min={1} onCommit={commitNum("width")} />
          <NumField label="Height" value={Number(clip.props.height ?? 0)} min={1} onCommit={commitNum("height")} />
          <NumField label="Radius" value={Number(clip.props.radius ?? 0)} min={0} onCommit={commitNum("radius")} />
        </div>
      </Section>
    );
  }

  if (id === "shape.circle") {
    return (
      <Section title="Circle">
        <ColorField label="Fill" value={String(clip.props.fill ?? "#000000")} onChange={(v) => update({ fill: v })} />
        <NumField label="Radius" value={Number(clip.props.radius ?? 0)} min={1} onCommit={commitNum("radius")} />
      </Section>
    );
  }

  if (id === "text.basic") {
    return (
      <Section title="Text">
        <label className="field">
          <span>Content</span>
          <textarea
            rows={2}
            defaultValue={String(clip.props.text ?? "")}
            onFocus={() => useEditor.getState().pushHistory()}
            onBlur={(e) => {
              if (e.target.value !== clip.props.text) update({ text: e.target.value });
            }}
          />
        </label>
        <ColorField label="Color" value={String(clip.props.fill ?? "#ffffff")} onChange={(v) => update({ fill: v })} />
        <ImageFillField clip={clip} />
        <ColorField
          label="Gradient from"
          value={String(clip.props.gradientFrom ?? "#fde047")}
          onChange={(v) => update({ gradientFrom: v })}
        />
        <ColorField
          label="Gradient to"
          value={String(clip.props.gradientTo ?? "#f43f5e")}
          onChange={(v) => update({ gradientTo: v })}
        />
        {!!(clip.props.gradientFrom || clip.props.gradientTo) && (
          <>
            <NumField
              label="Gradient angle (°)"
              value={Number(clip.props.gradientAngle ?? 90)}
              step={5}
              onCommit={(v) => update({ gradientAngle: v })}
            />
            <button
              className="seg-btn"
              title="Remove the gradient and return to the flat color"
              onClick={() => update({ gradientFrom: undefined, gradientTo: undefined, gradientAngle: undefined })}
            >
              Clear gradient
            </button>
          </>
        )}
        <div className="grid-2">
          <NumField label="Size" value={Number(clip.props.fontSize ?? 48)} min={4} onCommit={commitNum("fontSize")} />
        <label className="field">
          <span>Weight</span>
          <select
            value={String(clip.props.fontWeight ?? "400")}
            onChange={(e) => {
              useEditor.getState().pushHistory();
              update({ fontWeight: e.target.value });
            }}
          >
            {["300", "400", "600", "700", "800"].map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </select>
        </label>
        </div>
        <label className="field">
          <span>Align</span>
          <select
            value={String(clip.props.textAlign ?? "center")}
            onChange={(e) => {
              useEditor.getState().pushHistory();
              update({ textAlign: e.target.value });
            }}
          >
            {["left", "center", "right", "justify"].map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </label>
      </Section>
    );
  }

  if (id === "image.basic" || id === "video.basic") {
    const w = Number(clip.props.width ?? 0);
    const h = Number(clip.props.height ?? 0);
    const radiusMax = Math.max(8, Math.floor(Math.min(w, h) / 2));
    return (
      <Section title={id === "image.basic" ? "Image" : "Video"}>
        <RangeField
          label="Radius"
          value={Number(clip.props.radius ?? 0)}
          min={0}
          max={radiusMax}
          step={1}
          format={(v) => `${Math.round(v)}px`}
          onCommit={(v) => update({ radius: v })}
        />
        <div className="grid-2">
          <NumField
            label="Radius px"
            value={Number(clip.props.radius ?? 0)}
            min={0}
            step={2}
            onCommit={(v) => update({ radius: Math.max(0, v) })}
          />
        </div>
        {id === "video.basic" && (
          <>
            <RangeField
              label="Speed"
              value={Number(clip.props.speed ?? 1)}
              min={0.25}
              max={4}
              step={0.05}
              format={(v) => `${v.toFixed(2)}×`}
              onCommit={(v) => update({ speed: v })}
            />
            <NumField
              label="Source in (s)"
              value={Number(clip.props.sourceIn ?? 0)}
              step={0.1}
              min={0}
              onCommit={commitNum("sourceIn")}
            />
            <RangeField
              label="Clip volume"
              value={Number(clip.props.volume ?? 0)}
              min={0}
              max={2}
              step={0.01}
              format={(v) => `${Math.round(v * 100)}%`}
              onCommit={(v) => update({ volume: v })}
            />
            <div className="grid-2">
              <NumField
                label="Vol %"
                value={Number(clip.props.volume ?? 0) * 100}
                step={5}
                min={0}
                max={200}
                onCommit={(v) => update({ volume: Math.max(0, Math.min(200, v)) / 100 })}
              />
              <button
                className={`seg-btn${Number(clip.props.volume ?? 0) > 0 ? " active" : ""}`}
                title={Number(clip.props.volume ?? 0) > 0 ? "Mute this clip's own sound" : "Hear this clip's own sound"}
                onClick={() => {
                  useEditor.getState().pushHistory();
                  update({ volume: Number(clip.props.volume ?? 0) > 0 ? 0 : 1 });
                }}
              >
                {Number(clip.props.volume ?? 0) > 0 ? "Mute" : "Unmute"}
              </button>
            </div>
            <div className="grid-2">
              <NumField
                label="Fade in (s)"
                value={Number(clip.props.fadeIn ?? 0)}
                step={0.1}
                min={0}
                onCommit={commitNum("fadeIn")}
              />
              <NumField
                label="Fade out (s)"
                value={Number(clip.props.fadeOut ?? 0)}
                step={0.1}
                min={0}
                onCommit={commitNum("fadeOut")}
              />
            </div>
            <p className="dock-hint">Video clips start muted — raise the volume or Unmute to hear them.</p>
          </>
        )}
        <p className="dock-hint">0 = natural size</p>
        <div className="grid-2">
          <NumField label="Width" value={Number(clip.props.width ?? 0)} min={0} onCommit={commitNum("width")} />
          <NumField label="Height" value={Number(clip.props.height ?? 0)} min={0} onCommit={commitNum("height")} />
        </div>
        {id !== "video.basic" && (
          <>
            <ColorField
              label="Border color"
              value={String(clip.props.borderColor ?? "#11111b")}
              onChange={(v) => update({ borderColor: v })}
            />
            <div className="grid-2">
              <NumField
                label="Border (px)"
                value={Number(clip.props.borderWidth ?? 0)}
                min={0}
                step={1}
                onCommit={commitNum("borderWidth")}
              />
              <NumField
                label="Shadow (px)"
                value={Number(clip.props.shadowBlur ?? 0)}
                min={0}
                step={1}
                onCommit={commitNum("shadowBlur")}
              />
            </div>
            <ColorField
              label="Shadow color"
              value={String(clip.props.shadowColor ?? "#000000")}
              onChange={(v) => update({ shadowColor: v })}
            />
          </>
        )}
        <BlurFields clip={clip} update={update} />
      </Section>
    );
  }

  if (id === "audio.basic") {
    return (
      <Section title="Audio">
        <div className="grid-2">
          <NumField
            label="Vol %"
            value={Number(clip.props.volume ?? 1) * 100}
            step={5}
            min={0}
            max={200}
            onCommit={(v) => update({ volume: Math.max(0, Math.min(200, v)) / 100 })}
          />
          <NumField
            label="Speed %"
            value={Number(clip.props.speed ?? 1) * 100}
            step={5}
            min={25}
            onCommit={(v) => update({ speed: Math.max(0.0625, v / 100) })}
          />
        </div>
        <RangeField
          label="Volume"
          value={Number(clip.props.volume ?? 1)}
          min={0}
          max={2}
          step={0.01}
          format={(v) => `${Math.round(v * 100)}%`}
          onCommit={(v) => update({ volume: v })}
        />
        <RangeField
          label="Speed"
          value={Number(clip.props.speed ?? 1)}
          min={0.25}
          max={4}
          step={0.05}
          format={(v) => `${v.toFixed(2)}×`}
          onCommit={(v) => update({ speed: v })}
        />
        <AudioDenoiseField clip={clip} />
        <div className="grid-2">
          <NumField
            label="Fade in (s)"
            value={Number(clip.props.fadeIn ?? 0)}
            step={0.1}
            min={0}
            onCommit={commitNum("fadeIn")}
          />
          <NumField
            label="Fade out (s)"
            value={Number(clip.props.fadeOut ?? 0)}
            step={0.1}
            min={0}
            onCommit={commitNum("fadeOut")}
          />
        </div>
        <RangeField
          label="Fade in"
          value={Math.min(Number(clip.props.fadeIn ?? 0), clip.duration)}
          min={0}
          max={clip.duration}
          step={0.05}
          format={(v) => `${v.toFixed(2)}s`}
          onCommit={(v) => update({ fadeIn: v })}
        />
        <RangeField
          label="Fade out"
          value={Math.min(Number(clip.props.fadeOut ?? 0), clip.duration)}
          min={0}
          max={clip.duration}
          step={0.05}
          format={(v) => `${v.toFixed(2)}s`}
          onCommit={(v) => update({ fadeOut: v })}
        />
        <p className="dock-hint">Fades cap at the clip length; edges overlap gracefully.</p>
      </Section>
    );
  }

  return (
    <div className="dock-section">
      <p className="dock-hint">No style options for “{id}”.</p>
    </div>
  );
}

function ImageFillField({ clip }: { clip: Clip }) {
  const project = useEditor((s) => s.project);
  const images = project?.assets.filter((a) => a.type === "image") ?? [];
  const value = typeof clip.props.fillImageAssetId === "string" ? clip.props.fillImageAssetId : "";

  if (images.length === 0) {
    return <p className="dock-hint">Import an image to fill the letters with it.</p>;
  }
  return (
    <label className="field">
      <span>Image fill</span>
      <select
        value={value}
        onChange={(e) => {
          useEditor.getState().pushHistory();
          useEditor.getState().updateClipProps(clip.id, { fillImageAssetId: e.target.value || undefined });
        }}
      >
        <option value="">None (flat color)</option>
        {images.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name ?? a.id}
          </option>
        ))}
      </select>
    </label>
  );
}

function BlurFields({ clip, update }: { clip: Clip; update: (patch: Record<string, unknown>) => void }) {
  const type = String(clip.props.blurType ?? "none");
  return (
    <div className="grid-2">
      <label className="field">
        <span>Blur type</span>
        <select
          value={type}
          onChange={(e) => {
            useEditor.getState().pushHistory();
            update({ blurType: e.target.value });
          }}
        >
          <option value="none">None</option>
          <option value="gaussian">Gaussian</option>
          <option value="pixelate">Pixelate</option>
        </select>
      </label>
      <NumField
        label={type === "pixelate" ? "Pixel size" : "Blur (px)"}
        value={Number(clip.props.blurAmount ?? 0)}
        min={0}
        step={type === "pixelate" ? 2 : 1}
        onCommit={(v) => update({ blurAmount: Math.max(0, v) })}
      />
    </div>
  );
}

function AdvancedSection() {
  const [open, setOpen] = useState(false);
  return (
    <section className="dock-section adv-dock-section">
      <button className={`section-head${open ? " open" : ""}`} onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d={open ? "M6 9l6 6 6-6" : "M9 6l6 6-6 6"} />
        </svg>
        Advanced easing
      </button>
      {open && (
        <div className="section-body">
          <AdvancedEasing />
        </div>
      )}
    </section>
  );
}
