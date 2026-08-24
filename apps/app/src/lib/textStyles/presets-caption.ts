import type { TextPreset } from "./types";
import { MONO, SANS } from "./types";

export const CAPTION_PRESETS: TextPreset[] = [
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
];
