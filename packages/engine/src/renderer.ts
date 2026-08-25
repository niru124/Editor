import {
  DEFAULT_CROP,
  DEFAULT_TRANSFORM,
  type Clip,
  type Crop,
  type Project,
  type Transform,
} from "@vedit/schema";
import { clamp01, getEasing } from "./easing.js";
import { evalNumericTrack } from "./keyframes.js";
import type { Registry } from "./registry.js";
import { clipsAtTime, type ActiveClip } from "./timeline.js";
import { AssetStore, type AnimatableTarget, type EffectContext, type FrameContext } from "./types.js";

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
    }
  ): void {
    const playing = opts?.playing ?? false;
    const { width, height, background } = project.meta;
    ctx.save();
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();

    for (const active of clipsAtTime(project, t)) {
      if (opts?.hiddenClipId && active.clip.id === opts.hiddenClipId) continue;
      this.renderClip(ctx, project, active, playing);
    }

    const selectedId = opts?.selectedClipId;
    if (selectedId) {
      this.renderSelection(ctx, project, t, selectedId, opts?.cropMode ?? false);
    }
  }

  private renderSelection(
    ctx: CanvasRenderingContext2D,
    project: Project,
    t: number,
    clipId: string,
    cropMode: boolean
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
    ctx.lineWidth = 2 / tr.scale;
    ctx.setLineDash([6 / tr.scale, 4 / tr.scale]);
    ctx.strokeRect(ox, oy, size.w, size.h);
    ctx.setLineDash([]);

    const hs = 9 / tr.scale;
    ctx.fillStyle = "#89b4fa";
    for (const [cx, cy] of [
      [ox, oy],
      [ox + size.w, oy],
      [ox, oy + size.h],
      [ox + size.w, oy + size.h],
    ] as const) {
      ctx.fillRect(cx - hs / 2, cy - hs / 2, hs, hs);
    }

    const stemLen = 26 / tr.scale;
    const topMidX = ox + size.w / 2;
    ctx.beginPath();
    ctx.moveTo(topMidX, oy);
    ctx.lineTo(topMidX, oy - stemLen);
    ctx.strokeStyle = "#a6e3a1";
    ctx.lineWidth = 2 / tr.scale;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(topMidX, oy - stemLen, 7 / tr.scale, 0, Math.PI * 2);
    ctx.fillStyle = "#a6e3a1";
    ctx.fill();

    if (cropMode) {
      const cs = 10 / tr.scale;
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

    const transform = this.evaluateTransform(clip, localTime);
    const props = { ...element.defaults, ...clip.props };

    // The full draw routine for this clip, parameterized by target context
    // and extra pre-translate offset (the effects path renders into a
    // region-local scratch canvas).
    const paint = (target: CanvasRenderingContext2D, dx: number, dy: number): void => {
      target.save();
      target.globalAlpha = clamp01(transform.opacity);
      target.translate(transform.x + dx, transform.y + dy);
      if (transform.rotation !== 0) {
        target.rotate((transform.rotation * Math.PI) / 180);
      }
      if (transform.scale !== 1 || transform.flipX || transform.flipY) {
        target.scale(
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
          target.translate(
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
          target.beginPath();
          target.rect(x0, y0, cw, ch);
          target.clip();
          // Intentionally no re-centering translate: source content stays
          // pinned in world space, so cropping one edge moves only that edge.
          // The gizmo layer applies the same window offset for handles.
        }
      }

      const frame: FrameContext = {
        ctx: target,
        stage: { width: project.meta.width, height: project.meta.height },
        time: clip.start + localTime,
        localTime,
        clipDuration: clip.duration,
        assets: this.assets,
        playing,
        cropWindow,
      };

      try {
        element.draw(frame, props, transform);
      } catch (e) {
        this.warn(`Error drawing clip ${clip.id}: ${e instanceof Error ? e.message : String(e)}`);
      }
      target.restore();
    };

    const fxs = (clip.effects ?? []).filter((inst) => {
      if (!inst.enabled) return false;
      if (!this.registry.getEffect(inst.type)) {
        this.warnOnce(`Unknown effect plugin "${inst.type}" (clip ${clip.id})`);
        return false;
      }
      return true;
    });
    if (fxs.length === 0 || typeof document === "undefined") {
      paint(ctx, 0, 0);
      return;
    }

    // Render the clip alone into a region-local scratch, post-process, paste.
    const box = this.effectBox(project, active, element, props, transform);
    if (!box) {
      paint(ctx, 0, 0);
      return;
    }
    const scratch = this.fxCanvas("base", box.w, box.h);
    const sctx = scratch.getContext("2d");
    if (!sctx) {
      paint(ctx, 0, 0);
      return;
    }
    paint(sctx, -box.x, -box.y);

    // One composed CSS-filter pass for all filter-grade contributions.
    const filterStr = fxs
      .map((inst) => {
        const def = this.registry.getEffect(inst.type)!;
        try {
          return def.filterPart?.({ ...def.defaults, ...inst.params }) ?? "";
        } catch {
          return "";
        }
      })
      .filter((s) => s.length > 0)
      .join(" ");
    let surface: HTMLCanvasElement = scratch;
    if (filterStr) {
      const work = this.fxCanvas("work", box.w, box.h);
      const wctx = work.getContext("2d");
      if (wctx) {
        wctx.setTransform(1, 0, 0, 1, 0, 0);
        wctx.globalAlpha = 1;
        wctx.clearRect(0, 0, box.w, box.h);
        wctx.filter = filterStr;
        wctx.drawImage(surface, 0, 0);
        wctx.filter = "none";
        surface = work;
      }
    }

    for (const inst of fxs) {
      const def = this.registry.getEffect(inst.type)!;
      const ectx: EffectContext = {
        ctx: surface.getContext("2d")!,
        width: box.w,
        height: box.h,
        time: localTime,
        absoluteTime: clip.start + localTime,
      };
      try {
        def.apply(ectx, { ...def.defaults, ...inst.params });
      } catch (e) {
        this.warn(`Error applying effect "${inst.type}": ${e instanceof Error ? e.message : String(e)}`);
      }
    }

    ctx.save();
    ctx.globalAlpha = 1;
    ctx.drawImage(surface, box.x, box.y);
    ctx.restore();
  }

  /** Pooled scratch canvases for the effects pipeline, reused across frames. */
  private fxPool = new Map<string, HTMLCanvasElement>();

  private fxCanvas(key: string, w: number, h: number): HTMLCanvasElement {
    let cv = this.fxPool.get(key);
    if (!cv) {
      cv = document.createElement("canvas");
      this.fxPool.set(key, cv);
    }
    if (cv.width !== w || cv.height !== h) {
      cv.width = w;
      cv.height = h;
    }
    return cv;
  }

  /**
   * Axis-aligned stage-space bounding box of the clip's visual footprint,
   * padded for effect bleed (channel splits, glow, wave displacement).
   */
  private effectBox(
    project: Project,
    active: ActiveClip,
    element: { bounds?: (props: Record<string, unknown>) => { w: number; h: number } },
    props: Record<string, unknown>,
    transform: Transform
  ): { x: number; y: number; w: number; h: number } | null {
    const crop = this.mergedCrop(active.clip);
    const full = (() => {
      try {
        return element.bounds ? element.bounds(props) : null;
      } catch {
        return null;
      }
    })();
    const w = full && full.w > 0 ? Math.max(1, full.w - crop.left - crop.right) : project.meta.width;
    const h = full && full.h > 0 ? Math.max(1, full.h - crop.top - crop.bottom) : project.meta.height;

    const rad = (transform.rotation * Math.PI) / 180;
    const cos = Math.abs(Math.cos(rad));
    const sin = Math.abs(Math.sin(rad));
    const s = transform.scale;
    // Anchor-relative local rect, rotated → world AABB.
    const x0 = transform.anchor === "center" ? -w / 2 : 0;
    const y0 = transform.anchor === "center" ? -h / 2 : 0;
    const corners: [number, number][] = [
      [x0, y0],
      [x0 + w, y0],
      [x0, y0 + h],
      [x0 + w, y0 + h],
    ];
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [lx, ly] of corners) {
      const wx = transform.x + (lx * cos - ly * sin) * s;
      const wy = transform.y + (lx * sin + ly * cos) * s;
      minX = Math.min(minX, wx);
      minY = Math.min(minY, wy);
      maxX = Math.max(maxX, wx);
      maxY = Math.max(maxY, wy);
    }
    const M = 48;
    const rx0 = Math.max(0, Math.floor(minX - M));
    const ry0 = Math.max(0, Math.floor(minY - M));
    const rx1 = Math.min(project.meta.width, Math.ceil(maxX + M));
    const ry1 = Math.min(project.meta.height, Math.ceil(maxY + M));
    if (rx1 - rx0 < 2 || ry1 - ry0 < 2) return null;
    return { x: rx0, y: ry0, w: rx1 - rx0, h: ry1 - ry0 };
  }

  private warnOnce(msg: string): void {
    if (this.warnings.has(msg)) return;
    this.warn(msg);
  }

  evaluateTransform(clip: Clip, localTime: number): Transform {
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
        plugin.apply(eased, params, target);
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
