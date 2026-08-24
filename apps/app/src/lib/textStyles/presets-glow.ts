import type { CSSProperties } from "react";
import type { TextPreset } from "./types";
import { BLACK, SANS } from "./types";

export const GLOW_PRESETS: TextPreset[] = [
  {
    id: "neon-cyan",
    name: "Neon Cyan",
    category: "Neon & Glow",
    props: {
      fontFamily: SANS, fontWeight: "700", fill: "#a9f4ff", fontSize: 74,
      shadowColor: "#22d3ee", shadowBlur: 24,
      strokeColor: "#0ea5e9", strokeWidth: 1,
    },
    preview: { fontFamily: SANS, fontWeight: 700, color: "#bff5ff", textShadow: "0 0 12px #22d3ee, 0 0 28px #22d3ee88" },
  },
  {
    id: "neon-pink",
    name: "Neon Pink",
    category: "Neon & Glow",
    props: {
      fontFamily: SANS, fontWeight: "700", fill: "#ffd6f3", fontSize: 74,
      shadowColor: "#f472d0", shadowBlur: 26,
    },
    preview: { fontFamily: SANS, fontWeight: 700, color: "#ffd6f3", textShadow: "0 0 12px #f472d0, 0 0 30px #ec489988" },
  },
  {
    id: "fire-glow",
    name: "Fire Glow",
    category: "Neon & Glow",
    props: {
      fontFamily: BLACK, fontWeight: "400", fill: "#ffb347", fontSize: 78,
      gradientFrom: "#fff3b0", gradientTo: "#ff5e13",
      shadowColor: "#ff4500", shadowBlur: 22,
    },
    preview: {
      fontFamily: BLACK, color: "#ffb347",
      background: "linear-gradient(180deg,#fff3b0,#ff5e13)",
      WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent",
      filter: "drop-shadow(0 0 8px #ff4500aa)",
    } as CSSProperties,
  },
  {
    id: "ice-cool",
    name: "Ice Cool",
    category: "Neon & Glow",
    props: {
      fontFamily: SANS, fontWeight: "700", fill: "#dbeeff", fontSize: 74,
      shadowColor: "#60a5fa", shadowBlur: 20, shadowOffsetY: 4,
    },
    preview: { fontFamily: SANS, fontWeight: 700, color: "#dbeeff", textShadow: "0 0 14px #60a5fa, 0 4px 6px #0006" },
  },
];
