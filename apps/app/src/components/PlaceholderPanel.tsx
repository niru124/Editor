import type { PanelId } from "./IconRail";
import { LABELS } from "./IconRail";

const DESCRIPTIONS: Record<Exclude<PanelId, "media" | "templates" | "effects">, string> = {
  animations: "Presets, mouse recording and a curve graph editor.",
  motion: "Canvas motion paths with waypoints and movement styles.",
  voiceover: "Record narration straight onto the timeline.",
  text: "Preset title styles, animated captions and typography controls.",
  shape: "Rectangles, circles, lines and editable vector shapes.",
  backgrounds: "Solid, gradient, animated and media backdrops with scopes.",
  transitions: "Fade, wipe, slide and zoom transitions between clips.",
  lottie: "Import .json/.lottie animations as timeline elements.",
};

export default function PlaceholderPanel({
  panel,
  onClose,
}: {
  panel: Exclude<PanelId, "media" | "templates" | "effects">;
  onClose?: () => void;
}) {
  return (
    <aside className="placeholder-panel">
      {onClose && (
        <button className="dock-collapse ph-collapse" title="Hide panel" onClick={onClose}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
            <path d="M15 6l-6 6 6 6" />
          </svg>
        </button>
      )}
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" className="ph-icon">
        {panel === "lottie" ? (
          <path d="M13 3L5 13h5l-1 8 8-10h-5l1-8z" strokeLinejoin="round" />
        ) : (
          <>
            <rect x="3" y="3" width="18" height="18" rx="3" strokeDasharray="4 3" />
            <path d="M12 8v8M8 12h8" strokeLinecap="round" />
          </>
        )}
      </svg>
      <h3>{LABELS[panel]}</h3>
      <p>{DESCRIPTIONS[panel]}</p>
      <span className="ph-badge">Coming in an upcoming iteration</span>
    </aside>
  );
}
