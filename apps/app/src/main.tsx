import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";
import { useEditor } from "./store";
import {
  initCustomAnimationSnippets,
  initCustomBackgroundSnippets,
  initCustomMotionPathSnippets,
  initCustomTransitionSnippets,
  initUserPlugins,
} from "./lib/userPlugins";
import { setSvgRasterizer } from "@vedit/plugins-core";
import { initSvgRaster, rasterizeSync } from "./lib/svgRaster";

createRoot(document.getElementById("root")!).render(<App />);

// resvg-wasm renders markup shapes synchronously once initialized; until
// then the plugin's browser-decode fallback covers it.
setSvgRasterizer(rasterizeSync);
void initSvgRaster();

// User plugin code (vedit.plugins.js + in-app editor) registers fonts and
// text styles before first use; once webfonts finish loading, redraw so
// canvas text switches off its fallback.
void initUserPlugins().then(() => {
  initCustomBackgroundSnippets();
  initCustomTransitionSnippets();
  initCustomAnimationSnippets();
  initCustomMotionPathSnippets();
  if (typeof document !== "undefined" && document.fonts?.ready) {
    void document.fonts.ready.then(() => {
      useEditor.setState((s) => ({ rev: s.rev + 1 }));
    });
  }
});
