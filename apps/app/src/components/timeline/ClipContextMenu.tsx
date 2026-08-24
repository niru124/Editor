import { useEffect, useRef } from "react";

export interface MenuItem {
  label: string;
  keywords?: string;
  shortcut?: string;
  disabled?: boolean;
  danger?: boolean;
  run?: () => void;
  children?: MenuItem[];
}

export interface MenuState {
  x: number;
  y: number;
  items: MenuItem[];
}

export default function ContextMenu({
  state,
  onClose,
}: {
  state: MenuState;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: PointerEvent): void => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  // Keep the menu inside the viewport (anchor to exactly one edge per axis).
  const style: React.CSSProperties = { left: state.x, top: state.y };
  const maxW = 240;
  const estH = state.items.length * 30 + 90;
  if (state.x + maxW > window.innerWidth) {
    delete style.left;
    style.right = Math.max(4, window.innerWidth - state.x);
  }
  if (state.y + estH > window.innerHeight) {
    delete style.top;
    style.bottom = Math.max(4, window.innerHeight - state.y);
  }

  return (
    <div className="ctx-menu" ref={ref} style={style} onContextMenu={(e) => e.preventDefault()}>
      {state.items.map((item, i) =>
        item.children ? (
          <div key={item.label} className="ctx-item has-sub">
            <span className="ctx-label">{item.label}</span>
            <span className="ctx-arrow">▸</span>
            <div className="ctx-submenu">
              {item.children.map((sub) => (
                <button
                  key={sub.label}
                  className="ctx-entry"
                  disabled={sub.disabled}
                  onClick={() => {
                    sub.run?.();
                    onClose();
                  }}
                >
                  {sub.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <button
            key={item.label}
            className={`ctx-entry${item.danger ? " danger" : ""}`}
            disabled={item.disabled}
            onClick={() => {
              item.run?.();
              onClose();
            }}
          >
            <span>{item.label}</span>
            {item.shortcut && <em>{item.shortcut}</em>}
          </button>
        )
      )}
    </div>
  );
}
