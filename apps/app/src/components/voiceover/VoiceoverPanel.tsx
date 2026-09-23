import { useEffect, useRef, useState } from "react";
import { useEditor } from "../../store";
import { importFiles } from "../../lib/media";
import { ensureProcessedAudio } from "../../lib/noise";
import {
  listMicrophones,
  monitorLevels,
  pickVoiceMime,
  recordVoice,
  requestMic,
  trimSilenceBounds,
  trimTakeToWav,
  type MicDevice,
  type MonitorHandle,
  type VoiceTake,
} from "../../lib/voiceRecorder";

type Phase = "idle" | "ready" | "countdown" | "recording" | "review";

function extFor(mime: string): string {
  if (mime.includes("mp4")) return "m4a";
  if (mime.includes("ogg")) return "ogg";
  return "webm";
}

function fmtElapsed(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${String(m).padStart(2, "0")}:${s.toFixed(1).padStart(4, "0")}`;
}

/**
 * Voiceover studio (left rail): mic picker, live level meter, 3-2-1
 * countdown, record with auto-pause when the tab hides, then trim-silence +
 * denoise options before saving straight to the timeline at the playhead.
 */
export default function VoiceoverPanel({ onClose }: { onClose?: () => void }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [devices, setDevices] = useState<MicDevice[]>([]);
  const [deviceId, setDeviceId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [count, setCount] = useState(3);
  const [elapsed, setElapsed] = useState(0);
  const [paused, setPaused] = useState(false);
  const [take, setTake] = useState<{ take: VoiceTake; url: string } | null>(null);
  const [name, setName] = useState("");
  const [trim, setTrim] = useState(true);
  const [denoise, setDenoise] = useState(false);
  const [denoiseStrength, setDenoiseStrength] = useState(65);
  const [saving, setSaving] = useState(false);
  const [trimNote, setTrimNote] = useState<string | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const monitorRef = useRef<MonitorHandle | null>(null);
  const recRef = useRef<{ pause: () => void; resume: () => void; stop: () => void } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const timers = useRef<number[]>([]);
  const waveRef = useRef<HTMLCanvasElement>(null);
  const dbRef = useRef<HTMLSpanElement>(null);
  const histRef = useRef<{ peak: number; rms: number }[]>([]);
  const quietRun = useRef(0);
  const clipHold = useRef(0);
  const lastDb = useRef(0);
  const phaseRef = useRef<Phase>("idle");
  phaseRef.current = phase;

  function resetWave(): void {
    histRef.current = [];
    quietRun.current = 0;
    clipHold.current = 0;
  }

  function later(fn: () => void, ms: number): void {
    timers.current.push(window.setTimeout(fn, ms));
  }

  function stopStream(): void {
    monitorRef.current?.stop();
    monitorRef.current = null;
    streamRef.current?.getTracks().forEach((t) => {
      try {
        t.stop();
      } catch {
        /* ignore */
      }
    });
    streamRef.current = null;
  }

  function teardown(): void {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    abortRef.current?.abort();
    abortRef.current = null;
    recRef.current = null;
    if (take) URL.revokeObjectURL(take.url);
    stopStream();
  }

  // Release the mic if the panel unmounts mid-anything.
  useEffect(() => () => teardown(), []); // eslint-disable-line react-hooks/exhaustive-deps

  /** Scrolling waveform strip: loud vs silence at a glance, no re-renders. */
  function drawWave(frame: { rms: number; peak: number }): void {
    const cv = waveRef.current;
    if (!cv) return;
    const W = 260;
    const H = 64;
    if (cv.width !== W || cv.height !== H) {
      cv.width = W;
      cv.height = H;
    }
    const hist = histRef.current;
    hist.push({ peak: Math.min(1, frame.peak), rms: Math.min(1, frame.rms) });
    const MAX_COLS = 200;
    while (hist.length > MAX_COLS) hist.shift();

    // Silence / clipping trackers (drawn, not state, to avoid render storms).
    if (frame.rms < 0.006) quietRun.current += 1;
    else quietRun.current = 0;
    if (frame.peak >= 0.99) clipHold.current = 60;
    else if (clipHold.current > 0) clipHold.current -= 1;

    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    // Silence-threshold line (-45 dB, display-gained like the bars).
    const thrY = H / 2 - 0.0056 * 3 * (H / 2 - 2);
    ctx.strokeStyle = "rgba(205,214,244,0.25)";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(0, thrY);
    ctx.lineTo(W, thrY);
    ctx.moveTo(0, H - thrY);
    ctx.lineTo(W, H - thrY);
    ctx.stroke();
    ctx.setLineDash([]);
    // History bars, mirrored around the center.
    const colW = W / MAX_COLS;
    hist.forEach((h, i) => {
      const v = Math.min(1, h.peak * 3);
      const bh = Math.max(1, v * (H / 2 - 2));
      ctx.fillStyle = h.peak >= 0.99 ? "#f38ba8" : v > 0.7 ? "#f9e2af" : "#a6e3a1";
      ctx.fillRect(i * colW, H / 2 - bh, Math.max(1, colW - 0.5), bh * 2);
    });
    // Live edge cursor.
    ctx.fillStyle = "rgba(137,180,250,0.9)";
    ctx.fillRect(W - 2, 0, 2, H);
    // Status tags.
    ctx.font = "700 10px Inter, system-ui, sans-serif";
    ctx.textBaseline = "top";
    if (clipHold.current > 0) {
      ctx.fillStyle = "#f38ba8";
      ctx.fillText("CLIP — back off", 6, 4);
    } else if (quietRun.current > 30) {
      ctx.fillStyle = "#6c7086";
      ctx.fillText("silence", 6, 4);
    }
    // dB readout (throttled DOM write, no react state).
    const now = performance.now();
    if (now - lastDb.current > 200) {
      lastDb.current = now;
      const el = dbRef.current;
      if (el) {
        el.textContent =
          frame.rms <= 0.0001 ? "−∞ dB" : `${Math.max(-60, 20 * Math.log10(frame.rms)).toFixed(0)} dB`;
      }
    }
  }

  async function enableMic(nextDevice?: string): Promise<void> {
    setError(null);
    try {
      stopStream();
      const stream = await requestMic(nextDevice || undefined);
      streamRef.current = stream;
      const mics = await listMicrophones();
      setDevices(mics);
      const active = stream.getAudioTracks()[0]?.getSettings?.().deviceId ?? "";
      setDeviceId(nextDevice ?? active ?? mics[0]?.deviceId ?? "");
      monitorRef.current = monitorLevels(stream, drawWave);
      resetWave();
      setPhase("ready");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setPhase("idle");
    }
  }

  async function switchMic(id: string): Promise<void> {
    setDeviceId(id);
    if (phaseRef.current === "ready") await enableMic(id);
  }

  function startCountdown(): void {
    if (!streamRef.current || !pickVoiceMime()) {
      setError("This browser cannot record audio. Try Chrome or Edge.");
      return;
    }
    setError(null);
    setPhase("countdown");
    setCount(3);
    later(() => setCount(2), 700);
    later(() => setCount(1), 1400);
    later(() => void beginRecording(), 2100);
  }

  function cancelCountdown(): void {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    setPhase("ready");
  }

  async function beginRecording(): Promise<void> {
    const stream = streamRef.current;
    if (!stream) {
      setPhase("ready");
      return;
    }
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const ctl = recordVoice(stream, ctrl.signal);
    recRef.current = ctl;
    resetWave();
    setElapsed(0);
    setPaused(false);
    setPhase("recording");
    const t0 = performance.now();
    const tick = window.setInterval(() => setElapsed((performance.now() - t0) / 1000), 100);
    timers.current.push(tick);
    const onVis = (): void => {
      if (phaseRef.current !== "recording") return;
      if (document.hidden) {
        ctl.pause();
        setPaused(true);
      } else {
        ctl.resume();
        setPaused(false);
      }
    };
    document.addEventListener("visibilitychange", onVis);
    try {
      const result = await ctl.promise;
      const d = new Date();
      setName(
        `Voiceover ${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}${String(d.getSeconds()).padStart(2, "0")}`
      );
      setTake({ take: result, url: URL.createObjectURL(result.blob) });
      setTrimNote(null);
      setPhase("review");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setPhase("ready");
    } finally {
      document.removeEventListener("visibilitychange", onVis);
      window.clearInterval(tick);
      timers.current = timers.current.filter((t) => t !== tick);
      recRef.current = null;
      abortRef.current = null;
    }
  }

  function stopRecording(): void {
    abortRef.current?.abort();
  }

  function retake(): void {
    if (take) URL.revokeObjectURL(take.url);
    setTake(null);
    setTrimNote(null);
    setPhase("ready");
  }

  async function saveTake(): Promise<void> {
    if (!take || saving) return;
    const st = useEditor.getState();
    if (!st.project) {
      setError("Open a project first.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      let blob = take.take.blob;
      let ext = extFor(take.take.mime);
      // Optional silence trim (decode → slice → WAV).
      if (trim) {
        const url = URL.createObjectURL(blob);
        try {
          const res = await fetch(url);
          const bytes = await res.arrayBuffer();
          const ctx = new OfflineAudioContext(1, 1, 48_000);
          const decoded = await ctx.decodeAudioData(bytes);
          const bounds = trimSilenceBounds(decoded.getChannelData(0), decoded.sampleRate);
          if (bounds.trimmedSec > 0.05) {
            const out = await trimTakeToWav(take.take, bounds);
            blob = out.blob;
            ext = "wav";
            setTrimNote(`Trimmed ${bounds.trimmedSec.toFixed(2)}s of silence.`);
          } else {
            setTrimNote("No silence to trim.");
          }
        } catch (e) {
          setTrimNote(
            `Trim skipped (${e instanceof Error ? e.message : String(e)}) — keeping the full take.`
          );
        } finally {
          URL.revokeObjectURL(url);
        }
      }
      const label = name.trim() || "Voiceover";
      const file = new File([blob], `${label}.${ext}`, { type: blob.type || "audio/wav" });
      const created = await importFiles([file]);
      const asset = created[0];
      if (!asset) throw new Error("Could not import the recording.");
      if (denoise) {
        await ensureProcessedAudio(asset, denoiseStrength);
      }
      const at = st.time;
      st.addAssetToTimeline(asset, { start: at });
      const clip = [...st.project!.tracks]
        .reverse()
        .flatMap((t) => t.clips)
        .find((c) => c.props.assetId === asset.id);
      if (clip) {
        if (denoise) {
          st.updateClipProps(clip.id, { denoise: denoiseStrength / 100 });
        }
        st.select(clip.id);
      }
      URL.revokeObjectURL(take.url);
      setTake(null);
      setPhase("ready");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <aside className="anim-panel">
      <div className="panel-head">
        <span>Voiceover</span>
        <span className="panel-head-actions">
          {phase === "recording" && <em className="rec-dot">REC {fmtElapsed(elapsed)}</em>}
          {onClose && (
            <button className="dock-collapse" title="Hide panel" onClick={onClose}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
                <path d="M15 6l-6 6 6 6" />
              </svg>
            </button>
          )}
        </span>
      </div>

      <div className="anim-scroll">
        <div className="mp-panel-body">
          {phase === "idle" && (
            <>
              <p className="anim-empty">
                Record narration straight onto the timeline at the playhead. Your mic stays
                local — nothing uploads anywhere.
              </p>
              <button className="primary" onClick={() => void enableMic()}>
                Enable microphone
              </button>
            </>
          )}

          {(phase === "ready" || phase === "countdown" || phase === "recording") && (
            <>
              <label className="field">
                <span>Microphone</span>
                <select value={deviceId} disabled={phase !== "ready"} onChange={(e) => void switchMic(e.target.value)}>
                  {devices.length === 0 && <option value="">Default microphone</option>}
                  {devices.map((d) => (
                    <option key={d.deviceId || d.label} value={d.deviceId}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="vo-wave-wrap" title="Live input — tall bars are loud, flat stretches are silence">
                <canvas className="vo-wave" ref={waveRef} />
                <span className="vo-db" ref={dbRef}>−∞ dB</span>
              </div>

              {phase === "ready" && (
                <button className="primary vo-record" onClick={startCountdown}>
                  ● Record
                </button>
              )}
              {phase === "countdown" && (
                <>
                  <div className="vo-count">{count}</div>
                  <button onClick={cancelCountdown}>Cancel</button>
                </>
              )}
              {phase === "recording" && (
                <>
                  <div className="vo-elapsed">{fmtElapsed(elapsed)}{paused ? " · paused (tab hidden)" : ""}</div>
                  <button className="rec-active" onClick={stopRecording}>
                    ■ Stop
                  </button>
                </>
              )}
            </>
          )}

          {phase === "review" && take && (
            <>
              {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
              <audio controls src={take.url} className="vo-preview" />
              <p className="dock-hint">
                Take · {take.take.durationSec.toFixed(1)}s · {take.take.mime.split(";")[0]}
              </p>
              <label className="field">
                <span>Name</span>
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Voiceover" />
              </label>
              <label className="mp-check">
                <input type="checkbox" checked={trim} onChange={(e) => setTrim(e.target.checked)} />
                Trim leading/trailing silence
              </label>
              <label className="mp-check">
                <input type="checkbox" checked={denoise} onChange={(e) => setDenoise(e.target.checked)} />
                Clean background noise
              </label>
              {denoise && (
                <label className="field">
                  <span>Cleanup strength</span>
                  <select value={denoiseStrength} onChange={(e) => setDenoiseStrength(Number(e.target.value))}>
                    <option value={40}>Light (40%)</option>
                    <option value={65}>Standard (65%)</option>
                    <option value={85}>Strong (85%)</option>
                  </select>
                </label>
              )}
              {trimNote && <p className="dock-hint">{trimNote}</p>}
              <div className="mp-actions">
                <button onClick={retake} disabled={saving}>Retake</button>
                <button className="primary" onClick={() => void saveTake()} disabled={saving}>
                  {saving ? "Saving…" : "Add to timeline"}
                </button>
              </div>
            </>
          )}

          {error && <p className="plugins-error">{error}</p>}
          <p className="anim-hint">
            Saves land on a new audio track at the playhead and join video export automatically.
          </p>
        </div>
      </div>
    </aside>
  );
}
