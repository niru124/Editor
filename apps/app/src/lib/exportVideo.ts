import type { Project } from "@vedit/schema";
import { Muxer as Mp4Muxer, ArrayBufferTarget as Mp4Target } from "mp4-muxer";
import { Muxer as WebmMuxer, ArrayBufferTarget as WebmTarget } from "webm-muxer";
import { renderer } from "./render";
import { useEditor } from "../store";
import { MIX_RATE, mixTimelineAudio, type MixedAudio } from "./exportAudio";

/** Video container/codec choice shown in the export dialog. */
export interface VideoFormatOption {
  id: string;
  label: string;
  extension: string;
  /** Ordered by preference — first supported MIME wins (legacy recorder path). */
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
  /** May be "" when only the offline WebCodecs encoder covers this format. */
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

/**
 * Offline frame-accurate encoder available? When present we bypass
 * MediaRecorder entirely: every frame gets an explicit timestamp, so output
 * speed is exact no matter how long seeks/renders take.
 */
export function webcodecsAvailable(): boolean {
  return typeof VideoEncoder !== "undefined" && typeof VideoFrame !== "undefined";
}

export function isFormatAvailable(id: string): boolean {
  const option = VIDEO_FORMATS.find((f) => f.id === id);
  if (!option) return false;
  if (option.mimeCandidates.some((m) => supportedMime(m))) return true;
  return webcodecsAvailable();
}

export function resolveFormat(id: string): ResolvedFormat | null {
  const option = VIDEO_FORMATS.find((f) => f.id === id) ?? VIDEO_FORMATS[0]!;
  if (!isFormatAvailable(option.id)) return null;
  const mimeType = option.mimeCandidates.find((m) => supportedMime(m)) ?? "";
  return { option, mimeType, extension: option.extension };
}

export function listSupportedFormats(): ResolvedFormat[] {
  return VIDEO_FORMATS.filter((f) => isFormatAvailable(f.id)).map((f) => ({
    option: f,
    mimeType: f.mimeCandidates.find((m) => supportedMime(m)) ?? "",
    extension: f.extension,
  }));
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

export interface ExportResult {
  blob: Blob;
  /** True when timeline audio was mixed into the file. */
  audioIncluded: boolean;
}

type AudioCapableMuxer = Mp4Muxer<Mp4Target> | WebmMuxer<WebmTarget>;

async function audioTrackSupported(codec: string): Promise<boolean> {
  if (typeof AudioEncoder === "undefined" || typeof AudioData === "undefined") return false;
  try {
    return (
      (await AudioEncoder.isConfigSupported({
        codec,
        sampleRate: MIX_RATE,
        numberOfChannels: 2,
        bitrate: 128_000,
      })).supported ?? false
    );
  } catch {
    return false;
  }
}

/** Encode a finished stereo mix and mux it (progress via onFrac 0→1). */
async function encodeAudioTrack(
  muxer: AudioCapableMuxer,
  codec: string,
  mixed: MixedAudio,
  signal: AbortSignal | undefined,
  onFrac: (frac: number) => void
): Promise<boolean> {
  let encodeError: Error | null = null;
  const encoder = new AudioEncoder({
    output: (chunk, meta) => {
      try {
        muxer.addAudioChunk(chunk, meta);
      } catch (e) {
        encodeError = e instanceof Error ? e : new Error(String(e));
      }
    },
    error: (e) => {
      encodeError = e instanceof Error ? e : new Error(String(e));
    },
  });
  encoder.configure({ codec, sampleRate: MIX_RATE, numberOfChannels: 2, bitrate: 128_000 });
  const FRAMES_PER_CHUNK = 12_000; // 0.25 s slices
  const total = mixed.left.length;
  try {
    for (let off = 0; off < total; off += FRAMES_PER_CHUNK) {
      if (signal?.aborted) throw new Error("Export cancelled.");
      if (encodeError) throw encodeError;
      const n = Math.min(FRAMES_PER_CHUNK, total - off);
      const data = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        data[i * 2] = mixed.left[off + i] ?? 0;
        data[i * 2 + 1] = mixed.right[off + i] ?? 0;
      }
      encoder.encode(
        new AudioData({
          format: "f32",
          sampleRate: MIX_RATE,
          numberOfFrames: n,
          numberOfChannels: 2,
          timestamp: Math.round((off / MIX_RATE) * 1e6),
          data,
        })
      );
      onFrac(off / total);
    }
    await encoder.flush();
    if (encodeError) throw encodeError;
    return true;
  } finally {
    if (encoder.state !== "closed") {
      try {
        encoder.close();
      } catch {
        /* ignore */
      }
    }
  }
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
 * Resolve once the video actually has its current frame decoded
 * (HAVE_CURRENT_DATA). Export is offline so — unlike realtime capture — we
 * can afford to wait instead of baking the pink "decoding…" placeholder
 * into the file. Always resolves (after `timeoutMs` at the latest) so a
 * stuck video can't hang the export.
 */
function waitForDecodedFrame(video: HTMLVideoElement, timeoutMs = 2500): Promise<void> {
  return new Promise((resolve) => {
    if (video.readyState >= 2 && !video.seeking) {
      resolve();
      return;
    }
    const start = performance.now();
    const tick = (): void => {
      if (video.readyState >= 2 && !video.seeking) {
        resolve();
        return;
      }
      if (performance.now() - start >= timeoutMs) {
        resolve();
        return;
      }
      window.setTimeout(tick, 25);
    };
    tick();
  });
}

/**
 * Seek every video element used by the project to its frame-accurate target
 * for timeline time `t`, awaiting seeks AND decoded frames so the drawn
 * frame is exact (no "decoding…" placeholders in the output).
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
          jobs.push(p.then(() => waitForDecodedFrame(video)));
        } else {
          // No seek needed, but the current frame may still be decoding
          // (slow source, first frames) — wait for it briefly.
          jobs.push(waitForDecodedFrame(video, 800));
        }
      } catch {
        /* ignore seek errors */
      }
    }
  }
  if (jobs.length > 0) await Promise.all(jobs);
}

interface EncoderSpec {
  container: "mp4" | "webm";
  /** WebCodecs codec string. */
  codec: string;
  /** WebM container codec id (mp4-muxer derives it from "avc"). */
  webmCodec?: string;
  mime: string;
  label: string;
}

function encoderSpecFor(formatId: string): EncoderSpec {
  switch (formatId) {
    case "mp4-h264":
      return { container: "mp4", codec: "avc1.42001f", mime: "video/mp4", label: "MP4 (H.264)" };
    case "webm-vp8":
      return { container: "webm", codec: "vp8", webmCodec: "V_VP8", mime: "video/webm", label: "WebM (VP8)" };
    default:
      return { container: "webm", codec: "vp09.00.10.08", webmCodec: "V_VP9", mime: "video/webm", label: "WebM (VP9)" };
  }
}

interface FrameBuffers {
  project: Project;
  duration: number;
  totalFrames: number;
  fps: number;
  outW: number;
  outH: number;
  renderCanvas: HTMLCanvasElement;
  renderCtx: CanvasRenderingContext2D;
  exportCanvas: HTMLCanvasElement;
  exportCtx: CanvasRenderingContext2D;
}

/** Render timeline frame `i` (center-sampled) onto the export canvas. */
async function drawExportFrame(buf: FrameBuffers, i: number): Promise<void> {
  const t = Math.min((i + 0.5) / buf.fps, Math.max(0, buf.duration - 0.001));
  await seekVideosTo(buf.project, t);
  renderer.renderFrame(buf.renderCtx, buf.project, t, { playing: false });
  buf.exportCtx.drawImage(buf.renderCanvas, 0, 0, buf.outW, buf.outH);
}

/**
 * Offline path: every frame gets an explicit timestamp, so output speed is
 * exact no matter how long seeks/renders take — and encoding usually runs
 * faster than realtime.
 */
async function encodeOffline(
  buf: FrameBuffers,
  spec: EncoderSpec,
  bitrate: number,
  onProgress?: (p: ExportProgress) => void,
  signal?: AbortSignal
): Promise<ExportResult> {
  let supported = false;
  try {
    supported = (
      await VideoEncoder.isConfigSupported({
        codec: spec.codec,
        width: buf.outW,
        height: buf.outH,
        bitrate,
        framerate: buf.fps,
      })
    ).supported ?? false;
  } catch {
    supported = false;
  }
  if (!supported) {
    throw new Error(
      `${spec.label} encoding is not supported in this browser. Try WebM (VP8) — the most widely supported — or Chrome/Edge.`
    );
  }

  const target = spec.container === "mp4" ? new Mp4Target() : new WebmTarget();
  const audioCodec = spec.container === "mp4" ? "mp4a.40.2" : "opus";
  const wantAudio = await audioTrackSupported(audioCodec);
  const muxer: AudioCapableMuxer =
    spec.container === "mp4"
      ? new Mp4Muxer({
          target: target as Mp4Target,
          video: { codec: "avc", width: buf.outW, height: buf.outH },
          ...(wantAudio ? { audio: { codec: "aac" as const, sampleRate: MIX_RATE, numberOfChannels: 2 as const } } : {}),
          fastStart: "in-memory",
          firstTimestampBehavior: "offset",
        })
      : new WebmMuxer({
          target: target as WebmTarget,
          video: { codec: spec.webmCodec!, width: buf.outW, height: buf.outH, frameRate: buf.fps },
          ...(wantAudio ? { audio: { codec: "A_OPUS", sampleRate: MIX_RATE, numberOfChannels: 2 } } : {}),
          firstTimestampBehavior: "offset",
        });

  let encodeError: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      try {
        muxer.addVideoChunk(chunk, meta);
      } catch (e) {
        encodeError = e instanceof Error ? e : new Error(String(e));
      }
    },
    error: (e) => {
      encodeError = e instanceof Error ? e : new Error(String(e));
    },
  });
  encoder.configure({
    codec: spec.codec,
    width: buf.outW,
    height: buf.outH,
    bitrate,
    framerate: buf.fps,
    latencyMode: "quality",
  });

  const frameDurUs = Math.round(1e6 / buf.fps);
  const keyFrameEvery = Math.max(1, Math.round(buf.fps * 5));
  const startedAt = performance.now();
  const report = (frame: number, ratio: number): void => {
    onProgress?.({ frame, totalFrames: buf.totalFrames, ratio, elapsedMs: performance.now() - startedAt });
  };
  try {
    for (let i = 0; i < buf.totalFrames; i++) {
      if (signal?.aborted) throw new Error("Export cancelled.");
      if (encodeError) throw encodeError;
      await drawExportFrame(buf, i);
      const frame = new VideoFrame(buf.exportCanvas, {
        timestamp: i * frameDurUs,
        duration: frameDurUs,
      });
      encoder.encode(frame, { keyFrame: i % keyFrameEvery === 0 });
      frame.close();
      // Video phase owns progress 0 → 0.9; audio owns the tail.
      report(i + 1, ((i + 1) / buf.totalFrames) * 0.9);
    }
    await encoder.flush();
    if (encodeError) throw encodeError;

    // --- Audio phase: mix timeline clips, encode, mux.
    let audioIncluded = false;
    if (wantAudio) {
      let mixed: MixedAudio | null = null;
      try {
        mixed = await mixTimelineAudio(buf.project, buf.duration);
      } catch (e) {
        console.warn("[vedit] export: audio mix failed, continuing silent:", e);
      }
      report(buf.totalFrames, 0.92);
      if (mixed) {
        try {
          audioIncluded = await encodeAudioTrack(muxer, audioCodec, mixed, signal, (frac) =>
            report(buf.totalFrames, 0.92 + 0.08 * frac)
          );
        } catch (e) {
          if (e instanceof Error && e.message === "Export cancelled.") throw e;
          console.warn("[vedit] export: audio encode failed, continuing silent:", e);
        }
      }
    }

    muxer.finalize();
    report(buf.totalFrames, 1);
    return { blob: new Blob([target.buffer], { type: spec.mime }), audioIncluded };
  } finally {
    if (encoder.state !== "closed") {
      try {
        encoder.close();
      } catch {
        /* ignore */
      }
    }
  }
}

/**
 * Legacy path (no WebCodecs): realtime MediaRecorder capture, silent.
 * Pacing subtracts the frame's own work time so output speed stays close to
 * 1:1 — though a slow seek can still stretch a frame, since the recorder
 * clocks wall time.
 */
async function recordRealtime(
  buf: FrameBuffers,
  mimeType: string,
  bitrate: number,
  onProgress?: (p: ExportProgress) => void,
  signal?: AbortSignal
): Promise<ExportResult> {
  const stream = buf.exportCanvas.captureStream(buf.fps);
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: bitrate,
  });
  const chunks: Blob[] = [];
  const done = new Promise<Blob>((resolve, reject) => {
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    recorder.onerror = () => reject(new Error("Recording failed."));
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType.split(";")[0] }));
  });
  recorder.start(250);

  // Prime first frame so the recorder starts with picture, not black.
  await drawExportFrame(buf, 0);

  const startedAt = performance.now();
  try {
    const frameMs = 1000 / buf.fps;
    for (let i = 0; i < buf.totalFrames; i++) {
      if (signal?.aborted) throw new Error("Export cancelled.");
      const frameStart = performance.now();
      await drawExportFrame(buf, i);
      onProgress?.({
        frame: i + 1,
        totalFrames: buf.totalFrames,
        ratio: (i + 1) / buf.totalFrames,
        elapsedMs: performance.now() - startedAt,
      });
      // Pace to realtime accounting for this frame's own work time.
      await sleep(Math.max(0, frameMs - (performance.now() - frameStart)));
    }
    // Let the trailing frame flush through the encoder.
    await sleep(400);
  } finally {
    if (recorder.state !== "inactive") recorder.stop();
    stream.getTracks().forEach((tr) => tr.stop());
  }
  return { blob: await done, audioIncluded: false };
}

export async function exportProjectToVideo(
  project: Project,
  settings: ExportVideoSettings,
  onProgress?: (p: ExportProgress) => void,
  signal?: AbortSignal
): Promise<ExportResult> {
  const duration = useEditor.getState().duration;
  if (!(duration > 0)) throw new Error("Nothing to export — the timeline is empty.");
  if (!webcodecsAvailable() && typeof MediaRecorder === "undefined") {
    throw new Error("This browser cannot export video (no WebCodecs or MediaRecorder). Try Chrome or Edge.");
  }

  const resolved = resolveFormat(settings.formatId);
  if (!resolved) {
    throw new Error("No supported video encoder found. Try a different format or browser (Chrome/Edge).");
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

  const buf: FrameBuffers = {
    project,
    duration,
    totalFrames,
    fps,
    outW,
    outH,
    renderCanvas,
    renderCtx,
    exportCanvas,
    exportCtx,
  };

  const wasPlaying = useEditor.getState().playing;
  useEditor.getState().setPlaying(false);
  try {
    if (webcodecsAvailable()) {
      return await encodeOffline(buf, encoderSpecFor(resolved.option.id), quality.bitsPerSecond, onProgress, signal);
    }
    if (!resolved.mimeType) throw new Error("No supported video MIME type found in this browser.");
    return await recordRealtime(buf, resolved.mimeType, quality.bitsPerSecond, onProgress, signal);
  } finally {
    if (wasPlaying) useEditor.getState().setPlaying(true);
  }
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
