import { useRef, useState } from "react";
import { SVG_SHAPES } from "@vedit/plugins-core";
import { useEditor } from "../../store";
import { svgAspect, svgPreviewUrl, type CustomShape } from "../../lib/customShapes";

/**
 * Shapes panel (left bar): built-in vector shapes plus a permanent
 * "My SVGs" library — import .svg files or paste markup; stored in
 * localStorage and available in every project.
 */

const DEFAULT_FILL = "#cba6f7";

export default function ShapesPanel({ onClose }: { onClose?: () => void }) {
  const customShapes = useEditor((s) => s.customShapes);
  const fileRef = useRef<HTMLInputElement>(null);
  const [paste, setPaste] = useState("");
  const [pasteName, setPasteName] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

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

  const importFiles = async (files: FileList | null): Promise<void> => {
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
          <header className="group-title">Import SVGs</header>
          <input
            ref={fileRef}
            type="file"
            accept=".svg,image/svg+xml"
            multiple
            hidden
            onChange={(e) => {
              void importFiles(e.target.files);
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
          in Properties. Imported SVGs persist across reloads and projects.
        </p>
      </div>
    </aside>
  );
}
