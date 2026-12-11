import { useEffect, useRef, useState } from "react";
import type { Clip, Project, Track } from "@vedit/schema";
import { useEditor } from "../../store";
import { importFiles } from "../../lib/media";
import { filmstrips, waveforms } from "../../lib/mediaclips";
import { buildClipMenuItems } from "../../lib/clipMenu";
import ContextMenu, { type MenuState } from "./ClipContextMenu";

const GUTTER = 110;
const ROW_H = 44;
const RULER_H = 28;
const MIN_DUR = 0.1;

const TICK_STEPS = [0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60];

function clipColor(plugin: string): string {
  if (plugin.startsWith("text")) return "#89b4fa";
  if (plugin.startsWith("shape")) return "#cba6f7";
  if (plugin.startsWith("image")) return "#a6e3a1";
  if (plugin.startsWith("video")) return "#f5c2e7";
  if (plugin.startsWith("audio")) return "#fab387";
  return "#94e2d5";
}

function formatTime(t: number): string {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${String(m).padStart(2, "0")}:${s.toFixed(1).padStart(4, "0")}`;
}

function UndoRedoButtons() {
  const canUndo = useEditor((s) => s.past.length > 0);
  const canRedo = useEditor((s) => s.future.length > 0);
  return (
    <>
      <button title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={() => useEditor.getState().undo()}>
        Undo
      </button>
      <button
        title="Redo (Ctrl+Shift+Z / Ctrl+Y)"
        disabled={!canRedo}
        onClick={() => useEditor.getState().redo()}
      >
        Redo
      </button>
    </>
  );
}

function EditButtons() {
  const hasSelection = useEditor((s) => s.selectedClipId !== null);
  return (
    <>
      <button
        className="tl-icon"
        title="Cut clip at playhead (S)"
        disabled={!hasSelection}
        onClick={() => useEditor.getState().splitSelected()}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
          <circle cx="6.5" cy="7" r="2.2" />
          <circle cx="6.5" cy="17" r="2.2" />
          <path d="M8.3 8.3L20 17M8.3 15.7L20 7" />
        </svg>
      </button>
      <button
        className="tl-icon"
        title="Duplicate selected clip (Ctrl/Cmd+D)"
        disabled={!hasSelection}
        onClick={() => useEditor.getState().duplicateSelected()}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
          <rect x="9" y="9" width="11" height="11" rx="2" />
          <path d="M5 15V6a2 2 0 012-2h9" />
        </svg>
      </button>
      <button
        className="tl-icon"
        title="Add marker at playhead (M)"
        onClick={() => {
          const st = useEditor.getState();
          const label = window.prompt("Marker label (blank for none)", "");
          if (label !== null) st.addMarker(st.time, label);
        }}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10z" />
          <circle cx="12" cy="11" r="2.2" />
        </svg>
      </button>
      <button
        className="tl-icon"
        title="Delete selected clip (Del)"
        disabled={!hasSelection}
        onClick={() => useEditor.getState().deleteSelected()}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
          <path d="M4 7h16M9.5 7V4.5h5V7M7 7l1 13h8l1-13M10 11v5M14 11v5" />
        </svg>
      </button>
    </>
  );
}

function Playhead({ px }: { px: number }) {
  const time = useEditor((s) => s.time);
  return (
    <div className="tl-playhead" style={{ left: GUTTER + time * px }}>
      <div className="tl-playhead-cap" />
    </div>
  );
}

function Ruler({
  duration,
  px,
  scrollerRef,
  markers,
}: {
  duration: number;
  px: number;
  scrollerRef: React.RefObject<HTMLDivElement | null>;
  markers?: { id: string; t: number; label: string }[];
}) {
  function seek(e: React.PointerEvent): void {
    const st = useEditor.getState();
    const el = scrollerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const t = (e.clientX - rect.left + el.scrollLeft - GUTTER) / px;
    st.setTime(Math.max(0, Math.min(t, duration)));
  }

  const total = Math.max(duration, 10);
  const step = TICK_STEPS.find((s) => s * px >= 64) ?? 60;
  const ticks: number[] = [];
  for (let t = 0; t <= total + step; t += step) ticks.push(Number(t.toFixed(3)));

  const sub = step / 5;

  return (
    <div
      className="tl-ruler"
      style={{ height: RULER_H }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        seek(e);
      }}
      onPointerMove={(e) => {
        if (e.buttons === 1) seek(e);
      }}
    >
      <div className="tl-ruler-inner" style={{ width: `calc(${total * px}px + ${GUTTER + 240}px)` }}>
        {ticks.map((t) => (
          <div key={t} className="tl-tick-major" style={{ left: GUTTER + t * px }}>
            <span>{formatTime(t)}</span>
          </div>
        ))}
        {sub * px > 6 &&
          ticks.flatMap((t) =>
            [1, 2, 3, 4].map((i) =>
              t + sub * i <= total ? (
                <div
                  key={`${t}-${i}`}
                  className="tl-tick-minor"
                  style={{ left: GUTTER + (t + sub * i) * px }}
                />
              ) : null
            )
          )}
        {(markers ?? []).map((m) => (
          <div
            key={m.id}
            className="tl-marker"
            style={{ left: GUTTER + m.t * px }}
            title={`${m.label || "Marker"} · ${formatTime(m.t)} — drag to move, double-click to rename, right-click to delete`}
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              const st = useEditor.getState();
              st.setTime(m.t);
              const el = e.currentTarget;
              el.setPointerCapture(e.pointerId);
              let pushed = false;
              const move = (ev: PointerEvent): void => {
                if (!pushed) {
                  useEditor.getState().pushHistory();
                  pushed = true;
                }
                const scroller = scrollerRef.current;
                if (!scroller) return;
                const rect = scroller.getBoundingClientRect();
                const t = (ev.clientX - rect.left + scroller.scrollLeft - GUTTER) / px;
                useEditor.getState().moveMarker(m.id, Math.max(0, Math.min(t, duration)));
              };
              const up = (): void => {
                el.removeEventListener("pointermove", move);
                el.removeEventListener("pointerup", up);
              };
              el.addEventListener("pointermove", move);
              el.addEventListener("pointerup", up);
            }}
            onDoubleClick={(e) => {
              e.stopPropagation();
              const label = window.prompt("Marker label", m.label);
              if (label !== null) useEditor.getState().renameMarker(m.id, label);
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (window.confirm(`Delete marker at ${formatTime(m.t)}?`)) {
                useEditor.getState().deleteMarker(m.id);
              }
            }}
          >
            {m.label ? <span className="tl-marker-label">{m.label}</span> : null}
          </div>
        ))}
      </div>
    </div>
  );
}

const SNAP_PX = 8;
const DRAG_THRESHOLD_PX = 3;

function collectSnapTargets(project: Project, excludeId: string, playhead: number): number[] {
  const targets = [0, playhead, ...(project.markers ?? []).map((m) => m.t)];
  for (const track of project.tracks) {
    for (const c of track.clips) {
      if (c.id === excludeId) continue;
      targets.push(c.start, c.start + c.duration);
    }
  }
  return targets;
}

function magnetize(
  raw: number,
  targets: number[],
  thr: number
): { t: number; snappedAt: number | null } {
  let best: number | null = null;
  let bestDist = thr;
  for (const target of targets) {
    const d = Math.abs(raw - target);
    if (d <= bestDist) {
      bestDist = d;
      best = target;
    }
  }
  return best === null ? { t: raw, snappedAt: null } : { t: best, snappedAt: best };
}

interface DragState {
  mode: "move" | "trimL" | "trimR";
  downX: number;
  baseStart: number;
  baseDur: number;
  trackIndex: number;
  workTrackIdx: number;
  rowsTop: number;
  started: boolean;
  workStart: number;
  workDur: number;
}

const TILE_PX = 64;

/** Media layer inside a clip block: image thumb, video filmstrip, or audio waveform. */
function ClipMedia({ clip }: { clip: Clip }) {
  const rev = useEditor((s) => s.rev);
  void rev;
  const px = useEditor((s) => s.pxPerSec);
  const assetId = typeof clip.props.assetId === "string" ? clip.props.assetId : "";
  const asset = useEditor((s) => s.project?.assets.find((a) => a.id === assetId));
  const thumbUrl = useEditor((s) => s.thumbs.get(assetId));
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const speed =
    typeof clip.props.speed === "number" && clip.props.speed > 0 ? clip.props.speed : 1;
  const sourceIn = typeof clip.props.sourceIn === "number" ? clip.props.sourceIn : 0;
  const widthPx = Math.max(clip.duration * px, 12);

  useEffect(() => {
    if (!asset || asset.type !== "audio") return;
    const cv = canvasRef.current;
    if (!cv) return;
    const peaks = waveforms.get(asset.id);
    const w = Math.max(1, Math.round(widthPx));
    const h = ROW_H - 14;
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(250, 179, 135, 0.95)";
    if (!peaks || peaks.length === 0) {
      ctx.fillRect(0, h / 2 - 1, w, 2);
      return;
    }
    const srcDur = asset.duration && asset.duration > 0 ? asset.duration : 5;
    const barW = 3;
    const bars = Math.max(2, Math.floor(w / barW));
    for (let i = 0; i < bars; i++) {
      const localFrac = (i + 0.5) / bars;
      const srcT = sourceIn + localFrac * clip.duration * speed;
      let idx = Math.floor((srcT / srcDur) * peaks.length);
      idx = Math.max(0, Math.min(peaks.length - 1, idx));
      const p = Number.isFinite(srcT) ? (peaks[idx] ?? 0) : 0;
      const bh = Math.max(1.5, p * (h - 4));
      ctx.fillRect(i * barW, (h - bh) / 2, barW - 1, bh);
    }
  }, [asset, widthPx, sourceIn, speed, clip.duration]);

  if (!asset) return null;

  if (asset.type === "image" && thumbUrl) {
    return <div className="tl-media tl-photo" style={{ backgroundImage: `url(${thumbUrl})` }} />;
  }

  if (asset.type === "video") {
    if (thumbUrl && !filmstrips.has(asset.id)) {
      return <div className="tl-media tl-photo dim" style={{ backgroundImage: `url(${thumbUrl})` }} />;
    }
    const strip = filmstrips.get(asset.id);
    if (!strip || strip.urls.length === 0) return null;
    const srcDur =
      asset.duration && asset.duration > 0 ? asset.duration : (strip.times[strip.times.length - 1] ?? 1);
    const count = Math.max(1, Math.floor(widthPx / TILE_PX));
    const tiles: string[] = [];
    for (let i = 0; i < count; i++) {
      const localFrac = (i + 0.5) / count;
      const srcT = sourceIn + localFrac * clip.duration * speed;
      let idx = Math.floor((srcT / srcDur) * strip.times.length);
      idx = Math.max(0, Math.min(strip.times.length - 1, idx));
      tiles.push(strip.urls[idx] ?? strip.urls[0]!);
    }
    return (
      <div className="tl-media tl-strip">
        {tiles.map((url, i) => (
          <div key={i} style={{ backgroundImage: `url(${url})` }} />
        ))}
      </div>
    );
  }

  if (asset.type === "audio") {
    return <canvas ref={canvasRef} className="tl-wave" />;
  }

  return null;
}

function ClipBlock({
  clip,
  locked,
  onMenu,
}: {
  clip: Clip;
  locked?: boolean;
  onMenu?: (e: React.MouseEvent, clipId: string) => void;
}) {
  const px = useEditor((s) => s.pxPerSec);
  const fps = useEditor((s) => s.project?.meta.fps ?? 30);
  const selected = useEditor((s) => s.selectedClipId === clip.id);
  const multiSelected = useEditor((s) => s.selectedClipIds.includes(clip.id));
  const [snapLine, setSnapLine] = useState<number | null>(null);
  const elRef = useRef<HTMLDivElement>(null);
  const drag = useRef<DragState | null>(null);

  const snapFrame = (t: number) => Math.round(t * fps) / fps;

  function setVisual(fn: (el: HTMLDivElement) => void): void {
    if (elRef.current) fn(elRef.current);
  }

  function autoScroll(e: React.PointerEvent): void {
    const body = elRef.current?.closest(".tl-body") as HTMLElement | null;
    if (!body) return;
    const rect = body.getBoundingClientRect();
    if (e.clientX > rect.right - 30) body.scrollLeft += 14;
    else if (e.clientX < rect.left + GUTTER + 20 && body.scrollLeft > 0) body.scrollLeft -= 14;
  }

  function onDown(e: React.PointerEvent<HTMLDivElement>): void {
    e.stopPropagation();
    const st = useEditor.getState();
    if (e.ctrlKey || e.metaKey || e.shiftKey) {
      st.toggleClipSelect(clip.id);
      return;
    }
    if (e.button !== 0) return;
    st.selectClipOrGroup(clip.id);
    // Locked tracks: selection only — no move/trim drags.
    if (locked) return;
    const handle = (e.target as HTMLElement).dataset.handle;
    const mode = handle === "l" ? "trimL" : handle === "r" ? "trimR" : "move";
    const rows = e.currentTarget.closest(".tl-rows");
    const project = st.project;
    let ti = 0;
    if (project) {
      project.tracks.forEach((t, i) => {
        if (t.clips.some((c) => c.id === clip.id)) ti = i;
      });
    }
    drag.current = {
      mode,
      downX: e.clientX,
      baseStart: clip.start,
      baseDur: clip.duration,
      trackIndex: ti,
      workTrackIdx: ti,
      rowsTop: rows?.getBoundingClientRect().top ?? 0,
      started: false,
      workStart: clip.start,
      workDur: clip.duration,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onMove(e: React.PointerEvent<HTMLDivElement>): void {
    const dg = drag.current;
    if (!dg || e.buttons !== 1) return;
    const totalDx = e.clientX - dg.downX;
    if (!dg.started && Math.abs(totalDx) < DRAG_THRESHOLD_PX) return;
    dg.started = true;
    autoScroll(e);

    const st = useEditor.getState();
    const project = st.project;
    if (!project) return;
    const thr = SNAP_PX / px;
    const targets = collectSnapTargets(project, clip.id, st.time);

    if (dg.mode === "move") {
      const rawStart = Math.max(0, dg.baseStart + totalDx / px);
      const rawEnd = rawStart + dg.baseDur;
      const snapStart = magnetize(rawStart, targets, thr);
      const snapEnd = magnetize(rawEnd, targets, thr);

      let next: number;
      let guide: number | null = null;
      if (snapStart.snappedAt !== null && snapEnd.snappedAt !== null) {
        if (Math.abs(snapStart.t - rawStart) <= Math.abs(snapEnd.t - rawEnd)) {
          next = snapStart.t;
          guide = snapStart.snappedAt;
        } else {
          next = snapEnd.t - dg.baseDur;
          guide = snapEnd.snappedAt;
        }
      } else if (snapStart.snappedAt !== null) {
        next = snapStart.t;
        guide = snapStart.snappedAt;
      } else if (snapEnd.snappedAt !== null) {
        next = snapEnd.t - dg.baseDur;
        guide = snapEnd.snappedAt;
      } else {
        next = snapFrame(rawStart);
      }
      dg.workStart = Math.max(0, next);
      setSnapLine(guide);

      const y = e.clientY - dg.rowsTop;
      const idx = Math.max(
        0,
        Math.min(project.tracks.length - 1, Math.floor(y / ROW_H))
      );
      dg.workTrackIdx = idx;

      const dxPx = (dg.workStart - clip.start) * px;
      const dyPx = (idx - dg.trackIndex) * ROW_H;
      setVisual((el) => {
        el.style.transform = `translate(${dxPx}px, ${dyPx}px)`;
        el.classList.add("dragging");
      });
    } else if (dg.mode === "trimL") {
      const rawStart = dg.baseStart + totalDx / px;
      const snapStart = magnetize(
        rawStart,
        [...targets, dg.baseStart + dg.baseDur - MIN_DUR],
        thr
      );
      dg.workStart = Math.max(0, Math.min(snapStart.t, dg.baseStart + dg.baseDur - MIN_DUR));
      dg.workDur = dg.baseDur + (dg.baseStart - dg.workStart);
      setSnapLine(snapStart.snappedAt);
      setVisual((el) => {
        el.style.transform = `translateX(${(dg.workStart - clip.start) * px}px)`;
        el.style.width = `${Math.max(dg.workDur * px, 12)}px`;
      });
    } else {
      const rawEnd = dg.baseStart + dg.baseDur + totalDx / px;
      const snapEnd = magnetize(rawEnd, [...targets, dg.baseStart + MIN_DUR], thr);
      dg.workDur = Math.max(MIN_DUR, snapEnd.t - dg.baseStart);
      setSnapLine(snapEnd.snappedAt);
      setVisual((el) => {
        el.style.width = `${Math.max(dg.workDur * px, 12)}px`;
      });
    }
  }

  function finish(): void {
    const dg = drag.current;
    drag.current = null;
    setSnapLine(null);
    if (!dg?.started) return;
    const st = useEditor.getState();
    const project = st.project;
    if (dg.mode === "move" && project) {
      const targetTrack = project.tracks[dg.workTrackIdx];
      st.moveClip(clip.id, {
        start: dg.workStart,
        trackId: targetTrack && dg.workTrackIdx !== dg.trackIndex ? targetTrack.id : undefined,
      });
      setVisual((el) => {
        el.style.transform = "";
        el.classList.remove("dragging");
      });
      return;
    }
    if (dg.mode === "trimL") {
      st.updateClipTimes(clip.id, { start: dg.workStart, duration: dg.workDur });
    } else if (dg.mode === "trimR") {
      st.updateClipTimes(clip.id, { duration: dg.workDur });
    }
    setVisual((el) => {
      el.style.transform = "";
      el.style.width = "";
    });
  }

  const color = clipColor(clip.plugin);
  return (
    <div
      ref={elRef}
      className={`tl-clip${selected ? " selected" : ""}${
        multiSelected && !selected ? " multi-selected" : ""
      }`}
      style={{
        left: clip.start * px,
        width: Math.max(clip.duration * px, 12),
        borderColor: color,
        background: `${color}26`,
      }}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={finish}
      onLostPointerCapture={finish}
      onContextMenu={(e) => {
        e.preventDefault();
        // macOS Ctrl+click lands here — keep it selection-only.
        if (e.ctrlKey || e.metaKey) return;
        onMenu?.(e, clip.id);
      }}
    >
      <ClipMedia clip={clip} />
      {clip.transitionIn && (
        <button
          className="tl-badge"
          title={`Transition in — ${clip.transitionIn.presentation} (${clip.transitionIn.duration.toFixed(2)}s) — click to manage`}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            const st = useEditor.getState();
            st.select(clip.id);
            st.setActivePanel("transitions");
            st.setLeftPanelOpen(true);
          }}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 8h14M17 8l-3.5-3.5M17 8l-3.5 3.5" />
            <path d="M21 16H7M7 16l3.5-3.5M7 16l3.5 3.5" />
          </svg>
        </button>
      )}
      {snapLine !== null && (
        <div className="tl-snap-guide" style={{ left: snapLine * px - clip.start * px }} />
      )}
      <span className="tl-handle l" data-handle="l" />
      <span className="tl-label" style={{ color }}>
        {clip.name ?? clip.plugin}
        <em>{clip.duration.toFixed(2)}s</em>
      </span>
      <span className="tl-handle r" data-handle="r" />
    </div>
  );
}

function TrackRow({
  track,
  index,
  onGutterPointerDown,
  onClipMenu,
}: {
  track: Track;
  index: number;
  onGutterPointerDown: (index: number, e: React.PointerEvent<HTMLDivElement>) => void;
  onClipMenu?: (e: React.MouseEvent, clipId: string) => void;
}) {
  const px = useEditor((s) => s.pxPerSec);
  const [dropOk, setDropOk] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  function commitRename(): void {
    setEditing(false);
    if (draft.trim() && draft !== (track.name ?? "")) {
      useEditor.getState().renameTrack(index, draft);
    }
  }

  function onDrop(e: React.DragEvent<HTMLDivElement>): void {
    setDropOk(false);
    const assetId =
      e.dataTransfer.getData("application/x-vedit-asset") ||
      e.dataTransfer.getData("text/plain");
    const files = Array.from(e.dataTransfer.files ?? []);
    const bgRaw = e.dataTransfer.getData("application/x-vedit-bg");
    if (!assetId && files.length === 0 && !bgRaw) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      const st = useEditor.getState();
      const project = st.project;
      if (!project) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const fps = project.meta.fps;
      const start = Math.max(0, Math.round(((e.clientX - rect.left) / px) * fps) / fps);

      // Background recipes always land on the background track (track 0),
      // placed as a segment at the drop time — trimmable like any clip.
      if (bgRaw) {
        const payload = JSON.parse(bgRaw) as {
          name: string;
          plugin: string;
          props: Record<string, unknown>;
          duration?: number;
        };
        const duration = payload.duration && payload.duration > 0 ? payload.duration : 4;
        st.applyBackground({
          name: payload.name,
          plugin: payload.plugin,
          props: payload.props,
          scope: "range",
          range: { start, end: start + duration },
          duration,
        });
        return;
      }

      if (assetId) {
        const asset = project.assets.find((a) => a.id === assetId);
        if (!asset) return;
        // Dropping onto a template placeholder fills it in place — the clip
        // keeps its window and preset animations.
        const target = track.clips.find(
          (c) =>
            c.start <= start &&
            start < c.start + c.duration &&
            c.plugin === "shape.rect" &&
            c.props.placeholder === true
        );
        if (target) {
          st.fillPlaceholder(target.id, asset.id);
          return;
        }
        st.addAssetToTimeline(asset, { trackId: track.id, start });
        return;
      }

      void importFiles(files).then((created) => {
        const state = useEditor.getState();
        let cursor = start;
        for (const asset of created) {
          state.addAssetToTimeline(asset, {
            trackId: track.id,
            start: cursor,
          });
          cursor += (asset.duration ?? 4) + 0.2;
        }
      });
    } catch (err) {
      alert(`Drop failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return (
    <div className="tl-row" style={{ height: ROW_H }}>
      <div
        className="tl-gutter"
        title="Drag to reorder — double-click to rename"
        onPointerDown={(e) => onGutterPointerDown(index, e)}
        onDoubleClick={() => {
          setDraft(track.name ?? "");
          setEditing(true);
        }}
      >
        {editing ? (
          <input
            className="tl-rename"
            value={draft}
            autoFocus
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitRename();
              if (e.key === "Escape") setEditing(false);
            }}
            onPointerDown={(e) => e.stopPropagation()}
          />
        ) : (
          track.name ?? track.id
        )}
        <button
          className="tl-select-all"
          title="Select all clips in this track"
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onClick={() => useEditor.getState().selectTrackClips(track.id)}
        >
          All
        </button>
        <div className="tl-track-flags">
          <button
            className={`tl-flagbtn${track.locked ? " on" : ""}`}
            title={track.locked ? "Unlock track (edits allowed)" : "Lock track (no edits)"}
            onPointerDown={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            onClick={() => useEditor.getState().setTrackFlags(index, { locked: !track.locked })}
          >
            {track.locked ? "🔒" : "🔓"}
          </button>
          <button
            className={`tl-flagbtn${track.hidden ? " on" : ""}`}
            title={track.hidden ? "Show track" : "Hide track (out of preview/export)"}
            onPointerDown={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            onClick={() => useEditor.getState().setTrackFlags(index, { hidden: !track.hidden })}
          >
            👁
          </button>
          <button
            className={`tl-flagbtn${track.muted ? " on" : ""}`}
            title={track.muted ? "Unmute track" : "Mute track"}
            onPointerDown={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            onClick={() => useEditor.getState().setTrackFlags(index, { muted: !track.muted })}
          >
            M
          </button>
          <button
            className={`tl-flagbtn${track.solo ? " on" : ""}`}
            title={track.solo ? "Unsolo track" : "Solo track (only soloed tracks audible)"}
            onPointerDown={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            onClick={() => useEditor.getState().setTrackFlags(index, { solo: !track.solo })}
          >
            S
          </button>
        </div>
      </div>
      <div
        className={`tl-lane${dropOk ? " drop-ok" : ""}${track.locked ? " is-locked" : ""}${track.hidden ? " is-hidden" : ""}`}
        onDragOver={(e) => {
          if (
            e.dataTransfer.types.includes("application/x-vedit-asset") ||
            e.dataTransfer.types.includes("application/x-vedit-bg") ||
            e.dataTransfer.types.includes("Files")
          ) {
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
            setDropOk(true);
          }
        }}
        onDragLeave={() => setDropOk(false)}
        onDrop={onDrop}
      >
        {track.clips.map((c) => (
          <ClipBlock key={c.id} clip={c} locked={!!track.locked} onMenu={onClipMenu} />
        ))}
      </div>
    </div>
  );
}

export default function Timeline() {
  const rev = useEditor((s) => s.rev);
  void rev;
  const project = useEditor((s) => s.project);
  const duration = useEditor((s) => s.duration);
  const time = useEditor((s) => s.time);
  const playing = useEditor((s) => s.playing);
  const pxPerSec = useEditor((s) => s.pxPerSec);

  const scrollRef = useRef<HTMLDivElement>(null);
  const rowsRef = useRef<HTMLDivElement>(null);
  const trackDragRef = useRef<{ from: number; to: number } | null>(null);
  const [insertAt, setInsertAt] = useState<number | null>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);

  function openClipMenu(e: React.MouseEvent, clipId: string): void {
    const st = useEditor.getState();
    if (!st.project) return;
    setMenu({
      x: e.clientX,
      y: e.clientY,
      items: buildClipMenuItems(st.project, clipId, { selectedIds: st.selectedClipIds }),
    });
  }

  function startTrackDrag(index: number, e: React.PointerEvent<HTMLDivElement>): void {
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    trackDragRef.current = { from: index, to: index };
    setInsertAt(index);

    const onMove = (ev: PointerEvent): void => {
      const rect = rowsRef.current?.getBoundingClientRect();
      const count = useEditor.getState().project?.tracks.length ?? 0;
      if (!rect || count === 0) return;
      const to = Math.max(0, Math.min(count - 1, Math.round((ev.clientY - rect.top) / ROW_H)));
      const drag = trackDragRef.current;
      if (drag && drag.to !== to) {
        drag.to = to;
        setInsertAt(to);
      }
    };

    const onUp = (): void => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("lostpointercapture", onUp);
      const drag = trackDragRef.current;
      trackDragRef.current = null;
      setInsertAt(null);
      if (drag && drag.to !== drag.from) {
        useEditor.getState().reorderTracks(drag.from, drag.to);
      }
    };

    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("lostpointercapture", onUp);
  }

  useEffect(() => {
    const unsub = useEditor.subscribe((s) => {
      const el = scrollRef.current;
      if (!el || !s.playing) return;
      const localX = s.time * s.pxPerSec;
      const viewLeft = el.scrollLeft;
      const viewRight = viewLeft + el.clientWidth - GUTTER;
      if (localX > viewRight - 40 || localX < viewLeft) {
        el.scrollLeft = Math.max(0, localX - 40);
      }
    });
    return unsub;
  }, []);

  function fit(): void {
    const el = scrollRef.current;
    if (!el || duration <= 0) return;
    useEditor.getState().setZoom((el.clientWidth - GUTTER - 60) / duration);
  }

  const contentWidth = Math.max(duration, 10) * pxPerSec + 240;

  return (
    <section className="timeline">
      <div className="tl-toolbar">
        <button
          className="primary tl-icon"
          title={playing ? "Pause (Space)" : "Play (Space)"}
          onClick={() => useEditor.getState().togglePlay()}
        >
          {playing ? (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
              <path d="M9 5v14M15 5v14" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24">
              <path d="M8 5.5l11 6.5-11 6.5z" fill="currentColor" />
            </svg>
          )}
        </button>
        <button
          onClick={() => {
            useEditor.getState().setPlaying(false);
            useEditor.getState().setTime(0);
          }}
        >
          Reset
        </button>
        <EditButtons />
        <UndoRedoButtons />
        <span className="time-label">
          {time.toFixed(2)} / {duration.toFixed(2)}s
        </span>
        <span className="spacer" />
        <button title="Zoom out" onClick={() => useEditor.getState().setZoom(pxPerSec / 1.25)}>
          -
        </button>
        <span className="zoom-label">{Math.round(pxPerSec)}px/s</span>
        <button title="Zoom in" onClick={() => useEditor.getState().setZoom(pxPerSec * 1.25)}>
          +
        </button>
        <button onClick={fit}>Fit</button>
      </div>

      <div className="tl-body" ref={scrollRef}>
        <div className="tl-inner" id="tl-inner" style={{ width: contentWidth + GUTTER }}>
          <Ruler duration={duration} px={pxPerSec} scrollerRef={scrollRef} markers={project?.markers} />
          <div className="tl-rows" ref={rowsRef}>
            {insertAt !== null && (
              <div className="tl-track-insert" style={{ top: insertAt * ROW_H - 1 }} />
            )}
            {(project?.tracks ?? []).map((track, i) => (
              <TrackRow
                key={track.id}
                track={track}
                index={i}
                onGutterPointerDown={startTrackDrag}
                onClipMenu={openClipMenu}
              />
            ))}
            <div className="tl-row add-track-row" style={{ height: 30 }}>
              <div className="tl-gutter muted">Track</div>
              <div
                className="tl-lane"
                onClick={() => {
                  const st = useEditor.getState();
                  if (!st.project) return;
                  st.project.tracks.push({
                    id: `track_${Math.random().toString(36).slice(2, 9)}`,
                    name: `Track ${st.project.tracks.length + 1}`,
                    clips: [],
                  });
                  st.bump();
                }}
              >
                <span className="add-track-btn">+ Add track</span>
              </div>
            </div>
          </div>
          <Playhead px={pxPerSec} />
        </div>
      </div>
      {menu && <ContextMenu state={menu} onClose={() => setMenu(null)} />}
    </section>
  );
}
