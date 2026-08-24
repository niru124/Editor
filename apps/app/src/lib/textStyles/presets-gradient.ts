import type { CSSProperties } from "react";
import type { TextPreset } from "./types";
import { BLACK, SANS, SERIF } from "./types";

export const GRADIENT_PRESETS: TextPreset[] = [
  {
    id: "golden-hour",
    name: "Golden Hour",
    category: "Gradient",
    props: {
      fontFamily: SERIF, fontWeight: "700", fill: "#fcd34d", fontSize: 76,
      gradientFrom: "#fef9c3", gradientTo: "#d97706",
      strokeColor: "#451a03", strokeWidth: 1.5,
    },
    preview: {
      fontFamily: SERIF, fontWeight: 700,
      background: "linear-gradient(180deg,#fef9c3,#d97706)",
      WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent",
    } as CSSProperties,
  },
  {
    id: "sunset-fade",
    name: "Sunset Fade",
    category: "Gradient",
    props: {
      fontFamily: SANS, fontWeight: "800", fill: "#fb7185", fontSize: 76,
      gradientFrom: "#fde047", gradientTo: "#f43f5e",
    },
    preview: {
      fontFamily: SANS, fontWeight: 800,
      background: "linear-gradient(180deg,#fde047,#f43f5e)",
      WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent",
    } as CSSProperties,
  },
  {
    id: "chrome-y2k",
    name: "Chrome Y2K",
    category: "Gradient",
    props: {
      fontFamily: BLACK, fontWeight: "400", fill: "#e5e7eb", fontSize: 76,
      gradientFrom: "#ffffff", gradientTo: "#6b7280",
      strokeColor: "#1f2937", strokeWidth: 1.5,
      shadowColor: "#000000", shadowBlur: 6, shadowOffsetY: 4,
    },
    preview: {
      fontFamily: BLACK,
      background: "linear-gradient(180deg,#fff,#6b7280)",
      WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent",
      filter: "drop-shadow(0 2px 2px #0007)",
    } as CSSProperties,
  },
  {
    id: "iridescent",
    name: "Iridescent",
    category: "Gradient",
    props: {
      fontFamily: SANS, fontWeight: "800", fill: "#c4b5fd", fontSize: 74,
      gradientFrom: "#67e8f9", gradientTo: "#e879f9",
      shadowColor: "#a78bfa", shadowBlur: 16,
    },
    preview: {
      fontFamily: SANS, fontWeight: 800,
      background: "linear-gradient(90deg,#67e8f9,#e879f9)",
      WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent",
    } as CSSProperties,
  },
];
