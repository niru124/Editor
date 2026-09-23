import { useEffect, useRef, useState } from "react";
import {
  parseTemplate,
  SLOT_KIND_COLORS,
  templateFromProject,
  type TemplateDef,
  type TemplateSlot,
} from "../../lib/templates";
import { TEMPLATE_PRESETS } from "../../lib/templatePresets";
import { deleteElement, listElements, putElement, type StoredElement } from "../../lib/storage";
import { useEditor } from "../../store";

/**
 * Templates panel — predefined timeline layouts (background + ordered slots
 * for image/video/text/shapes with optional preset animations). Apply at the
 * playhead, save the current timeline as a reusable template, and keep a
 * cross-project "My templates" library (IndexedDB) with .vtemplate
 * import/export.
 */

function TemplatePreview({ def }: { def: TemplateDef }) {
  const bg = def.background;
  let bgStyle: React.CSSProperties = { background: "#11111b" };
  if (bg?.plugin === "bg.gradient") {
    const angle = Number(bg.props.angle ?? 115) - 90;
    bgStyle = {
      background: `linear-gradient(${angle}deg, ${String(bg.props.colorA ?? "#222")}, ${String(bg.props.colorB ?? "#555")})`,
    };
  } else if (bg?.props && typeof bg.props.fill === "string") {
    bgStyle = { background: String(bg.props.fill) };
  }
  return (
    <div className="tpl-preview" style={{ ...bgStyle, aspectRatio: `${def.width} / ${def.height}` }}>
      {def.slots.map((slot) => (
        <SlotRect key={slot.id} slot={slot} def={def} />
      ))}
    </div>
  );
}

function SlotRect({ slot, def }: { slot: TemplateSlot; def: TemplateDef }) {
  const color = SLOT_KIND_COLORS[slot.kind];
  const left = Math.max(0, ((slot.x - slot.width / 2) / def.width) * 100);
  const top = Math.max(0, ((slot.y - slot.height / 2) / def.height) * 100);
  const width = Math.min(100 - left, (slot.width / def.width) * 100);
  const height = Math.min(100 - top, (slot.height / def.height) * 100);
  return (
    <span
      className="tpl-slot"
      title={`${slot.name} (${slot.kind})`}
      style={{
        left: `${left}%`,
        top: `${top}%`,
        width: `${Math.max(width, 3)}%`,
        height: `${Math.max(height, 4)}%`,
        borderColor: color,
        background: `${color}30`,
      }}
    >
      {slot.kind === "text" ? <i style={{ background: color }} /> : null}
    </span>
  );
}

function templateCard(def: TemplateDef, onApply: () => void, actions?: React.ReactNode) {
  const withTransition = def.slots.filter((s) => s.transition).length;
  const withMotion = def.slots.filter((s) => s.keyframes && Object.keys(s.keyframes).length > 0).length;
  return (
    <div key={def.id} className="bg-card-wrap">
      <button className="bg-card tpl-card" title={`Apply "${def.name}" at the playhead`} onClick={onApply}>
        <TemplatePreview def={def} />
        <strong>{def.name}</strong>
        {def.description && <em>{def.description}</em>}
        <span className="tpl-meta">
          {def.slots.length} slots · {def.duration}s{def.background ? " · bg" : ""}
          {withTransition > 0 ? ` · ${withTransition} transition${withTransition === 1 ? "" : "s"}` : ""}
          {withMotion > 0 ? ` · ${withMotion} motion` : ""}
        </span>
      </button>
      {actions}
    </div>
  );
}

export default function TemplatesPanel({ onClose }: { onClose?: () => void }) {
  const [saved, setSaved] = useState<StoredElement[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const rev = useEditor((s) => s.rev);
  void rev;

  const refreshSaved = (): void => {
    void listElements("template").then(setSaved);
  };
  useEffect(() => {
    refreshSaved();
  }, [rev]);

  const apply = (def: TemplateDef): void => {
    const st = useEditor.getState();
    if (!st.project) return;
    st.applyTemplate(def);
    setNotice(`Applied "${def.name}" at the playhead — drop media onto placeholders to fill them.`);
  };

  const saveTimelineAsTemplate = async (): Promise<void> => {
    const st = useEditor.getState();
    const project = st.project;
    if (!project) return;
    if (project.tracks.every((t) => t.clips.length === 0)) {
      setNotice("Timeline is empty — nothing to save.");
      return;
    }
    const name = window.prompt("Template name", "My template")?.trim();
    if (!name) return;
    const def = templateFromProject(project, { name });
    if (!def) {
      setNotice("Could not derive a template from this timeline.");
      return;
    }
    const ok = await putElement({
      id: `tplbm_${Math.random().toString(36).slice(2, 9)}`,
      name,
      kind: "template",
      width: def.width,
      height: def.height,
      savedAt: Date.now(),
      template: { ...def, id: `tpl_${Math.random().toString(36).slice(2, 9)}`, name },
    });
    setNotice(ok ? `Saved "${name}" — available in every project.` : "Could not save the template.");
    refreshSaved();
  };

  const exportTemplate = (el: StoredElement): void => {
    if (!el.template) return;
    const blob = new Blob([JSON.stringify(el.template, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${el.name.replace(/[^\w-]+/g, "-").toLowerCase()}.vtemplate`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importTemplateFile = async (files: FileList | null): Promise<void> => {
    if (!files || files.length === 0) return;
    for (const file of Array.from(files)) {
      try {
        const def = parseTemplate(JSON.parse(await file.text()));
        if (!def) throw new Error("not a valid template");
        await putElement({
          id: `tplbm_${Math.random().toString(36).slice(2, 9)}`,
          name: def.name,
          kind: "template",
          width: def.width,
          height: def.height,
          savedAt: Date.now(),
          template: def,
        });
        setNotice(`Imported "${def.name}".`);
      } catch {
        setNotice(`"${file.name}" is not a valid .vtemplate file.`);
      }
    }
    refreshSaved();
  };

  const removeSaved = async (id: string): Promise<void> => {
    await deleteElement(id);
    refreshSaved();
  };

  const savedDefs = saved
    .map((el) => ({ el, def: el.template }))
    .filter((s): s is { el: StoredElement; def: TemplateDef } => !!s.def);

  const removeBtn = (title: string, onClick: () => void): React.ReactNode => (
    <button
      className="tstyle-del bg-bookmark"
      title={title}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      ×
    </button>
  );

  return (
    <aside className="anim-panel text-panel">
      <div className="panel-head">
        <span>Templates</span>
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
          <header className="group-title">Built-in layouts</header>
          <p className="anim-hint">Click to lay out a scene at the playhead. Media slots auto-fill from unused library assets or wait as placeholders.</p>
          <div className="bg-grid tpl-grid">
            {TEMPLATE_PRESETS.map((def) =>
              templateCard(def, () => apply({ ...structuredClone(def), id: `tpl_${Math.random().toString(36).slice(2, 9)}` }))
            )}
          </div>
        </section>

        {savedDefs.length > 0 && (
          <section className="anim-group">
            <header className="group-title">My templates</header>
            <div className="bg-grid tpl-grid">
              {savedDefs.map(({ el, def }) => (
                <div key={el.id} className="tpl-saved-wrap">
                  {templateCard(def, () => apply({ ...structuredClone(def), id: `tpl_${Math.random().toString(36).slice(2, 9)}` }))}
                  <button
                    className="tstyle-del bg-bookmark tpl-export"
                    title="Export as .vtemplate"
                    onClick={(e) => {
                      e.stopPropagation();
                      exportTemplate(el);
                    }}
                  >
                    ↓
                  </button>
                  {removeBtn("Remove saved template", () => void removeSaved(el.id))}
                </div>
              ))}
            </div>
            <p className="anim-hint">Saved templates persist across projects and reloads.</p>
          </section>
        )}

        <section className="anim-group">
          <header className="group-title">Create &amp; share</header>
          <div className="grid-2">
            <button className="seg-btn" title="Serialize the current timeline into a reusable template" onClick={() => void saveTimelineAsTemplate()}>
              Save timeline…
            </button>
            <button className="seg-btn" onClick={() => importRef.current?.click()}>
              Import .vtemplate…
            </button>
          </div>
          <input
            ref={importRef}
            type="file"
            accept=".vtemplate,.json,application/json"
            multiple
            hidden
            onChange={(e) => {
              void importTemplateFile(e.target.files);
              e.target.value = "";
            }}
          />
          <p className="anim-hint">
            Saving captures every clip as a slot — placement, text content, shape styling, any
            animations, plus applied transitions and motion paths — and a full-frame
            background when one exists on track 0.
          </p>
        </section>

        {notice && <p className="anim-hint">{notice}</p>}
      </div>
    </aside>
  );
}
