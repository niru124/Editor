import { useEditor } from "../../store";
import { TEXT_CATEGORIES, TEXT_PRESETS, type TextPreset } from "../../lib/textStyles";
import TextStyleBuilder from "./TextStyleBuilder";

export default function TextPanel({ onClose }: { onClose?: () => void }) {
  const selectedClipId = useEditor((s) => s.selectedClipId);
  const project = useEditor((s) => s.project);
  const customStyles = useEditor((s) => s.customStyles);
  const builderOpen = useEditor((s) => s.textBuilderOpen);
  const selectedIsText = !!(
    selectedClipId &&
    project?.tracks
      .flatMap((t) => t.clips)
      .some((c) => c.id === selectedClipId && c.plugin === "text.basic")
  );

  const addPreset = (p: TextPreset): void => {
    const st = useEditor.getState();
    if (!st.project) return;
    st.addStyledText(p.id);
  };

  return (
    <aside className="anim-panel text-panel">
      <div className="panel-head">
        <span>Text</span>
        <span className="panel-head-actions">
          <button
            className="dock-collapse"
            title="New style from scratch"
            onClick={() => useEditor.getState().setTextBuilderOpen(true)}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>
          <button
            className="dock-collapse"
            title={
              selectedIsText
                ? "Save selected text's look to My Styles"
                : "Select a text clip to save its style"
            }
            disabled={!selectedIsText}
            onClick={() => selectedClipId && useEditor.getState().saveCustomStyle(selectedClipId)}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <path d="M6 4h12v17l-6-4-6 4z" />
              <path d="M12 8v5M9.5 10.5h5" />
            </svg>
          </button>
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
        {customStyles.length > 0 && (
          <section className="anim-group">
            <header className="group-title">My Styles</header>
            <div className="tstyle-grid">
              {customStyles.map((p) => (
                <div key={p.id} className="custom-card">
                  <button
                    className="tstyle-card"
                    title={`Add "${p.name}" text`}
                    onClick={() => addPreset(p)}
                  >
                    <span
                      className="tstyle-preview"
                      style={{ ...p.preview, fontSize: Math.min(22, (p.preview.fontSize as number) ?? 20) }}
                    >
                      {p.name}
                    </span>
                  </button>
                  <button
                    className="tstyle-del"
                    title="Delete style"
                    onClick={() => useEditor.getState().deleteCustomStyle(p.id)}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
        {TEXT_CATEGORIES.map((cat) => (
          <section key={cat} className="anim-group">
            <header className="group-title">{cat}</header>
            <div className="tstyle-grid">
              {TEXT_PRESETS.filter((p) => p.category === cat).map((p) => (
                <button
                  key={p.id}
                  className="tstyle-card"
                  title={`Add "${p.name}" text`}
                  onClick={() => addPreset(p)}
                >
                  <span
                    className="tstyle-preview"
                    style={{ ...p.preview, fontSize: Math.min(22, (p.preview.fontSize as number) ?? 20) }}
                  >
                    {p.name}
                  </span>
                </button>
              ))}
            </div>
          </section>
        ))}
        <p className="anim-hint">
          Click a style to drop it at the playhead — edit the words in Properties.
          Compose new looks with + (from scratch) or bookmark a text clip's style.
        </p>
      </div>
      {builderOpen && <TextStyleBuilder />}
    </aside>
  );
}
