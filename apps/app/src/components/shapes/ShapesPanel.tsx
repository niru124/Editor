import { useEffect, useRef, useState } from "react";
import type { Asset } from "@vedit/schema";
import { SVG_SHAPES } from "@vedit/plugins-core";
import { useEditor } from "../../store";
import { renderer } from "../../lib/render";
import { importFiles } from "../../lib/media";
import { deleteElement, listElements, putElement, type StoredElement } from "../../lib/storage";
import { svgAspect, svgPreviewUrl, type CustomShape } from "../../lib/customShapes";

/**
 * Shapes panel (left bar): built-in vector shapes plus a permanent
 * "My SVGs" library — import .svg files or paste markup; stored in
 * localStorage and available in every project.
 */

const DEFAULT_FILL = "#cba6f7";

export default function ShapesPanel({ onClose }: { onClose?: () => void }) {
  const customShapes = useEditor((s) => s.customShapes);
  const rev = useEditor((s) => s.rev);
  void rev;
  const project = useEditor((s) => s.project);
  const pngAssets = (project?.assets ?? []).filter(
    (a) => a.type === "image" && (a.name ?? "").toLowerCase().endsWith(".png")
  );
  const fileRef = useRef<HTMLInputElement>(null);
  const pngRef = useRef<HTMLInputElement>(null);
  const [paste, setPaste] = useState("");
  const [pasteName, setPasteName] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [bookmarks, setBookmarks] = useState<StoredElement[]>([]);

  const refreshBookmarks = (): void => {
    void listElements("png").then(setBookmarks);
  };
  useEffect(() => {
    refreshBookmarks();
  }, [rev]);

  const bookmarkPng = async (asset: Asset): Promise<void> => {
    const ok = await putElement({
      id: `pngbm_${Math.random().toString(36).slice(2, 9)}`,
      name: asset.name ?? "PNG",
      kind: "png",
      dataUrl: asset.src,
      width: asset.width ?? 200,
      height: asset.height ?? 200,
      savedAt: Date.now(),
    });
    if (ok) {
      refreshBookmarks();
      setNotice(`Saved "${asset.name ?? "PNG"}" — available in every project.`);
    } else {
      setNotice("Could not save the bookmark.");
    }
  };

  const removeBookmark = async (id: string): Promise<void> => {
    await deleteElement(id);
    refreshBookmarks();
  };

  /** Place a bookmarked PNG: reuse the project asset with the same data, else import it. */
  const placeBookmark = async (b: StoredElement): Promise<void> => {
    const st = useEditor.getState();
    if (!st.project || !b.dataUrl) return;
    let asset: Asset | undefined = st.project.assets.find((a) => a.src === b.dataUrl);
    if (!asset) {
      asset = {
        id: `img_${Math.random().toString(36).slice(2, 9)}`,
        type: "image",
        src: b.dataUrl,
        name: b.name,
        width: b.width,
        height: b.height,
      };
      st.project.assets.push(asset);
      await renderer.assets.loadAsset(asset.id, "image", asset.src);
      st.bump();
    }
    st.addAssetClip(asset.id);
  };

  const addPng = (assetId: string): void => {
    const st = useEditor.getState();
    if (!st.project) return;
    st.addAssetClip(assetId);
  };

  const importPngs = async (files: FileList | null): Promise<void> => {
    if (!files || files.length === 0) return;
    const pngs = Array.from(files).filter((f) => f.type === "image/png" || f.name.toLowerCase().endsWith(".png"));
    if (pngs.length === 0) {
      setNotice("No PNG files selected.");
      return;
    }
    const created = await importFiles(pngs);
    setNotice(`Imported ${created.length} PNG${created.length === 1 ? "" : "s"} — click a card to drop it.`);
  };

  const addBuiltin = (id: string, name: string, path: string): void => {
    const st = useEditor.getState();
    if (!st.project) return;
    st.addShapeClip({
      name,
      props: { path, fill: DEFAULT_FILL, strokeWidth: 0, strokeOnly: false, width: 320, height: 320 },
    });
  };

  const addMarkup = (id: string, name: string, svg: string): void => {
    const st = useEditor.getState();
    if (!st.project) return;
    st.addShapeClip({
      name,
      props: {
        svg,
        fill: "",
        strokeWidth: 0,
        strokeOnly: false,
        width: 320,
        height: Math.max(16, Math.round(320 / svgAspect(svg))),
      },
    });
  };

  const addCustom = (shape: CustomShape): void => {
    const st = useEditor.getState();
    if (!st.project) return;
    const aspect = svgAspect(shape.svg);
    st.addShapeClip({
      name: shape.name,
      props: {
        svg: shape.svg,
        fill: "",
        width: 320,
        height: Math.max(16, Math.round(320 / aspect)),
      },
    });
  };

  const importSvgFiles = async (files: FileList | null): Promise<void> => {
    if (!files || files.length === 0) return;
    let added = 0;
    for (const file of Array.from(files)) {
      const text = await file.text();
      const name = file.name.replace(/\.svg$/i, "");
      if (useEditor.getState().addCustomShape(name, text)) added++;
    }
    setNotice(added > 0 ? `Imported ${added} SVG${added === 1 ? "" : "s"}.` : "No valid SVG files.");
  };

  const savePaste = (): void => {
    if (useEditor.getState().addCustomShape(pasteName || "Pasted SVG", paste)) {
      setPaste("");
      setPasteName("");
      setNotice("SVG saved to My SVGs.");
    } else {
      setNotice("That doesn't look like SVG markup (needs <svg>…</svg>).");
    }
  };

  return (
    <aside className="anim-panel text-panel">
      <div className="panel-head">
        <span>Shapes</span>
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
          <header className="group-title">Effects</header>
          <button
            className="seg-btn shape-import-btn"
            title="Add a rectangle that blurs everything beneath it (faces, logos…)"
            onClick={() =>
              useEditor.getState().addPluginClip({
                plugin: "effect.blurRegion",
                name: "Blur region",
                props: { width: 320, height: 180, blurType: "gaussian", blurAmount: 12, feather: 8 },
              })
            }
          >
            + Blur region
          </button>
          <p className="anim-hint">
            Blurs/pixelates whatever is beneath the box — move and resize it like any clip, tune it in
            the inspector.
          </p>
        </section>

        <section className="anim-group">
          <header className="group-title">Shapes</header>
          <div className="shape-grid">
            {SVG_SHAPES.map((s) => (
              <button
                key={s.id}
                className="shape-card"
                title={`Add ${s.name}`}
                onClick={() =>
                  s.svg ? addMarkup(s.id, s.name, s.svg) : addBuiltin(s.id, s.name, s.path!)
                }
              >
                {s.svg ? (
                  <img src={svgPreviewUrl(s.svg)} alt={s.name} draggable={false} />
                ) : (
                  <svg viewBox="0 0 100 100">
                    <path d={s.path!} fill={DEFAULT_FILL} />
                  </svg>
                )}
              </button>
            ))}
          </div>
        </section>

        {customShapes.length > 0 && (
          <section className="anim-group">
            <header className="group-title">My SVGs</header>
            <div className="shape-grid">
              {customShapes.map((s) => (
                <div key={s.id} className="custom-card shape-card-wrap">
                  <button
                    className="shape-card"
                    title={`Add ${s.name}`}
                    onClick={() => addCustom(s)}
                  >
                    <img src={svgPreviewUrl(s.svg)} alt={s.name} draggable={false} />
                  </button>
                  <button
                    className="tstyle-del"
                    title="Delete shape"
                    onClick={() => useEditor.getState().deleteCustomShape(s.id)}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="anim-group">
          <header className="group-title">Images (PNG)</header>
          <input
            ref={pngRef}
            type="file"
            accept=".png,image/png"
            multiple
            hidden
            onChange={(e) => {
              void importPngs(e.target.files);
              e.target.value = "";
            }}
          />
          <button className="seg-btn shape-import-btn" onClick={() => pngRef.current?.click()}>
            Import PNGs…
          </button>
          {pngAssets.length > 0 && (
            <div className="shape-grid">
              {pngAssets.map((a) => (
                <div key={a.id} className="custom-card shape-card-wrap">
                  <button
                    className="shape-card"
                    title={`Add ${a.name ?? "PNG"}`}
                    onClick={() => addPng(a.id)}
                  >
                    <img src={a.src} alt={a.name ?? "png"} draggable={false} />
                  </button>
                  <button
                    className="tstyle-del png-bookmark"
                    title="Bookmark permanently (available in every project)"
                    onClick={() => void bookmarkPng(a)}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M6 4h12v17l-6-4-6 4z" />
                    </svg>
                  </button>
                </div>
              ))}
            </div>
          )}
          <p className="anim-hint">
            {pngAssets.length > 0
              ? "Click to drop · bookmark icon saves it permanently below."
              : "Import PNGs, then bookmark the ones you want to keep forever."}
          </p>
        </section>

        {bookmarks.length > 0 && (
          <section className="anim-group">
            <header className="group-title">My PNGs (saved)</header>
            <div className="shape-grid">
              {bookmarks.map((b) => (
                <div key={b.id} className="custom-card shape-card-wrap">
                  <button
                    className="shape-card"
                    title={`Add ${b.name}`}
                    onClick={() => void placeBookmark(b)}
                  >
                    <img src={b.dataUrl} alt={b.name} draggable={false} />
                  </button>
                  <button
                    className="tstyle-del"
                    title="Remove bookmark"
                    onClick={() => void removeBookmark(b.id)}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="anim-group">
          <header className="group-title">Import SVGs</header>
          <input
            ref={fileRef}
            type="file"
            accept=".svg,image/svg+xml"
            multiple
            hidden
            onChange={(e) => {
              void importSvgFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <button className="seg-btn shape-import-btn" onClick={() => fileRef.current?.click()}>
            Import .svg files…
          </button>
          <textarea
            className="shape-paste"
            rows={4}
            placeholder="…or paste SVG markup here"
            spellCheck={false}
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
          />
          <div className="grid-2">
            <input
              className="shape-name"
              type="text"
              placeholder="Name (optional)"
              value={pasteName}
              onChange={(e) => setPasteName(e.target.value)}
            />
            <button className="seg-btn" disabled={!paste.trim()} onClick={savePaste}>
              Save SVG
            </button>
          </div>
          {notice && <p className="anim-hint">{notice}</p>}
        </section>

        <p className="anim-hint">
          Click a shape to drop it at the playhead — resize and recolor built-ins
          in Properties. Imported SVGs persist across reloads and projects;
          imported PNGs land in the media library with border + shadow controls.
        </p>
      </div>
    </aside>
  );
}
