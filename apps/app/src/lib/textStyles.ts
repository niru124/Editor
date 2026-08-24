import type { CSSProperties } from "react";

/**
 * Styled text presets for the left-bar Text panel.
 *
 * Each preset carries a stable `id` that is stored on the clip
 * (`props.styleId`) so a future iteration can attach per-text *animations*
 * on top of styles (right-dock section) without migrating data.
 */

export interface TextPreset {
  id: string;
  name: string;
  category: "Basic" | "Outline" | "Neon & Glow" | "Gradient" | "Caption" | "Fun";
  props: Record<string, unknown>;
  /** Close HTML/CSS approximation for the panel card preview. */
  preview: CSSProperties;
}

const SANS = "Inter, system-ui, sans-serif";
const BLACK = "'Arial Black', 'Archivo Black', Impact, sans-serif";
const IMPACT = "Impact, Haettenschweiler, 'Arial Narrow Bold', sans-serif";
const SERIF = "Georgia, 'Times New Roman', serif";
const MONO = "'Courier New', ui-monospace, monospace";
const SCRIPT = "'Segoe Script', 'Brush Script MT', 'Comic Sans MS', cursive";

export const TEXT_PRESETS: TextPreset[] = [
  // --- Basic ---------------------------------------------------------------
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

  // --- Outline -------------------------------------------------------------
  {
    id: "outline-pop",
    name: "Outline Pop",
    category: "Outline",
    props: {
      fontFamily: BLACK, fontWeight: "400", fill: "#ffffff", fontSize: 76,
      strokeColor: "#11111b", strokeWidth: 5,
    },
    preview: {
      fontFamily: BLACK, color: "#ffffff",
      WebkitTextStroke: "2px #11111b", paintOrder: "stroke fill",
    } as CSSProperties,
  },
  {
    id: "meme-impact",
    name: "Meme Classic",
    category: "Outline",
    props: {
      fontFamily: IMPACT, fontWeight: "400", fill: "#ffffff", fontSize: 80,
      strokeColor: "#000000", strokeWidth: 4,
      text: "TOP TEXT",
    },
    preview: { fontFamily: IMPACT, color: "#ffffff", WebkitTextStroke: "1.5px #000", textTransform: "uppercase" } as CSSProperties,
  },
  {
    id: "sticker",
    name: "Sticker",
    category: "Outline",
    props: {
      fontFamily: SANS, fontWeight: "800", fill: "#ffffff", fontSize: 74,
      strokeColor: "#11111b", strokeWidth: 7,
      shadowColor: "#89b4fa", shadowBlur: 0, shadowOffsetX: 6, shadowOffsetY: 6,
    },
    preview: {
      fontFamily: SANS, fontWeight: 800, color: "#ffffff",
      WebkitTextStroke: "2.5px #11111b", textShadow: "4px 4px 0 #89b4fa",
    } as CSSProperties,
  },
  {
    id: "comic-pop",
    name: "Comic Pop",
    category: "Outline",
    props: {
      fontFamily: SCRIPT, fontWeight: "700", fill: "#fdf15c", fontSize: 78,
      strokeColor: "#3a2200", strokeWidth: 4,
      shadowColor: "#000000", shadowBlur: 0, shadowOffsetX: 4, shadowOffsetY: 4,
    },
    preview: { fontFamily: SCRIPT, fontWeight: 700, color: "#fdf15c", WebkitTextStroke: "1.5px #3a2200", textShadow: "3px 3px 0 #0008" } as CSSProperties,
  },

  // --- Neon & Glow -----------------------------------------------------------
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

  // --- Gradient --------------------------------------------------------------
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

  // --- Caption -----------------------------------------------------------------
  {
    id: "caption-bar",
    name: "Caption Bar",
    category: "Caption",
    props: {
      fontFamily: SANS, fontWeight: "700", fill: "#ffffff", fontSize: 56,
      bgColor: "#11111bee", bgPaddingX: 26, bgPaddingY: 14, bgRadius: 14,
    },
    preview: {
      fontFamily: SANS, fontWeight: 700, color: "#fff",
      background: "#11111bee", padding: "4px 14px", borderRadius: 10,
    },
  },
  {
    id: "lower-third",
    name: "Lower Third",
    category: "Caption",
    props: {
      fontFamily: SANS, fontWeight: "600", fill: "#ffffff", fontSize: 52,
      bgColor: "#89b4faee", bgPaddingX: 22, bgPaddingY: 12, bgRadius: 6,
      letterSpacing: 1,
    },
    preview: {
      fontFamily: SANS, fontWeight: 600, color: "#fff",
      background: "#89b4faee", padding: "4px 12px", borderRadius: 4, letterSpacing: 1,
    },
  },
  {
    id: "typewriter",
    name: "Typewriter",
    category: "Caption",
    props: {
      fontFamily: MONO, fontWeight: "400", fill: "#d6d3d1", fontSize: 54,
      letterSpacing: 3,
    },
    preview: { fontFamily: MONO, color: "#d6d3d1", letterSpacing: 2 },
  },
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

export function getTextPreset(id: string): TextPreset | undefined {
  return TEXT_PRESETS.find((p) => p.id === id);
}

export const TEXT_CATEGORIES: TextPreset["category"][] = [
  "Basic",
  "Outline",
  "Neon & Glow",
  "Gradient",
  "Caption",
  "Fun",
];
