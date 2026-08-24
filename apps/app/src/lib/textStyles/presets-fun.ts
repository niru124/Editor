import type { CSSProperties } from "react";
import type { TextPreset } from "./types";
import { IMPACT, MONO } from "./types";

export const FUN_PRESETS: TextPreset[] = [
  {
    id: "retro-vhs",
    name: "Retro VHS",
    category: "Fun",
    props: {
      fontFamily: MONO, fontWeight: "700", fill: "#f3f3ef", fontSize: 66,
      shadowColor: "#f43f5e", shadowBlur: 0, shadowOffsetX: -3, shadowOffsetY: 0,
      strokeColor: "#22d3ee", strokeWidth: 1,
    },
    preview: { fontFamily: MONO, fontWeight: 700, color: "#f3f3ef", textShadow: "-3px 0 #f43f5e, 3px 0 #22d3ee" },
  },
  {
    id: "blockbuster",
    name: "Blockbuster",
    category: "Fun",
    props: {
      fontFamily: IMPACT, fontWeight: "400", fill: "#fbbf24", fontSize: 82,
      strokeColor: "#18181b", strokeWidth: 5,
      shadowColor: "#000000", shadowBlur: 10, shadowOffsetY: 6,
      letterSpacing: 2,
    },
    preview: {
      fontFamily: IMPACT, color: "#fbbf24", WebkitTextStroke: "2px #18181b",
      textShadow: "0 4px 8px #000a", letterSpacing: 1, textTransform: "uppercase",
    } as CSSProperties,
  },
];
