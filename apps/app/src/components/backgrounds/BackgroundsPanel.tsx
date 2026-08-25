import { useEffect, useRef, useState } from "react";
import { AssetStore, type FrameContext } from "@vedit/engine";
import { listCustomBackgrounds } from "@vedit/plugins-core";
import { registry, renderer } from "../../lib/render";
import {
  saveBgSnippet,
} from "../../lib/userPlugins";
import { deleteElement, listElements, putElement, type StoredElement } from "../../lib/storage";
import { useEditor } from "../../store";
import { ColorField } from "../ColorPicker";
import { BG_SAMPLES } from "../../lib/bgSamples";
import type { BgScope } from "../../lib/backgrounds";

/**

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

function payload_plugin(el: StoredElement): string {
  return el.payload?.plugin ?? "";
}

function SavedBgPreview({ el }: { el: StoredElement }) {
  const payload = el.payload;
  if (!payload) return null;
  if (payload.plugin === "image.basic" && el.dataUrl) {
    return <img className="bg-preview" src={el.dataUrl} alt="" draggable={false} />;
  }
  if (payload.plugin === "video.basic") {
    return (
      <div className="bg-preview bg-preview-video">
        <span>video</span>
      </div>
    );
  }
  if (payload.plugin === "shape.rect") {
    return <div className="bg-preview" style={{ background: String(payload.props.fill ?? "#000000") }} />;
  }
  return <BgCanvasPreview pluginId={payload.plugin} props={payload.props} />;
}

export default function BackgroundsPanel({ onClose }: { onClose?: () => void }) {
  const [scope, setScope] = useState<BgScope>("range");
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
  const [saved, setSaved] = useState<StoredElement[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const refreshSaved = (): void => {
    void listElements("background").then(setSaved);
  };
  useEffect(() => {
    refreshSaved();
  }, [rev]);

  /** Persist a background recipe permanently (cross-project). */
  const bookmarkBg = async (
    name: string,
    plugin: string,
    props: Record<string, unknown>,
    dataUrl?: string
  ): Promise<void> => {
    const meta = stageDims();
    const ok = await putElement({
      id: `bgbm_${Math.random().toString(36).slice(2, 9)}`,
      name,
      kind: "background",
      dataUrl,
      width: meta.width,
      height: meta.height,
      savedAt: Date.now(),
      payload: { plugin, props },
    });
    if (ok) {
      refreshSaved();
      setNotice(`Saved "${name}" — available in every project.`);
    } else {
      setNotice("Could not save the background.");
    }
  };

  /** Apply a saved background; media recipes re-import their image/video first. */
  const applySaved = async (el: StoredElement): Promise<void> => {
    const payload = el.payload;
    if (!payload) return;
    if (payload.plugin === "image.basic" || payload.plugin === "video.basic") {
      const st = useEditor.getState();
      if (!st.project || !el.dataUrl) return;
      let asset = st.project.assets.find((a) => a.src === el.dataUrl);
      if (!asset) {
        asset = {
          id: `${payload.plugin === "video.basic" ? "vid" : "img"}_${Math.random().toString(36).slice(2, 9)}`,
          type: payload.plugin === "video.basic" ? "video" : "image",
          src: el.dataUrl,
          name: el.name,
          width: el.width,
          height: el.height,
        };
        st.project.assets.push(asset);
        await renderer.assets.loadAsset(asset.id, asset.type, asset.src);
        st.bump();
      }
      const meta = st.project.meta;
      const aw = asset.width ?? 640;
      const ah = asset.height ?? 360;
      const cover = Math.max(meta.width / aw, meta.height / ah);
      apply({
        name: el.name,
        plugin: payload.plugin,
        props: { assetId: asset.id, width: Math.round(aw * cover), height: Math.round(ah * cover) },
        duration: payload.plugin === "video.basic" ? asset.duration ?? 5 : undefined,
      });
      return;
    }
    apply({ name: el.name, plugin: payload.plugin, props: payload.props });
  };

  const removeSaved = async (id: string): Promise<void> => {
    await deleteElement(id);
    refreshSaved();
  };

  const bookmarkBtn = (title: string, onClick: () => void): React.ReactNode => (
    <button className="tstyle-del bg-bookmark" title={title} onClick={(e) => { e.stopPropagation(); onClick(); }}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 4h12v17l-6-4-6 4z" />
      </svg>
    </button>
  );

  /** Drag starter: drop the card on the timeline to place a background segment there. */
  const dragStartBg = (
    name: string,
    plugin: string,
    props: Record<string, unknown>,
    duration?: number
  ) => (e: React.DragEvent): void => {
    e.dataTransfer.setData(
      "application/x-vedit-bg",
      JSON.stringify({ name, plugin, props, duration })
    );
    e.dataTransfer.effectAllowed = "copy";
  };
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
          <div className="grid-2">
            <button
              className="seg-btn bg-apply"
              onClick={() =>
                apply({ name: "Solid background", plugin: "shape.rect", props: { fill: solid, radius: 0 } })
              }
            >
              Apply solid
            </button>
            <button
              className="seg-btn bg-apply"
              title="Bookmark this solid permanently"
              onClick={() => void bookmarkBg("Solid background", "shape.rect", { fill: solid, radius: 0 })}
            >
              Bookmark
            </button>
          </div>
        </section>

        <section className="anim-group">
          <header className="group-title">Gradient</header>
          <div className="bg-grid">
            {GRADIENTS.map((g) => (
              <div key={g.id} className="bg-card-wrap">
                <button
                  className="bg-card"
                  draggable
                  onDragStart={dragStartBg(
                    `${g.name} gradient`,
                    "bg.gradient",
                    { colorA: g.a, colorB: g.b, angle: g.angle, drift: 0, speed: 0.08 }
                  )}
                  title={`Apply ${g.name} (drag to timeline)`}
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
                {bookmarkBtn(
                  `Bookmark ${g.name}`,
                  () =>
                    void bookmarkBg(
                      `${g.name} gradient`,
                      "bg.gradient",
                      { colorA: g.a, colorB: g.b, angle: g.angle, drift: 0, speed: 0.08 }
                    )
                )}
              </div>
            ))}
          </div>
          <ColorField label="From" value={gradA} onChange={setGradA} />
          <ColorField label="To" value={gradB} onChange={setGradB} />
          <div className="grid-2">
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
            <button
              className="seg-btn bg-apply"
              title="Bookmark this gradient permanently"
              onClick={() =>
                void bookmarkBg("Custom gradient", "bg.gradient", {
                  colorA: gradA, colorB: gradB, angle: 115, drift: 0, speed: 0.08,
                })
              }
            >
              Bookmark
            </button>
          </div>
        </section>

        <section className="anim-group">
          <header className="group-title">Animated</header>
          <div className="bg-grid">
            <div className="bg-card-wrap">
            <button
              className="bg-card"
              draggable
              onDragStart={dragStartBg("Aurora", "bg.aurora", { colorA: auroraA, colorB: auroraB, colorC: auroraC, speed: 1 })}
              title="Apply Aurora (drag to timeline)"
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
            {bookmarkBtn("Bookmark Aurora", () =>
              void bookmarkBg("Aurora background", "bg.aurora", { colorA: auroraA, colorB: auroraB, colorC: auroraC, speed: 1 })
            )}
            </div>
            <div className="bg-card-wrap">
            <button
              className="bg-card"
              draggable
              onDragStart={dragStartBg("Bubbles", "bg.bubbles", { colorA: bubbleA, colorB: bubbleB, count: 40, speed: 1 })}
              title="Apply Bubbles (drag to timeline)"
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
            {bookmarkBtn("Bookmark Bubbles", () =>
              void bookmarkBg("Bubbles background", "bg.bubbles", { colorA: bubbleA, colorB: bubbleB, count: 40, speed: 1 })
            )}
            </div>
            <div className="bg-card-wrap">
            <button
              className="bg-card"
              draggable
              onDragStart={dragStartBg("Starfield", "bg.stars", { colorA: starsA, colorB: starsB, count: 160, speed: 1 })}
              title="Apply Starfield (drag to timeline)"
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
            {bookmarkBtn("Bookmark Starfield", () =>
              void bookmarkBg("Starfield background", "bg.stars", { colorA: starsA, colorB: starsB, count: 160, speed: 1 })
            )}
            </div>
            <div className="bg-card-wrap">
            <button
              className="bg-card"
              draggable
              onDragStart={dragStartBg("Gradient Drift", "bg.gradient", { colorA: gradA, colorB: gradB, angle: 115, drift: 55, speed: 0.12 })}
              title="Apply Gradient Drift (drag to timeline)"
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
            {bookmarkBtn("Bookmark Gradient Drift", () =>
              void bookmarkBg("Gradient drift", "bg.gradient", { colorA: gradA, colorB: gradB, angle: 115, drift: 55, speed: 0.12 })
            )}
            </div>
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
              <div key={a.id} className="custom-card shape-card-wrap">
                <button
                  className="shape-card"
                  draggable
                  onDragStart={(e) => {
                    const meta = stageDims();
                    const aw = a.width ?? 640;
                    const ah = a.height ?? 360;
                    const cover = Math.max(meta.width / aw, meta.height / ah);
                    e.dataTransfer.setData(
                      "application/x-vedit-bg",
                      JSON.stringify({
                        name: a.name ?? (a.type === "video" ? "Video background" : "Image background"),
                        plugin: a.type === "video" ? "video.basic" : "image.basic",
                        props: { assetId: a.id, width: Math.round(aw * cover), height: Math.round(ah * cover) },
                        duration: a.type === "video" ? a.duration ?? 5 : undefined,
                      })
                    );
                    e.dataTransfer.effectAllowed = "copy";
                  }}
                  title={`Apply ${a.name ?? a.type} (drag to timeline)`}
                  onClick={() => applyMedia(a.id, a.type === "video" ? "video" : "image")}
                >
                  <img src={a.type === "image" ? a.src : undefined} alt={a.name ?? a.type} draggable={false} />
                  {a.type === "video" && <span className="bg-video-tag">video</span>}
                </button>
                {bookmarkBtn(
                  `Bookmark ${a.name ?? a.type}`,
                  () => {
                    const meta = stageDims();
                    return void bookmarkBg(
                      a.name ?? (a.type === "video" ? "Video background" : "Image background"),
                      a.type === "video" ? "video.basic" : "image.basic",
                      { width: meta.width, height: meta.height },
                      a.src
                    );
                  }
                )}
              </div>
            ))}
          </div>
        </section>

        {customBgs.length > 0 && (
          <section className="anim-group">
            <header className="group-title">My Backgrounds</header>
            <div className="bg-grid">
              {customBgs.map((bg) => (
                <div key={bg.id} className="bg-card-wrap">
                  <button
                    className="bg-card"
                    draggable
                    onDragStart={dragStartBg(bg.name, "bg.custom", { bgId: bg.id })}
                    title={`Apply ${bg.name} (drag to timeline)`}
                    onClick={() => apply({ name: bg.name, plugin: "bg.custom", props: { bgId: bg.id } })}
                  >
                    <BgCanvasPreview pluginId="bg.custom" props={{ bgId: bg.id }} />
                    <span>{bg.name}</span>
                  </button>
                  {bookmarkBtn("Bookmark this code background", () =>
                    void bookmarkBg(bg.name, "bg.custom", { bgId: bg.id })
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {saved.length > 0 && (
          <section className="anim-group">
            <header className="group-title">Saved backgrounds</header>
            <div className="bg-grid">
              {saved.map((el) => (
                <div key={el.id} className="bg-card-wrap">
                  <button
                    className="bg-card"
                    draggable={!!el.payload && payload_plugin(el) !== "image.basic" && payload_plugin(el) !== "video.basic"}
                    onDragStart={(e) => {
                      if (!el.payload) return;
                      dragStartBg(el.name, el.payload.plugin, el.payload.props)(e);
                    }}
                    title={`Apply ${el.name}${el.payload && payload_plugin(el) !== "image.basic" && payload_plugin(el) !== "video.basic" ? " (drag to timeline)" : ""}`}
                    onClick={() => void applySaved(el)}
                  >
                    <SavedBgPreview el={el} />
                    <span>{el.name}</span>
                  </button>
                  <button
                    className="tstyle-del bg-bookmark"
                    title="Remove saved background"
                    onClick={(e) => {
                      e.stopPropagation();
                      void removeSaved(el.id);
                    }}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
            <p className="anim-hint">Bookmarked backgrounds persist across projects and reloads.</p>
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
            <label className="field">
              <span>Samples</span>
              <select
                value=""
                onChange={(e) => {
                  const sample = BG_SAMPLES.find((s) => s.id === e.target.value);
                  if (sample) {
                    setCode(sample.code);
                    setCodeError(null);
                  }
                }}
              >
                <option value="">Load a sample…</option>
                {BG_SAMPLES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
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
          <p className="anim-hint">
            Snippets persist and re-run at boot — registered backgrounds appear in My Backgrounds.
          </p>
        </section>

        {notice && <p className="anim-hint">{notice}</p>}
      </div>
    </aside>
  );
}
