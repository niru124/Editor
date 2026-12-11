import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles/base.css";
import "./styles/timeline.css";
import "./styles/screens.css";
import "./styles/libraries.css";
import "./styles/animations.css";
import "./styles/overlays.css";
import "./styles/motionpath.css";
import "./styles/extras.css";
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
import { getEasing } from "@vedit/engine";
import { registry } from "./lib/render";
import { attachMotionRegistry } from "./lib/motionStoreSlice";
import { loadMotionCodes, syncMotionRegistry } from "./lib/motionCode";
import { registerEaseResolver } from "./lib/motionSliders";

createRoot(document.getElementById("root")!).render(<App />);

// resvg-wasm renders markup shapes synchronously once initialized; until
// then the plugin's browser-decode fallback covers it.
setSvgRasterizer(rasterizeSync);
void initSvgRaster();

// Custom code motions: resolve rail easings via the engine, inject the
// registry for save/delete re-sync, and compile saved snippets at boot.
registerEaseResolver((name) => getEasing(name));
attachMotionRegistry(registry);
syncMotionRegistry(loadMotionCodes(), registry);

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
