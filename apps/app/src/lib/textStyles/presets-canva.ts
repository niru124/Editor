import type { CSSProperties } from "react";
import type { TextPreset } from "./types";
import { BLACK, ROUNDED, SANS, SERIF } from "./types";

/**
 * Classic Canva text-effect looks (reference: designhub.co/canva-text-effects
 * plus the user's text2.png / text3.png).
 *
 * - Hollow: transparent fill + stroke (canvas paints nothing for "#00000000").
 * - Echo: real repeated fading copies via the renderer's echoCount props.
 * - Photo Fill: image knockout — `imageFill` makes the store resolve an asset
 *   into `props.fillImageAssetId` at insert time; letters become a window
 *   onto the picture (switch it in Properties → Image fill).
 */
export const CANVA_PRESETS: TextPreset[] = [
  {
    id: "highlight",
    name: "Highlight",
    category: "Canva FX",
    props: {
      text: "highlight",
      fontFamily: SANS, fontWeight: "800", fill: "#11111b", fontSize: 64,
      bgColor: "#fde047ee", bgPaddingX: 24, bgPaddingY: 10, bgRadius: 4,
    },
    preview: {
      fontFamily: SANS, fontWeight: 800, color: "#11111b",
      background: "#fde047", padding: "3px 12px", borderRadius: 3,
    },
  },
  {
    id: "hollow",
    name: "Hollow",
    category: "Canva FX",
    props: {
      fontFamily: BLACK, fontWeight: "400", fill: "#00000000", fontSize: 78,
      strokeColor: "#ffffff", strokeWidth: 2.5,
    },
    preview: {
      fontFamily: BLACK, color: "transparent",
      WebkitTextStroke: "1.5px #ffffff",
    } as CSSProperties,
  },
  {
    id: "lifted",
    name: "Lifted",
    category: "Canva FX",
    props: {
      fontFamily: SANS, fontWeight: "700", fill: "#ffffff", fontSize: 72,
      shadowColor: "#000000cc", shadowBlur: 10, shadowOffsetX: 0, shadowOffsetY: 14,
    },
    preview: { fontFamily: SANS, fontWeight: 700, color: "#fff", textShadow: "0 10px 8px #0009" },
  },
  {
    id: "layered-3d",
    name: "3D Layered",
    category: "Canva FX",
    props: {
      fontFamily: BLACK, fontWeight: "400", fill: "#f5c2e7", fontSize: 78,
      strokeColor: "#11111b", strokeWidth: 1.5,
      shadowColor: "#6c7086", shadowBlur: 0, shadowOffsetX: 6, shadowOffsetY: 6,
    },
    preview: {
      fontFamily: BLACK, color: "#f5c2e7",
      WebkitTextStroke: "1px #11111b", textShadow: "5px 5px 0 #6c7086",
    } as CSSProperties,
  },
  {
    id: "echo-fade",
    name: "Echo",
    category: "Canva FX",
    props: {
      fontFamily: BLACK, fontWeight: "400", fill: "#f5c2e7", fontSize: 78,
      strokeColor: "#11111b", strokeWidth: 1.2,
      echoCount: 4, echoDx: 8, echoDy: 8,
    },
    preview: {
      fontFamily: BLACK, color: "#f5c2e7",
      WebkitTextStroke: "1px #11111b",
      textShadow: "3px 3px 0 #f5c2e766, 6px 6px 0 #f5c2e733",
    } as CSSProperties,
  },
  {
    id: "photo-fill",
    name: "Photo Fill",
    category: "Canva FX",
    imageFill: true,
    props: {
      text: "MUSIC",
      fontFamily: BLACK, fontWeight: "400", fill: "#eab676", fontSize: 96,
      letterSpacing: 2,
    },
    preview: {
      fontFamily: BLACK, letterSpacing: 1,
      background: "linear-gradient(135deg,#fbbf24,#f43f5e 55%,#7c3aed)",
      WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent",
    } as CSSProperties,
  },
  {
    id: "glitch-pop",
    name: "Glitch Pop",
    category: "Canva FX",
    props: {
      fontFamily: SANS, fontWeight: "800", fill: "#f3f3ef", fontSize: 72,
      shadowColor: "#f43f5e", shadowBlur: 0, shadowOffsetX: -4, shadowOffsetY: 0,
      strokeColor: "#22d3ee", strokeWidth: 1.2,
    },
    preview: { fontFamily: SANS, fontWeight: 800, color: "#f3f3ef", textShadow: "-4px 0 #f43f5e, 4px 0 #22d3ee" },
  },
  {
    id: "groovy-teal",
    name: "Groovy Teal",
    category: "Canva FX",
    props: {
      text: "Design",
      fontFamily: ROUNDED,
      fontWeight: "800", fill: "#14b8a6", fontSize: 84,
      strokeColor: "#0f766e", strokeWidth: 2,
      shadowColor: "#0f766e66", shadowBlur: 0, shadowOffsetX: 4, shadowOffsetY: 4,
      letterSpacing: 1,
    },
    preview: {
      fontFamily: "'Arial Rounded MT Bold', Verdana, sans-serif",
      fontWeight: 800, color: "#14b8a6",
      WebkitTextStroke: "1px #0f766e", textShadow: "3px 3px 0 #0f766e55",
    } as CSSProperties,
  },
  {
    id: "slanted-quote",
    name: "Slanted",
    category: "Canva FX",
    props: {
      fontFamily: SERIF, fontStyle: "italic", fontWeight: "700", fill: "#ffffff", fontSize: 72,
      shadowColor: "#000000", shadowBlur: 6, shadowOffsetY: 4,
    },
    preview: { fontFamily: SERIF, fontStyle: "italic", fontWeight: 700, color: "#fff", transform: "rotate(-4deg)" },
    rotation: -4,
  },
  {
    id: "spaced-caps",
    name: "Spaced Caps",
    category: "Canva FX",
    props: {
      text: "SPACED",
      fontFamily: SANS, fontWeight: "400", fill: "#cdd6f4", fontSize: 58,
      letterSpacing: 14,
    },
    preview: { fontFamily: SANS, fontWeight: 400, color: "#cdd6f4", letterSpacing: 6 },
  },
];
