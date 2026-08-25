export type PanelId = "media" | "templates" | "animations" | "text" | "shape" | "backgrounds" | "effects" | "transitions" | "lottie";

const ICONS: Record<PanelId, React.ReactNode> = {
  media: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4" />
    </>
  ),
  templates: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="M3 9h12M15 3v18M3 15h7" />
    </>
  ),
  animations: (
    <>
      <path d="M12 3v4M12 17v4M3 12h4M17 12h4" />
      <circle cx="12" cy="12" r="3.5" />
    </>
  ),
  text: (
    <>
      <path d="M5 6V4h14v2M12 4v16M9 20h6" />
    </>
  ),
  shape: (
    <>
      <rect x="3" y="3" width="11" height="11" rx="1.5" />
      <circle cx="16.5" cy="16.5" r="4.5" />
    </>
  ),
  backgrounds: (
    <>
      <rect x="3" y="3" width="18" height="14" rx="2" />
      <path d="M3 13l4.5-4 4 3.5L16 8l5 5" />
      <circle cx="9" cy="7.5" r="1.4" />
    </>
  ),
  effects: (
    <>
      <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z" />
      <path d="M18.5 15.5l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9.9-2.6z" />
    </>
  ),
  transitions: (
    <>
      <rect x="3" y="5" width="8" height="14" rx="1.5" />
      <rect x="13" y="5" width="8" height="14" rx="1.5" strokeDasharray="3 2.4" />
      <path d="M9.5 12h5M13 9.5L15.5 12 13 14.5" />
    </>
  ),
  lottie: (
    <>
      <path d="M13 3L5 13h5l-1 8 8-10h-5l1-8z" strokeLinejoin="round" />
    </>
  ),
};

const LABELS: Record<PanelId, string> = {
  media: "Media",
  templates: "Templates",
  animations: "Animations",
  text: "Text",
  shape: "Shapes",
  backgrounds: "Background",
  effects: "Effects",
  transitions: "Transitions",
  lottie: "Lottie",
};

export default function IconRail({
  active,
  onSelect,
}: {
  active: PanelId;
  onSelect: (id: PanelId) => void;
}) {
  const order: PanelId[] = ["media", "templates", "animations", "text", "shape", "backgrounds", "effects", "transitions", "lottie"];
  return (
    <nav className="rail">
      {order.map((id) => (
        <button
          key={id}
          title={LABELS[id]}
          className={`rail-btn${active === id ? " active" : ""}`}
          onClick={() => onSelect(id)}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
            {ICONS[id]}
          </svg>
        </button>
      ))}
    </nav>
  );
}

export { LABELS };
