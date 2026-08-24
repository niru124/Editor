import { useEffect, useState } from "react";
import { useEditor } from "../../store";
import {
  clearStoredPluginCode,
  loadStoredPluginCode,
  resetPlugins,
  runPluginCode,
  storePluginCode,
} from "../../lib/userPlugins";

/**
 * In-app editor for user plugin scripts (fonts + text styles). The code
 * persists in localStorage and re-runs at every boot, after the optional
 * public/vedit.plugins.js drop-in.
 */

const TEMPLATE = `// vedit user plugins — this code runs at every boot.
// A style preset appears in the Text panel under "Plugins".

// 1) A font from a CSS stack (system fonts, no loading):
vedit.registerFont({
  id: "groovy",
  label: "Groovy",
  stack: "'Cooper Black', 'Arial Rounded MT Bold', Verdana, sans-serif",
});

// 2) ...or a real webfont file (woff2/ttf from public/ or a data: URL):
// vedit.registerFont({ id: "pacifo", label: "Pacifo", family: "Pacifo", url: "/fonts/pacifo.woff2" });

// 3) A style preset using it (any text.basic props work here):
vedit.registerTextStyle({
  id: "groovy-title",
  name: "Groovy Title",
  props: {
    fontFamily: "'Cooper Black', 'Arial Rounded MT Bold', Verdana, sans-serif",
    fontWeight: "800",
    fill: "#94e2d5",
    fontSize: 88,
    strokeColor: "#0f766e",
    strokeWidth: 2,
    shadowColor: "#0f766e66",
    shadowOffsetX: 4,
    shadowOffsetY: 4,
  },
  rotation: -3,
});
`;

export default function PluginsPanel() {
  const close = (): void => useEditor.getState().setPluginsOpen(false);
  const [code, setCode] = useState<string>(() => loadStoredPluginCode() || TEMPLATE);
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const bump = (): void => useEditor.setState((s) => ({ rev: s.rev + 1 }));

  const run = (): void => {
    const result = runPluginCode(code);
    if (result.ok) {
      storePluginCode(code);
      setError(null);
      setApplied(`Applied: ${result.fonts} font${result.fonts === 1 ? "" : "s"}, ${result.presets} style${result.presets === 1 ? "" : "s"} — re-runs at boot`);
      bump();
    } else {
      setApplied(null);
      setError(result.error ?? "Unknown error");
    }
  };

  const clear = (): void => {
    clearStoredPluginCode();
    resetPlugins();
    setCode(TEMPLATE);
    setError(null);
    setApplied("Cleared — stored code removed, registrations reset");
    bump();
  };

  return (
    <div
      className="builder-backdrop"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="builder-panel plugins-panel">
        <header className="builder-head">
          <span>User plugins</span>
          <button className="dock-collapse" title="Close" onClick={close}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>

        <div className="plugins-body">
          <p className="dock-hint">
            JavaScript with a <code>vedit</code> API:{" "}
            <code>registerFont({"{ id, label, stack | family, url }"})</code> and{" "}
            <code>registerTextStyle({"{ id, name, props, rotation? }"})</code>. Runs at every
            boot; <code>public/vedit.plugins.js</code> loads before this.
          </p>
          <textarea
            className="plugins-code"
            spellCheck={false}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                e.preventDefault();
                run();
              }
            }}
          />
          {error && <p className="plugins-error">{error}</p>}
          {applied && <p className="plugins-ok">{applied}</p>}
        </div>

        <footer className="builder-foot">
          <button className="seg-btn" onClick={clear}>
            Clear
          </button>
          <button className="primary" onClick={run} title="Run now and keep for future boots (Ctrl+Enter)">
            Run &amp; save
          </button>
        </footer>
      </div>
    </div>
  );
}
