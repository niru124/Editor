import { registry } from "../lib/render";
import { isPlaceholderClip } from "../lib/templates";
import { useEditor } from "../store";
import type { PanelId } from "./IconRail";

/**
 * Applied strip — lives in the topbar and lists everything attached to the
 * currently selected clip as clickable chips: its transition-in, animation
 * presets, background element, template placeholder. Clicking a chip opens
 * the panel that manages it.
 */

interface Chip {
  key: string;
  label: string;
  title: string;
  panel: PanelId;
}

export default function AppliedStrip(): React.ReactElement | null {
  const selectedClipId = useEditor((s) => s.selectedClipId);
  const selectedClipIds = useEditor((s) => s.selectedClipIds);
  const project = useEditor((s) => s.project);
  const rev = useEditor((s) => s.rev);
  void rev;

  const clip = selectedClipId
    ? project?.tracks.flatMap((t) => t.clips).find((c) => c.id === selectedClipId) ?? null
    : null;

  // Multi-selection indicator: instant confirmation that modifier-clicks work,
  // and the jump target for batch operations.
  if (!clip && selectedClipIds.length > 1) {
    return (
      <div className="applied-strip">
        <button
          className="applied-chip applied-chip-strong"
          title={`${selectedClipIds.length} clips selected · click to open batch animations`}
          onClick={() => {
            const st = useEditor.getState();
            st.setActivePanel("animations");
            st.setLeftPanelOpen(true);
          }}
        >
          {selectedClipIds.length} clips selected
        </button>
      </div>
    );
  }
  if (!clip) return null;

  const chips: Chip[] = [];
  const tr = clip.transitionIn;
  if (tr) {
    const label = registry.getTransition(tr.presentation)?.label ?? tr.presentation;
    chips.push({
      key: "tr",
      label,
      title: `Transition in — ${label} (${tr.duration.toFixed(2)}s) · click to manage`,
      panel: "transitions",
    });
  }
  if (clip.animations.length > 0) {
    const n = clip.animations.length;
    chips.push({
      key: "anims",
      label: `${n} animation${n === 1 ? "" : "s"}`,
      title: `${n} animation${n === 1 ? "" : "s"} applied · click to manage`,
      panel: "animations",
    });
  }
  if (clip.plugin.startsWith("bg.")) {
    const label = registry.getElement(clip.plugin)?.label ?? clip.plugin;
    chips.push({
      key: "bg",
      label,
      title: `Background element (${label}) · click to manage`,
      panel: "backgrounds",
    });
  }
  if (isPlaceholderClip(clip)) {
    chips.push({
      key: "ph",
      label: "Template placeholder",
      title: "Template media slot — drop media on it in the timeline, or click to open Templates",
      panel: "templates",
    });
  }
  if (chips.length === 0) return null;

  return (
    <div className="applied-strip">
      <span className="applied-strip-label">Applied</span>
      {chips.map((c) => (
        <button
          key={c.key}
          className="applied-chip"
          title={c.title}
          onClick={() => {
            const st = useEditor.getState();
            st.setActivePanel(c.panel);
            st.setLeftPanelOpen(true);
          }}
        >
          {c.key === "tr" && (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 8h14M17 8l-3.5-3.5M17 8l-3.5 3.5" />
              <path d="M21 16H7M7 16l3.5-3.5M7 16l3.5 3.5" />
            </svg>
          )}
          {c.label}
        </button>
      ))}
    </div>
  );
}
