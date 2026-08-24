import { useCallback, useEffect, useRef, useState } from "react";
import { useEditor } from "../store";

/**
 * Canvas-backed color field: swatch button opening a popover with a
 * saturation/value square, hue + alpha sliders, Catppuccin preset swatches,
 * an eyedropper (native EyeDropper API when available) and a draft-state hex
 * input (live per-keystroke, Enter commits, Escape reverts).
 *
 * Patterns adopted from freecut's property-controls color picker, minus the
 * dependency — the SV area is a plain canvas, alpha rides in 8-digit hex.
 */

interface HSV {
  h: number; // 0..360
  s: number; // 0..1
  v: number; // 0..1
  a: number; // 0..1
}

const byte = (v: number): string =>
  Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");

function hexToRgba(hex: string): { r: number; g: number; b: number; a: number } {
  let d = hex.replace(/[^0-9a-fA-F]/g, "");
  if (d.length === 3 || d.length === 4) d = d.split("").map((c) => c + c).join("");
  const r = parseInt(d.slice(0, 2), 16) || 0;
  const g = parseInt(d.slice(2, 4), 16) || 0;
  const b = parseInt(d.slice(4, 6), 16) || 0;
  const a = d.length >= 8 ? parseInt(d.slice(6, 8), 16) / 255 : 1;
  return { r, g, b, a };
}

function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max === 0 ? 0 : d / max, v: max };
}

function hsvToRgb(h: number, s: number, v: number): { r: number; g: number; b: number } {
  const c = v * s;
  const hh = (h % 360) / 60;
  const x = c * (1 - Math.abs((hh % 2) - 1));
  let rn = 0;
  let gn = 0;
  let bn = 0;
  if (hh < 1) [rn, gn, bn] = [c, x, 0];
  else if (hh < 2) [rn, gn, bn] = [x, c, 0];
  else if (hh < 3) [rn, gn, bn] = [0, c, x];
  else if (hh < 4) [rn, gn, bn] = [0, x, c];
  else if (hh < 5) [rn, gn, bn] = [x, 0, c];
  else [rn, gn, bn] = [c, 0, x];
  const m = v - c;
  return { r: (rn + m) * 255, g: (gn + m) * 255, b: (bn + m) * 255 };
}

export function hsvToHex({ h, s, v, a }: HSV): string {
  const { r, g, b } = hsvToRgb(h, s, v);
  const hex = `#${byte(r)}${byte(g)}${byte(b)}`;
  return a < 0.999 ? hex + byte(a * 255) : hex;
}

export function hexToHsv(hex: string): HSV {
  const { r, g, b, a } = hexToRgba(hex);
  return { ...rgbToHsv(r, g, b), a };
}

/** Catppuccin mocha accents + neutrals for the quick-swatch row. */
const PRESETS = [
  "#f5c2e7", "#f38ba8", "#fab387", "#f9e2af", "#a6e3a1", "#94e2d5",
  "#89dceb", "#89b4fa", "#cba6f7", "#ffffff", "#cdd6f4", "#11111b",
];

const NON_HEX = /[^0-9a-fA-F]/g;

function HexInput({ hsv, onLive, onCommit }: {
  hsv: HSV;
  onLive: (hex: string) => void;
  onCommit: (hex: string) => void;
}) {
  const current = hsvToHex(hsv);
  const [draft, setDraft] = useState(current.replace("#", ""));
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) setDraft(current.replace("#", ""));
  }, [current]);

  const complete = (d: string): boolean =>
    d.length === 3 || d.length === 6 || d.length === 4 || d.length === 8;

  return (
    <label className="cp-hex">
      <span>#</span>
      <input
        type="text"
        spellCheck={false}
        value={draft}
        onFocus={() => {
          focused.current = true;
        }}
        onChange={(e) => {
          const d = e.target.value.replace(NON_HEX, "").slice(0, 8);
          setDraft(d);
          if (complete(d)) onLive(`#${d}`);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            if (complete(draft)) onCommit(`#${draft}`);
            e.currentTarget.blur();
          } else if (e.key === "Escape") {
            setDraft(current.replace("#", ""));
            e.currentTarget.blur();
          }
        }}
        onBlur={() => {
          focused.current = false;
          if (complete(draft)) onCommit(`#${draft}`);
          else setDraft(current.replace("#", ""));
        }}
      />
    </label>
  );
}

function SvArea({ hsv, onChange }: { hsv: HSV; onChange: (next: HSV) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragging = useRef(false);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const w = cv.width;
    const h = cv.height;
    ctx.fillStyle = `hsl(${hsv.h}, 100%, 50%)`;
    ctx.fillRect(0, 0, w, h);
    const white = ctx.createLinearGradient(0, 0, w, 0);
    white.addColorStop(0, "#ffffff");
    white.addColorStop(1, "#ffffff00");
    ctx.fillStyle = white;
    ctx.fillRect(0, 0, w, h);
    const black = ctx.createLinearGradient(0, 0, 0, h);
    black.addColorStop(0, "#00000000");
    black.addColorStop(1, "#000000");
    ctx.fillStyle = black;
    ctx.fillRect(0, 0, w, h);
  }, [hsv.h]);

  const apply = useCallback(
    (e: PointerEvent | React.PointerEvent) => {
      const cv = canvasRef.current;
      if (!cv) return;
      const rect = cv.getBoundingClientRect();
      const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      onChange({ ...hsv, s: x, v: 1 - y });
    },
    [hsv, onChange],
  );

  return (
    <canvas
      ref={canvasRef}
      className="cp-sv"
      width={208}
      height={140}
      onPointerDown={(e) => {
        dragging.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        apply(e);
      }}
      onPointerMove={(e) => {
        if (dragging.current) apply(e);
      }}
      onPointerUp={() => {
        dragging.current = false;
      }}
    />
  );
}

async function pickWithEyeDropper(): Promise<string | null> {
  try {
    const Ctor = (
      window as unknown as {
        EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> };
      }
    ).EyeDropper;
    if (!Ctor) return null;
    const res = await new Ctor().open();
    return res.sRGBHex;
  } catch {
    return null; // cancelled
  }
}

export function ColorField(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const { label, value, onChange } = props;
  const [open, setOpen] = useState(false);
  const [hsv, setHsv] = useState<HSV>(() => hexToHsv(value));
  const anchorRef = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  // External changes sync in only while the popover is closed — while open,
  // the HSV state drives and echoes back through onChange.
  useEffect(() => {
    if (!open) setHsv(hexToHsv(value));
  }, [value, open]);

  const commitHsv = useCallback(
    (next: HSV) => {
      setHsv(next);
      onChange(hsvToHex(next));
    },
    [onChange],
  );

  const openPop = useCallback(() => {
    useEditor.getState().pushHistory();
    setHsv(hexToHsv(value));
    setOpen(true);
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent): void => {
      if (
        anchorRef.current?.contains(e.target as Node) ||
        popRef.current?.contains(e.target as Node)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const canEyedrop = typeof window !== "undefined" && "EyeDropper" in window;
  const rgb = hsvToRgb(hsv.h, 1, 1);
  const hueCss = `#${byte(rgb.r)}${byte(rgb.g)}${byte(rgb.b)}`;
  const solid = hsvToHex({ ...hsv, a: 1 });

  // Fixed-position popover: parents scroll/clip, the viewport doesn't.
  const rect = anchorRef.current?.getBoundingClientRect();
  const popLeft = rect ? Math.min(rect.left, window.innerWidth - 248) : 0;
  const popTop = rect ? Math.min(rect.bottom + 6, window.innerHeight - 320) : 0;

  return (
    <div className="field color-field" ref={anchorRef}>
      <span>{label}</span>
      <div className="cp-row">
        <button
          type="button"
          className="cp-swatch"
          title="Pick color"
          onClick={() => (open ? setOpen(false) : openPop())}
        >
          <i style={{ background: value }} />
        </button>
        {canEyedrop && (
          <button
            type="button"
            className="cp-btn"
            title="Pick a color from the screen"
            onClick={async () => {
              const hex = await pickWithEyeDropper();
              if (hex) commitHsv({ ...hexToHsv(hex), a: hsv.a });
            }}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
              <path d="M12 22a10 10 0 1 1 10-10" />
              <path d="M22 16l-4.5-4.5a2.1 2.1 0 0 0-3 3L19 19a2.1 2.1 0 0 0 3-3z" />
            </svg>
          </button>
        )}
        <HexInput hsv={hsv} onLive={(hex) => commitHsv(hexToHsv(hex))} onCommit={(hex) => commitHsv(hexToHsv(hex))} />
      </div>

      {open && (
        <div className="cp-pop" ref={popRef} style={{ left: popLeft, top: popTop }}>
          <div className="cp-swatches">
            {PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                className="cp-preset"
                style={{ background: p }}
                title={p}
                onClick={() => commitHsv({ ...hexToHsv(p), a: hsv.a })}
              />
            ))}
          </div>
          <SvArea hsv={hsv} onChange={commitHsv} />
          <input
            className="cp-slider cp-hue"
            type="range"
            min={0}
            max={360}
            step={1}
            value={hsv.h}
            onPointerDown={() => useEditor.getState().pushHistory()}
            onChange={(e) => commitHsv({ ...hsv, h: Number(e.target.value) })}
          />
          <input
            className="cp-slider cp-alpha"
            type="range"
            min={0}
            max={100}
            step={1}
            value={Math.round(hsv.a * 100)}
            style={{
              background:
                `linear-gradient(to right, ${solid}00, ${solid})`,
            }}
            onPointerDown={() => useEditor.getState().pushHistory()}
            onChange={(e) => commitHsv({ ...hsv, a: Number(e.target.value) / 100 })}
          />
          <div className="cp-pop-foot">
            <HexInput hsv={hsv} onLive={(hex) => commitHsv(hexToHsv(hex))} onCommit={(hex) => commitHsv(hexToHsv(hex))} />
            <code>{hsvToHex(hsv)}</code>
          </div>
        </div>
      )}
    </div>
  );
}
