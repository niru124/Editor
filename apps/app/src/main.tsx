import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";
import { useEditor } from "./store";
import { initUserPlugins } from "./lib/userPlugins";

createRoot(document.getElementById("root")!).render(<App />);

// User plugin code (vedit.plugins.js + in-app editor) registers fonts and
// text styles before first use; once webfonts finish loading, redraw so
// canvas text switches off its fallback.
void initUserPlugins().then(() => {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    void document.fonts.ready.then(() => {
      useEditor.setState((s) => ({ rev: s.rev + 1 }));
    });
  }
});
