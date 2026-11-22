import { useMemo, useRef, useState } from "react";
import type { Clip } from "@vedit/schema";
import { useEditor } from "../../store";
import { renderer } from "../../lib/render";
import {
  MOVE_EASINGS,
  PATH_PRESETS,
  easingLabel,
  getPathKeys,
  type PathKey,
} from "../../lib/motionPath";
import MotionPathPreview from "./MotionPathPreview";

/** Fixed loop length for preset card previews (built around the stage center). */
const PREVIEW_DUR = 2;

function localTimeOf(clip: Clip): number {
  const t = useEditor.getState().time - clip.start;
  return Math.max(0, Math.min(t, Math.max(0, clip.duration - 1e-3)));
}

export default function MotionPathSection({ clip }: { clip: Clip }) {
  const rev = useEditor((s) => s.rev);
  const time = useEditor((s) => s.time);
  void rev;
  const st = useEditor.getState();
  const showPath = useEditor((s) => s.showMotionPath);
  const pathTool = useEditor((s) => s.pathTool);
  const moveWhole = useEditor((s) => s.moveWholePath);
  const selKey = useEditor((s) => s.selectedPathKey);
  const project = useEditor((s) => s.project);

  const keys = getPathKeys(clip);
  const local = Math.max(0, Math.min(time - clip.start, clip.duration));
  const inRange = time >= clip.start && time <= clip.start + clip.duration;
  const stageW = project?.meta.width ?? 1280;
  const stageH = project?.meta.height ?? 720;

  /** Card looping previews, built around the stage center. */
  const previewKeys = useMemo(() => {
    const map = new Map<string, PathKey[]>();
    for (const p of PATH_PRESETS) {
      try {
        map.set(p.id, p.build(stageW / 2, stageH / 2, PREVIEW_DUR, stageW, stageH));
      } catch {
        /* broken preset — card shows an empty preview */
      }
    }
    return map;
  }, [stageW, stageH]);

  function addAtPlayhead(): void {
    const lt = localTimeOf(clip);
    const tr = renderer.evaluateTransform(clip, lt);
    st.addPathKey(clip.id, lt, tr.x, tr.y, "easeInOut");
  }

  function applyPreset(id: string): void {
    const preset = PATH_PRESETS.find((p) => p.id === id);
    const project = st.project;
    if (!preset || !project) return;
    st.setPathKeys(
      clip.id,
      preset.build(clip.transform.x, clip.transform.y, clip.duration, project.meta.width, project.meta.height)
    );
  }

  return (
    <div className="mp-section">
      <div className="mp-toggles">
        <label className="mp-check">
          <input
            type="checkbox"
            checked={showPath}
            onChange={(e) => st.setShowMotionPath(e.target.checked)}
          />
          Show path
        </label>
        <button
          className={`seg-btn${pathTool ? " active" : ""}`}
          title="Click the canvas to drop waypoints at the playhead"
          onClick={() => st.togglePathTool()}
        >
          {pathTool ? "● Add points: on" : "＋ Add points"}
        </button>
        <button
          data-mp-whole-panel-toggle
          className={`seg-btn${moveWhole ? " active" : ""}`}
          title="Select the whole path and drag it without changing its shape"
          onClick={() => st.toggleMoveWholePath()}
        >
          {moveWhole ? "✓ Whole path: on" : "↔ Move whole path"}
        </button>
      </div>

      {keys.length === 0 ? (
        <p className="dock-hint">
          No motion path yet — pick a preset below, or arm “Add points” and click
          the canvas. Waypoint times follow the playhead, so scrub first, then click.
        </p>
      ) : (
        <p className="dock-hint">
          {keys.length} waypoint{keys.length === 1 ? "" : "s"} · drag points on the
          canvas{inRange ? " · playhead is on this clip" : " · move the playhead over this clip to preview"}.
        </p>
      )}

      <div className="bg-grid tr-grid">
        {PATH_PRESETS.map((p) => (
          <div key={p.id} className="tr-card-wrap">
            <button
              className="bg-card tr-card"
              title={`${p.desc ?? p.label} — click to apply to the selected clip`}
              onClick={() => applyPreset(p.id)}
            >
              <MotionPathPreview
                className="tr-preview"
                keys={previewKeys.get(p.id) ?? []}
                stageW={stageW}
                stageH={stageH}
                duration={PREVIEW_DUR}
              />
              <strong>{p.label}</strong>
            </button>
          </div>
        ))}
      </div>

      {keys.length > 0 && (
        <div className="mp-clip-preview">
          <span className="mp-clip-preview-label">This clip — live</span>
          <MotionPathPreview
            keys={keys}
            stageW={stageW}
            stageH={stageH}
            duration={Math.max(0.2, clip.duration)}
            base={{ scale: clip.transform.scale, rotation: clip.transform.rotation, opacity: clip.transform.opacity }}
          />
        </div>
      )}

      <div className="mp-actions">
        <button
          title="Drop a waypoint at the playhead using the object's current position"
          onClick={addAtPlayhead}
        >
          ＋ Point at playhead ({local.toFixed(2)}s)
        </button>
        {keys.length > 0 && (
          <button
            title="Remove the whole path (object stays where it is)"
            onClick={() => {
              if (window.confirm("Remove the motion path from this clip?")) st.clearPathKeys(clip.id);
            }}
          >
            Clear
          </button>
        )}
      </div>

      {keys.length > 0 && (
        <ol className="mp-keys">
          {keys.map((k, i) => (
            <WaypointRow
              key={`${k.t.toFixed(3)}-${i}`}
              clipId={clip.id}
              index={i}
              t={k.t}
              x={k.x}
              y={k.y}
              scale={k.scale ?? clip.transform.scale}
              rotation={k.rotation ?? clip.transform.rotation}
              opacity={k.opacity ?? clip.transform.opacity}
              hasScale={k.scale !== undefined}
              hasRotation={k.rotation !== undefined}
              hasOpacity={k.opacity !== undefined}
              easing={k.easing}
              selected={selKey === i}
              isLast={i === keys.length - 1}
            />
          ))}
        </ol>
      )}
    </div>
  );
}

function WaypointRow(props: {
  clipId: string;
  index: number;
  t: number;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
  hasScale: boolean;
  hasRotation: boolean;
  hasOpacity: boolean;
  easing: string;
  selected: boolean;
  isLast: boolean;
}) {
  const st = useEditor.getState();
  const dirty = useRef(false);
  const [tDraft, setTDraft] = useState<string | null>(null);
  const [xDraft, setXDraft] = useState<string | null>(null);
  const [yDraft, setYDraft] = useState<string | null>(null);
  const [sDraft, setSDraft] = useState<string | null>(null);
  const [rDraft, setRDraft] = useState<string | null>(null);
  const [oDraft, setODraft] = useState<string | null>(null);

  const commit = (patch: { t?: number; x?: number; y?: number; scale?: number; rotation?: number; opacity?: number }): void => {
    if (!dirty.current) {
      dirty.current = true;
      st.pushHistory();
    }
    st.updatePathKey(props.clipId, props.index, patch);
  };

  const blur = (): void => {
    setTDraft(null);
    setXDraft(null);
    setYDraft(null);
    setSDraft(null);
    setRDraft(null);
    setODraft(null);
    dirty.current = false;
  };

  const num = (
    label: string,
    display: string,
    setDraft: (v: string) => void,
    apply: (v: number) => void,
    step: number,
    min?: number,
    max?: number,
    active?: boolean
  ): React.ReactNode => (
    <label className={active === false ? "mp-dim" : undefined}>
      <span>{label}{active === false ? " ·" : ""}</span>
      <input
        type="number"
        step={step}
        min={min}
        max={max}
        value={display}
        onChange={(e) => {
          setDraft(e.target.value);
          const v = Number(e.target.value);
          if (Number.isFinite(v)) apply(v);
        }}
        onBlur={blur}
      />
    </label>
  );

  return (
    <li className={`mp-key${props.selected ? " sel" : ""}`}>
      <button
        className="mp-key-head"
        title="Select this waypoint (highlights it on the canvas)"
        onClick={() => st.setSelectedPathKey(props.selected ? null : props.index)}
      >
        <strong>{props.index + 1}</strong>
        <span>{props.t.toFixed(2)}s</span>
      </button>
      <div className="mp-key-grid">
        {num("t", tDraft ?? props.t.toFixed(2), setTDraft, (v) => commit({ t: Math.max(0, v) }), 0.05, 0)}
        {num("x", xDraft ?? String(Math.round(props.x)), setXDraft, (v) => commit({ x: v }), 1)}
        {num("y", yDraft ?? String(Math.round(props.y)), setYDraft, (v) => commit({ y: v }), 1)}
        {num("zoom", sDraft ?? String(Math.round(props.scale * 100) / 100), setSDraft, (v) => commit({ scale: Math.max(0.01, v) }), 0.05, 0.01, undefined, props.hasScale)}
        {num("rot°", rDraft ?? String(Math.round(props.rotation)), setRDraft, (v) => commit({ rotation: v }), 1, undefined, undefined, props.hasRotation)}
        {num("op%", oDraft ?? String(Math.round(props.opacity * 100)), setODraft, (v) => commit({ opacity: Math.max(0, Math.min(100, v)) / 100 }), 1, 0, 100, props.hasOpacity)}
      </div>
      {props.isLast ? (
        <p className="mp-seg-hint">End of path — no outgoing segment.</p>
      ) : (
        <label className="field mp-ease">
          <span>Move → {props.index + 2}: {easingLabel(props.easing)}</span>
          <select
            value={MOVE_EASINGS.some((e) => e.id === props.easing) ? props.easing : "linear"}
            onChange={(e) => {
              st.pushHistory();
              st.updatePathKey(props.clipId, props.index, { easing: e.target.value });
            }}
          >
            {MOVE_EASINGS.map((e) => (
              <option key={e.id} value={e.id} title={e.hint}>
                {e.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <button
        className="mp-del"
        title="Delete this waypoint"
        onClick={() => st.removePathKey(props.clipId, props.index)}
      >
        ×
      </button>
    </li>
  );
}
