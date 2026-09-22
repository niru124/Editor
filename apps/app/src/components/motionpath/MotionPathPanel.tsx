import { useEditor } from "../../store";
import MotionPathSection from "./MotionPathSection";

/**
 * Left-sidebar Motion Path panel (rail icon): presets, waypoint breakpoints
 * and per-segment movement styles for the selected clip. The path itself is
 * drawn and edited on the canvas overlay.
 */
export default function MotionPathPanel({ onClose }: { onClose?: () => void }) {
  const project = useEditor((s) => s.project);
  const selectedClipId = useEditor((s) => s.selectedClipId);
  const rev = useEditor((s) => s.rev);
  void rev;

  const clip = selectedClipId
    ? project?.tracks.flatMap((t) => t.clips).find((c) => c.id === selectedClipId) ?? null
    : null;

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
        </div>
      </div>
    </aside>
  );
}
