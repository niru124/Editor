import type { ProjectInput } from "@vedit/schema";

export function makeDemoProject(): ProjectInput {
  return {
    version: 1,
    meta: {
      name: "demo-intro",
      fps: 30,
      width: 1280,
      height: 720,
      background: "#11111b",
    },
    assets: [],
    tracks: [
      {
        id: "t_bg",
        name: "Background",
        clips: [
          {
            id: "c_bg",
            plugin: "shape.rect",
            start: 0,
            duration: 8,
            props: { width: 1280, height: 720, fill: "#1e1e2e", radius: 0 },
          },
        ],
      },
      {
        id: "t_accent",
        name: "Accent shapes",
        clips: [
          {
            id: "c_circle",
            name: "Glow dot",
            plugin: "shape.circle",
            start: 0.8,
            duration: 6.4,
            props: { radius: 90, fill: "#89b4fa" },
            transform: { x: 980, y: 220, opacity: 0.35, anchor: "center" },
            animations: [{ id: "a1", plugin: "anim.scaleIn", duration: 1.2, easing: "easeOutCubic" }],
            keyframes: {
              y: [
                { t: 0, v: 260 },
                { t: 3.2, v: 180, easing: "easeInOut" },
                { t: 6.4, v: 280 },
              ],
            },
          },
          {
            id: "c_bar",
            name: "Underline",
            plugin: "shape.rect",
            start: 1.1,
            duration: 6.1,
            props: { width: 180, height: 10, fill: "#cba6f7", radius: 5 },
            transform: { x: 400, y: 420, anchor: "center" },
            animations: [
              {
                id: "a2",
                plugin: "anim.slideInUp",
                params: { direction: "left", distance: 160 },
                duration: 0.7,
                easing: "easeOutCubic",
              },
            ],
          },
        ],
      },
      {
        id: "t_title",
        name: "Titles",
        clips: [
          {
            id: "c_title",
            name: "Title",
            plugin: "text.basic",
            start: 0.4,
            duration: 7.2,
            props: { text: "Hello, VEdit", fontSize: 88, fontWeight: "800", fill: "#cdd6f4" },
            transform: { x: 640, y: 320, anchor: "center" },
            animations: [
              { id: "a3", plugin: "anim.fadeIn", duration: 0.5, easing: "easeOut" },
              {
                id: "a4",
                plugin: "anim.slideInUp",
                params: { direction: "up", distance: 40 },
                duration: 0.6,
                easing: "easeOutCubic",
              },
            ],
          },
          {
            id: "c_subtitle",
            name: "Subtitle",
            plugin: "text.basic",
            start: 1.2,
            duration: 6.4,
            props: {
              text: "declarative · reproducible · pluggable",
              fontSize: 30,
              fontWeight: "400",
              fill: "#a6adc8",
              letterSpacing: 2,
            },
            transform: { x: 640, y: 380, anchor: "center" },
            animations: [{ id: "a5", plugin: "anim.fadeIn", start: 0.2, duration: 0.6 }],
          },
        ],
      },
      {
        id: "t_outro",
        name: "Outro",
        clips: [
          {
            id: "c_outro",
            name: "Fade card",
            plugin: "shape.rect",
            start: 7,
            duration: 1,
            props: { width: 1280, height: 720, fill: "#000000", radius: 0 },
            animations: [{ id: "a6", plugin: "anim.fadeIn", duration: 1 }],
          },
        ],
      },
    ],
  };
}
