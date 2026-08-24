import type { TextPreset } from "./textStyles/types";
import { previewFromProps } from "./customStyles";

/**
 * User plugin scripts — the code-first extension point.
 *
 * Users register fonts and text styles by writing JavaScript, either in the
 * in-app editor (Text panel `</>` button, persisted in localStorage) or in a
 * `public/vedit.plugins.js` drop-in file that is auto-fetched at boot. The
 * API object is intentionally small and shaped to grow (registerCommand /
 * registerElement can slot in later without breaking existing scripts).
 *
 * User code runs via `new Function` — it is the user's own app, so no
 * sandboxing beyond try/catch isolation: a throwing script can never crash
 * boot, it just reports an error in the editor.
 */

export interface PluginFont {
  id: string;
  label: string;
  /** Font-family value usable in text props (CSS stack or FontFace family). */
  family: string;
}

const STORAGE_KEY = "vedit.userPlugins";

const pluginFonts = new Map<string, PluginFont>();
const pluginPresets = new Map<string, TextPreset>();

export function listPluginFonts(): PluginFont[] {
  return [...pluginFonts.values()];
}

export function listPluginPresets(): TextPreset[] {
  return [...pluginPresets.values()];
}

export function resetPlugins(): void {
  pluginFonts.clear();
  pluginPresets.clear();
}

interface RegisterFontStack {
  id: string;
  label: string;
  /** CSS font-family stack (system fonts, no loading). */
  stack: string;
  url?: string;
  family?: string;
}

interface RegisterFontUrl {
  id: string;
  label: string;
  /** Font-face family name; defaults to id when omitted. */
  family?: string;
  /** Webfont file (woff2/ttf, served path or data: URL) loaded via FontFace. */
  url: string;
  stack?: undefined;
}

function loadWebFont(family: string, url: string): void {
  if (typeof FontFace === "undefined" || typeof document === "undefined") return;
  try {
    const face = new FontFace(family, `url(${url})`);
    void face
      .load()
      .then((loaded) => document.fonts.add(loaded))
      .catch((e: unknown) =>
        console.warn(`[vedit] plugin font "${family}" failed to load:`, e)
      );
  } catch (e) {
    console.warn(`[vedit] plugin font "${family}" could not start loading:`, e);
  }
}

function registerFont(arg: RegisterFontStack | RegisterFontUrl): string {
  if (!arg || typeof arg !== "object") {
    throw new Error("registerFont: expected an options object");
  }
  if (typeof arg.id !== "string" || !arg.id) throw new Error("registerFont: id is required");
  if (typeof arg.label !== "string" || !arg.label) throw new Error("registerFont: label is required");
  if (typeof arg.stack === "string" && arg.stack) {
    pluginFonts.set(arg.id, { id: arg.id, label: arg.label, family: arg.stack });
    return arg.stack;
  }
  if (typeof arg.url === "string" && arg.url) {
    const family =
      typeof arg.family === "string" && arg.family ? arg.family : arg.id;
    loadWebFont(family, arg.url);
    pluginFonts.set(arg.id, { id: arg.id, label: arg.label, family });
    return family;
  }
  throw new Error(`registerFont(${arg.id}): provide a "stack" or a "url"`);
}

function registerTextStyle(
  arg: {
    id?: unknown;
    name?: unknown;
    props?: unknown;
    rotation?: unknown;
    preview?: TextPreset["preview"];
  }
): void {
  if (!arg || typeof arg !== "object") {
    throw new Error("registerTextStyle: expected an options object");
  }
  if (typeof arg.id !== "string" || !arg.id) {
    throw new Error("registerTextStyle: id is required");
  }
  if (typeof arg.name !== "string" || !arg.name) {
    throw new Error("registerTextStyle: name is required");
  }
  if (!arg.props || typeof arg.props !== "object") {
    throw new Error("registerTextStyle: props object is required");
  }
  const preset: TextPreset = {
    id: arg.id,
    name: arg.name,
    category: "Plugins",
    props: structuredClone(arg.props) as Record<string, unknown>,
    preview:
      arg.preview ??
      previewFromProps(arg.props as Record<string, unknown>),
  };
  if (typeof arg.rotation === "number") preset.rotation = arg.rotation;
  pluginPresets.set(arg.id, preset);
}

export interface PluginRunResult {
  ok: boolean;
  error?: string;
  fonts: number;
  presets: number;
}

/**
 * Evaluate user plugin code against the `vedit` API. Registries are reset
 * first unless `reset: false` (boot chains file code + stored code and lets
 * ids override).
 */
export function runPluginCode(
  code: string,
  opts: { reset?: boolean } = {}
): PluginRunResult {
  if (opts.reset !== false) resetPlugins();
  try {
    const api = {
      version: 1,
      registerFont,
      registerTextStyle,
    };
    new Function("vedit", `"use strict";\n${code}`)(api);
    return { ok: true, fonts: pluginFonts.size, presets: pluginPresets.size };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? `${e.name}: ${e.message}` : String(e),
      fonts: pluginFonts.size,
      presets: pluginPresets.size,
    };
  }
}

export function loadStoredPluginCode(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function storePluginCode(code: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, code);
  } catch {
    // Quota / private mode: the code still applies for this session.
  }
}

export function clearStoredPluginCode(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

/**
 * Boot: run the optional `public/vedit.plugins.js` drop-in first, then the
 * code stored from the in-app editor (ids may override file registrations).
 * Never throws — plugin problems surface as console warnings.
 */
export async function initUserPlugins(): Promise<void> {
  try {
    const res = await fetch("vedit.plugins.js", { cache: "no-cache" });
    if (res.ok) {
      const code = await res.text();
      if (code.trim()) {
        const result = runPluginCode(code);
        if (!result.ok) {
          console.warn("[vedit] vedit.plugins.js failed:", result.error);
        }
      }
    }
  } catch {
    // No drop-in file served — perfectly fine.
  }
  const stored = loadStoredPluginCode();
  if (stored.trim()) {
    const result = runPluginCode(stored, { reset: false });
    if (!result.ok) {
      console.warn("[vedit] stored plugin code failed:", result.error);
    }
  }
}
