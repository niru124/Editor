import { useMemo, useRef, useState } from "react";
import { useEditor } from "../store";
import {
  FPS_OPTIONS,
  QUALITY_OPTIONS,
  RESOLUTION_PRESETS,
  VIDEO_FORMATS,
  defaultExportFilename,
  downloadBlob,
  exportProjectToVideo,
  exportMemoryMode,
  listSupportedFormats,
  resolveResolution,
  webcodecsAvailable,
  type ExportProgress,
} from "../lib/exportVideo";

export default function ExportDialog({ onClose }: { onClose: () => void }) {
  const project = useEditor((s) => s.project);
  const duration = useEditor((s) => s.duration);
  const supported = useMemo(() => listSupportedFormats(), []);
  const supportedIds = useMemo(() => new Set(supported.map((s) => s.option.id)), [supported]);
  const memoryMode = useMemo(() => exportMemoryMode(), []);

  const [formatId, setFormatId] = useState(
    supported.some((s) => s.option.id === "mp4-h264") ? "mp4-h264" : (supported[0]?.option.id ?? "webm-vp9")
  );
  const [resolutionId, setResolutionId] = useState("original");
  const [fps, setFps] = useState<number>(project?.meta.fps ?? 30);
  const [qualityId, setQualityId] = useState("high");
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const srcW = project?.meta.width ?? 1920;
  const srcH = project?.meta.height ?? 1080;
  const out = resolveResolution(resolutionId, srcW, srcH);
  const totalFrames = Math.max(1, Math.ceil(duration * fps));
  const estSeconds = duration;

  async function onExport(): Promise<void> {
    if (!project || busy) return;
    setError(null);
    setDoneMsg(null);

    const fmt = VIDEO_FORMATS.find((f) => f.id === formatId) ?? VIDEO_FORMATS[0]!;
    const filename = defaultExportFilename(project.meta.name, fmt.extension);

    // Stream straight to a user-chosen file when the browser allows it: the
    // muxer then only keeps a few small chunks in RAM, so long/high-quality
    // exports no longer scale their memory use with the output size.
    let writable: FileSystemWritableFileStream | undefined;
    let savedName = filename;
    // GIF encodes in memory to a Blob — no streaming sink, no save picker.
    if (formatId !== "gif" && webcodecsAvailable() && typeof window.showSaveFilePicker === "function") {
      try {
        const handle = await window.showSaveFilePicker({
          suggestedName: filename,
          types: [
            {
              description: fmt.extension === "mp4" ? "MP4 video" : "WebM video",
              accept: { [fmt.extension === "mp4" ? "video/mp4" : "video/webm"]: [`.${fmt.extension}`] },
            },
          ],
        });
        savedName = handle.name;
        writable = await handle.createWritable();
      } catch (e) {
        // The user dismissed the picker — nothing to do.
        if ((e as { name?: string } | null)?.name === "AbortError") return;
        // Any other picker failure: fall back to the in-memory download.
        console.warn("[vedit] export: save picker failed, falling back to in-memory:", e);
      }
    }

    setBusy(true);
    setProgress({ frame: 0, totalFrames, ratio: 0, elapsedMs: 0 });
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const result = await exportProjectToVideo(
        project,
        { formatId, resolutionId, fps, qualityId },
        (p) => setProgress(p),
        ctrl.signal,
        writable
      );
      if (result.blob) downloadBlob(result.blob, filename);
      const audio = result.audioIncluded ? "with timeline audio mixed in" : "without audio";
      setDoneMsg(
        result.writtenToDisk
          ? `Saved ${savedName} (${audio}).`
          : result.audioIncluded
            ? "Downloaded with timeline audio mixed in."
            : "Downloaded without audio (no audible clips, or audio encoding unsupported here)."
      );
    } catch (e) {
      if ((e as Error).message === "Export cancelled.") {
        setError("Export cancelled.");
      } else {
        setError(e instanceof Error ? e.message : String(e));
      }
    } finally {
      // On success the muxer already closed this stream; on any early error
      // (unsupported format, empty timeline, cancel) this releases the file
      // handle so the placeholder file is not left locked.
      if (writable) {
        try {
          await writable.abort();
        } catch {
          /* already closed */
        }
      }
      setBusy(false);
      setProgress(null);
      abortRef.current = null;
    }
  }

  return (
    <div className="builder-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="builder-panel export-panel">
        <header className="builder-head">
          <span>Export video</span>
          <button className="dock-collapse" disabled={busy} onClick={onClose} title="Close">✕</button>
        </header>
        <div className="builder-scroll export-scroll">
          {supported.length === 0 && (
            <p className="plugins-error">
              This browser cannot record video (no supported MIME type). Try Chrome or Edge.
            </p>
          )}

          <label className="field">
            <span>Format</span>
            <select value={formatId} disabled={busy} onChange={(e) => setFormatId(e.target.value)}>
              {VIDEO_FORMATS.map((f) => {
                const ok = supportedIds.has(f.id);
                return (
                  <option key={f.id} value={f.id} disabled={!ok}>
                    {f.label}{ok ? "" : " — not supported in this browser"}
                  </option>
                );
              })}
            </select>
          </label>
          <p className="dock-hint">{VIDEO_FORMATS.find((f) => f.id === formatId)?.description}</p>

          <label className="field">
            <span>Resolution</span>
            <select value={resolutionId} disabled={busy} onChange={(e) => setResolutionId(e.target.value)}>
              {RESOLUTION_PRESETS.map((r) => {
                const dim = r.id === "original" ? `${srcW}×${srcH}` : (() => {
                  const d = resolveResolution(r.id, srcW, srcH);
                  return `${d.width}×${d.height}`;
                })();
                return <option key={r.id} value={r.id}>{r.label} — {dim}</option>;
              })}
            </select>
          </label>

          <div className="builder-grid">
            <label className="field">
              <span>Frame rate</span>
              <select value={fps} disabled={busy} onChange={(e) => setFps(Number(e.target.value))}>
                {FPS_OPTIONS.map((f) => (
                  <option key={f} value={f}>{f} fps{project && f === project.meta.fps ? " (project)" : ""}</option>
                ))}
                {project && !FPS_OPTIONS.includes(project.meta.fps as never) && (
                  <option value={project.meta.fps}>{project.meta.fps} fps (project)</option>
                )}
              </select>
            </label>
            <label className="field">
              <span>Quality</span>
              <select value={qualityId} disabled={busy} onChange={(e) => setQualityId(e.target.value)}>
                {QUALITY_OPTIONS.map((q) => (
                  <option key={q.id} value={q.id}>{q.label} ({q.description})</option>
                ))}
              </select>
            </label>
          </div>

          <div className="export-summary">
            <span>{out.width}×{out.height}</span>
            <span>·</span>
            <span>{fps} fps</span>
            <span>·</span>
            <span>{totalFrames} frames</span>
            <span>·</span>
            <span>≈{estSeconds.toFixed(1)}s video</span>
          </div>
          <p className="dock-hint">
            Memory:{" "}
            {formatId === "gif"
              ? "GIF is quantized and held in RAM (short clips recommended)."
              : memoryMode === "disk"
              ? "streams straight to disk (no full-file buffering)."
              : memoryMode === "memory"
                ? "the whole encoded file is held in RAM — this browser has no file-streaming sink."
                : "the legacy recorder holds the whole encoded file in RAM."}
          </p>

          {progress && (
            <div className="export-progress">
              <div className="export-bar"><i style={{ width: `${Math.round(progress.ratio * 100)}%` }} /></div>
              <span>Frame {progress.frame}/{progress.totalFrames} — {Math.round(progress.ratio * 100)}%</span>
            </div>
          )}
          {error && <p className="plugins-error">{error}</p>}
          {doneMsg && <p className="plugins-ok">{doneMsg}</p>}
          <p className="dock-hint">
            Timeline audio clips (volume, speed, fades) are mixed into the file
            when the browser supports audio encoding — unmuted video clips join
            the mix too. Frames are timestamped exactly, so the output plays at
            true speed. In Chrome/Edge you pick a save location and the video is
            written straight to disk, so long exports stay light on RAM; other
            browsers buffer in memory. Keep the tab visible until the export finishes.
          </p>
        </div>
        <footer className="builder-foot">
          {busy ? (
            <button onClick={() => abortRef.current?.abort()}>Cancel</button>
          ) : (
            <button onClick={onClose}>Close</button>
          )}
          <button className="primary" disabled={busy || !project || duration <= 0 || supported.length === 0} onClick={() => void onExport()}>
            {busy ? "Exporting…" : "Export video"}
          </button>
        </footer>
      </div>
    </div>
  );
}
