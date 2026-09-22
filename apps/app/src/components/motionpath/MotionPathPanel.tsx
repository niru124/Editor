import { useMemo, useRef, useState } from "react";
import { listCustomMotionPaths, type CustomMotionPath } from "@vedit/plugins-core";
import { useEditor } from "../../store";
import {
  listMotionPathSnippets,
  removeMotionPathSnippet,
  saveMotionPathSnippet,
} from "../../lib/userPlugins";
import { sanitizePathKeys } from "../../lib/motionPath";
import { MOTION_PATH_SAMPLES } from "../../lib/motionPathSamples";
import MotionPathPreview from "./MotionPathPreview";
import MotionPathSection from "./MotionPathSection";

/**
 * Left-sidebar Motion Path panel (rail icon): presets, waypoint breakpoints
 * and per-segment movement styles for the selected clip, plus a Custom
 * (code) section where users author path presets with JavaScript. Saved
 * snippets persist across projects. The path itself is drawn and edited on
 * the canvas overlay.
 */
export default function MotionPathPanel({ onClose }: { onClose?: () => void }) {
  const project = useEditor((s) => s.project);
  const selectedClipId = useEditor((s) => s.selectedClipId);
  const rev = useEditor((s) => s.rev);
  void rev;
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [applyError, setApplyError] = useState<string | null>(null);
  const codeRef = useRef<HTMLInputElement>(null);

  const clip = selectedClipId
    ? project?.tracks.flatMap((t) => t.clips).find((c) => c.id === selectedClipId) ?? null
    : null;
  const st = useEditor.getState();
  const userPaths = listCustomMotionPaths();

  function applyUserPath(def: CustomMotionPath): void {
    if (!clip || !project) return;
    try {
      const keys = sanitizePathKeys(
        def.build(clip.transform.x, clip.transform.y, clip.duration, project.meta.width, project.meta.height),
        clip.duration
      );
      st.setPathKeys(clip.id, keys);
      setApplyError(null);
    } catch (e) {
      setApplyError(e instanceof Error ? e.message : String(e));
    }
  }

  /** Delete a bookmarked path preset from its owning snippet, with confirmation. */
  function deleteUserPath(id: string, label: string): void {
    const owning = listMotionPathSnippets().find((s) =>
      new RegExp(`id\\s*:\\s*["']${id}["']`).test(s.code)
    );
    if (!owning) {
      window.alert(
        `"${label}" is registered by plugin code (vedit.plugins.js or the plugins editor) — remove it there instead.`
      );
      return;
    }
    if (
      !window.confirm(
        `Really delete the motion path "${label}"?\n\nIt disappears from the panel, but clips already using it keep their baked-in waypoints.`
      )
    ) {
      return;
    }
    removeMotionPathSnippet(owning.id);
    useEditor.setState((s) => ({ rev: s.rev + 1 }));
  }

  function runCustomCode(raw: string): void {
    if (!raw.trim()) return;
    const result = saveMotionPathSnippet(raw);
    if (result.ok) {
      setCode("");
      setCodeError(null);
      useEditor.setState((s) => ({ rev: s.rev + 1 }));
    } else {
      setCodeError(result.error ?? "Unknown error");
    }
  }

  function uploadCustomCode(files: FileList | null): void {
    if (!files || files.length === 0) return;
    void (async () => {
      for (const file of Array.from(files)) {
        runCustomCode(await file.text());
      }
    })();
  }

  return (
    <aside className="anim-panel">
      <div className="panel-head">
        <span>Motion Path</span>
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

      <div className="anim-scroll">
        <div className="mp-panel-body">
          {!clip ? (
            <p className="anim-empty">Select a clip on the timeline or canvas to draw its motion path.</p>
          ) : clip.plugin === "audio.basic" ? (
            <p className="anim-empty">Motion paths move visual clips — audio clips have no position.</p>
          ) : (
            <>
              <p className="mp-clip-name">{clip.name ?? clip.plugin}</p>
              <MotionPathSection clip={clip} />
            </>
          )}

          {userPaths.length > 0 && (
            <section className="anim-group">
              <header className="group-title">Saved paths</header>
              <div className="bg-grid tr-grid">
                {userPaths.map((p) => (
                  <SavedPathCard
                    key={p.id}
                    def={p}
                    disabled={!clip || clip.plugin === "audio.basic"}
                    onApply={() => applyUserPath(p)}
                    onDelete={() => deleteUserPath(p.id, p.name)}
                  />
                ))}
              </div>
              {applyError && <p className="plugins-error">{applyError}</p>}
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
              rows={9}
              spellCheck={false}
              placeholder="…or paste vedit.registerMotionPath({ id, name, build }) code — pick a Samples example below to start"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
            <button
              className="seg-btn"
              disabled={!code.trim()}
              title="Run now and keep for all projects"
              onClick={() => runCustomCode(code)}
            >
              Run &amp; save
            </button>
            <label className="field">
              <span>Samples</span>
              <select
                value=""
                onChange={(e) => {
                  const sample = MOTION_PATH_SAMPLES.find((s) => s.id === e.target.value);
                  if (sample) {
                    setCode(sample.code);
                    setCodeError(null);
                  }
                  e.target.value = "";
                }}
              >
                <option value="">Load an example…</option>
                {MOTION_PATH_SAMPLES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            {codeError && <p className="plugins-error">{codeError}</p>}
            <p className="anim-hint">
              build(baseX, baseY, duration, stageW, stageH) returns waypoints
              [{`{ t, x, y, easing? }`}]. Saved snippets persist across projects —
              hover a saved path to delete its bookmark.
            </p>
          </section>
        </div>
      </div>
    </aside>
  );
}

/** Saved-path card with a live looping preview, like an animation card. */
function SavedPathCard({
  def,
  disabled,
  onApply,
  onDelete,
}: {
  def: CustomMotionPath;
  disabled: boolean;
  onApply: () => void;
  onDelete: () => void;
}) {
  const project = useEditor((s) => s.project);
  const stageW = project?.meta.width ?? 1280;
  const stageH = project?.meta.height ?? 720;
  const keys = useMemo(() => {
    try {
      return def
        .build(stageW / 2, stageH / 2, 2, stageW, stageH)
        .map((k) => ({ t: k.t, x: k.x, y: k.y, easing: k.easing ?? "linear" }));
    } catch {
      return [];
    }
  }, [def, stageW, stageH]);

  return (
    <div className="tr-card-wrap">
      <button
        className={`bg-card tr-card${disabled ? " disabled" : ""}`}
        disabled={disabled}
        title={def.desc ? `${def.name} — ${def.desc}` : `${def.name} (your code — saved across projects)`}
        onClick={onApply}
      >
        <MotionPathPreview
          className="tr-preview"
          keys={keys}
          stageW={stageW}
          stageH={stageH}
          duration={2}
        />
        <strong>{def.name}</strong>
      </button>
      <button
        className="tstyle-del bg-bookmark"
        title={`Delete "${def.name}" (removes its saved code)`}
        onClick={(e) => {
          e.stopPropagation();
          onDelete();
        }}
      >
        ×
      </button>
    </div>
  );
}
