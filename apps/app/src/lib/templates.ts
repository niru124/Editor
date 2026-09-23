import type { Clip, Project, Track } from "@vedit/schema";
import { DEFAULT_CROP } from "@vedit/schema";

/**
 * Templates — reusable timeline layouts.
 *
 * A template is pure data: a design canvas size, an optional background
 * recipe, and ordered slots (columns/regions for image/video/text/shapes)
 * each with placement, optional default content and optional predefined
 * animations. Applying a template scales the layout onto the current
 * project canvas at the playhead; media slots land as placeholder clips
 * that are auto-filled from unused library assets (or replaced later by
 * dropping media straight onto them in the timeline).
 */

export type TemplateSlotKind = "image" | "video" | "text" | "shape";

export interface TemplateAnim {
  plugin: string;
  params?: Record<string, unknown>;
  duration: number;
  start?: number;
  easing?: string;
}

/** Incoming-clip transition, as attached to the owning clip. */
export interface TemplateTransition {
  presentation: string;
  duration: number;
  direction?: string;
  easing?: string;
  params?: Record<string, unknown>;
}

export interface TemplateSlot {
  id: string;
  name: string;
  kind: TemplateSlotKind;
  /** Center placement in template design coordinates. */
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
  opacity?: number;
  /** Offset from template start (default 0) and clip length (default = duration). */
  start?: number;
  duration?: number;
  /** text.basic props captured for text slots. */
  text?: Record<string, unknown>;
  /** Element props captured for shape slots (fill, radius, svg id…). */
  shape?: Record<string, unknown>;
  animations?: TemplateAnim[];
  /** Clip transitionIn (blends from the previous clip on its track). */
  transition?: TemplateTransition;
  /** Motion-path / transform keyframes in template design coordinates. */
  keyframes?: Clip["keyframes"];
}

export interface TemplateDef {
  id: string;
  name: string;
  description?: string;
  width: number;
  height: number;
  duration: number;
  background?: { plugin: string; props: Record<string, unknown> } | null;
  slots: TemplateSlot[];
}

export const SLOT_KIND_COLORS: Record<TemplateSlotKind, string> = {
  image: "#89b4fa",
  video: "#cba6f7",
  text: "#a6e3a1",
  shape: "#f9e2af",
};

function rid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

// ── Serialization: project → TemplateDef ───────────────────────────────────

interface SlotBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Clip box in canvas coordinates (center + scaled bounds). */
function clipBox(project: Project, clip: Clip): SlotBox {
  const scale = clip.transform.scale || 1;
  const pw = Number(clip.props.width);
  const ph = Number(clip.props.height);
  let w = Number.isFinite(pw) && pw > 0 ? pw : Math.round(project.meta.width * 0.5);
  let h = Number.isFinite(ph) && ph > 0 ? ph : Math.round(project.meta.height * 0.5);
  if (clip.plugin === "text.basic") {
    const fontSize = Number(clip.props.fontSize) || 64;
    const lines = String(clip.props.text ?? "").split("\n");
    const longest = lines.reduce((m, l) => Math.max(m, l.length), 0);
    w = Math.max(80, longest * fontSize * 0.55 + 40) * scale;
    h = Math.max(fontSize * 1.25 * lines.length, 40) * scale;
  }
  if (clip.plugin === "shape.circle") {
    const r = Number(clip.props.radius) || 60;
    w = r * 2 * scale;
    h = r * 2 * scale;
  }
  return { x: clip.transform.x, y: clip.transform.y, width: w, height: h };
}

function slotKindFor(clip: Clip): TemplateSlotKind | null {
  if (clip.plugin === "text.basic") return "text";
  if (clip.plugin === "video.basic") return "video";
  if (clip.plugin === "audio.basic") return null;
  if (clip.plugin.startsWith("image.")) return "image";
  return "shape";
}

const BG_PLUGINS = new Set(["bg.gradient", "bg.aurora", "bg.bubbles", "bg.stars", "bg.custom"]);

/**
 * Build a TemplateDef from a project's tracks. Clips on track 0 that cover
 * the whole frame (backgrounds) become the background recipe; everything
 * else becomes a slot. `onlyClipIds` restricts serialization to a selection
 * and derives time/dimensions from just those clips.
 */
export function templateFromProject(
  project: Project,
  opts?: { name?: string; onlyClipIds?: string[] }
): TemplateDef | null {
  const W = project.meta.width;
  const H = project.meta.height;
  const filter = opts?.onlyClipIds ? new Set(opts.onlyClipIds) : null;

  interface FlatClip {
    trackIndex: number;
    clip: Clip;
  }
  const flat: FlatClip[] = [];
  project.tracks.forEach((track, trackIndex) => {
    for (const clip of track.clips) {
      if (filter && !filter.has(clip.id)) continue;
      flat.push({ trackIndex, clip });
    }
  });
  if (!filter && flat.length === 0) return null;

  const end = flat.reduce((m, f) => Math.max(m, f.clip.start + f.clip.duration), 0);
  if (end <= 0) return null;

  // Background: a known bg plugin or any full-frame clip on track 0.
  let background: TemplateDef["background"] = null;
  if (!filter) {
    const first = flat.find((f) => f.trackIndex === 0);
    const coversFrame =
      first &&
      Number(first.clip.props.width) >= W * 0.98 &&
      Number(first.clip.props.height) >= H * 0.98 &&
      first.clip.start <= 0.01 &&
      first.clip.start + first.clip.duration >= end - 0.01;
    if (first && (BG_PLUGINS.has(first.clip.plugin) || coversFrame)) {
      const props = { ...first.clip.props };
      delete props.assetId;
      background = { plugin: first.clip.plugin, props };
      flat.splice(flat.indexOf(first), 1);
    }
  }

  const t0 = filter ? Math.min(...flat.map((f) => f.clip.start)) : 0;
  const slots: TemplateSlot[] = flat.map(({ clip }) => {
    const kind = slotKindFor(clip) ?? "shape";
    const box = clipBox(project, clip);
    const props = { ...clip.props };
    delete props.assetId;
    delete props.sourceIn;
    delete props.fillImageAssetId;
    const slot: TemplateSlot = {
      id: rid("slot"),
      name: clip.name ?? kind,
      kind,
      x: Math.round(box.x),
      y: Math.round(box.y),
      width: Math.max(8, Math.round(box.width)),
      height: Math.max(8, Math.round(box.height)),
      rotation: clip.transform.rotation || undefined,
      opacity: clip.transform.opacity < 1 ? clip.transform.opacity : undefined,
      start: round3(Math.max(0, clip.start - t0)) || undefined,
      duration: round3(clip.duration) || undefined,
      animations:
        clip.animations.length > 0
          ? clip.animations.map((a) => ({
              plugin: a.plugin,
              params: Object.keys(a.params).length > 0 ? { ...a.params } : undefined,
              duration: a.duration,
              start: a.start || undefined,
              easing: a.easing !== "linear" ? a.easing : undefined,
            }))
          : undefined,
      transition: clip.transitionIn
        ? {
            presentation: clip.transitionIn.presentation,
            duration: clip.transitionIn.duration,
            ...(clip.transitionIn.direction ? { direction: clip.transitionIn.direction } : {}),
            ...(clip.transitionIn.easing && clip.transitionIn.easing !== "easeInOut"
              ? { easing: clip.transitionIn.easing }
              : {}),
            ...(Object.keys(clip.transitionIn.params).length > 0
              ? { params: structuredClone(clip.transitionIn.params) }
              : {}),
          }
        : undefined,
      keyframes:
        Object.keys(clip.keyframes).length > 0 ? structuredClone(clip.keyframes) : undefined,
    };
    if (kind === "text") slot.text = props;
    else if (kind === "shape") slot.shape = props;
    return slot;
  });

  return {
    id: rid("tpl"),
    name: opts?.name ?? "My template",
    width: W,
    height: H,
    duration: round3(filter ? end - t0 : end),
    background,
    slots,
  };
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/** Minimal structural validation for imported .vtemplate JSON files. */
export function parseTemplate(raw: unknown): TemplateDef | null {
  if (typeof raw !== "object" || raw === null) return null;
  const d = raw as Partial<TemplateDef>;
  if (typeof d.name !== "string" || typeof d.width !== "number" || typeof d.height !== "number") {
    return null;
  }
  if (typeof d.duration !== "number" || !(d.duration > 0) || !Array.isArray(d.slots)) return null;
  const slots: TemplateSlot[] = [];
  for (const s of d.slots) {
    if (typeof s !== "object" || s === null) return null;
    const slot = s as Partial<TemplateSlot>;
    if (
      typeof slot.id !== "string" ||
      typeof slot.name !== "string" ||
      !slot.kind ||
      typeof slot.x !== "number" ||
      typeof slot.y !== "number"
    ) {
      return null;
    }
    slots.push(slot as TemplateSlot);
  }
  return { ...(d as TemplateDef), slots };
}

// ── Application: TemplateDef → clips ───────────────────────────────────────

export interface TemplateApplyResult {
  background: Clip | null;
  entries: { slot: TemplateSlot; clip: Clip; assetId?: string }[];
  duration: number;
}

/**
 * Resolve a template onto a project canvas at `startTime`. Media slots are
 * matched with unused library assets when available (videos prefer video
 * slots; image slots take images); the rest become placeholders.
 */
export function buildTemplateApply(
  def: TemplateDef,
  project: Project,
  startTime: number
): TemplateApplyResult {
  const W = project.meta.width;
  const H = project.meta.height;
  const s = Math.min(W / def.width, H / def.height);
  const ox = (W - def.width * s) / 2;
  const oy = (H - def.height * s) / 2;
  const px = (x: number): number => Math.round(ox + x * s);
  const py = (y: number): number => Math.round(oy + y * s);

  const usedAssets = new Set<string>();
  for (const track of project.tracks) {
    for (const clip of track.clips) {
      const id = clip.props.assetId;
      if (typeof id === "string") usedAssets.add(id);
    }
  }
  const freeVideos = project.assets.filter((a) => a.type === "video" && !usedAssets.has(a.id));
  const freeImages = project.assets.filter((a) => a.type === "image" && !usedAssets.has(a.id));

  let background: Clip | null = null;
  if (def.background) {
    background = {
      id: rid("bg"),
      name: `${def.name} background`,
      plugin: def.background.plugin,
      start: startTime,
      duration: def.duration,
      props: { ...def.background.props, width: W, height: H },
      transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1, anchor: "topLeft" },
      animations: [],
      keyframes: {},
      crop: { ...DEFAULT_CROP },
    };
  }

  const entries: TemplateApplyResult["entries"] = [];
  for (const slot of def.slots) {
    const dur = slot.duration ?? def.duration;
    const start = startTime + (slot.start ?? 0);
    const transform = {
      x: px(slot.x),
      y: py(slot.y),
      scale: 1,
      rotation: slot.rotation ?? 0,
      opacity: slot.opacity ?? 1,
      anchor: "center" as const,
    };
    const animations = (slot.animations ?? []).map((a) => ({
      id: rid("anim"),
      plugin: a.plugin,
      params: { ...(a.params ?? {}) },
      start: a.start ?? 0,
      duration: a.duration,
      easing: a.easing ?? "linear",
    }));
    // Transition: seconds carry over unscaled; easeInOut is the store default.
    const transitionIn = slot.transition
      ? {
          presentation: slot.transition.presentation,
          duration: slot.transition.duration,
          ...(slot.transition.direction ? { direction: slot.transition.direction } : {}),
          easing: slot.transition.easing ?? "easeInOut",
          params: { ...(slot.transition.params ?? {}) },
        }
      : undefined;
    // Motion: x/y keyframes live in design coordinates — scale + offset them
    // onto the project canvas like placements. Times are clip-local and the
    // slot keeps the source duration, so they carry over untouched.
    const keyframes: Clip["keyframes"] = {};
    for (const [key, list] of Object.entries(slot.keyframes ?? {})) {
      const base = key.replace(/^transform\./, "");
      keyframes[key] = list.map((k) => ({
        t: k.t,
        v:
          base === "x"
            ? Math.round(ox + k.v * s)
            : base === "y"
              ? Math.round(oy + k.v * s)
              : k.v,
        ...(k.easing ? { easing: k.easing } : {}),
      }));
    }

    let clip: Clip;
    let assetId: string | undefined;

    if (slot.kind === "text") {
      clip = {
        id: rid("clip"),
        name: slot.name,
        plugin: "text.basic",
        start,
        duration: dur,
        props: { ...(slot.text ?? {}) },
        transform,
        animations,
        keyframes: structuredClone(keyframes),
        ...(transitionIn ? { transitionIn: structuredClone(transitionIn) } : {}),
        crop: { ...DEFAULT_CROP },
      };
    } else if (slot.kind === "shape") {
      const props = { ...(slot.shape ?? {}) };
      props.width = Math.max(2, Math.round(slot.width * s));
      props.height = Math.max(2, Math.round(slot.height * s));
      if (typeof props.radius === "number") props.radius = Math.max(0, Math.round(props.radius * s));
      clip = {
        id: rid("clip"),
        name: slot.name,
        plugin: typeof props.svgId === "string" ? "shape.svg" : "shape.rect",
        start,
        duration: dur,
        props,
        transform,
        animations,
        keyframes: structuredClone(keyframes),
        ...(transitionIn ? { transitionIn: structuredClone(transitionIn) } : {}),
        crop: { ...DEFAULT_CROP },
      };
    } else {
      // Media slot: auto-fill from unused assets, else a visible placeholder.
      const isVideoSlot = slot.kind === "video";
      const asset =
        (isVideoSlot ? freeVideos.shift() : undefined) ??
        freeImages.shift() ??
        (isVideoSlot ? freeVideos.shift() : undefined);
      if (asset) {
        usedAssets.add(asset.id);
        assetId = asset.id;
        const aw = asset.width ?? 640;
        const ah = asset.height ?? 360;
        const fit = Math.min((slot.width * s) / aw, (slot.height * s) / ah);
        clip = {
          id: rid("clip"),
          name: asset.name ?? slot.name,
          plugin: asset.type === "video" ? "video.basic" : "image.basic",
          start,
          duration: asset.type === "video" ? Math.min(dur, asset.duration ?? dur) : dur,
          props: {
            assetId: asset.id,
            width: Math.round(aw * fit),
            height: Math.round(ah * fit),
          },
          transform,
          animations,
          keyframes: structuredClone(keyframes),
          ...(transitionIn ? { transitionIn: structuredClone(transitionIn) } : {}),
          crop: { ...DEFAULT_CROP },
        };
      } else {
        clip = {
          id: rid("clip"),
          name: `${slot.kind === "video" ? "Video" : "Image"} — drop media here`,
          plugin: "shape.rect",
          start,
          duration: dur,
          props: {
            width: Math.max(16, Math.round(slot.width * s)),
            height: Math.max(16, Math.round(slot.height * s)),
            fill: "#181825",
            radius: Math.round(12 * Math.min(1, s)),
            placeholder: true,
          },
          transform: { ...transform, opacity: Math.min(transform.opacity, 0.6) },
          animations,
          keyframes: structuredClone(keyframes),
          ...(transitionIn ? { transitionIn: structuredClone(transitionIn) } : {}),
          crop: { ...DEFAULT_CROP },
        };
      }
    }
    entries.push({ slot, clip, assetId });
  }

  return { background, entries, duration: def.duration };
}

// ── Placeholders ───────────────────────────────────────────────────────────

export function isPlaceholderClip(clip: Clip): boolean {
  return clip.plugin === "shape.rect" && clip.props.placeholder === true;
}

/**
 * Replace a placeholder clip with real media, keeping its window,
 * animations, transition, motion path and placement. Returns the new clip
 * definition (the caller commits it into the project).
 */
export function mediaClipForPlaceholder(
  placeholder: Clip,
  asset: Project["assets"][number]
): Clip {
  const boxW = Number(placeholder.props.width) || 400;
  const boxH = Number(placeholder.props.height) || 300;
  const aw = asset.width ?? 640;
  const ah = asset.height ?? 360;
  const fit = Math.min(boxW / aw, boxH / ah);
  return {
    ...structuredClone(placeholder),
    id: rid("clip"),
    name: asset.name ?? asset.type,
    plugin: asset.type === "video" ? "video.basic" : "image.basic",
    props: {
      assetId: asset.id,
      width: Math.round(aw * fit),
      height: Math.round(ah * fit),
    },
  };
}
