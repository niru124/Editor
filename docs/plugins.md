# Plugins

All visual behavior comes from plugins registered into the engine registry.
The editor UI auto-adapts: timeline colors by plugin family, properties panels
(from `fields`, upcoming), hit-testing and selection boxes (from `bounds`).

## Built-in elements

| id | family (timeline color) | notes |
| --- | --- | --- |
| `text.basic` | text (blue) | styled text drawing |
| `shape.rect` / `shape.circle` | shape (purple) | fill + geometry |
| `image.basic` | image (green) | natural or explicit frame size, `radius` rounded-corner clipping |
| `video.basic` | video (pink) | `sourceIn` in-point + `speed` rate; `radius` rounded corners; head-trims and splits advance the in-point by trimmed timeline seconds × speed |
| `audio.basic` | audio (peach) | sound-only, no `bounds()` so canvas clicks pass through; props `volume` (0–2, WebAudio gain boost), `speed`, `sourceIn`, `fadeIn`, `fadeOut` (linear per-frame envelope), `denoise` (0–2); playback mirrors video incl. drift-corrected scrubbing |

Transforms carry optional `flipX` / `flipY`; the renderer mirrors via negative
axis scaling (Properties → Transform toggles, or right-click → Flip).

Audio denoising (`lib/noise.ts`) bakes a processed variant per
`${assetId}#nr${percent}` cache key: STFT 1024/256 Hann, noise profile learned
from the quietest ~15% of frames only (clips without dynamic contrast are left
untouched rather than damaged), Wiener-style power-domain gains with a −24dB
floor and temporal smoothing, overlap-add back to a WAV blob in the AssetStore.
The original asset src is never modified; strength changes re-bake from source.

## Element plugin

Draws a clip at time `t`. Register with `registry.registerElement(def)`.

```ts
import type { ElementPlugin } from "@vedit/engine";

interface GlowTextProps {
  text: string;
  fontSize: number;
  glowColor: string;
}

export const glowText: ElementPlugin<GlowTextProps> = {
  id: "text.glow",
  label: "Glow Text",
  defaults: { text: "Hello", fontSize: 64, glowColor: "#22d3ee" },
  fields: [
    { key: "text", label: "Text", type: "string" },
    { key: "fontSize", label: "Size", type: "number", min: 4 },
    { key: "glowColor", label: "Glow", type: "color" },
  ],
  bounds: (p) => ({ w: p.fontSize * p.text.length * 0.6, h: p.fontSize * 1.3 }),
  draw(frame, props, transform) {
    // frame.ctx is already translated/rotated/scaled to the clip transform.
    // frame.localTime is clip-local seconds; frame.playing tells playback mode.
    const { ctx } = frame;
    ctx.shadowColor = props.glowColor;
    ctx.shadowBlur = 24;
    ctx.fillStyle = props.glowColor;
    ctx.font = `700 ${props.fontSize}px system-ui`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(props.text, 0, 0);
  },
};
```

Notes:

- Origin depends on `transform.anchor`: `"center"` draws around `(0,0)`,
  `"topLeft"` starts at `(0,0)`.
- `bounds(props)` powers canvas click-selection and the selection box — keep it
  in sync with what `draw` paints.

## Animation plugin

Mutates an element's transform over normalized progress. Composable — several
can stack on one clip; they apply in order.

```ts
import type { AnimationPlugin } from "@vedit/engine";

export const shakeIn: AnimationPlugin<{ intensity: number }> = {
  id: "anim.shakeIn",
  label: "Shake In",
  defaults: { intensity: 10 },
  apply(progress01, params, target) {
    // target = { x, y, scale, rotation, opacity } — mutate multiplicatively
    const wobble = Math.sin(progress01 * Math.PI * 6) * params.intensity * (1 - progress01);
    target.x += wobble;
    target.opacity *= Math.min(1, progress01 * 2);
  },
};
```

`progress01` is already eased by the clip's `animations[i].easing`.

## Registration

```ts
import { createRegistry } from "@vedit/engine";
import { registerCorePlugins } from "@vedit/plugins-core";
import { glowText, shakeIn } from "./my-plugins.js";

const registry = createRegistry();
registerCorePlugins(registry);   // text.basic, shape.rect/circle, image/video, anim.*
registry.registerElement(glowText);
registry.registerAnimation(shakeIn);
```

See `packages/plugins-core/src` for reference implementations.

## Easings

Built-ins: `linear`, `easeIn`, `easeOut`, `easeInOut`, `easeOutCubic`,
`easeOutQuart`, `easeOutBack`, `easeOutElastic`. Add more with
`registerEasing(name, fn)`.
