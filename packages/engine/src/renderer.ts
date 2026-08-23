import { DEFAULT_TRANSFORM, type Clip, type Project, type Transform } from "@vedit/schema";
import { clamp01, getEasing } from "./easing.js";
import { evalNumericTrack } from "./keyframes.js";
import type { Registry } from "./registry.js";
import { clipsAtTime, type ActiveClip } from "./timeline.js";
import { AssetStore, type AnimatableTarget, type FrameContext } from "./types.js";

const TRANSFORM_PROPS = ["x", "y", "scale", "rotation", "opacity"] as const;
type NumericTransformProp = (typeof TRANSFORM_PROPS)[number];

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
          this.assets.loadAsset(a.id, a.type === "video" ? "video" : "image", resolve(a.src))
        )
    );
  }

  renderFrame(
    ctx: CanvasRenderingContext2D,
    project: Project,
    t: number,
    opts?: { playing?: boolean; selectedClipId?: string | null }
  ): void {
    const playing = opts?.playing ?? false;
    const { width, height, background } = project.meta;
    ctx.save();
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();

    for (const active of clipsAtTime(project, t)) {
      this.renderClip(ctx, project, active, playing);
    }

    const selectedId = opts?.selectedClipId;
    if (selectedId) {
      this.renderSelection(ctx, project, t, selectedId);
    }
  }

  private renderSelection(
    ctx: CanvasRenderingContext2D,
    project: Project,
    t: number,
    clipId: string
  ): void {
    const active = clipsAtTime(project, t).find((a) => a.clip.id === clipId);
    if (!active) return;
    const element = this.registry.getElement(active.clip.plugin);
    if (!element?.bounds) return;
    const props = { ...element.defaults, ...active.clip.props };
    let size: { w: number; h: number };
    try {
      size = element.bounds(props);
    } catch {
      return;
    }
    if (!(size.w > 0 && size.h > 0)) return;

    const tr = this.evaluateTransform(active.clip, active.localTime);
    ctx.save();
    ctx.translate(tr.x, tr.y);
    if (tr.rotation !== 0) ctx.rotate((tr.rotation * Math.PI) / 180);
    ctx.scale(tr.scale, tr.scale);

    const ox = tr.anchor === "center" ? -size.w / 2 : 0;
    const oy = tr.anchor === "center" ? -size.h / 2 : 0;

    ctx.strokeStyle = "#3b82f6";
    ctx.lineWidth = 2 / tr.scale;
    ctx.setLineDash([6 / tr.scale, 4 / tr.scale]);
    ctx.strokeRect(ox, oy, size.w, size.h);
    ctx.setLineDash([]);

    const hs = 9 / tr.scale;
    ctx.fillStyle = "#3b82f6";
    for (const [cx, cy] of [
      [ox, oy],
      [ox + size.w, oy],
      [ox, oy + size.h],
      [ox + size.w, oy + size.h],
    ] as const) {
      ctx.fillRect(cx - hs / 2, cy - hs / 2, hs, hs);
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

    ctx.save();
    ctx.globalAlpha = clamp01(transform.opacity);
    ctx.translate(transform.x, transform.y);
    if (transform.rotation !== 0) {
      ctx.rotate((transform.rotation * Math.PI) / 180);
    }
    if (transform.scale !== 1) {
      ctx.scale(transform.scale, transform.scale);
    }

    const frame: FrameContext = {
      ctx,
      stage: { width: project.meta.width, height: project.meta.height },
      time: clip.start + localTime,
      localTime,
      assets: this.assets,
      playing,
    };

    try {
      element.draw(frame, props, transform);
    } catch (e) {
      this.warn(`Error drawing clip ${clip.id}: ${e instanceof Error ? e.message : String(e)}`);
    }
    ctx.restore();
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
      if (lt < 0 || lt > anim.duration) continue;
      const p01 = clamp01(lt / anim.duration);
      const eased = getEasing(anim.easing)(p01);
      const params = { ...plugin.defaults, ...anim.params };
      try {
        plugin.apply(eased, params, target);
      } catch (e) {
        this.warn(`Error applying animation "${anim.plugin}": ${e instanceof Error ? e.message : String(e)}`);
      }
    }

    return { ...DEFAULT_TRANSFORM, anchor: clip.transform.anchor, ...target };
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
      if (!element?.bounds) continue;
      const props = { ...element.defaults, ...clip.props };
      let size: { w: number; h: number };
      try {
        size = element.bounds(props);
      } catch {
        continue;
      }
      if (!(size.w > 0 && size.h > 0)) continue;

      const tr = this.evaluateTransform(clip, localTime);
      const rad = (-tr.rotation * Math.PI) / 180;
      const dx = x - tr.x;
      const dy = y - tr.y;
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
