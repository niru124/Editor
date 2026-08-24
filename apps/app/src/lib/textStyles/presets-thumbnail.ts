import type { TextPreset } from "./types";
import { BLACK, MARKER, SERIF } from "./types";

/** YouTube-thumbnail style treatments (reference: text.png). */
export const THUMBNAIL_PRESETS: TextPreset[] = [
  {
    id: "marker-red",
    name: "Red Marker",
    category: "Thumbnail",
    props: {
      text: "Problem?",
      fontFamily: MARKER,
      fontWeight: "700", fill: "#ff3b3b", fontSize: 72,
      shadowColor: "#11111b", shadowBlur: 0, shadowOffsetX: 3, shadowOffsetY: 3,
    },
    preview: {
      fontFamily: MARKER,
      fontWeight: 700, color: "#ff3b3b",
      textShadow: "2px 2px 0 #11111b", transform: "rotate(-5deg)",
    },
    rotation: -6,
  },
  {
    id: "no-more-italic",
    name: "No More",
    category: "Thumbnail",
    props: {
      text: "no more",
      fontFamily: BLACK,
      fontStyle: "italic", fontWeight: "900", fill: "#ffffff", fontSize: 76,
      shadowColor: "#000000", shadowBlur: 8, shadowOffsetX: 0, shadowOffsetY: 5,
    },
    preview: {
      fontFamily: "'Arial Black', Impact, sans-serif",
      fontStyle: "italic", fontWeight: 900, color: "#ffffff",
      textShadow: "0 3px 6px #000a",
    },
  },
  {
    id: "fat-serif",
    name: "Slop Serif",
    category: "Thumbnail",
    props: {
      text: "slop",
      fontFamily: SERIF,
      fontWeight: "700", fill: "#ffffff", fontSize: 96,
      letterSpacing: -2,
      shadowColor: "#000000", shadowBlur: 12, shadowOffsetY: 6,
    },
    preview: {
      fontFamily: SERIF,
      fontWeight: 700, color: "#ffffff", fontSize: 24,
      textShadow: "0 3px 8px #000a", letterSpacing: -1,
    },
  },
];
