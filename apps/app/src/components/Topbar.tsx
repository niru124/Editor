import { useRef } from "react";
import { useEditor } from "../store";
import { importFiles, loadProjectFile } from "../lib/media";
import { resizeCanvas } from "../lib/render";

export default function Topbar() {
  const project = useEditor((s) => s.project);
  const fileRef = useRef<HTMLInputElement>(null);

  const metaText = project
    ? `${project.meta.name} — ${project.meta.width}x${project.meta.height} @ ${project.meta.fps}fps`
    : "";

  function save(): void {
    if (!project) return;
    const json = JSON.stringify(project, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${project.meta.name || "project"}.vproj`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (await loadProjectFile(file)) resizeCanvas();
  }

  return (
    <header className="topbar">
      <span className="brand">VEDIT</span>
      <span className="project-name">{metaText}</span>
      <span className="spacer" />
      <button onClick={() => fileRef.current?.click()}>Load .vproj</button>
      <button onClick={save}>Save .vproj</button>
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
