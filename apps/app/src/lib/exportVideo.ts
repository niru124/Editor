import type { Project } from "@vedit/schema";
import { projectDuration } from "@vedit/engine";
import {
  Muxer as Mp4Muxer,
  ArrayBufferTarget as Mp4Target,
  FileSystemWritableFileStreamTarget as Mp4FileTarget,
} from "mp4-muxer";
import {
  Muxer as WebmMuxer,
  ArrayBufferTarget as WebmTarget,
  FileSystemWritableFileStreamTarget as WebmFileTarget,
} from "webm-muxer";
import { GIFEncoder, applyPalette, quantize } from "gifenc";
import { renderer } from "./render";
import { useEditor } from "../store";
import { MIX_RATE, clipRenderParams, decodeTimelineAudio, mixClipWindow } from "./exportAudio";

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
    id: "webm-vp9-alpha",
    label: "WebM (VP9 transparent)",
    extension: "webm",
    mimeCandidates: ["video/webm;codecs=vp9"],
    description: "Transparent background (alpha). Needs Chrome/Edge WebCodecs.",
  },
  {
    id: "gif",
    label: "GIF",
    extension: "gif",
    mimeCandidates: [],
    description: "Animated GIF, encoded in memory (no audio; fps capped at 30).",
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
  // GIF goes through the canvas quantizer — always available.
  if (id === "gif") return true;
  // Transparent WebM needs the offline WebCodecs path (the recorder fallback
  // cannot be trusted to keep alpha).
  if (id === "webm-vp9-alpha") return webcodecsAvailable();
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
  /**
   * Target size of the *shorter* edge; 0 keeps the project size. Presets are
   * orientation-independent, so a vertical project gets 1080×1920 at 1080p
   * instead of being squeezed into a landscape 1920×1080 box.
   */
  shortSide: number;
}

export const RESOLUTION_PRESETS: ResolutionPreset[] = [
  { id: "original", label: "Original", shortSide: 0 },
  { id: "1080p", label: "1080p HD", shortSide: 1080 },
  { id: "720p", label: "720p HD", shortSide: 720 },
  { id: "480p", label: "480p", shortSide: 480 },
  { id: "360p", label: "360p (small)", shortSide: 360 },
];

/**
 * Scale the project to the preset's short edge while keeping its exact aspect
 * ratio — landscape stays 16:9, vertical stays 9:16, square stays 1:1.
 * Dimensions are rounded to even numbers because H.264/VP9 want that.
 */
export function resolveResolution(presetId: string, srcW: number, srcH: number): { width: number; height: number } {
  const preset = RESOLUTION_PRESETS.find((p) => p.id === presetId) ?? RESOLUTION_PRESETS[0]!;
  if (preset.id === "original" || preset.shortSide <= 0) return { width: srcW, height: srcH };
  const aspect = srcW / srcH;
  const short = preset.shortSide;
  const rawW = aspect >= 1 ? short * aspect : short;
  const rawH = aspect >= 1 ? short : short / aspect;
  const width = Math.max(2, Math.round(rawW / 2) * 2);
  const height = Math.max(2, Math.round(rawH / 2) * 2);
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
  /** Set only when there was no writable file sink (in-memory fallback). */
  blob: Blob | null;
  /** True when timeline audio was mixed into the file. */
  audioIncluded: boolean;
  /** True when the file was streamed straight to disk instead of a Blob. */
  writtenToDisk: boolean;
}

/** Where encoded bytes go: straight to disk, or held in RAM. */
export type ExportMemoryMode = "disk" | "memory" | "recorder";

export function exportMemoryMode(writable?: FileSystemWritableFileStream): ExportMemoryMode {
  if (!webcodecsAvailable()) return "recorder";
  if (writable) return "disk";
  return typeof window !== "undefined" && typeof window.showSaveFilePicker === "function" ? "disk" : "memory";
}

interface PerfMemory {
  usedJSHeapSize: number;
  jsHeapSizeLimit: number;
}

/** Chrome-only JS heap reading; other browsers return null. */
function heapLabel(): string {
  const m = (performance as Performance & { memory?: PerfMemory }).memory;
  if (!m) return "heap n/a";
  return `heap ${(m.usedJSHeapSize / 1048576).toFixed(0)}MB/${(m.jsHeapSizeLimit / 1048576).toFixed(0)}MB`;
}

/** The subset of the muxer API the encoder needs, independent of target type. */
interface MuxerSink {
  addVideoChunk(chunk: EncodedVideoChunk, meta?: EncodedVideoChunkMetadata): void;
  addAudioChunk(chunk: EncodedAudioChunk, meta?: EncodedAudioChunkMetadata): void;
  finalize(): void;
  /** Only present for in-memory targets. */
  toBlob?: () => Blob;
}

/**
 * Build a muxer writing either into RAM (fallback) or straight to a
 * user-chosen file. The file path keeps only a few 16 MiB muxer chunks in
 * memory, so output size is no longer limited by available RAM.
 */
function createMuxerSink(
  spec: EncoderSpec,
  buf: { outW: number; outH: number; fps: number },
  wantAudio: boolean,
  writable?: FileSystemWritableFileStream
): MuxerSink {
  if (spec.container === "mp4") {
    const base = {
      video: { codec: "avc" as const, width: buf.outW, height: buf.outH },
      ...(wantAudio
        ? { audio: { codec: "aac" as const, sampleRate: MIX_RATE, numberOfChannels: 2 as const } }
        : {}),
      firstTimestampBehavior: "offset" as const,
    };
    if (writable) {
      const muxer = new Mp4Muxer({
        target: new Mp4FileTarget(writable),
        ...base,
        // "in-memory" would buffer every encoded chunk; write the moov at the
        // end instead (still a normal, seekable MP4).
        fastStart: false,
      });
      return {
        addVideoChunk: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
        addAudioChunk: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
        finalize: () => muxer.finalize(),
      };
    }
    const target = new Mp4Target();
    // `false` (moov at the end) lets the writer store each chunk once. The
    // "in-memory" mode also retains every encoded sample until finalize.
    const muxer = new Mp4Muxer({ ...base, target, fastStart: false });
    return {
      addVideoChunk: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      addAudioChunk: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      finalize: () => muxer.finalize(),
      toBlob: () => new Blob([target.buffer], { type: spec.mime }),
    };
  }

  const base = {
    video: {
      codec: spec.webmCodec!,
      width: buf.outW,
      height: buf.outH,
      frameRate: buf.fps,
      ...(spec.alpha ? { alpha: true } : {}),
    },
    ...(wantAudio
      ? { audio: { codec: "A_OPUS" as const, sampleRate: MIX_RATE, numberOfChannels: 2 as const } }
      : {}),
    firstTimestampBehavior: "offset" as const,
  };
  if (writable) {
    const muxer = new WebmMuxer({ target: new WebmFileTarget(writable), ...base });
    return {
      addVideoChunk: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      addAudioChunk: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      finalize: () => muxer.finalize(),
    };
  }
  const target = new WebmTarget();
  const muxer = new WebmMuxer({ target, ...base });
  return {
    addVideoChunk: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    addAudioChunk: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
    finalize: () => muxer.finalize(),
    toBlob: () => new Blob([target.buffer], { type: spec.mime }),
  };
}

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

/** Keep the encoder queue shallow so encoded chunks can't pile up in RAM. */
async function drainEncoder(
  encoder: { encodeQueueSize: number },
  max: number,
  failed: () => boolean,
  signal?: AbortSignal
): Promise<void> {
  while (encoder.encodeQueueSize > max) {
    // A failed encoder may never drain; let the main loop surface the error.
    if (failed() || signal?.aborted) return;
    await sleep(4);
  }
}

/**
 * Decode the audible clips, then mix + encode one short window at a time.
 * This avoids allocating a timeline-length stereo master (and its clipped
 * copy) while still honoring volume, speed, fades and trims.
 */
async function encodeAudioTrack(
  sink: MuxerSink,
  codec: string,
  project: Project,
  durationSec: number,
  signal: AbortSignal | undefined,
  onFrac: (frac: number) => void
): Promise<boolean> {
  const clips = await decodeTimelineAudio(project);
  let decodedSamples = 0;
  for (const { source } of clips) {
    decodedSamples += source.channels[0]?.length ?? 0;
    decodedSamples += source.channels[1]?.length ?? source.channels[0]?.length ?? 0;
  }
  console.info(
    `[vedit] export: audio decoded ${clips.length} clip(s), ~${((decodedSamples * 4) / 1048576).toFixed(0)}MB PCM | ${heapLabel()}`
  );
  if (clips.length === 0) return false;

  let encodeError: Error | null = null;
  const encoder = new AudioEncoder({
    output: (chunk, meta) => {
      try {
        sink.addAudioChunk(chunk, meta);
      } catch (e) {
        encodeError = e instanceof Error ? e : new Error(String(e));
      }
    },
    error: (e) => {
      encodeError = e instanceof Error ? e : new Error(String(e));
    },
  });
  encoder.configure({ codec, sampleRate: MIX_RATE, numberOfChannels: 2, bitrate: 128_000 });
  const FRAMES_PER_WINDOW = 12_000; // 0.25 s slices
  const total = Math.max(1, Math.ceil(durationSec * MIX_RATE));
  const logEvery = Math.max(1, Math.floor(total / FRAMES_PER_WINDOW / 10));
  let windowIndex = 0;
  try {
    for (let off = 0; off < total; off += FRAMES_PER_WINDOW) {
      if (signal?.aborted) throw new Error("Export cancelled.");
      if (encodeError) throw encodeError;
      const n = Math.min(FRAMES_PER_WINDOW, total - off);
      const left = new Float32Array(n);
      const right = new Float32Array(n);
      for (const { clip, source } of clips) {
        mixClipWindow(left, right, off, source, clipRenderParams(clip), MIX_RATE);
      }
      const data = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        data[i * 2] = Math.max(-1, Math.min(1, left[i] ?? 0));
        data[i * 2 + 1] = Math.max(-1, Math.min(1, right[i] ?? 0));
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
      await drainEncoder(encoder, 8, () => encodeError !== null, signal);
      if (windowIndex % logEvery === 0) {
        console.info(
          `[vedit] export: audio ${(Math.min(1, (off + n) / total) * 100).toFixed(0)}% queue=${encoder.encodeQueueSize} | ${heapLabel()}`
        );
      }
      windowIndex++;
      onFrac(Math.min(1, (off + n) / total));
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
  /** Keep the canvas alpha channel (transparent WebM). */
  alpha?: boolean;
}

function encoderSpecFor(formatId: string): EncoderSpec {
  switch (formatId) {
    case "mp4-h264":
      return { container: "mp4", codec: "avc1.42001f", mime: "video/mp4", label: "MP4 (H.264)" };
    case "webm-vp8":
      return { container: "webm", codec: "vp8", webmCodec: "V_VP8", mime: "video/webm", label: "WebM (VP8)" };
    case "webm-vp9-alpha":
      return {
        container: "webm",
        codec: "vp09.00.10.08",
        webmCodec: "V_VP9",
        mime: "video/webm",
        label: "WebM (VP9 transparent)",
        alpha: true,
      };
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
  /** Skip the project background fill (transparent-alpha export). */
  transparent?: boolean;
}

/** Render timeline frame `i` (center-sampled) onto the export canvas. */
async function drawExportFrame(buf: FrameBuffers, i: number): Promise<void> {
  const t = Math.min((i + 0.5) / buf.fps, Math.max(0, buf.duration - 0.001));
  await seekVideosTo(buf.project, t);
  renderer.renderFrame(buf.renderCtx, buf.project, t, { playing: false, transparent: buf.transparent });
  // Transparent exports must start from a cleared canvas each frame —
  // otherwise source-over blits smear previous frames into the alpha.
  if (buf.transparent) buf.exportCtx.clearRect(0, 0, buf.outW, buf.outH);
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
  writable?: FileSystemWritableFileStream,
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
        ...(spec.alpha ? { alpha: "keep" as const } : {}),
      })
    ).supported ?? false;
  } catch {
    supported = false;
  }
  if (!supported) {
    throw new Error(
      spec.alpha
        ? `${spec.label} needs VP9-with-alpha encoding, which this browser does not offer. Try Chrome or Edge — or export opaque WebM (VP9) instead.`
        : `${spec.label} encoding is not supported in this browser. Try WebM (VP8) — the most widely supported — or Chrome/Edge.`
    );
  }

  const audioCodec = spec.container === "mp4" ? "mp4a.40.2" : "opus";
  const wantAudio = await audioTrackSupported(audioCodec);
  const sink = createMuxerSink(spec, buf, wantAudio, writable);
  console.info(
    `[vedit] export: encode ${spec.label} ${buf.outW}x${buf.outH}@${buf.fps} frames=${buf.totalFrames} ` +
      `path=${writable ? "disk-stream" : "in-memory"} audio=${wantAudio ? "on" : "off"} | ${heapLabel()}`
  );

  let encodeError: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      try {
        sink.addVideoChunk(chunk, meta);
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
    ...(spec.alpha ? { alpha: "keep" as const } : {}),
  });

  const frameDurUs = Math.round(1e6 / buf.fps);
  const keyFrameEvery = Math.max(1, Math.round(buf.fps * 5));
  const startedAt = performance.now();
  const report = (frame: number, ratio: number): void => {
    onProgress?.({ frame, totalFrames: buf.totalFrames, ratio, elapsedMs: performance.now() - startedAt });
  };
  try {
    const logEvery = Math.max(1, Math.floor(buf.totalFrames / 12));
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
      await drainEncoder(encoder, 2, () => encodeError !== null, signal);
      if ((i + 1) % logEvery === 0 || i + 1 === buf.totalFrames) {
        console.info(
          `[vedit] export: video ${i + 1}/${buf.totalFrames} queue=${encoder.encodeQueueSize} | ${heapLabel()}`
        );
      }
      // Video phase owns progress 0 → 0.9; audio owns the tail.
      report(i + 1, ((i + 1) / buf.totalFrames) * 0.9);
    }
    await encoder.flush();
    if (encodeError) throw encodeError;
    console.info(`[vedit] export: video flushed | ${heapLabel()}`);

    // --- Audio phase: stream short mix windows straight into the encoder.
    let audioIncluded = false;
    if (wantAudio) {
      report(buf.totalFrames, 0.92);
      try {
        audioIncluded = await encodeAudioTrack(sink, audioCodec, buf.project, buf.duration, signal, (frac) =>
          report(buf.totalFrames, 0.92 + 0.08 * frac)
        );
      } catch (e) {
        if (e instanceof Error && e.message === "Export cancelled.") throw e;
        console.warn("[vedit] export: audio encode failed, continuing silent:", e);
      }
    }

    sink.finalize();
    console.info(`[vedit] export: finalized audio=${audioIncluded ? "yes" : "no"} | ${heapLabel()}`);
    report(buf.totalFrames, 1);
    return { blob: sink.toBlob?.() ?? null, audioIncluded, writtenToDisk: !!writable };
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
  return { blob: await done, audioIncluded: false, writtenToDisk: false };
}

/**
 * GIF path: same frame-accurate rendering as the offline video path, but
 * each frame is quantized to a 256-color palette (gifenc). Encoded fully in
 * memory (GIF has no streaming sink here); fps is capped at 30.
 */
async function encodeGif(
  buf: FrameBuffers,
  onProgress?: (p: ExportProgress) => void,
  signal?: AbortSignal
): Promise<ExportResult> {
  const gifFps = Math.min(buf.fps, 30);
  const totalFrames = Math.max(1, Math.ceil(buf.duration * gifFps));
  const gifBuf: FrameBuffers = { ...buf, fps: gifFps, totalFrames };
  const gif = GIFEncoder();
  const delayMs = Math.round(1000 / gifFps);
  const startedAt = performance.now();
  for (let i = 0; i < totalFrames; i++) {
    if (signal?.aborted) throw new Error("Export cancelled.");
    await drawExportFrame(gifBuf, i);
    const data = buf.exportCtx.getImageData(0, 0, buf.outW, buf.outH).data;
    const palette = quantize(data, 256, { format: "rgb565" });
    const index = applyPalette(data, palette, { format: "rgb565" });
    gif.writeFrame(index, buf.outW, buf.outH, { palette, delay: delayMs, repeat: 0 });
    onProgress?.({ frame: i + 1, totalFrames, ratio: (i + 1) / totalFrames, elapsedMs: performance.now() - startedAt });
  }
  gif.finish();
  const bytes = gif.bytes();
  const blob = new Blob(
    [bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer],
    { type: "image/gif" }
  );
  console.info(`[vedit] export: gif ${buf.outW}x${buf.outH}@${gifFps} frames=${totalFrames} | ${heapLabel()}`);
  return { blob, audioIncluded: false, writtenToDisk: false };
}

export async function exportProjectToVideo(
  project: Project,
  settings: ExportVideoSettings,
  onProgress?: (p: ExportProgress) => void,
  signal?: AbortSignal,
  writable?: FileSystemWritableFileStream
): Promise<ExportResult> {
  // Derive the length from the project being exported, not from whatever the
  // editor currently has loaded. This keeps exports correct when called right
  // after loading a project (before store state settles) or from a script.
  const duration = projectDuration(project);
  if (!(duration > 0)) throw new Error("Nothing to export — the timeline is empty.");
  const resolved = resolveFormat(settings.formatId);
  if (!resolved) {
    throw new Error("No supported video encoder found. Try a different format or browser (Chrome/Edge).");
  }
  if (resolved.option.id === "webm-vp9-alpha" && !webcodecsAvailable()) {
    throw new Error("Transparent WebM needs WebCodecs VP9 with alpha — try Chrome or Edge.");
  }
  if (resolved.option.id !== "gif" && !webcodecsAvailable() && typeof MediaRecorder === "undefined") {
    throw new Error("This browser cannot export video (no WebCodecs or MediaRecorder). Try Chrome or Edge.");
  }

  const quality = QUALITY_OPTIONS.find((q) => q.id === settings.qualityId) ?? QUALITY_OPTIONS[2]!;
  const fps = settings.fps;
  const { width: outW, height: outH } = resolveResolution(settings.resolutionId, project.meta.width, project.meta.height);
  const totalFrames = Math.max(1, Math.ceil(duration * fps));

  const assetBytes = project.assets.reduce((n, a) => n + (a.src?.length ?? 0), 0);
  let audioClips = 0;
  let videoClips = 0;
  for (const track of project.tracks) {
    for (const clip of track.clips) {
      if (clip.plugin === "audio.basic") audioClips++;
      else if (clip.plugin === "video.basic") videoClips++;
    }
  }
  console.info(
    `[vedit] export: start ${outW}x${outH}@${fps} frames=${totalFrames} duration=${duration.toFixed(1)}s ` +
      `format=${resolved.option.id} mode=${writable ? "disk-stream" : webcodecsAvailable() ? "in-memory" : "recorder"} ` +
      `assets=${project.assets.length} (~${(assetBytes / 1048576).toFixed(0)}MB embedded) ` +
      `audioClips=${audioClips} videoClips=${videoClips} tracks=${project.tracks.length} | ${heapLabel()}`
  );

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
    transparent: resolved.option.id === "webm-vp9-alpha",
  };

  const wasPlaying = useEditor.getState().playing;
  useEditor.getState().setExporting(true);
  useEditor.getState().setPlaying(false);
  try {
    if (resolved.option.id === "gif") {
      // GIF encodes in memory; discard any reserved file handle.
      if (writable) {
        try {
          await writable.abort();
        } catch {
          /* ignore */
        }
      }
      return await encodeGif(buf, onProgress, signal);
    }
    if (webcodecsAvailable()) {
      try {
        const result = await encodeOffline(
          buf,
          encoderSpecFor(resolved.option.id),
          quality.bitsPerSecond,
          writable,
          onProgress,
          signal
        );
        if (writable) await writable.close();
        return result;
      } catch (e) {
        if (writable) {
          try {
            await writable.abort();
          } catch {
            /* already closed/errored */
          }
        }
        throw e;
      }
    }
    if (!resolved.mimeType) throw new Error("No supported video MIME type found in this browser.");
    // MediaRecorder can only hand back Blobs; discard any reserved file so the
    // caller's fallback download isn't left with an empty file behind it.
    if (writable) {
      try {
        await writable.abort();
      } catch {
        /* ignore */
      }
    }
    return await recordRealtime(buf, resolved.mimeType, quality.bitsPerSecond, onProgress, signal);
  } finally {
    useEditor.getState().setExporting(false);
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
