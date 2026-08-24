# Media Library

The Media tab lives in the left sidebar (first icon in the rail).

## Animated PNGs (APNG)

Importing an `.png` that carries an `acTL` chunk routes it to the
`image.apng` element automatically:

- Frames are decoded once at import (`upng-js` in
  `packages/plugins-core/src/apng.ts`) into drawable canvases and registered
  per asset; the drawn frame is a **pure function of clip-local time**
  (loops over the authored per-frame delays), so playback, scrubbing and
  export stay deterministic.
- Default clip duration is one authored loop (min 2s) — stretch it on the
  timeline to loop more.
- Project reload re-decodes from the stored data URL (assets persist as data
  URLs); until frames land, the element paints a "decoding animation…"
  placeholder.
- Cropping is window-aware like images/videos; rounded corners work the same
  (Properties → Animated PNG).

## Speed, fades and audio controls

Select a video or audio clip → Properties (right dock):

- **Video**: Speed slider 0.25–4× (plus direct numeric entry), Source-in
  offset, frame size.
- **Audio**: Volume up to **200%** (WebAudio boost past the browser's 100%
  element cap), Speed 0.25–4×, Fade-in / Fade-out as both second sliders
  capped to the clip length and numeric fields, and a **Noise reduction**
  control (slider + direct % input, 0–200%; spectral gating baked off the
  quietest sections — steady clips with no quiet parts are left unchanged by
  design; above 100% the residual-noise floor itself opens toward silence).
  Audio clips have no Transform section — position/scale/opacity don't apply
  to sound.

## Panel show / hide

All left panels (media, animations, placeholders) collapse the same way the
right Properties dock does:

- `‹` chevron in a panel's header hides it.
- While hidden, a slim vertical strip next to the icon rail shows the current
  panel's name; click it to bring the panel back.
- The collapsed/expanded choice is shared across panels and survives switching
  tabs in the rail.

## Importing

| Method | How |
| --- | --- |
| Files | `Import` button, or drop files anywhere in the window |
| Folder | `Dir` button → pick a folder. Every file inside is imported and the **directory path becomes its group** (subfolders become nested group names like `trip/day1`) |

Supported: images (png/jpg/webp/gif — animated GIFs render their first frame),
videos playable by your browser (mp4/webm/mov; codec support varies), and
audio (mp3/wav/ogg/m4a — audio imports land as peach `audio.basic` clips with
waveforms in the timeline and volume/speed/fade controls in Properties).

Imported files are embedded into the project as data URLs, so a saved `.vproj`
is fully self-contained. At runtime the engine converts them to blob URLs for
reliable decoding.

## Groups

- `+` creates a named group.
- Groups are collapsible sections with item counts.
- Removing a group keeps its assets (they move to *Ungrouped*).
- Groups persist inside `.vproj` (`mediaGroups` + per-asset `group`).

## Search

The search bar filters by asset name, id, or group.

## Using media

- Drag a card onto any timeline lane → clip lands exactly there.
- `Add` button → places the clip at the playhead on a new track.
- Images get a default 4s duration; videos use their real duration.

## Thumbnails

Generated automatically: images use themselves; videos capture a frame near
0.1s onto a hidden canvas. Thumbnails are runtime-only and never bloat the
saved file.

## Removal

Hover a card and click the red `×`. If clips reference the asset you'll be
asked to confirm; confirming deletes those clips too. Duration is recomputed.
