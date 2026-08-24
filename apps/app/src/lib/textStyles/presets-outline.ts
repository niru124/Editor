import type { CSSProperties } from "react";
import type { TextPreset } from "./types";
import { BLACK, IMPACT, SANS, SCRIPT } from "./types";

export const OUTLINE_PRESETS: TextPreset[] = [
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
];
