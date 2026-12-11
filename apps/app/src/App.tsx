import { useEffect, useRef, useState } from "react";
import Topbar from "./components/Topbar";
import MediaDock from "./components/MediaDock";
import VoiceoverPanel from "./components/voiceover/VoiceoverPanel";
import PlaceholderPanel from "./components/PlaceholderPanel";
import CommandPalette from "./components/CommandPalette";
import IconRail, { LABELS, type PanelId } from "./components/IconRail";
import StageView from "./components/StageView";
import RightDock from "./components/RightDock";
import Timeline from "./components/timeline/Timeline";
import HomeScreen from "./components/HomeScreen";
import AnimationsPanel from "./components/animations/AnimationsPanel";
import MotionPathPanel from "./components/motionpath/MotionPathPanel";
import TextPanel from "./components/text/TextPanel";
import ShapesPanel from "./components/shapes/ShapesPanel";
import BackgroundsPanel from "./components/backgrounds/BackgroundsPanel";
import TemplatesPanel from "./components/templates/TemplatesPanel";
import TransitionsPanel from "./components/transitions/TransitionsPanel";
import { attachCanvas, captureStageThumbnail, resizeCanvas, startLoop } from "./lib/render";
import { importFiles } from "./lib/media";
import { saveProjectToStorage } from "./lib/storage";
import { useEditor } from "./store";

export default function App() {
  const screen = useEditor((s) => s.screen);
  return screen === "home" ? <HomeScreen /> : <EditorScreen />;
}

function EditorScreen() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const panel = useEditor((s) => s.activePanel);
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    if (canvasRef.current) attachCanvas(canvasRef.current);
    startLoop();
    resizeCanvas();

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

    const autosave = useEditor.subscribe((s) => {
      if (s.screen !== "editor" || s.exporting || !s.storageId || !s.project) return;
      const id = s.storageId;
      window.clearTimeout(autosaveTimer);
      autosaveTimer = window.setTimeout(() => {
        const cur = useEditor.getState();
        // Stringifying a project with embedded media costs hundreds of MB;
        // never do it while an export needs that headroom.
        if (cur.exporting) return;
        if (cur.project && cur.storageId === id) {
          void captureStageThumbnail().then((thumb) =>
            saveProjectToStorage(cur.project!, id, thumb)
          );
        }
      }, 800);
    });

    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void saveCurrent();
        return;
      }
      if (mod && e.key.toLowerCase() === "e") {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent("vedit:open-export"));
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
      if ((e.key === "m" || e.key === "M") && !mod && !e.altKey) {
        st.addMarker(st.time);
        return;
      }
      if (e.key === "c" || e.key === "C") {
        st.toggleCropMode();
        return;
      }
      if (e.key === "p" || e.key === "P") {
        if (st.selectedClipId) st.togglePathTool();
        return;
      }
      if (e.key === "v" || e.key === "V") {
        st.setActivePanel("voiceover");
        st.setLeftPanelOpen(true);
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
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("drop", onDrop);
      window.removeEventListener("keydown", onKey);
      window.clearTimeout(autosaveTimer);
      const unsub = autosave as unknown as () => void;
      unsub();
    };
  }, []);

  return (
    <>
      <Topbar onOpenPalette={() => setPaletteOpen(true)} />
      <div className="middle">
        <IconRail active={panel} onSelect={(id) => useEditor.getState().setActivePanel(id)} />
        <LeftDock panel={panel} />
        <StageView canvasRef={canvasRef} />
        <RightDock />
      </div>
      <Timeline />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </>
  );
}

let autosaveTimer: number | undefined;

function LeftDock({ panel }: { panel: PanelId }) {
  const open = useEditor((s) => s.leftPanelOpen);
  const close = () => useEditor.getState().setLeftPanelOpen(false);
  const openFn = () => useEditor.getState().setLeftPanelOpen(true);

  if (!open) {
    return (
      <button className="dock-strip left-strip" title={`Show ${LABELS[panel]} panel`} onClick={openFn}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
          <path d="M9 6l6 6-6 6" />
        </svg>
        <span>{LABELS[panel]}</span>
      </button>
    );
  }

  if (panel === "media") return <MediaDock onClose={close} />;
  if (panel === "voiceover") return <VoiceoverPanel onClose={close} />;
  if (panel === "templates") return <TemplatesPanel onClose={close} />;
  if (panel === "animations") return <AnimationsPanel onClose={close} />;
  if (panel === "motion") return <MotionPathPanel onClose={close} />;
  if (panel === "text") return <TextPanel onClose={close} />;
  if (panel === "shape") return <ShapesPanel onClose={close} />;
  if (panel === "backgrounds") return <BackgroundsPanel onClose={close} />;
  if (panel === "transitions") return <TransitionsPanel onClose={close} />;
  return <PlaceholderPanel panel={panel} onClose={close} />;
}

export async function saveCurrent(): Promise<void> {
  const st = useEditor.getState();
  if (!st.project) return;
  const id = st.storageId ?? `proj_${Math.random().toString(36).slice(2, 9)}`;
  const thumb = await captureStageThumbnail();
  if (await saveProjectToStorage(st.project, id, thumb)) {
    st.markStored(id);
  }
  const { saveProjectFile } = await import("./lib/dialogs");
  await saveProjectFile();
}
