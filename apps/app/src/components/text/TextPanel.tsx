import { useEditor } from "../../store";
import { TEXT_CATEGORIES, TEXT_PRESETS } from "../../lib/textStyles";

export default function TextPanel({ onClose }: { onClose?: () => void }) {
  return (
    <aside className="anim-panel text-panel">
      <div className="panel-head">
        <span>Text</span>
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
        {TEXT_CATEGORIES.map((cat) => (
          <section key={cat} className="anim-group">
            <header className="group-title">{cat}</header>
            <div className="tstyle-grid">
              {TEXT_PRESETS.filter((p) => p.category === cat).map((p) => (
                <button
                  key={p.id}
                  className="tstyle-card"
                  title={`Add "${p.name}" text`}
                  onClick={() => {
                    const st = useEditor.getState();
                    if (!st.project) return;
                    st.addStyledText(p.id);
                  }}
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
          Per-text animations arrive in a later iteration.
        </p>
      </div>
    </aside>
  );
}
