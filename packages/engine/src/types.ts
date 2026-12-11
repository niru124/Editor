import type { Anchor, Asset, Clip, Keyframe, Project, Track, Transform } from "@vedit/schema";

export type { Anchor, Asset, Clip, Keyframe, Project, Track, Transform };

export interface FieldDef {
  key: string;
  label?: string;
  type: "string" | "number" | "color" | "select";
  options?: string[];
  min?: number;
  max?: number;
  step?: number;
}

export interface FrameContext {
  ctx: CanvasRenderingContext2D;
  stage: { width: number; height: number };
  time: number;
  localTime: number;
  clipDuration: number;
  assets: AssetStore;
  playing: boolean;
  /**
   * Set when the active clip is cropped AND the element renders in window
   * space: paint only this sub-rectangle of the source, sized cw×ch at the
   * element origin. Source-rect (u0,v0,cw,ch) refers to the full bitmap.
   */
  cropWindow?: { u0: number; v0: number; cw: number; ch: number };
  /**
   * Whether this clip's track is audible (not muted, and soloed when any
   * track is soloed). Media elements must stay silent when false.
   */
  trackAudible?: boolean;
}

export interface ElementPlugin<P = any> {
  id: string;
  label: string;
  defaults: P;
  fields?: FieldDef[];
  bounds?(props: P): { w: number; h: number };
  draw(frame: FrameContext, props: P, transform: Transform): void;
}

export interface AnimatableTarget {
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
}

export type AnimationGroup = "quick" | "in" | "out" | "loop" | "custom";

/** Declares the single magnitude slider a plugin exposes in the UI. */
export interface AnimationAmount {
  /** Key inside `params` the slider edits. */
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  unit?: string;
}

/**
 * Extra context handed to animation plugins (optional 4th `apply` arg).
 * `props` is the live merged element-props bag on the draw path: mutating it
 * (e.g. `props.blur = 4`) affects `element.draw` in the same frame. Callers
 * that evaluate transforms without props (gizmo bounds, hit-test) pass base
 * clip props instead — accepted divergence, documented in the app panel.
 */
export interface AnimationApplyCtx {
  props: Record<string, unknown>;
  clip: Clip;
  stage: { width: number; height: number };
}

export interface AnimationPlugin<P = any> {
  id: string;
  label: string;
  group?: AnimationGroup;
  loop?: boolean;
  amount?: AnimationAmount;
  defaults: P;
  apply(progress01: number, params: P, target: AnimatableTarget, ctx?: AnimationApplyCtx): void;
}

export type TransitionCategory =
  | "basic"
  | "dissolve"
  | "motion"
  | "wipe"
  | "iris"
  | "shape"
  | "custom";

/** Full-frame scene pair handed to a transition renderer. */
export interface TransitionContext {
  /** Target canvas (stage-sized, cleared) — the renderer paints the composite here. */
  ctx: CanvasRenderingContext2D;
  /** Outgoing scene frame. */
  left: HTMLCanvasElement;
  /** Incoming scene frame. */
  right: HTMLCanvasElement;
  width: number;
  height: number;
  /** Eased progress 0→1 across the transition window. */
  progress: number;
  /** Resolved directional variant ("from-left"…) when hasDirection. */
  direction: string;
}

export interface TransitionPlugin<P = any> {
  id: string;
  label: string;
  description?: string;
  category: TransitionCategory;
  hasDirection?: boolean;
  directions?: string[];
  /** freecut parity — frames at 30fps; the app converts to seconds. */
  defaultDurationFrames: number;
  minDurationFrames?: number;
  maxDurationFrames?: number;
  defaults: P;
  fields?: FieldDef[];
  apply(tctx: TransitionContext, params: P): void;
}

export class AssetStore {
  private images = new Map<string, HTMLImageElement>();
  private videos = new Map<string, HTMLVideoElement>();
  private audios = new Map<string, HTMLAudioElement>();
  private objectUrls = new Map<string, string>();
  private audioCtx: AudioContext | null = null;
  private audioGains = new Map<HTMLMediaElement, GainNode>();

  has(assetId: string): boolean {
    return this.images.has(assetId) || this.videos.has(assetId) || this.audios.has(assetId);
  }

  /**
   * Routes an audio/video element through a WebAudio gain node so volume can
   * exceed the element's hard 0–1 cap (boost up to ~2×). Returns undefined
   * when WebAudio is unavailable — callers fall back to el.volume.
   */
  audioGain(el: HTMLMediaElement): GainNode | undefined {
    try {
      if (!this.audioCtx) {
        const Ctor =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return undefined;
        this.audioCtx = new Ctor();
      }
      let gain = this.audioGains.get(el);
      if (!gain) {
        const source = this.audioCtx.createMediaElementSource(el);
        gain = this.audioCtx.createGain();
        source.connect(gain);
        gain.connect(this.audioCtx.destination);
        this.audioGains.set(el, gain);
      }
      if (this.audioCtx.state === "suspended") void this.audioCtx.resume();
      return gain;
    } catch {
      return undefined;
    }
  }

  async loadAsset(assetId: string, kind: "image" | "video" | "audio", url: string): Promise<void> {
    if (kind === "video") return this.loadVideo(assetId, url);
    if (kind === "audio") return this.loadAudio(assetId, url);
    return this.loadImage(assetId, url);
  }

  private async resolveUrl(assetId: string, url: string): Promise<string> {
    if (!url.startsWith("data:")) return url;
    const previous = this.objectUrls.get(assetId);
    if (previous) URL.revokeObjectURL(previous);
    const response = await fetch(url);
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    this.objectUrls.set(assetId, objectUrl);
    return objectUrl;
  }

  async loadImage(assetId: string, url: string): Promise<void> {
    let usable = url;
    try {
      usable = await this.resolveUrl(assetId, url);
    } catch (e) {
      console.warn(`[vedit] Failed to decode asset ${assetId}: ${e instanceof Error ? e.message : String(e)}`);
    }
    const img = new Image();
    img.decoding = "async";
    await new Promise<void>((resolve) => {
      img.onload = () => resolve();
      img.onerror = () => resolve();
      img.src = usable;
    });
    if (img.naturalWidth === 0) {
      console.warn(`[vedit] Image asset "${assetId}" did not load`);
    }
    this.images.set(assetId, img);
  }

  async loadVideo(assetId: string, url: string): Promise<void> {
    let usable = url;
    try {
      usable = await this.resolveUrl(assetId, url);
    } catch (e) {
      console.warn(`[vedit] Failed to decode asset ${assetId}: ${e instanceof Error ? e.message : String(e)}`);
    }
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };
      video.onloadeddata = done;
      video.oncanplay = done;
      video.onerror = done;
      window.setTimeout(done, 8000);
      video.src = usable;
      video.load();
    });
    if (video.error) {
      console.warn(`[vedit] Video asset "${assetId}" failed to decode (${video.error.message})`);
    }
    this.videos.set(assetId, video);
  }

  async loadAudio(assetId: string, url: string): Promise<void> {
    let usable = url;
    try {
      usable = await this.resolveUrl(assetId, url);
    } catch (e) {
      console.warn(`[vedit] Failed to decode asset ${assetId}: ${e instanceof Error ? e.message : String(e)}`);
    }
    const audio = document.createElement("audio");
    audio.preload = "auto";
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };
      audio.onloadeddata = done;
      audio.oncanplay = done;
      audio.onerror = done;
      window.setTimeout(done, 8000);
      audio.src = usable;
      audio.load();
    });
    if (audio.error) {
      console.warn(`[vedit] Audio asset "${assetId}" failed to decode (${audio.error.message})`);
    }
    this.audios.set(assetId, audio);
  }

  getImage(assetId: string): HTMLImageElement | undefined {
    return this.images.get(assetId);
  }

  getVideo(assetId: string): HTMLVideoElement | undefined {
    return this.videos.get(assetId);
  }

  getAudio(assetId: string): HTMLAudioElement | undefined {
    return this.audios.get(assetId);
  }
}
