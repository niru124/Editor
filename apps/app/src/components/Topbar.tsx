import { useRef } from "react";
import { useEditor } from "../store";
import { loadProjectFile } from "../lib/media";
import { saveProjectFile } from "../lib/dialogs";
import { resizeCanvas } from "../lib/render";
import { saveCurrent } from "../App";
import AppliedStrip from "./AppliedStrip";

export default function Topbar({ onOpenPalette }: { onOpenPalette: () => void }) {
  const project = useEditor((s) => s.project);
  const storageId = useEditor((s) => s.storageId);
  const fileRef = useRef<HTMLInputElement>(null);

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
  );
}
