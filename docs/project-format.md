# Project Format (`.vproj`)

A `.vproj` is plain JSON, validated by zod (`@vedit/schema`, schema version 1).
Unknown/missing fields get schema defaults, and `migrate()` gates version
upgrades — old projects keep loading as the format evolves.

```jsonc
{
  "version": 1,
  "meta": {
    "name": "demo-intro",
    "fps": 30,
    "width": 1280,
    "height": 720,
    "background": "#0b0f17"
  },
  "mediaGroups": ["b-roll"],
  "assets": [
    {
      "id": "vid_ab12cd3",
      "type": "video",              // "image" | "video"
      "src": "data:video/mp4;base64,…",
      "name": "drone-shot.mp4",
      "group": "b-roll",            // optional
      "width": 1920, "height": 1080,
      "duration": 12.4
    }
  ],
  "tracks": [
    {
      "id": "track_x",
      "name": "Titles",
      "clips": [ /* below */ ]
    }
  ]
}
```

## Clip

```jsonc
{
  "id": "clip_7",
  "name": "Title",
  "plugin": "text.basic",           // registered element plugin id
  "start": 0.4,                     // seconds on the timeline
  "duration": 7.2,
  "props": {                        // merged over plugin defaults
    "text": "Hello, VEdit",
    "fontSize": 88
  },
  "transform": {                    // all fields optional, defaults shown
    "x": 640, "y": 320,
    "scale": 1, "rotation": 0,
    "opacity": 1,
    "anchor": "center"              // "center" | "topLeft"
  },
  "animations": [                   // composable, evaluated in order
    {
      "id": "a3",
      "plugin": "anim.fadeIn",
      "params": {},
      "start": 0,                   // offset inside the clip
      "duration": 0.5,
      "easing": "easeOut"
    }
  ],
  "keyframes": {                    // numeric transform props only
    "y": [
      { "t": 0, "v": 260 },
      { "t": 3.2, "v": 180, "easing": "easeInOut" }
    ]
  }
}
```

Keyframe keys may be written bare (`"x"`) or prefixed (`"transform.x"`).

## Reproducibility rules

- Rendering is a pure function: `renderFrame(ctx, project, t)`.
- No wall-clock, randomness, or locale-dependent logic in the render path.
- Assets are content-addressable by `id`; `hash` is reserved for future
  deduplication.
- `version` must match `SCHEMA_VERSION` (currently `1`); `migrate()` handles
  upgrades.
