import type { ElementPlugin, FrameContext, Transform } from "@vedit/engine";
import {
  combineMotions,
  evaluateUnitMotion,
  mixColors,
  getTextAnimPreset,
  hasTextAnim,
  type GlyphMotion,
  type TextAnimProps,
  type TextAnimUnit,
} from "./textAnim";

export interface TextStyleFlags {
  fontStyle?: "italic" | "normal";
  strokeColor?: string;
  strokeWidth?: number;
  shadowColor?: string;
  shadowBlur?: number;
  shadowOffsetX?: number;
  shadowOffsetY?: number;
  /** Vertical ("v" implied) two-stop gradient replacing the flat fill. */
  gradientFrom?: string;
  gradientTo?: string;
  /**
   * Gradient direction in degrees through the block center — 0 = left→right,
   * 90 = top→bottom. Unset keeps the legacy vertical span shipped presets
   * were tuned against.
   */
  gradientAngle?: number;
  /** Image-filled text (knockout): glyphs act as a window onto this asset. */
  fillImageAssetId?: string;
  /** Repeated fading copies stepping down-right behind the fill (Canva "Echo"). */
  echoCount?: number;
  echoDx?: number;
  echoDy?: number;
  /** Rounded background pill behind each line. */
  bgColor?: string;
  bgPaddingX?: number;
  bgPaddingY?: number;
  bgRadius?: number;
}

export type TextAlign = "left" | "center" | "right" | "justify";

export interface TextProps extends TextStyleFlags, TextAnimProps {
  text: string;
  fontSize: number;
  fontFamily: string;
  fontWeight: string;
  fill: string;
  lineHeight: number;
  letterSpacing: number;
  /** Horizontal alignment within the text block (default center). */
  textAlign?: TextAlign;
}

interface StyledProps extends TextProps {
  styleId?: string;
}

function traceBg(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rr = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, w, h, rr);
  } else {
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }
  ctx.fill();
}

let measureCtx: CanvasRenderingContext2D | null = null;

/**
 * Gradient line for the two-stop text fill. Without an explicit angle this
 * keeps the legacy vertical span; with one, the line runs through the block
 * center at that angle, sized to fully cover the text block.
 */
function createTextGradient(
  ctx: CanvasRenderingContext2D,
  props: StyledProps,
  totalHeight: number
): CanvasGradient {
  if (typeof props.gradientAngle !== "number") {
    return ctx.createLinearGradient(0, -totalHeight / 2, 0, totalHeight);
  }
  const rad = (props.gradientAngle * Math.PI) / 180;
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);
  let blockW = 0;
  for (const line of props.text.split("\n")) {
    blockW = Math.max(
      blockW,
      ctx.measureText(line).width + props.letterSpacing * Math.max(0, line.length - 1)
    );
  }
  const half = (Math.abs(dx) * blockW + Math.abs(dy) * totalHeight) / 2;
  return ctx.createLinearGradient(-dx * half, -dy * half, dx * half, dy * half);
}

/** Cache for composited image-fill text blocks, keyed by render signature. */
const fillImageCache = new Map<string, HTMLCanvasElement>();
const MAX_FILL_CACHE = 8;

function buildImageFillBlock(
  props: StyledProps,
  img: HTMLImageElement,
  blockW: number,
  blockH: number,
  lines: string[],
  lh: number,
  sig: string
): HTMLCanvasElement | null {
  const cached = fillImageCache.get(sig);
  if (cached) return cached;

  const off = document.createElement("canvas");
  off.width = Math.max(1, Math.ceil(blockW));
  off.height = Math.max(1, Math.ceil(blockH));
  const octx = off.getContext("2d");
  if (!octx) return null;

  const fontStyle = props.fontStyle ? `${props.fontStyle} ` : "";
  octx.font = `${fontStyle}${props.fontWeight} ${props.fontSize}px ${props.fontFamily}`;
  octx.textBaseline = "middle";
  octx.textAlign = "left";
  octx.fillStyle = "#ffffff";

  let y = lh / 2;
  for (const line of lines) {
    const metrics = octx.measureText(line);
    const tracked = metrics.width + props.letterSpacing * Math.max(0, line.length - 1);
    let cursorX = (blockW - tracked) / 2;
    for (const ch of line) {
      octx.fillText(ch, cursorX, y);
      cursorX += octx.measureText(ch).width + props.letterSpacing;
    }
    y += lh;
  }

  // Knock the glyphs out of the image (cover-fit, centered).
  octx.globalCompositeOperation = "source-in";
  const s = Math.max(blockW / img.naturalWidth, blockH / img.naturalHeight);
  const dw = img.naturalWidth * s;
  const dh = img.naturalHeight * s;
  octx.drawImage(img, (blockW - dw) / 2, (blockH - dh) / 2, dw, dh);

  fillImageCache.set(sig, off);
  if (fillImageCache.size > MAX_FILL_CACHE) {
    const first = fillImageCache.keys().next().value;
    if (first) fillImageCache.delete(first);
  }
  return off;
}

interface AnimSpan {
  /** Span origin on the line (local space). */
  x: number;
  /** Chars with offsets relative to the span origin (keeps tracking exact). */
  chars: { ch: string; dx: number }[];
}

interface AnimLine {
  spans: AnimSpan[];
  y: number;
  tracked: number;
}

/**
 * Justified line: stretch the gaps between words so the line fills the
 * block width (last lines are painted normally by the caller).
 */
function paintJustified(
  ctx: CanvasRenderingContext2D,
  props: StyledProps,
  line: string,
  y: number,
  startX: number,
  targetW: number,
  hasStroke: boolean
): void {
  const words = line.split(" ").filter((wd) => wd.length > 0);
  if (words.length < 2) {
    if (hasStroke) ctx.strokeText(line, startX, y);
    ctx.fillText(line, startX, y);
    return;
  }
  const spaceW = ctx.measureText(" ").width + props.letterSpacing;
  let natural = 0;
  for (const wd of words) {
    natural += ctx.measureText(wd).width + props.letterSpacing * Math.max(0, wd.length - 1);
  }
  natural += spaceW * (words.length - 1);
  const extra = Math.max(0, (targetW - natural) / (words.length - 1));
  let cx = startX;
  for (const wd of words) {
    for (const ch of wd) {
      if (hasStroke) ctx.strokeText(ch, cx, y);
      ctx.fillText(ch, cx, y);
      cx += ctx.measureText(ch).width + props.letterSpacing;
    }
    cx += spaceW + extra;
  }
}

/**
 * Animated paint path: lay the text out into character/word units, evaluate
 * each unit's in/loop/out motion channels, then paint per unit with its own
 * alpha/offset/scale/rotation/blur. Background pills ride the line's average
 * alpha; echo passes and per-unit image fills don't apply while animated
 * (image-filled blocks animate as a single unit).
 */
function paintAnimatedText(
  ctx: CanvasRenderingContext2D,
  frame: FrameContext,
  props: StyledProps,
  opts: {
    lines: string[];
    lh: number;
    totalHeight: number;
    y0: number;
    hasStroke: boolean;
    imageFill: HTMLCanvasElement | null;
    anchor: Transform["anchor"];
    baseAlpha: number;
    align: TextAlign;
  }
): void {
  const animIn = props.textAnimIn;
  const animLoop = props.textAnimLoop;
  const animOut = props.textAnimOut;
  const unitPreset =
    getTextAnimPreset(animIn?.preset ?? "") ??
    getTextAnimPreset(animLoop?.preset ?? "") ??
    getTextAnimPreset(animOut?.preset ?? "");
  const unitType: TextAnimUnit = unitPreset?.unit ?? "character";

  // Pass A — layout units with exact tracked positions (aligned to block).
  const align = opts.align === "justify" ? "center" : opts.align;
  const trackedWidths = opts.lines.map(
    (line) => ctx.measureText(line).width + props.letterSpacing * Math.max(0, line.length - 1)
  );
  const boxWidth = Math.max(1, ...trackedWidths);
  const animLines: AnimLine[] = [];
  let unitCount = 0;
  for (let li = 0; li < opts.lines.length; li++) {
    const line = opts.lines[li]!;
    const tracked = trackedWidths[li]!;
    const lineX =
      opts.anchor === "center"
        ? align === "left"
          ? -boxWidth / 2
          : align === "right"
            ? boxWidth / 2 - tracked
            : -tracked / 2
        : align === "right"
          ? boxWidth - tracked
          : 0;
    const y = opts.y0 + li * opts.lh;
    const spans: AnimSpan[] = [];
    let cursorX = lineX;
    let word: AnimSpan | null = null;
    for (const ch of line) {
      const w = ctx.measureText(ch).width;
      if (unitType === "word") {
        if (ch === " ") {
          word = null;
        } else {
          if (!word) {
            word = { x: cursorX, chars: [] };
            spans.push(word);
            unitCount++;
          }
          word.chars.push({ ch, dx: cursorX - word.x });
        }
      } else if (ch !== " ") {
        spans.push({ x: cursorX, chars: [{ ch, dx: 0 }] });
        unitCount++;
      }
      cursorX += w + props.letterSpacing;
    }
    animLines.push({ spans, y, tracked });
  }

  const box = { fontSize: props.fontSize, boxWidth };
  const inTotal = animIn
    ? Math.max(0.001, animIn.duration) + Math.max(0, animIn.stagger) * Math.max(0, unitCount - 1)
    : 0;
  const loopTime = Math.max(0, frame.localTime - inTotal);

  // Pass B — per-unit combined motion.
  const states: GlyphMotion[][] = [];
  let gi = 0;
  for (const line of animLines) {
    const lineStates: GlyphMotion[] = [];
    for (let si = 0; si < line.spans.length; si++) {
      lineStates.push(
        combineMotions(
          evaluateUnitMotion(animIn, "in", frame.localTime, frame.clipDuration, unitCount, gi, box),
          evaluateUnitMotion(animLoop, "loop", loopTime, frame.clipDuration, unitCount, gi, box),
          evaluateUnitMotion(animOut, "out", frame.localTime, frame.clipDuration, unitCount, gi, box)
        )
      );
      gi++;
    }
    states.push(lineStates);
  }

  // Pass C — paint.
  const supportsFilter = "filter" in ctx;
  // Karaoke fill: units with a tint blend their fill toward the In effect's
  // highlight color. Snapshot the ambient fill once; restore after each unit.
  const ambientFill = ctx.fillStyle;
  for (let li = 0; li < animLines.length; li++) {
    const line = animLines[li]!;
    const lineStates = states[li]!;

    if (props.bgColor && line.spans.length > 0) {
      let sum = 0;
      for (const s of lineStates) sum += s.alpha;
      const lineAlpha = sum / lineStates.length;
      if (lineAlpha > 0.001) {
        const px = props.bgPaddingX ?? 0;
        const py = props.bgPaddingY ?? 0;
        const prevFill: string | CanvasGradient | CanvasPattern = ctx.fillStyle;
        const prevAlpha = ctx.globalAlpha;
        ctx.globalAlpha = opts.baseAlpha * lineAlpha;
        ctx.fillStyle = props.bgColor;
        const bx = opts.anchor === "center" ? -line.tracked / 2 - px : -px;
        traceBg(
          ctx,
          bx,
          line.y - props.fontSize / 2 - py,
          line.tracked + px * 2,
          props.fontSize + py * 2,
          props.bgRadius ?? 0
        );
        ctx.fillStyle = prevFill;
        ctx.globalAlpha = prevAlpha;
      }
    }

    for (let si = 0; si < line.spans.length; si++) {
      const span = line.spans[si]!;
      const st = lineStates[si]!;
      if (st.alpha <= 0.001 || st.scale <= 0.001) continue;
      ctx.save();
      ctx.globalAlpha = opts.baseAlpha * st.alpha;
      if (st.soften > 0.3 && supportsFilter) {
        ctx.filter = `blur(${st.soften.toFixed(2)}px)`;
      }
      if (st.tint > 0.001 && animIn?.color && typeof ambientFill === "string") {
        ctx.fillStyle = mixColors(ambientFill, animIn.color, st.tint);
      }
      ctx.translate(span.x + st.dx, line.y + st.dy);
      if (st.rotation !== 0) ctx.rotate(st.rotation);
      if (st.scale !== 1) ctx.scale(st.scale, st.scale);
      for (const { ch, dx } of span.chars) {
        if (opts.hasStroke) ctx.strokeText(ch, dx, 0);
        ctx.fillText(ch, dx, 0);
      }
      ctx.restore();
    }
  }

  // Image-filled blocks animate as one unit.
  if (opts.imageFill) {
    const st = combineMotions(
      evaluateUnitMotion(animIn, "in", frame.localTime, frame.clipDuration, 1, 0, box),
      evaluateUnitMotion(animLoop, "loop", loopTime, frame.clipDuration, 1, 0, box),
      evaluateUnitMotion(animOut, "out", frame.localTime, frame.clipDuration, 1, 0, box)
    );
    if (st.alpha > 0.001 && st.scale > 0.001) {
      const bw = opts.imageFill.width;
      const bh = opts.imageFill.height;
      ctx.save();
      ctx.globalAlpha = opts.baseAlpha * st.alpha;
      if (st.soften > 0.3 && supportsFilter) {
        ctx.filter = `blur(${st.soften.toFixed(2)}px)`;
      }
      ctx.translate(st.dx, st.dy);
      if (st.scale !== 1) ctx.scale(st.scale, st.scale);
      ctx.drawImage(
        opts.imageFill,
        opts.anchor === "center" ? -bw / 2 : 0,
        opts.anchor === "center" ? -bh / 2 : 0
      );
      ctx.restore();
    }
  }
}

export const textPlugin: ElementPlugin<StyledProps> = {
  id: "text.basic",
  label: "Text",
  defaults: {
    text: "Hello",
    fontSize: 64,
    fontFamily: "Inter, system-ui, sans-serif",
    fontWeight: "700",
    fill: "#ffffff",
    lineHeight: 1.25,
    letterSpacing: 0,
    textAlign: "center",
    strokeWidth: 0,
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    bgPaddingX: 18,
    bgPaddingY: 10,
    bgRadius: 12,
  },
  fields: [
    { key: "text", label: "Text", type: "string" },
    { key: "fontSize", label: "Font size", type: "number", min: 4 },
    { key: "fontWeight", label: "Weight", type: "select", options: ["300", "400", "600", "700", "800"] },
    { key: "fill", label: "Color", type: "color" },
    { key: "lineHeight", label: "Line height", type: "number", min: 0.8, step: 0.05 },
    { key: "letterSpacing", label: "Letter spacing", type: "number", min: 0 },
    { key: "strokeColor", label: "Stroke", type: "color" },
    { key: "strokeWidth", label: "Stroke width", type: "number", min: 0 },
  ],
  bounds(props: StyledProps): { w: number; h: number } {
    if (!measureCtx) {
      measureCtx = document.createElement("canvas").getContext("2d");
    }
    let w = 0;
    const lines = props.text.split("\n");
    if (measureCtx) {
      const fontStyle = props.fontStyle ? `${props.fontStyle} ` : "";
      measureCtx.font = `${fontStyle}${props.fontWeight} ${props.fontSize}px ${props.fontFamily}`;
      for (const line of lines) {
        const textWidth =
          measureCtx.measureText(line).width + props.letterSpacing * Math.max(0, line.length - 1);
        w = Math.max(w, textWidth);
      }
    }
    const echoN = Math.max(0, Math.floor(props.echoCount ?? 0));
    const echoW = echoN > 0 ? (props.echoDx ?? 0) * echoN : 0;
    const echoH = echoN > 0 ? (props.echoDy ?? 0) * echoN : 0;
    const w2 = w + (props.strokeWidth ?? 0) * 2 + (props.bgColor ? (props.bgPaddingX ?? 0) * 2 : 0) + echoW;
    const h =
      lines.length * props.fontSize * props.lineHeight +
      (props.strokeWidth ?? 0) * 2 +
      (props.bgColor ? (props.bgPaddingY ?? 0) * 2 : 0) +
      echoH;
    return { w: w2, h };
  },
  draw(frame: FrameContext, props: StyledProps, transform: Transform): void {
    const { ctx } = frame;
    const lines = props.text.split("\n");
    const lh = props.fontSize * props.lineHeight;
    const totalHeight = lh * lines.length;

    ctx.save();
    const fontStyle = props.fontStyle ? `${props.fontStyle} ` : "";
    ctx.font = `${fontStyle}${props.fontWeight} ${props.fontSize}px ${props.fontFamily}`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";

    // Image-filled text: composite glyphs × image offscreen, paint result.
    const fillImg = props.fillImageAssetId
      ? frame.assets.getImage(props.fillImageAssetId)
      : undefined;
    let imageFill: HTMLCanvasElement | null = null;
    if (fillImg && fillImg.naturalWidth > 0) {
      let blockW = 0;
      for (const line of lines) {
        const m = ctx.measureText(line);
        blockW = Math.max(blockW, m.width + props.letterSpacing * Math.max(0, line.length - 1));
      }
      const blockH = lh * lines.length;
      const sig = [
        props.fillImageAssetId,
        props.text,
        props.fontSize,
        props.fontFamily,
        props.fontWeight,
        props.fontStyle ?? "",
        props.letterSpacing,
        fillImg.naturalWidth,
        fillImg.naturalHeight,
        Math.ceil(blockW),
        Math.ceil(blockH),
      ].join("|");
      imageFill = buildImageFillBlock(props, fillImg, blockW, blockH, lines, lh, sig);
    }

    // Fill style: image fill > gradient > flat color.
    if (!imageFill) {
      if (props.gradientFrom && props.gradientTo) {
        const grad = createTextGradient(ctx, props, totalHeight);
        grad.addColorStop(0, props.gradientFrom);
        grad.addColorStop(1, props.gradientTo);
        ctx.fillStyle = grad;
      } else {
        ctx.fillStyle = props.fill;
      }
    }

    // Glow / drop shadow behind every painted pass.
    if (props.shadowColor && ((props.shadowBlur ?? 0) > 0 || (props.shadowOffsetX ?? 0) !== 0 || (props.shadowOffsetY ?? 0) !== 0)) {
      ctx.shadowColor = props.shadowColor;
      ctx.shadowBlur = props.shadowBlur ?? 0;
      ctx.shadowOffsetX = props.shadowOffsetX ?? 0;
      ctx.shadowOffsetY = props.shadowOffsetY ?? 0;
    }

    const hasStroke = !!props.strokeColor && (props.strokeWidth ?? 0) > 0;
    if (hasStroke) {
      ctx.lineJoin = "round";
      ctx.miterLimit = 2;
      ctx.lineWidth = (props.strokeWidth ?? 0) * 2;
      ctx.strokeStyle = props.strokeColor!;
    }

    let y: number;
    if (transform.anchor === "center") {
      y = -totalHeight / 2 + lh / 2;
    } else {
      y = lh / 2;
    }

    const align: TextAlign = props.textAlign ?? "center";
    let blockW = 0;
    for (const line of lines) {
      blockW = Math.max(blockW, ctx.measureText(line).width + props.letterSpacing * Math.max(0, line.length - 1));
    }

    // Per-unit text motion (in/loop/out): paint each character/word with its
    // own motion channels. Image-fill blocks animate as one unit instead.
    if (hasTextAnim(props)) {
      paintAnimatedText(ctx, frame, props, {
        lines,
        lh,
        totalHeight,
        y0: y,
        hasStroke,
        imageFill,
        anchor: transform.anchor,
        baseAlpha: ctx.globalAlpha,
        align,
      });
      ctx.restore();
      return;
    }

    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const line = lines[lineIdx]!;
      const metrics = ctx.measureText(line);
      const tracked = metrics.width + props.letterSpacing * Math.max(0, line.length - 1);

      // Background pill behind this line.
      if (props.bgColor) {
        const px = props.bgPaddingX ?? 0;
        const py = props.bgPaddingY ?? 0;
        const prevFill: string | CanvasGradient | CanvasPattern = ctx.fillStyle;
        ctx.fillStyle = props.bgColor;
        const bx = transform.anchor === "center" ? -tracked / 2 - px : -px;
        traceBg(ctx, bx, y - props.fontSize / 2 - py, tracked + px * 2, props.fontSize + py * 2, props.bgRadius ?? 0);
        ctx.fillStyle = prevFill;
      }

      let startX: number;
      if (align === "left" || align === "justify") {
        startX = transform.anchor === "center" ? -blockW / 2 : 0;
      } else if (align === "right") {
        startX = transform.anchor === "center" ? blockW / 2 - tracked : blockW - tracked;
      } else {
        startX = transform.anchor === "center" ? -tracked / 2 : 0;
      }

      // Justify: stretch word gaps to fill the block on every line but the last.
      if (align === "justify" && lineIdx < lines.length - 1 && line.includes(" ") && !imageFill) {
        paintJustified(ctx, props, line, y, startX, blockW, hasStroke);
        y += lh;
        continue;
      }

      // Echo copies first: fading fill-only passes, shadow suppressed so the
      // glow stacks on the main paint only.
      const echoN = Math.max(0, Math.min(16, Math.floor(props.echoCount ?? 0)));
      if (echoN > 0 && !imageFill) {
        const keepBlur = ctx.shadowBlur;
        const keepOffX = ctx.shadowOffsetX;
        const keepOffY = ctx.shadowOffsetY;
        const keepColor = ctx.shadowColor;
        const keepAlpha = ctx.globalAlpha;
        ctx.shadowColor = "transparent";
        ctx.shadowBlur = 0;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
        const dx = props.echoDx ?? 6;
        const dy = props.echoDy ?? 6;
        for (let i = echoN; i >= 1; i--) {
          ctx.globalAlpha = keepAlpha * (1 - i / (echoN + 1));
          let cx = startX + dx * i;
          for (const ch of line) {
            ctx.fillText(ch, cx, y);
            cx += ctx.measureText(ch).width + props.letterSpacing;
          }
        }
        ctx.globalAlpha = keepAlpha;
        ctx.shadowColor = keepColor;
        ctx.shadowBlur = keepBlur;
        ctx.shadowOffsetX = keepOffX;
        ctx.shadowOffsetY = keepOffY;
      }

      const paintTracked = (): void => {
        let cursorX = startX;
        for (const ch of line) {
          if (hasStroke) ctx.strokeText(ch, cursorX, y);
          if (!imageFill) ctx.fillText(ch, cursorX, y);
          cursorX += ctx.measureText(ch).width + props.letterSpacing;
        }
      };

      if (hasStroke && props.letterSpacing <= 0) {
        // Outline behind the fill for solid (untracked) lines.
        ctx.strokeText(line, startX, y);
        if (!imageFill) ctx.fillText(line, startX, y);
      } else if (props.letterSpacing > 0) {
        paintTracked();
      } else {
        if (!imageFill) ctx.fillText(line, startX, y);
      }

      y += lh;
    }

    // Image-filled text lands above the stroke pass, below any future overlays.
    if (imageFill) {
      const blockW = imageFill.width;
      const blockH = imageFill.height;
      ctx.drawImage(
        imageFill,
        transform.anchor === "center" ? -blockW / 2 : 0,
        transform.anchor === "center" ? -blockH / 2 : 0
      );
    }
    ctx.restore();
  },
};
