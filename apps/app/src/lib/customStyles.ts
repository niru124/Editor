import type { CSSProperties } from "react";
import type { TextPreset } from "./textStyles";

/**
 * User-defined text styles ("My Styles").
 *
 * Any text clip's look can be captured as a reusable preset (Properties or
 * the Text panel header button). Presets persist in localStorage and render
 * in the panel exactly like built-ins, so the Text panel stays extensible
 * without code changes. Fill-image references are re-validated against the
 * current project at insert time (see store.addStyledText).
 */

const STORAGE_KEY = "vedit.textStyles.custom";

export const MAX_CUSTOM_STYLES = 50;

export function loadCustomStyles(): TextPreset[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (p): p is TextPreset =>
          !!p &&
          typeof p === "object" &&
          typeof (p as TextPreset).id === "string" &&
          typeof (p as TextPreset).name === "string" &&
          typeof (p as TextPreset).props === "object" &&
          (p as TextPreset).props !== null
      )
      .map((p) => ({ ...p, category: "My Styles" as const }));
  } catch {
    return [];
  }
}

export function persistCustomStyles(list: TextPreset[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, MAX_CUSTOM_STYLES)));
  } catch {
    // Quota / private mode: keep the styles in memory for this session only.
  }
}

export function makeCustomPreset(name: string, styleProps: Record<string, unknown>): TextPreset {
  return {
    id: `custom-${Math.random().toString(36).slice(2, 9)}`,
    name,
    category: "My Styles",
    props: styleProps,
    preview: previewFromProps(styleProps),
  };
}

/** Capture the style-relevant props of a text clip (drops text + styleId). */
export function stylePropsFromClip(props: Record<string, unknown>): Record<string, unknown> {
  const { text: _text, styleId: _styleId, ...style } = props;
  return structuredClone(style);
}

/** Best-effort CSS approximation of canvas text props for the card preview. */
export function previewFromProps(props: Record<string, unknown>): CSSProperties {
  const style: CSSProperties = {
    fontFamily: typeof props.fontFamily === "string" ? props.fontFamily : "Inter, system-ui, sans-serif",
    fontWeight: (props.fontWeight as CSSProperties["fontWeight"]) ?? 700,
    color: typeof props.fill === "string" ? props.fill : "#ffffff",
  };
  if (props.fontStyle === "italic") style.fontStyle = "italic";
  if (typeof props.letterSpacing === "number" && props.letterSpacing !== 0) {
    style.letterSpacing = Math.max(-1, Math.min(6, props.letterSpacing / 2));
  }
  const strokeW = Number(props.strokeWidth ?? 0);
  if (typeof props.strokeColor === "string" && strokeW > 0) {
    style.WebkitTextStroke = `${Math.min(2, strokeW / 3)}px ${props.strokeColor}`;
  }
  if (typeof props.shadowColor === "string") {
    style.textShadow = `${Number(props.shadowOffsetX ?? 0)}px ${Number(props.shadowOffsetY ?? 0)}px ${Number(
      props.shadowBlur ?? 0
    )}px ${props.shadowColor}`;
  }
  if (typeof props.gradientFrom === "string" && typeof props.gradientTo === "string") {
    style.background = `linear-gradient(180deg,${props.gradientFrom},${props.gradientTo})`;
    style.WebkitBackgroundClip = "text";
    style.WebkitTextFillColor = "transparent";
  } else if (props.fillImageAssetId) {
    // Stand-in for the photo knockout — the real fill is per-project.
    style.background = "linear-gradient(135deg,#fbbf24,#f43f5e 55%,#7c3aed)";
    style.WebkitBackgroundClip = "text";
    style.WebkitTextFillColor = "transparent";
  } else if (typeof props.bgColor === "string") {
    style.background = props.bgColor;
    style.padding = "2px 8px";
    style.borderRadius = Math.min(10, Number(props.bgRadius ?? 0) / 2);
  }
  return style;
}
