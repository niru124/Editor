import { useEffect, useRef, useState } from "react";
import { AssetStore, type FrameContext } from "@vedit/engine";
import { listCustomBackgrounds } from "@vedit/plugins-core";
import { registry } from "../../lib/render";
import {
  listBgSnippets,
  removeBgSnippet,
  saveBgSnippet,
} from "../../lib/userPlugins";
import { useEditor } from "../../store";
import { ColorField } from "../ColorPicker";
import type { BgScope } from "../../lib/backgrounds";

const CUSTOM_TEMPLATE = `// Custom animated background — runs every frame.
// draw(ctx, w, h, t): t = seconds into the clip (keep it pure in t).
vedit.registerBackground({
  id: "my-waves",
  name: "My Waves",
  draw(ctx, w, h, t) {
    ctx.fillStyle = "#11111b";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) {
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = ["#94e2d5", "#89b4fa", "#cba6f7", "#f5c2e7"][i];
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 24) {
        ctx.lineTo(x, h * 0.55 + Math.sin(x / 220 + t * 2 + i * 1.3) * (50 + i * 22));
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  },
});`;

/**
 * Backgrounds panel — gradient/color/animated/media backdrops placed on the
 * background track (track 0) with animation-style scopes: all clips,
 * selected clips, or an explicit range. Distinct from "Set as background",
 * which pins one asset for its own clip.
 */

const GRADIENTS: { id: string; name: string; a: string; b: string; angle: number }[] = [
  { id: "sunset", name: "Sunset", a: "#f43f5e", b: "#fbbf24", angle: 115 },
  { id: "ocean", name: "Ocean", a: "#0ea5e9", b: "#1e1e2e", angle: 90 },
  { id: "midnight", name: "Midnight", a: "#11111b", b: "#45475a", angle: 160 },
  { id: "emerald", name: "Emerald", a: "#065f46", b: "#a6e3a1", angle: 135 },
  { id: "candy", name: "Candy", a: "#f5c2e7", b: "#89b4fa", angle: 45 },
];

const SOLIDS = ["#11111b", "#181825", "#0b0b14", "#1e2030", "#f38ba8", "#89b4fa", "#a6e3a1", "#f9e2af"];

function stageDims(): { width: number; height: number } {
  return useEditor.getState().project?.meta ?? { width: 1920, height: 1080 };
}

function BgCanvasPreview({ pluginId, props }: { pluginId: string; props: Record<string, unknown> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = JSON.stringify(props);
  useEffect(() => {
    const cv = ref.current;
    const plugin = registry.getElement(pluginId);
    if (!cv || !plugin) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    cv.width = 160;
    cv.height = 90;
    const frame = {
      ctx,
      stage: { width: 160, height: 90 },
      time: 1,
      localTime: 1,
      clipDuration: 4,
      assets: new AssetStore(),
      playing: false,
    } as FrameContext;
    try {
      plugin.draw(
        frame,
        { ...(plugin.defaults as object), ...props, width: 160, height: 90 } as never,
        { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1, anchor: "topLeft" }
      );
    } catch {
      // preview only
    }
  }, [pluginId, key, props]);
  return <canvas ref={ref} className="bg-preview" />;
}

export default function BackgroundsPanel({ onClose }: { onClose?: () => void }) {
  const [scope, setScope] = useState<BgScope>("all");
  const [rangeStart, setRangeStart] = useState<number | null>(null);
  const [rangeEnd, setRangeEnd] = useState<number | null>(null);
  const [solid, setSolid] = useState("#11111b");
  const [gradA, setGradA] = useState("#f43f5e");
  const [gradB, setGradB] = useState("#fbbf24");
  const [auroraA, setAuroraA] = useState("#181825");
  const [auroraB, setAuroraB] = useState("#94e2d5");
  const [auroraC, setAuroraC] = useState("#cba6f7");
  const [bubbleA, setBubbleA] = useState("#11111b");
  const [bubbleB, setBubbleB] = useState("#89dceb");
  const [starsA, setStarsA] = useState("#0b0b14");
  const [starsB, setStarsB] = useState("#cdd6f4");
  const project = useEditor((s) => s.project);
  const rev = useEditor((s) => s.rev);
  void rev;
  const media = (project?.assets ?? []).filter((a) => a.type === "image" || a.type === "video");
  const customBgs = listCustomBackgrounds();
  const snippets = listBgSnippets();
  const codeRef = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState<string>("");
  const [codeError, setCodeError] = useState<string | null>(null);

  const runCustomCode = (raw: string): void => {
    const result = saveBgSnippet(raw);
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
      const text = await file.text();
      runCustomCode(text);
    }
  };

  const deleteSnippet = (id: string): void => {
    removeBgSnippet(id);
    useEditor.setState((s) => ({ rev: s.rev + 1 }));
  };

  const apply = (input: {
    name: string;
    plugin: string;
    props: Record<string, unknown>;
    duration?: number;
  }): void => {
    const st = useEditor.getState();
    if (!st.project) return;
    const time = st.time;
    const start = scope === "range" ? (rangeStart ?? time) : time;
    const end = scope === "range" ? (rangeEnd ?? start + 4) : start + 4;
    st.applyBackground({
      ...input,
      scope,
      range: { start, end },
      props: { ...input.props, ...stageDims() },
    });
  };

  const applyMedia = (assetId: string, kind: "image" | "video"): void => {
    const st = useEditor.getState();
    const asset = st.project?.assets.find((a) => a.id === assetId);
    if (!asset) return;
    const meta = st.project!.meta;
    const aw = asset.width ?? 640;
    const ah = asset.height ?? 360;
    const cover = Math.max(meta.width / aw, meta.height / ah);
    apply({
      name: asset.name ?? kind,
      plugin: kind === "video" ? "video.basic" : "image.basic",
      props: { assetId: asset.id, width: Math.round(aw * cover), height: Math.round(ah * cover) },
      duration: kind === "video" ? asset.duration ?? 5 : undefined,
    });
  };

  return (
    <aside className="anim-panel text-panel">
      <div className="panel-head">
        <span>Background</span>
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
        <section className="anim-group">
          <header className="group-title">Apply to</header>
          <div className="grid-2">
            {(
              [
                ["all", "All"],
                ["selected", "Selected"],
                ["range", "Range"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                className={`seg-btn${scope === id ? " active" : ""}${id === "selected" ? "" : ""}`}
                onClick={() => setScope(id)}
              >
                {label}
              </button>
            ))}
          </div>
          {scope === "selected" && (
            <p className="anim-hint">Spans the selected clips' full extent.</p>
          )}
          {scope === "range" && (
            <div className="grid-2">
              <label className="field">
                <span>Start (s)</span>
                <input
                  type="number"
                  step={0.1}
                  min={0}
                  value={rangeStart ?? Math.max(0, useEditor.getState().time)}
                  onChange={(e) => setRangeStart(Math.max(0, Number(e.target.value) || 0))}
                />
              </label>
              <label className="field">
                <span>End (s)</span>
                <input
                  type="number"
                  step={0.1}
                  min={0}
                  value={rangeEnd ?? Math.max(0, useEditor.getState().time) + 4}
                  onChange={(e) => setRangeEnd(Math.max(0, Number(e.target.value) || 0))}
                />
              </label>
            </div>
          )}
        </section>

        <section className="anim-group">
          <header className="group-title">Solid</header>
          <div className="bg-swatches">
            {SOLIDS.map((c) => (
              <button
                key={c}
                className={`bg-swatch${solid === c ? " active" : ""}`}
                style={{ background: c }}
                title={c}
                onClick={() => setSolid(c)}
              />
            ))}
          </div>
          <ColorField label="Color" value={solid} onChange={setSolid} />
          <button
            className="seg-btn bg-apply"
            onClick={() =>
              apply({ name: "Solid background", plugin: "shape.rect", props: { fill: solid, radius: 0 } })
            }
          >
            Apply solid
          </button>
        </section>

        <section className="anim-group">
          <header className="group-title">Gradient</header>
          <div className="bg-grid">
            {GRADIENTS.map((g) => (
              <button
                key={g.id}
                className="bg-card"
                title={`Apply ${g.name}`}
                onClick={() =>
                  apply({
                    name: `${g.name} gradient`,
                    plugin: "bg.gradient",
                    props: { colorA: g.a, colorB: g.b, angle: g.angle, drift: 0, speed: 0.08 },
                  })
                }
              >
                <BgCanvasPreview
                  pluginId="bg.gradient"
                  props={{ colorA: g.a, colorB: g.b, angle: g.angle, drift: 0, speed: 0.08 }}
                />
                <span>{g.name}</span>
              </button>
            ))}
          </div>
          <ColorField label="From" value={gradA} onChange={setGradA} />
          <ColorField label="To" value={gradB} onChange={setGradB} />
          <button
            className="seg-btn bg-apply"
            onClick={() =>
              apply({
                name: "Custom gradient",
                plugin: "bg.gradient",
                props: { colorA: gradA, colorB: gradB, angle: 115, drift: 0, speed: 0.08 },
              })
            }
          >
            Apply gradient
          </button>
        </section>

        <section className="anim-group">
          <header className="group-title">Animated</header>
          <div className="bg-grid">
            <button
              className="bg-card"
              title="Apply Aurora"
              onClick={() =>
                apply({
                  name: "Aurora background",
                  plugin: "bg.aurora",
                  props: { colorA: auroraA, colorB: auroraB, colorC: auroraC, speed: 1 },
                })
              }
            >
              <BgCanvasPreview
                pluginId="bg.aurora"
                props={{ colorA: auroraA, colorB: auroraB, colorC: auroraC, speed: 1 }}
              />
              <span>Aurora</span>
            </button>
            <button
              className="bg-card"
              title="Apply Bubbles"
              onClick={() =>
                apply({
                  name: "Bubbles background",
                  plugin: "bg.bubbles",
                  props: { colorA: bubbleA, colorB: bubbleB, count: 40, speed: 1 },
                })
              }
            >
              <BgCanvasPreview
                pluginId="bg.bubbles"
                props={{ colorA: bubbleA, colorB: bubbleB, count: 40, speed: 1 }}
              />
              <span>Bubbles</span>
            </button>
            <button
              className="bg-card"
              title="Apply Starfield"
              onClick={() =>
                apply({
                  name: "Starfield background",
                  plugin: "bg.stars",
                  props: { colorA: starsA, colorB: starsB, count: 160, speed: 1 },
                })
              }
            >
              <BgCanvasPreview
                pluginId="bg.stars"
                props={{ colorA: starsA, colorB: starsB, count: 160, speed: 1 }}
              />
              <span>Starfield</span>
            </button>
            <button
              className="bg-card"
              title="Apply Gradient Drift"
              onClick={() =>
                apply({
                  name: "Gradient drift",
                  plugin: "bg.gradient",
                  props: { colorA: gradA, colorB: gradB, angle: 115, drift: 55, speed: 0.12 },
                })
              }
            >
              <BgCanvasPreview
                pluginId="bg.gradient"
                props={{ colorA: gradA, colorB: gradB, angle: 115, drift: 55, speed: 0.12 }}
              />
              <span>Drift</span>
            </button>
          </div>
          <div className="grid-2">
            <ColorField label="Aurora base" value={auroraA} onChange={setAuroraA} />
            <ColorField label="Aurora ribbons" value={auroraB} onChange={setAuroraB} />
            <ColorField label="Bubbles base" value={bubbleA} onChange={setBubbleA} />
            <ColorField label="Bubbles" value={bubbleB} onChange={setBubbleB} />
            <ColorField label="Stars base" value={starsA} onChange={setStarsA} />
            <ColorField label="Stars" value={starsB} onChange={setStarsB} />
          </div>
        </section>

        <section className="anim-group">
          <header className="group-title">Media</header>
          {media.length === 0 && (
            <p className="anim-hint">Import images or videos in the Media panel to use them here.</p>
          )}
          <div className="shape-grid">
            {media.map((a) => (
              <button
                key={a.id}
                className="shape-card"
                title={`Apply ${a.name ?? a.type}`}
                onClick={() => applyMedia(a.id, a.type === "video" ? "video" : "image")}
              >
                <img src={a.type === "image" ? a.src : undefined} alt={a.name ?? a.type} draggable={false} />
                {a.type === "video" && <span className="bg-video-tag">video</span>}
              </button>
            ))}
          </div>
        </section>

        {customBgs.length > 0 && (
          <section className="anim-group">
            <header className="group-title">My Backgrounds</header>
            <div className="bg-grid">
              {customBgs.map((bg) => (
                <button
                  key={bg.id}
                  className="bg-card"
                  title={`Apply ${bg.name}`}
                  onClick={() => apply({ name: bg.name, plugin: "bg.custom", props: { bgId: bg.id } })}
                >
                  <BgCanvasPreview pluginId="bg.custom" props={{ bgId: bg.id }} />
                  <span>{bg.name}</span>
                </button>
              ))}
            </div>
          </section>
        )}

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
            rows={7}
            spellCheck={false}
            placeholder="…or paste vedit.registerBackground({ id, name, draw }) code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <div className="grid-2">
            <button className="seg-btn" onClick={() => setCode(CUSTOM_TEMPLATE)}>
              Template
            </button>
            <button
              className="seg-btn"
              disabled={!code.trim()}
              title="Run now and keep for future boots"
              onClick={() => runCustomCode(code)}
            >
              Run &amp; save
            </button>
          </div>
          {codeError && <p className="plugins-error">{codeError}</p>}
          {snippets.length > 0 && (
            <ul className="bg-snippets">
              {snippets.map((s) => (
                <li key={s.id}>
                  <span>snippet {s.id.slice(-6)}</span>
                  <button
                    className="tstyle-del"
                    title="Delete snippet"
                    onClick={() => deleteSnippet(s.id)}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="anim-hint">
            Snippets persist and re-run at boot. Apply them from My Backgrounds.
          </p>
        </section>
      </div>
    </aside>
  );
}
