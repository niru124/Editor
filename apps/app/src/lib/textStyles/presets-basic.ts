import type { TextPreset } from "./types";
import { SANS, SERIF } from "./types";

export const BASIC_PRESETS: TextPreset[] = [
  {
    id: "clean-white",
    name: "Clean White",
    category: "Basic",
    props: { fontFamily: SANS, fontWeight: "700", fill: "#ffffff", fontSize: 72 },
    preview: { fontFamily: SANS, fontWeight: 700, color: "#ffffff" },
  },
  {
    id: "soft-shadow",
    name: "Soft Shadow",
    category: "Basic",
    props: {
      fontFamily: SANS, fontWeight: "700", fill: "#ffffff", fontSize: 72,
      shadowColor: "#11111b", shadowBlur: 14, shadowOffsetX: 0, shadowOffsetY: 6,
    },
    preview: { fontFamily: SANS, fontWeight: 700, color: "#ffffff", textShadow: "0 4px 10px rgba(0,0,0,.8)" },
  },
  {
    id: "minimal-serif",
    name: "Minimal Serif",
    category: "Basic",
    props: { fontFamily: SERIF, fontWeight: "400", fill: "#f5e2c8", fontSize: 68 },
    preview: { fontFamily: SERIF, fontWeight: 400, color: "#f5e2c8" },
  },
  {
    id: "elegant-italic",
    name: "Elegant Italic",
    category: "Basic",
    props: {
      fontFamily: SERIF, fontStyle: "italic", fontWeight: "400", fill: "#eae6ff", fontSize: 70,
      letterSpacing: 2,
      shadowColor: "#000000", shadowBlur: 8, shadowOffsetY: 3,
    },
    preview: { fontFamily: SERIF, fontStyle: "italic", color: "#eae6ff", letterSpacing: 1 },
  },
];
