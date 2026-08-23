import { useEffect, useRef, useState } from "react";
import { useEditor } from "../store";
import { renderer } from "../lib/render";

interface Props {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
}

export default function StageView({ canvasRef }: Props) {
  const [dragOver, setDragOver] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  function selectAt(e: React.PointerEvent<HTMLCanvasElement>): void {
    const canvas = canvasRef.current;
    const project = useEditor.getState().project;
    if (!canvas || !project) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * project.meta.width;
    const y = ((e.clientY - rect.top) / rect.height) * project.meta.height;
    useEditor.getState().select(renderer.hitTest(project, useEditor.getState().time, x, y));
  }

  useEffect(() => {
    const onResize = () => window.dispatchEvent(new Event("vedit:resize"));
    const observer = new ResizeObserver(onResize);
    if (wrapRef.current) observer.observe(wrapRef.current);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={wrapRef}
      className={`stage-wrap${dragOver ? " drop-target" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.relatedTarget === null) setDragOver(false);
      }}
      onDrop={async (e) => {
        e.preventDefault();
        setDragOver(false);
        const files = Array.from(e.dataTransfer.files);
        if (files.length > 0) {
          const { importFiles } = await import("../lib/media.js");
          importFiles(files);
        }
      }}
    >
      <div className="stage-frame">
        <canvas
          id="stage"
          ref={canvasRef}
          onPointerDown={selectAt}
        />
      </div>
    </div>
  );
}
