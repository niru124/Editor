import {
  DEFAULT_CROP,
  DEFAULT_TRANSFORM,
  type Clip,
  type Crop,
  type Project,
  type Track,
  type Transform,
  type TransitionSpec,
} from "@vedit/schema";
import { clamp01, getEasing } from "./easing.js";
import { evalNumericTrack } from "./keyframes.js";
import type { Registry } from "./registry.js";
import type { TransitionPlugin } from "./types.js";
import { clipsAtTime, type ActiveClip } from "./timeline.js";
import { AssetStore, type AnimatableTarget, type FrameContext } from "./types.js";

const TRANSFORM_PROPS = ["x", "y", "scale", "rotation", "opacity"] as const;
type NumericTransformProp = (typeof TRANSFORM_PROPS)[number];

/** Elements whose draw() consumes frame.cropWindow and paints only the visible window. */
export const WINDOW_AWARE_ELEMENTS = new Set(["image.basic", "video.basic", "shape.svg"]);

export class Renderer {
  readonly assets = new AssetStore();
  private warnings = new Set<string>();

  constructor(private registry: Registry) {}

  async prepare(project: Project, resolveSrc?: (src: string) => string): Promise<void> {
    this.warnings.clear();
    const resolve = resolveSrc ?? ((s: string) => s);
    await Promise.all(
      project.assets
        .filter((a) => !this.assets.has(a.id))
        .map((a) =>
          this.assets.loadAsset(
            a.id,
            a.type === "video" ? "video" : a.type === "audio" ? "audio" : "image",
            resolve(a.src)
          )
        )
    );
  }

  mergedCrop(clip: Clip): Crop {
    return { ...DEFAULT_CROP, ...clip.crop };
  }

  visualBounds(
    element: { bounds?: (props: Record<string, unknown>) => { w: number; h: number } },
    props: Record<string, unknown>,
    clip: Clip
  ): { w: number; h: number } | null {
    if (!element.bounds) return null;
    let full: { w: number; h: number };
    try {
      full = element.bounds(props);
    } catch {
      return null;
    }
    if (!(full.w > 0 && full.h > 0)) return null;
    const crop = this.mergedCrop(clip);
    return {
      w: Math.max(1, full.w - crop.left - crop.right),
      h: Math.max(1, full.h - crop.top - crop.bottom),
    };
  }

  getGizmoState(
    project: Project,
    t: number,
    clipId: string
  ): {
    transform: Transform;
    full: { w: number; h: number };
    visual: { w: number; h: number };
    /** World-space delta from the transform origin to the visible-window center. */
    windowOffset: { x: number; y: number };
    /** Merged (defaults + clip) crop in source units. */
    crop: { left: number; right: number; top: number; bottom: number };
  } | null {
    const active = clipsAtTime(project, t).find((a) => a.clip.id === clipId);
    if (!active) return null;
    const element = this.registry.getElement(active.clip.plugin);
    if (!element) return null;
    const props = { ...element.defaults, ...active.clip.props };
    let full: { w: number; h: number };
    try {
      full = element.bounds ? element.bounds(props) : { w: 0, h: 0 };
    } catch {
      return null;
    }
    if (!(full.w > 0 && full.h > 0)) return null;
    const crop = this.mergedCrop(active.clip);
    const visual = {
      w: Math.max(1, full.w - crop.left - crop.right),
      h: Math.max(1, full.h - crop.top - crop.bottom),
    };
    // Window-center offset in source coords, rotated to world and scaled.
    const tr = this.evaluateTransform(active.clip, active.localTime);
    const lx = (crop.left - crop.right) / 2;
    const ly = (crop.top - crop.bottom) / 2;
    const rad = (tr.rotation * Math.PI) / 180;
    const windowOffset = {
      x: (lx * Math.cos(rad) - ly * Math.sin(rad)) * tr.scale,
      y: (lx * Math.sin(rad) + ly * Math.cos(rad)) * tr.scale,
    };
    return {
      transform: tr,
      full,
      visual,
      windowOffset,
      crop,
    };
  }

  renderFrame(
    ctx: CanvasRenderingContext2D,
    project: Project,
    t: number,
    opts?: {
      playing?: boolean;
      selectedClipId?: string | null;
      cropMode?: boolean;
      /** UI-only: skip drawing this clip (e.g. in-place text editing shows an overlay instead). */
      hiddenClipId?: string | null;
      /** Extra multi-selected clips — drawn as dashed boxes on the stage. */
      selectedClipIds?: string[];
      /** Skip the background fill (transparent-alpha export). */
      transparent?: boolean;
      /**
       * Project units per CSS pixel of the on-screen stage. Editor overlays
       * (selection handles, crop handles, multi-select boxes) are sized in
       * CSS pixels, so they stay legible and clickable at any stage size or
       * aspect ratio. Leave at 1 for offscreen/export rendering.
       */
      uiScale?: number;
    }
  ): void {
    const playing = opts?.playing ?? false;
    const uiScale = opts?.uiScale && opts.uiScale > 0 ? opts.uiScale : 1;
    const { width, height, background } = project.meta;
    ctx.save();
    if (opts?.transparent) {
      ctx.clearRect(0, 0, width, height);
    } else {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.restore();

    // Track-by-track (track N paints over track N-1). Within a track an
    // incoming clip whose transitionIn window covers `t` composites against
    // the outgoing neighbor instead of plain painting.
    for (const track of project.tracks) {
      if (track.hidden) continue;
      const actives: ActiveClip[] = [];
      for (const clip of track.clips) {
        const localTime = t - clip.start;
        if (localTime >= 0 && localTime < clip.duration) {
          actives.push({ track, clip, localTime });
        }
      }
      actives.sort((a, b) => a.clip.start - b.clip.start);

      for (const active of actives) {
        if (opts?.hiddenClipId && active.clip.id === opts.hiddenClipId) continue;
        const spec = active.clip.transitionIn;
        const def = spec ? this.registry.getTransition(spec.presentation) : undefined;
        if (!spec || !def || !(spec.duration > 0) || active.localTime >= spec.duration || typeof document === "undefined") {
          this.renderClip(ctx, project, active, playing);
          continue;
        }
        this.renderTrackTransition(ctx, project, t, track, active, spec, def, playing);
      }
    }

    const selectedId = opts?.selectedClipId;
    // Multi-selection feedback: dashed boxes around non-primary members so
    // Ctrl/Cmd/Shift-click selections are visible on the canvas.
    const extraIds = (opts?.selectedClipIds ?? []).filter((id) => id && id !== selectedId);
    for (const id of extraIds) {
      this.renderMultiBox(ctx, project, t, id, uiScale);
    }
    if (selectedId) {
      this.renderSelection(ctx, project, t, selectedId, opts?.cropMode ?? false, uiScale);
    }
  }

  /** Light-weight dashed footprint box for a multi-selected clip. */
  private renderMultiBox(
    ctx: CanvasRenderingContext2D,
    project: Project,
    t: number,
    clipId: string,
    uiScale: number
  ): void {
    const active = clipsAtTime(project, t).find((a) => a.clip.id === clipId);
    if (!active) return;
    const element = this.registry.getElement(active.clip.plugin);
    if (!element) return;
    const props = { ...element.defaults, ...active.clip.props };
    let size: { w: number; h: number } | null = null;
    try {
      size = this.visualBounds(element, props, active.clip);
    } catch {
      size = null;
    }
    if (!size) return;
    const tr = this.evaluateTransform(active.clip, active.localTime);
    ctx.save();
    ctx.translate(tr.x, tr.y);
    if (tr.rotation !== 0) ctx.rotate((tr.rotation * Math.PI) / 180);
    ctx.scale(tr.scale, tr.scale);
    ctx.strokeStyle = "#cba6f7";
    ctx.lineWidth = (1.6 * uiScale) / tr.scale;
    ctx.setLineDash([(5 * uiScale) / tr.scale, (4 * uiScale) / tr.scale]);
    const ox = tr.anchor === "center" ? -size.w / 2 : 0;
    const oy = tr.anchor === "center" ? -size.h / 2 : 0;
    ctx.strokeRect(ox, oy, size.w, size.h);
    ctx.restore();
  }

  /** Pooled full-stage canvases for the transition compositor. */
  private scenePool = new Map<string, HTMLCanvasElement>();

  private sceneCanvas(key: string, w: number, h: number): HTMLCanvasElement {
    let cv = this.scenePool.get(key);
    if (!cv) {
      cv = document.createElement("canvas");
      this.scenePool.set(key, cv);
    }
    if (cv.width !== w || cv.height !== h) {
      cv.width = w;
      cv.height = h;
    }
    return cv;
  }

  private resetCtx(c: CanvasRenderingContext2D): void {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.globalCompositeOperation = "source-over";
    c.filter = "none";
  }

  /**
   * Composite a transitioning incoming clip:
   *   base   = stage before the incoming clip paints
   *   left   = outgoing scene (base + extended outgoing neighbor)
   *   right  = incoming scene (base + incoming clip)
   * then paste the presentation's composite over the stage wholesale.
   */
  private renderTrackTransition(
    ctx: CanvasRenderingContext2D,
    project: Project,
    t: number,
    track: Track,
    active: ActiveClip,
    spec: TransitionSpec,
    def: TransitionPlugin,
    playing: boolean
  ): void {
    const { width: W, height: H } = project.meta;

    // Outgoing neighbor on this same track: nearest previous clip that is
    // adjacent to or overlapping the incoming clip.
    let prev: Clip | null = null;
    for (const c of track.clips) {
      if (c.id === active.clip.id || c.start >= active.clip.start) continue;
      if (c.start + c.duration >= active.clip.start - 1e-6) {
        if (!prev || c.start > prev.start) prev = c;
      }
    }

    const base = this.sceneCanvas("base", W, H);
    const bctx = base.getContext("2d");
    const left = this.sceneCanvas("left", W, H);
    const lctx = left.getContext("2d");
    const right = this.sceneCanvas("right", W, H);
    const rctx = right.getContext("2d");
    const work = this.sceneCanvas("work", W, H);
    const wctx = work.getContext("2d");
    if (!bctx || !lctx || !rctx || !wctx) return;

    this.resetCtx(bctx);
    bctx.clearRect(0, 0, W, H);
    bctx.drawImage(ctx.canvas, 0, 0);

    // Left scene: stage + outgoing neighbor force-rendered past its end
    // (hidden-handle extension), unless it is still active and thus already
    // part of the base.
    this.resetCtx(lctx);
    lctx.clearRect(0, 0, W, H);
    lctx.drawImage(base, 0, 0);
    if (prev && t - prev.start >= prev.duration) {
      this.renderClip(lctx, project, { track, clip: prev, localTime: t - prev.start }, false);
    }

    // Right scene: base + incoming clip (later-start clips paint on top,
    // matching normal overlap rendering).
    this.resetCtx(rctx);
    rctx.clearRect(0, 0, W, H);
    rctx.drawImage(base, 0, 0);
    this.renderClip(rctx, project, active, playing);

    this.resetCtx(wctx);
    wctx.clearRect(0, 0, W, H);
    const eased = getEasing(spec.easing)(clamp01(active.localTime / spec.duration));
    try {
      def.apply(
        { ctx: wctx, left, right, width: W, height: H, progress: eased, direction: spec.direction ?? "" },
        { ...def.defaults, ...spec.params }
      );
    } catch (e) {
      const name = e instanceof Error ? e.name : "Error";
      this.warn(
        `Transition "${spec.presentation}" failed (${name}): ${e instanceof Error ? e.message : String(e)} — falling back to a hard cut`
      );
      // Never leave the frame frozen mid-cut: paste the incoming scene.
      wctx.setTransform(1, 0, 0, 1, 0, 0);
      wctx.globalAlpha = 1;
      wctx.clearRect(0, 0, W, H);
      wctx.drawImage(right, 0, 0);
    }

    ctx.save();
    ctx.globalAlpha = 1;
    ctx.drawImage(work, 0, 0);
    ctx.restore();
  }

  private renderSelection(
    ctx: CanvasRenderingContext2D,
    project: Project,
    t: number,
    clipId: string,
    cropMode: boolean,
    uiScale: number
  ): void {
    const gizmo = this.getGizmoState(project, t, clipId);
    if (!gizmo) return;
    const { transform: tr, full, crop } = gizmo;

    // Visible window in anchor-local source coords.
    const u0 = crop.left;
    const u1 = Math.max(u0 + 1, full.w - crop.right);
    const v0 = crop.top;
    const v1 = Math.max(v0 + 1, full.h - crop.bottom);
    const ox = (tr.anchor === "center" ? -full.w / 2 : 0) + u0;
    const oy = (tr.anchor === "center" ? -full.h / 2 : 0) + v0;
    const size = { w: u1 - u0, h: v1 - v0 };

    ctx.save();
    ctx.translate(tr.x, tr.y);
    if (tr.rotation !== 0) ctx.rotate((tr.rotation * Math.PI) / 180);
    // Selection box ignores flips — the mirrored window occupies the same
    // footprint for symmetric crops, and gizmo interaction stays unflipped.
    ctx.scale(tr.scale, tr.scale);

    ctx.strokeStyle = "#89b4fa";
    ctx.lineWidth = (2 * uiScale) / tr.scale;
    ctx.setLineDash([(6 * uiScale) / tr.scale, (4 * uiScale) / tr.scale]);
    ctx.strokeRect(ox, oy, size.w, size.h);
    ctx.setLineDash([]);

    const hs = (10 * uiScale) / tr.scale;
    ctx.fillStyle = "#89b4fa";
    for (const [cx, cy] of [
      [ox, oy],
      [ox + size.w, oy],
      [ox, oy + size.h],
      [ox + size.w, oy + size.h],
    ] as const) {
      ctx.fillRect(cx - hs / 2, cy - hs / 2, hs, hs);
    }

    const stemLen = (30 * uiScale) / tr.scale;
    const topMidX = ox + size.w / 2;
    ctx.beginPath();
    ctx.moveTo(topMidX, oy);
    ctx.lineTo(topMidX, oy - stemLen);
    ctx.strokeStyle = "#a6e3a1";
    ctx.lineWidth = (2 * uiScale) / tr.scale;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(topMidX, oy - stemLen, (8 * uiScale) / tr.scale, 0, Math.PI * 2);
    ctx.fillStyle = "#a6e3a1";
    ctx.fill();

    if (cropMode) {
      const cs = (11 * uiScale) / tr.scale;
      ctx.fillStyle = "#94e2d5";
      for (const [cx, cy] of [
        [topMidX, oy],
        [topMidX, oy + size.h],
        [ox, oy + size.h / 2],
        [ox + size.w, oy + size.h / 2],
      ] as const) {
        ctx.fillRect(cx - cs / 2, cy - cs / 2, cs, cs);
      }
    }
    ctx.restore();
  }

  private renderClip(
    ctx: CanvasRenderingContext2D,
    project: Project,
    active: ActiveClip,
    playing: boolean
  ): void {
    const { clip, localTime } = active;
    const element = this.registry.getElement(clip.plugin);
    if (!element) {
      this.warn(`Unknown element plugin "${clip.plugin}" (clip ${clip.id})`);
      return;
    }

    // Build props BEFORE evaluating animations and pass the same object in:
    // a snippet animation mutating ctx.props must affect this frame's draw.
    const props = { ...element.defaults, ...clip.props };
    const transform = this.evaluateTransform(clip, localTime, {
      props,
      stage: { width: project.meta.width, height: project.meta.height },
    });

    ctx.save();
    ctx.globalAlpha = clamp01(transform.opacity);
    // Blend mode + color grade wrap the whole element draw (save/restore
    // resets both). "normal" is source-over — the default composite op.
    if (clip.blendMode && clip.blendMode !== "normal") {
      ctx.globalCompositeOperation = clip.blendMode;
    }
    if (clip.grade) {
      const g = clip.grade;
      ctx.filter = `brightness(${g.brightness}) contrast(${g.contrast}) saturate(${g.saturation}) hue-rotate(${g.hueRotate}deg)`;
    }
    ctx.translate(transform.x, transform.y);
    if (transform.rotation !== 0) {
      ctx.rotate((transform.rotation * Math.PI) / 180);
    }
    if (transform.scale !== 1 || transform.flipX || transform.flipY) {
      ctx.scale(
        transform.scale * (transform.flipX ? -1 : 1),
        transform.scale * (transform.flipY ? -1 : 1)
      );
    }

    const crop = this.mergedCrop(clip);
    const isCropped = crop.left > 0 || crop.right > 0 || crop.top > 0 || crop.bottom > 0;
    // Elements that render in window space paint only the visible sub-rect,
    // so radius/rounded corners and animation pivots reference the cropped
    // image rather than the original full frame.
    const windowAware = WINDOW_AWARE_ELEMENTS.has(clip.plugin);
    let cropWindow: FrameContext["cropWindow"] | undefined;
    if (isCropped && windowAware) {
      const fullBox = element.bounds ? element.bounds(props) : null;
      if (fullBox && fullBox.w > 0 && fullBox.h > 0) {
        cropWindow = {
          u0: crop.left,
          v0: crop.top,
          cw: Math.max(1, fullBox.w - crop.left - crop.right),
          ch: Math.max(1, fullBox.h - crop.top - crop.bottom),
        };
        // Shift the pivot from the full-frame center to the visible-window
        // center (local source units — applied inside rotate/scale space).
        ctx.translate(
          (crop.left - crop.right) / 2,
          (crop.top - crop.bottom) / 2
        );
      }
    } else if (isCropped) {
      const fullBox = element.bounds ? element.bounds(props) : null;
      if (fullBox && fullBox.w > 0 && fullBox.h > 0) {
        const cw = Math.max(1, fullBox.w - crop.left - crop.right);
        const ch = Math.max(1, fullBox.h - crop.top - crop.bottom);
        const x0 = transform.anchor === "center" ? -fullBox.w / 2 + crop.left : crop.left;
        const y0 = transform.anchor === "center" ? -fullBox.h / 2 + crop.top : crop.top;
        ctx.beginPath();
        ctx.rect(x0, y0, cw, ch);
        ctx.clip();
        // Intentionally no re-centering translate: source content stays
        // pinned in world space, so cropping one edge moves only that edge.
        // The gizmo layer applies the same window offset for handles.
      }
    }

    // A hidden/muted solo track must not suppress everyone else's audio.
    const anySolo = project.tracks.some((t) => t.solo && !t.hidden && !t.muted);
    const frame: FrameContext = {
      ctx,
      stage: { width: project.meta.width, height: project.meta.height },
      time: clip.start + localTime,
      localTime,
      clipDuration: clip.duration,
      assets: this.assets,
      playing,
      cropWindow,
      trackAudible: !active.track.muted && (!anySolo || !!active.track.solo),
    };

    try {
      element.draw(frame, props, transform);
    } catch (e) {
      this.warn(`Error drawing clip ${clip.id}: ${e instanceof Error ? e.message : String(e)}`);
    }
    ctx.restore();
  }

  evaluateTransform(
    clip: Clip,
    localTime: number,
    opts?: { props?: Record<string, unknown>; stage?: { width: number; height: number } }
  ): Transform {
    const kf = (prop: NumericTransformProp): number =>
      evalNumericTrack(lookupKeyframes(clip.keyframes, prop), localTime, clip.transform[prop]);
    const target: AnimatableTarget = {
      x: kf("x"),
      y: kf("y"),
      scale: kf("scale"),
      rotation: kf("rotation"),
      opacity: kf("opacity"),
    };
    for (const key of Object.keys(clip.keyframes)) {
      const prop = normalizeProp(key);
      if (!(TRANSFORM_PROPS as readonly string[]).includes(prop)) {
        this.warn(`Keyframes target unknown prop "${key}" (clip ${clip.id})`);
      }
    }

    for (const anim of clip.animations) {
      const plugin = this.registry.getAnimation(anim.plugin);
      if (!plugin) {
        this.warn(`Unknown animation plugin "${anim.plugin}" (clip ${clip.id})`);
        continue;
      }
      const lt = localTime - anim.start;
      if (lt < 0) continue;
      if (!plugin.loop && lt > anim.duration) continue;
      const raw = lt / anim.duration;
      const p01 = plugin.loop ? raw - Math.floor(raw) : clamp01(raw);
      const eased = getEasing(anim.easing)(p01);
      const params = { ...plugin.defaults, ...anim.params };
      try {
        plugin.apply(eased, params, target, {
          props: opts?.props ?? { ...clip.props },
          clip,
          stage: opts?.stage ?? { width: 1280, height: 720 },
        });
      } catch (e) {
        this.warn(`Error applying animation "${anim.plugin}": ${e instanceof Error ? e.message : String(e)}`);
      }
    }

    // Flips are static (not animatable) — carried straight from the base transform.
    return {
      ...DEFAULT_TRANSFORM,
      anchor: clip.transform.anchor,
      ...target,
      flipX: clip.transform.flipX,
      flipY: clip.transform.flipY,
    };
  }

  takeWarnings(): string[] {
    const out = [...this.warnings];
    this.warnings.clear();
    return out;
  }

  hitTest(project: Project, t: number, x: number, y: number): string | null {
    const active = clipsAtTime(project, t);
    for (let i = active.length - 1; i >= 0; i--) {
      const { clip, localTime } = active[i]!;
      const element = this.registry.getElement(clip.plugin);
      if (!element) continue;
      const props = { ...element.defaults, ...clip.props };
      const size = this.visualBounds(element, props, clip);
      if (!size) continue;

      const tr = this.evaluateTransform(clip, localTime);
      // Window-aware cropped elements pivot on the visible-window center.
      let cx = tr.x;
      let cy = tr.y;
      if (WINDOW_AWARE_ELEMENTS.has(clip.plugin)) {
        const crop = this.mergedCrop(clip);
        const lx = (crop.left - crop.right) / 2;
        const ly = (crop.top - crop.bottom) / 2;
        const rad = (tr.rotation * Math.PI) / 180;
        cx += (lx * Math.cos(rad) - ly * Math.sin(rad)) * tr.scale;
        cy += (lx * Math.sin(rad) + ly * Math.cos(rad)) * tr.scale;
      }
      const rad = (-tr.rotation * Math.PI) / 180;
      const dx = x - cx;
      const dy = y - cy;
      const lx = (dx * Math.cos(rad) - dy * Math.sin(rad)) / tr.scale;
      const ly = (dx * Math.sin(rad) + dy * Math.cos(rad)) / tr.scale;

      const inBox =
        tr.anchor === "center"
          ? Math.abs(lx) <= size.w / 2 && Math.abs(ly) <= size.h / 2
          : lx >= 0 && ly >= 0 && lx <= size.w && ly <= size.h;
      if (inBox) return clip.id;
    }
    return null;
  }

  private warn(msg: string): void {
    console.warn(`[vedit] ${msg}`);
    this.warnings.add(msg);
  }
}

function normalizeProp(key: string): string {
  return key.replace(/^transform\./, "");
}

function lookupKeyframes(map: Clip["keyframes"], prop: NumericTransformProp) {
  return map[prop] ?? map[`transform.${prop}`];
}
