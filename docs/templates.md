# Templates

Templates are **predefined timeline layouts**: a background recipe plus an
ordered list of slots (regions for image/video, text, shapes), each with
placement, optional default content and optional predefined animations.
Applying one lays out a whole scene in a single click — you only drop media
in and edit text.

## Anatomy

```ts
interface TemplateDef {
  id: string;
  name: string;
  description?: string;
  width; height;        // design canvas — scales onto any project size
  duration;             // seconds
  background?: { plugin; props } | null;   // full-frame backdrop recipe
  slots: TemplateSlot[];
}

interface TemplateSlot {
  id; name;
  kind: "image" | "video" | "text" | "shape";
  x; y; width; height;  // center placement in design coordinates
  rotation?; opacity?;
  start?; duration?;    // offset from template start / clip length
  text?:  {…};          // text.basic props for text slots
  shape?: {…};          // element props for shape slots
  animations?: TemplateAnim[];   // predefined motion applied to whatever lands here
  transition?: {…};        // clip transitionIn (presentation, duration, direction, easing, params)
  keyframes?: {…};         // motion-path / transform keyframes in design coordinates
}
```

## Applying

The **Templates panel** (rail icon, or Ctrl+K → "Open Templates panel") lists
built-in layouts and your saved ones. Clicking a card applies the template at
the playhead:

- The layout is scaled from the design canvas to the project canvas
  (uniform factor, centered) so templates work on any resolution.
- The background recipe lands on track 0 spanning the template duration
  (same overlap surgery as the Backgrounds panel).
- Each slot becomes its own track named after the slot, keeping stacking
  predictable.
- Text slots create real `text.basic` clips pre-filled with the captured
  content — double-click to edit in place as usual.
- **Media slots auto-fill** from library assets not yet used on the timeline
  (videos prefer video slots); with nothing available they become dim
  placeholder rects named "Image/Video — drop media here".
- Predefined slot animations are attached to the created clips.
- Applied **transitions** (`transitionIn`) and **motion paths** (keyframes)
  round-trip too: x/y keyframes are stored in design coordinates and
  re-scaled onto the project canvas like placements; everything else
  (times, easings, scale/rotation/opacity values) carries over untouched.

### Filling placeholders

Drag any image/video from the Media panel onto a placeholder clip in the
timeline: it is replaced in place — same window, same preset animations,
transition and motion path. Placeholders can also be restyled or deleted like ordinary rect clips.

## Saving & sharing

- **Save timeline…** serializes the current project into a template: every
  clip becomes a slot (media clips keep kind + placement + animations +
  transitions + motion paths, text clips also capture their content/styling,
  a full-frame clip or known `bg.*` plugin on track 0 becomes the background
  recipe). Saved into IndexedDB (`vedit-db` → elements store, kind `template`)
  and listed under *My templates* across projects.
- **Import/export `.vtemplate`** files share templates between machines;
  imports are structurally validated before storage.

Built-in presets live in `apps/app/src/lib/templatePresets.ts`; the pure
serialization/application logic lives in `apps/app/src/lib/templates.ts`
(`templateFromProject`, `buildTemplateApply`, `isPlaceholderClip`,
`mediaClipForPlaceholder`, `parseTemplate`).
