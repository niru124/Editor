import { useEffect, useRef } from "react";
import Topbar from "./components/Topbar";
import MediaDock from "./components/MediaDock";
import StageView from "./components/StageView";
import Timeline from "./components/timeline/Timeline";
import { attachCanvas, resizeCanvas, startLoop } from "./lib/render";
import { importFiles, loadDemoProject } from "./lib/media";
import { useEditor } from "./store";

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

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
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "Delete" || e.key === "Backspace") {
        useEditor.getState().deleteSelected();
      }
      if (e.key === " ") {
        e.preventDefault();
        useEditor.getState().togglePlay();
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
      <Topbar />
      <div className="middle">
        <MediaDock />
        <StageView canvasRef={canvasRef} />
      </div>
      <Timeline />
    </>
  );
}
