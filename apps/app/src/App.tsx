import { useEffect, useRef, useState } from "react";
import Topbar from "./components/Topbar";
import MediaDock from "./components/MediaDock";
import PlaceholderPanel from "./components/PlaceholderPanel";
import CommandPalette from "./components/CommandPalette";
import IconRail from "./components/IconRail";
import StageView from "./components/StageView";
import Timeline from "./components/timeline/Timeline";
import { attachCanvas, resizeCanvas, startLoop } from "./lib/render";
import { importFiles, loadDemoProject } from "./lib/media";
import { useEditor } from "./store";

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const panel = useEditor((s) => s.activePanel);
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    if (canvasRef.current) attachCanvas(canvasRef.current);
    void loadDemoProject();
    startLoop();

    const onResize = () => resizeCanvas();
    window.addEventListener("resize", onResize);

    const onDragOver = (e: DragEvent) => {
      e.preventDefault();
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      if (e.defaultPrevented) return;
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (files.length > 0) {
        void importFiles(files);
      }
    };
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("drop", onDrop);

    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      const st = useEditor.getState();
      if (mod && !e.shiftKey && e.key.toLowerCase() === "z") {
        e.preventDefault();
        st.undo();
        return;
      }
      if ((mod && e.shiftKey && e.key.toLowerCase() === "z") || (mod && e.key.toLowerCase() === "y")) {
        e.preventDefault();
        st.redo();
        return;
      }
      if (mod && e.key.toLowerCase() === "d") {
        e.preventDefault();
        st.duplicateSelected();
        return;
      }
      if (e.key === "s" || e.key === "S") {
        st.splitSelected();
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        st.deleteSelected();
      }
      if (e.key === " ") {
        e.preventDefault();
        st.togglePlay();
      }
    };
    window.addEventListener("keydown", onKey);

    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <>
      <Topbar onOpenPalette={() => setPaletteOpen(true)} />
      <div className="middle">
        <IconRail active={panel} onSelect={(id) => useEditor.getState().setActivePanel(id)} />
        {panel === "media" ? (
          <MediaDock />
        ) : (
          <PlaceholderPanel panel={panel} />
        )}
        <StageView canvasRef={canvasRef} />
      </div>
      <Timeline />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </>
  );
}
