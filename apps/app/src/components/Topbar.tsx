import { useEffect, useRef, useState } from "react";
import { useEditor } from "../store";
import { loadProjectFile } from "../lib/media";
import { saveProjectFile } from "../lib/dialogs";
import { resizeCanvas } from "../lib/render";
import { saveCurrent } from "../App";
import AppliedStrip from "./AppliedStrip";
import ExportDialog from "./ExportDialog";
import ProjectSettingsDialog from "./ProjectSettingsDialog";

export const OPEN_EXPORT_EVENT = "vedit:open-export";
export const OPEN_SETTINGS_EVENT = "vedit:open-settings";

export function requestExportDialog(): void {
  window.dispatchEvent(new CustomEvent(OPEN_EXPORT_EVENT));
}

export function requestSettingsDialog(): void {
  window.dispatchEvent(new CustomEvent(OPEN_SETTINGS_EVENT));
}

export default function Topbar({ onOpenPalette }: { onOpenPalette: () => void }) {
  const project = useEditor((s) => s.project);
  const storageId = useEditor((s) => s.storageId);
  const fileRef = useRef<HTMLInputElement>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    const open = (): void => setExportOpen(true);
    const openSettings = (): void => setSettingsOpen(true);
    window.addEventListener(OPEN_EXPORT_EVENT, open);
    window.addEventListener(OPEN_SETTINGS_EVENT, openSettings);
    return () => {
      window.removeEventListener(OPEN_EXPORT_EVENT, open);
      window.removeEventListener(OPEN_SETTINGS_EVENT, openSettings);
    };
  }, []);

  const metaText = project
    ? `${project.meta.name} — ${project.meta.width}x${project.meta.height} @ ${project.meta.fps}fps`
    : "";

  async function onFile(e: React.ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (await loadProjectFile(file)) resizeCanvas();
  }

  return (
    <>
    <header className="topbar">
      <button title="Back to projects" onClick={() => useEditor.getState().setScreen("home")}>
        ‹ Projects
      </button>
      <span className="brand">VEDIT</span>
      <span className="project-name">
        {metaText}
        {storageId ? <em className="saved-dot"> · saved</em> : null}
      </span>
      <AppliedStrip />
      <span className="spacer" />
      <button className="palette-hint" onClick={onOpenPalette}>
        Search commands… <kbd>Ctrl K</kbd>
      </button>
      <button onClick={() => fileRef.current?.click()}>Open</button>
      <button onClick={() => setSettingsOpen(true)} disabled={!project} title="Project size, fps and background">
        Settings
      </button>
      <button onClick={() => setExportOpen(true)} disabled={!project} title="Export timeline as video">
        Export
      </button>
      <button className="primary" onClick={() => void saveCurrent()}>
        Save
      </button>
      <input
        type="file"
        accept=".vproj,.json"
        hidden
        ref={fileRef}
        onChange={(e) => void onFile(e)}
      />
    </header>
    {exportOpen && <ExportDialog onClose={() => setExportOpen(false)} />}
    {settingsOpen && project && <ProjectSettingsDialog onClose={() => setSettingsOpen(false)} />}
    </>
  );
}
