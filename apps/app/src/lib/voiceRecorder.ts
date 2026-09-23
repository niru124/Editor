import { encodeWav } from "./noise";

export interface MicDevice {
  deviceId: string;
  label: string;
}

/** List microphones (labels appear once permission has been granted). */
export async function listMicrophones(): Promise<MicDevice[]> {
  try {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const devs = await navigator.mediaDevices.enumerateDevices();
    return devs
      .filter((d) => d.kind === "audioinput")
      .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Microphone ${i + 1}` }));
  } catch {
    return [];
  }
}

export async function requestMic(deviceId?: string): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("This browser cannot access the microphone. Try Chrome or Edge over HTTPS/localhost.");
  }
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: {
        ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
  } catch (e) {
    if (e instanceof DOMException && (e.name === "NotAllowedError" || e.name === "SecurityError")) {
      throw new Error("Microphone blocked — allow access in the browser address bar, then retry.");
    }
    if (e instanceof DOMException && e.name === "NotFoundError") {
      throw new Error("No microphone found on this device.");
    }
    throw new Error(e instanceof Error ? e.message : "Could not open the microphone.");
  }
}

export interface MonitorHandle {
  stop(): void;
}

/** Per-frame analysis: raw RMS loudness plus raw peak (both 0–1, no gain). */
export interface MonitorFrame {
  rms: number;
  peak: number;
}

/** Meter-only monitoring (no passthrough, so no feedback). */
export function monitorLevels(stream: MediaStream, onFrame: (frame: MonitorFrame) => void): MonitorHandle {
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return { stop: () => undefined };
  const ctx = new Ctor();
  const src = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  src.connect(analyser);
  const buf = new Float32Array(analyser.fftSize);
  let raf = 0;
  let stopped = false;
  const tick = (): void => {
    if (stopped) return;
    analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    let peak = 0;
    for (let i = 0; i < buf.length; i++) {
      const v = buf[i] ?? 0;
      sum += v * v;
      const a = Math.abs(v);
      if (a > peak) peak = a;
    }
    onFrame({ rms: Math.sqrt(sum / buf.length), peak: Math.min(1, peak) });
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return {
    stop: () => {
      stopped = true;
      cancelAnimationFrame(raf);
      try {
        src.disconnect();
      } catch {
        /* ignore */
      }
      void ctx.close().catch(() => undefined);
    },
  };
}

export const VOICE_MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/mp4",
  "audio/webm",
  "audio/ogg;codecs=opus",
];

export function pickVoiceMime(): string {
  try {
    if (typeof MediaRecorder === "undefined") return "";
    for (const m of VOICE_MIME_CANDIDATES) {
      try {
        if (MediaRecorder.isTypeSupported(m)) return m;
      } catch {
        /* try next */
      }
    }
    return "";
  } catch {
    return "";
  }
}

export interface VoiceTake {
  blob: Blob;
  mime: string;
  /** Wall seconds excluding paused spans. */
  durationSec: number;
}

/**
 * Record until the signal aborts (panel Stop button). Pause/resume is exposed
 * so the panel can freeze capture when the tab hides.
 */
export function recordVoice(
  stream: MediaStream,
  signal: AbortSignal
): { promise: Promise<VoiceTake>; pause: () => void; resume: () => void; stop: () => void } {
  const mime = pickVoiceMime();
  if (!mime) throw new Error("This browser cannot record audio. Try Chrome or Edge.");
  const rec = new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 128_000 });
  const chunks: Blob[] = [];
  let pausedMs = 0;
  let pausedAt: number | null = null;
  const started = performance.now();
  const promise = new Promise<VoiceTake>((resolve, reject) => {
    rec.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    rec.onerror = () => reject(new Error("Recording failed."));
    rec.onstop = () =>
      resolve({
        blob: new Blob(chunks, { type: mime.split(";")[0] }),
        mime,
        durationSec: Math.max(0.1, (performance.now() - started - pausedMs) / 1000),
      });
    signal.addEventListener(
      "abort",
      () => {
        try {
          if (rec.state !== "inactive") rec.stop();
          else reject(new Error("The recorder never started."));
        } catch (e) {
          reject(e instanceof Error ? e : new Error("Could not stop recording."));
        }
      },
      { once: true }
    );
    if (signal.aborted) {
      reject(new Error("Recording cancelled."));
      return;
    }
    try {
      rec.start(250);
    } catch (e) {
      reject(new Error(e instanceof Error ? e.message : "Could not start recording."));
    }
  });
  return {
    promise,
    pause: () => {
      if (rec.state === "recording") {
        pausedAt = performance.now();
        rec.pause();
      }
    },
    resume: () => {
      if (rec.state === "paused") {
        if (pausedAt !== null) pausedMs += performance.now() - pausedAt;
        pausedAt = null;
        rec.resume();
      }
    },
    stop: () => {
      if (rec.state !== "inactive") rec.stop();
    },
  };
}

export interface TrimBounds {
  startSample: number;
  endSample: number;
  trimmedSec: number;
}

/**
 * Energy-based leading/trailing silence bounds (pure — harness-covered).
 * 10 ms windows above `thresholdDb` count as sound, and a boundary needs 3
 * consecutive sounding windows (~30 ms of real signal) so lone clicks/pops
 * don't anchor the trim. All-silence returns the full range (safer than an
 * empty take).
 */
export function trimSilenceBounds(
  pcm: Float32Array,
  sampleRate: number,
  opts?: { thresholdDb?: number; minSilenceMs?: number }
): TrimBounds {
  void opts?.minSilenceMs;
  const threshold = Math.pow(10, (opts?.thresholdDb ?? -45) / 20);
  const win = Math.max(64, Math.round(sampleRate * 0.01));
  const NEED = 3;
  const windowSounds = (w: number): boolean => {
    const from = w * win;
    if (from >= pcm.length) return false;
    const to = Math.min(from + win, pcm.length);
    for (let i = from; i < to; i++) {
      if (Math.abs(pcm[i] ?? 0) > threshold) return true;
    }
    return false;
  };
  const windows = Math.ceil(pcm.length / win);
  let start = 0;
  let found = false;
  for (let w = 0; w < windows; w++) {
    if (windowSounds(w) && windowSounds(w + 1) && windowSounds(w + 2)) {
      start = w * win;
      found = true;
      break;
    }
  }
  let end = pcm.length;
  if (found) {
    for (let w = windows - 1; w >= 0; w--) {
      if (windowSounds(w) && windowSounds(w - 1) && windowSounds(w - 2)) {
        end = Math.min(pcm.length, (w + 1) * win);
        break;
      }
    }
  }
  if (!found || start >= end) return { startSample: 0, endSample: pcm.length, trimmedSec: 0 };
  return {
    startSample: start,
    endSample: end,
    trimmedSec: (start + (pcm.length - end)) / sampleRate,
  };
}

async function decodeToMono(url: string): Promise<{ channels: Float32Array[]; sampleRate: number }> {
  const res = await fetch(url);
  const bytes = await res.arrayBuffer();
  const rate = 48_000;
  const Ctor =
    window.OfflineAudioContext ??
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;
  if (!Ctor) throw new Error("Audio decoding is unavailable in this browser.");
  const ctx = new Ctor(2, 1, rate);
  const buf = await ctx.decodeAudioData(bytes);
  const channels: Float32Array[] = [];
  for (let c = 0; c < Math.min(2, buf.numberOfChannels); c++) {
    channels.push(buf.getChannelData(c).slice());
  }
  while (channels.length < 2) channels.push(channels[0]!.slice());
  return { channels, sampleRate: rate };
}

/** Slice [startSample, endSample) per channel and re-encode as WAV. */
export async function trimTakeToWav(
  take: VoiceTake,
  bounds: TrimBounds
): Promise<{ blob: Blob; durationSec: number }> {
  const url = URL.createObjectURL(take.blob);
  try {
    const { channels, sampleRate } = await decodeToMono(url);
    const sliced = channels.map((c) => c.slice(bounds.startSample, bounds.endSample));
    if (sliced[0]!.length === 0) throw new Error("Trim would leave silence — keeping the full take.");
    return {
      blob: encodeWav(sliced as [Float32Array, Float32Array], sampleRate),
      durationSec: sliced[0]!.length / sampleRate,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Duration probe for a take without importing it (decode header only). */
export async function probeTake(url: string): Promise<number> {
  const { channels, sampleRate } = await decodeToMono(url);
  return channels[0]!.length / sampleRate;
}
