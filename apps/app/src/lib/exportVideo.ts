import type { Project } from "@vedit/schema";
import { renderer } from "./render";
import { useEditor } from "../store";

/** Video container/codec choice shown in the export dialog. */
export interface VideoFormatOption {
  id: string;
  label: string;
  extension: string;
  /** Ordered by preference — first supported MIME wins. */
  mimeCandidates: string[];
  description: string;
}

export const VIDEO_FORMATS: VideoFormatOption[] = [
  {
    id: "webm-vp9",
    label: "WebM (VP9)",
    extension: "webm",
    mimeCandidates: ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp9", "video/webm"],
    description: "Best quality per MB. Plays in Chrome, Firefox, Edge.",
  },
  {
    id: "webm-vp8",
    label: "WebM (VP8)",
    extension: "webm",
    mimeCandidates: ["video/webm;codecs=vp8,opus", "video/webm;codecs=vp8", "video/webm"],
    description: "Widest WebM support, slightly bigger files than VP9.",
  },
  {
    id: "mp4-h264",
    label: "MP4 (H.264)",
    extension: "mp4",
    mimeCandidates: [
      "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
      "video/mp4;codecs=avc1",
      "video/mp4",
    ],
    description: "Best for sharing (phones, social). Needs Chrome 126+ / Safari 17+.",
  },
];

export interface ResolvedFormat {
  option: VideoFormatOption;
  mimeType: string;
  extension: string;
}

export function supportedMime(mime: string): boolean {
  try {
    if (typeof MediaRecorder === "undefined") return false;
    if (typeof MediaRecorder.isTypeSupported !== "function") return true;
    return MediaRecorder.isTypeSupported(mime);
  } catch {
    return false;
  }
}

export function resolveFormat(id: string): ResolvedFormat | null {
  const option = VIDEO_FORMATS.find((f) => f.id === id) ?? VIDEO_FORMATS[0]!;
  const mimeType = option.mimeCandidates.find((m) => supportedMime(m)) ?? "";
  if (!mimeType) return null;
  return { option, mimeType, extension: option.extension };
}

export function listSupportedFormats(): ResolvedFormat[] {
  const out: ResolvedFormat[] = [];
  for (const option of VIDEO_FORMATS) {
    const mimeType = option.mimeCandidates.find((m) => supportedMime(m));
    if (mimeType) out.push({ option, mimeType, extension: option.extension });
  }
  return out;
}

export interface ResolutionPreset {
  id: string;
  label: string;
  /** Long-edge target; "original" keeps project size. */
  targetW: number;
  targetH: number;
}

export const RESOLUTION_PRESETS: ResolutionPreset[] = [
  { id: "original", label: "Original", targetW: 0, targetH: 0 },
  { id: "1080p", label: "1080p HD", targetW: 1920, targetH: 1080 },
  { id: "720p", label: "720p HD", targetW: 1280, targetH: 720 },
  { id: "480p", label: "480p", targetW: 854, targetH: 480 },
  { id: "360p", label: "360p (small)", targetW: 640, targetH: 360 },
];

/** Fit project aspect into the preset box (never exceed preset, may upscale only for 1080p/720p). */
export function resolveResolution(presetId: string, srcW: number, srcH: number): { width: number; height: number } {
  const preset = RESOLUTION_PRESETS.find((p) => p.id === presetId) ?? RESOLUTION_PRESETS[0]!;
  if (preset.id === "original") return { width: srcW, height: srcH };
  const scale = Math.min(preset.targetW / srcW, preset.targetH / srcH);
  const width = Math.max(2, Math.round((srcW * scale) / 2) * 2);
  const height = Math.max(2, Math.round((srcH * scale) / 2) * 2);
  return { width, height };
}

export const FPS_OPTIONS = [24, 30, 60] as const;

export interface QualityOption {
  id: string;
  label: string;
  bitsPerSecond: number;
  description: string;
}

export const QUALITY_OPTIONS: QualityOption[] = [
  { id: "low", label: "Low — small file", bitsPerSecond: 2_000_000, description: "~2 Mbps" },
  { id: "medium", label: "Medium", bitsPerSecond: 5_000_000, description: "~5 Mbps" },
  { id: "high", label: "High — crisp", bitsPerSecond: 12_000_000, description: "~12 Mbps" },
  { id: "ultra", label: "Ultra — max quality", bitsPerSecond: 20_000_000, description: "~20 Mbps" },
];

export interface ExportVideoSettings {
  formatId: string;
  resolutionId: string;
  fps: number;
  qualityId: string;
}

export interface ExportProgress {
  frame: number;
  totalFrames: number;
  /** 0..1 */
  ratio: number;
  elapsedMs: number;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => window.setTimeout(r, ms));
}

function once(el: HTMLVideoElement, event: "seeked" | "canplay"): Promise<void> {
  return new Promise((resolve) => {
    const done = (): void => {
      el.removeEventListener(event, done);
      resolve();
    };
    el.addEventListener(event, done);
    window.setTimeout(done, 1200);
  });
}

/**
 * Seek every video element used by the project to its frame-accurate target
 * for timeline time `t`, awaiting seeks so the drawn frame is exact.
 */
async function seekVideosTo(project: Project, t: number): Promise<void> {
  const jobs: Promise<void>[] = [];
  const seen = new Set<string>();
  for (const track of project.tracks) {
    for (const clip of track.clips) {
      if (clip.plugin !== "video.basic") continue;
      const localTime = t - clip.start;
      if (localTime < 0 || localTime >= clip.duration) continue;
      const assetId = String(clip.props.assetId ?? "");
      if (!assetId || seen.has(assetId + clip.id)) continue;
      seen.add(assetId + clip.id);
      const video = renderer.assets.getVideo(assetId);
      if (!video || video.readyState < 1) continue;
      const dur = Number.isFinite(video.duration) ? video.duration : 0;
      const sourceIn = Math.max(0, Number(clip.props.sourceIn ?? 0));
      const speed = Math.max(0.0625, Number(clip.props.speed ?? 1));
      const target = dur > 0 ? Math.min(localTime * speed + sourceIn, Math.max(sourceIn, dur - 0.05)) : localTime * speed + sourceIn;
      try {
        video.pause();
        if (Math.abs(video.currentTime - target) > 1 / 60 && video.seekable.length > 0) {
          const p = once(video, "seeked");
          try {
            video.currentTime = target;
          } catch {
            /* ignore — draw current frame */
          }
          jobs.push(p);
        }
      } catch {
        /* ignore seek errors */
      }
    }
  }
  if (jobs.length > 0) await Promise.all(jobs);
}

export async function exportProjectToVideo(
  project: Project,
  settings: ExportVideoSettings,
  onProgress?: (p: ExportProgress) => void,
  signal?: AbortSignal
): Promise<Blob> {
  const duration = useEditor.getState().duration;
  if (!(duration > 0)) throw new Error("Nothing to export — the timeline is empty.");
  if (typeof MediaRecorder === "undefined") {
    throw new Error("This browser cannot record video (MediaRecorder unavailable). Try Chrome or Edge.");
  }

  const resolved = resolveFormat(settings.formatId);
  if (!resolved) {
    throw new Error("No supported video MIME type found. Try a different format or browser (Chrome/Edge).");
  }

  const quality = QUALITY_OPTIONS.find((q) => q.id === settings.qualityId) ?? QUALITY_OPTIONS[2]!;
  const fps = settings.fps;
  const { width: outW, height: outH } = resolveResolution(settings.resolutionId, project.meta.width, project.meta.height);
  const totalFrames = Math.max(1, Math.ceil(duration * fps));

  // Render at project size, then scale-blit onto the export canvas so
  // transitions (which snapshot the stage) stay frame-exact.
  const renderCanvas = document.createElement("canvas");
  renderCanvas.width = project.meta.width;
  renderCanvas.height = project.meta.height;
  const renderCtx = renderCanvas.getContext("2d");
  const exportCanvas = document.createElement("canvas");
  exportCanvas.width = outW;
  exportCanvas.height = outH;
  const exportCtx = exportCanvas.getContext("2d");
  if (!renderCtx || !exportCtx) throw new Error("Could not create export canvas.");

  // Prime first frame so the recorder starts with picture, not black.
  await seekVideosTo(project, 0);
  renderer.renderFrame(renderCtx, project, 0, { playing: false });
  exportCtx.drawImage(renderCanvas, 0, 0, outW, outH);

  const stream = exportCanvas.captureStream(fps);
  const recorder = new MediaRecorder(stream, {
    mimeType: resolved.mimeType,
    videoBitsPerSecond: quality.bitsPerSecond,
  });
  const chunks: Blob[] = [];
  const done = new Promise<Blob>((resolve, reject) => {
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    recorder.onerror = () => reject(new Error("Recording failed."));
    recorder.onstop = () => resolve(new Blob(chunks, { type: resolved.mimeType.split(";")[0] }));
  });
  recorder.start(250);

  const wasPlaying = useEditor.getState().playing;
  useEditor.getState().setPlaying(false);
  const startedAt = performance.now();
  try {
    const frameMs = 1000 / fps;
    for (let i = 0; i < totalFrames; i++) {
      if (signal?.aborted) throw new Error("Export cancelled.");
      const t = Math.min((i + 0.5) / fps, Math.max(0, duration - 0.001));
      await seekVideosTo(project, t);
      renderer.renderFrame(renderCtx, project, t, { playing: false });
      exportCtx.drawImage(renderCanvas, 0, 0, outW, outH);
      onProgress?.({ frame: i + 1, totalFrames, ratio: (i + 1) / totalFrames, elapsedMs: performance.now() - startedAt });
      // Throttle to realtime so captureStream grabs every frame.
      await sleep(Math.max(0, frameMs - 4));
    }
    // Let the trailing frame flush through the encoder.
    await sleep(400);
  } finally {
    if (recorder.state !== "inactive") recorder.stop();
    stream.getTracks().forEach((tr) => tr.stop());
    if (wasPlaying) useEditor.getState().setPlaying(true);
  }
  return done;
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function defaultExportFilename(projectName: string, extension: string): string {
  const slug = (projectName || "video").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "video";
  return `${slug}.${extension}`;
}
