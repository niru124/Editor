import { useState } from "react";
import { useEditor } from "../store";
import { FPS_OPTIONS } from "../lib/exportVideo";

const SIZE_PRESETS: { label: string; width: number; height: number }[] = [
  { label: "1920 × 1080 (Full HD)", width: 1920, height: 1080 },
  { label: "1280 × 720 (HD)", width: 1280, height: 720 },
  { label: "3840 × 2160 (4K)", width: 3840, height: 2160 },
  { label: "1080 × 1920 (9:16 vertical)", width: 1080, height: 1920 },
  { label: "1080 × 1350 (4:5)", width: 1080, height: 1350 },
  { label: "1080 × 1080 (1:1)", width: 1080, height: 1080 },
];

export default function ProjectSettingsDialog({ onClose }: { onClose: () => void }) {
  const project = useEditor((s) => s.project);
  const [name, setName] = useState(project?.meta.name ?? "");
  const [width, setWidth] = useState(String(project?.meta.width ?? 1920));
  const [height, setHeight] = useState(String(project?.meta.height ?? 1080));
  const [fps, setFps] = useState(String(project?.meta.fps ?? 30));
  const [background, setBackground] = useState(project?.meta.background ?? "#000000");
  const [rescale, setRescale] = useState(true);
  const [presetId, setPresetId] = useState("");

  if (!project) return null;

  const applyPreset = (id: string): void => {
    setPresetId(id);
    const p = SIZE_PRESETS.find((s) => `${s.width}x${s.height}` === id);
    if (p) {
      setWidth(String(p.width));
      setHeight(String(p.height));
    }
  };

  const apply = (): void => {
    const positive = (raw: string): number | undefined => {
      const n = Number(raw);
      return Number.isFinite(n) && n > 0 ? n : undefined;
    };
    useEditor.getState().updateProjectSettings({
      name: name.trim() || undefined,
      width: positive(width),
      height: positive(height),
      fps: positive(fps),
      background,
      rescale,
    });
    onClose();
  };

  return (
    <div
      className="builder-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="builder-panel export-panel">
        <header className="builder-head">
          <span>Project settings</span>
          <button className="dock-collapse" onClick={onClose} title="Close">✕</button>
        </header>
        <div className="builder-scroll export-scroll">
          <label className="field">
            <span>Name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="field">
            <span>Size preset</span>
            <select value={presetId} onChange={(e) => applyPreset(e.target.value)}>
              <option value="">Custom…</option>
              {SIZE_PRESETS.map((p) => (
                <option key={`${p.width}x${p.height}`} value={`${p.width}x${p.height}`}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <div className="builder-grid">
            <label className="field">
              <span>Width</span>
              <input
                type="number"
                min={16}
                value={width}
                onChange={(e) => {
                  setWidth(e.target.value);
                  setPresetId("");
                }}
              />
            </label>
            <label className="field">
              <span>Height</span>
              <input
                type="number"
                min={16}
                value={height}
                onChange={(e) => {
                  setHeight(e.target.value);
                  setPresetId("");
                }}
              />
            </label>
          </div>
          <div className="builder-grid">
            <label className="field">
              <span>Frame rate</span>
              <select value={fps} onChange={(e) => setFps(e.target.value)}>
                {FPS_OPTIONS.map((f) => (
                  <option key={f} value={f}>
                    {f} fps
                  </option>
                ))}
                {!FPS_OPTIONS.includes(project.meta.fps as (typeof FPS_OPTIONS)[number]) && (
                  <option value={project.meta.fps}>{project.meta.fps} fps (project)</option>
                )}
              </select>
            </label>
            <label className="field">
              <span>Background</span>
              <input
                type="color"
                value={/^#[0-9a-f]{6}$/i.test(background) ? background : "#000000"}
                onChange={(e) => setBackground(e.target.value)}
              />
            </label>
          </div>
          <button
            className="seg-btn"
            title="Swap width and height"
            onClick={() => {
              setWidth(height);
              setHeight(width);
              setPresetId("");
            }}
          >
            ⇄ Swap orientation
          </button>
          <label className="field" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <input type="checkbox" checked={rescale} onChange={(e) => setRescale(e.target.checked)} />
            <span>Scale clips to the new size (positions, sizes, keyframes)</span>
          </label>
          <p className="dock-hint">
            {project.meta.width}×{project.meta.height} → {width || "?"}×{height || "?"} — one undo step.
            Without rescale, clips keep their pixel positions on the new canvas. Rescale does not
            adjust animation distance/amount params or crop values.
          </p>
        </div>
        <footer className="builder-foot">
          <button onClick={onClose}>Cancel</button>
          <button className="primary" onClick={apply}>
            Apply settings
          </button>
        </footer>
      </div>
    </div>
  );
}
