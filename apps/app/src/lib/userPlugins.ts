import type { TextPreset } from "./textStyles/types";
import { previewFromProps } from "./customStyles";
import {
  listCustomBackgrounds,
  registerCustomBackground,
  resetCustomBackgrounds,
  listCustomTransitions,
  registerCustomTransition,
  resetCustomTransitions,
  wrapAsTransitionPlugin,
  customTransitionPluginId,
  listCustomAnimations,
  registerCustomAnimation,
  resetCustomAnimations,
  wrapAsAnimationPlugin,
  customAnimationPluginId,
  listCustomMotionPaths,
  registerCustomMotionPath,
  resetCustomMotionPaths,
} from "@vedit/plugins-core";
import { registry as engineRegistry } from "./render";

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
  resetCustomBackgrounds();
  resetCustomTransitions();
  resetCustomAnimations();
  resetCustomMotionPaths();
  syncCustomTransitionsToRegistry();
  syncCustomAnimationsToRegistry();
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

function registerBackground(arg: {
  id?: unknown;
  name?: unknown;
  draw?: unknown;
}): void {
  registerCustomBackground(
    arg as unknown as Parameters<typeof registerCustomBackground>[0]
  );
}

function registerTransition(arg: unknown): void {
  registerCustomTransition(arg as Parameters<typeof registerCustomTransition>[0]);
}

function registerAnimation(arg: unknown): void {
  registerCustomAnimation(arg as Parameters<typeof registerCustomAnimation>[0]);
}

function registerMotionPath(arg: unknown): void {
  registerCustomMotionPath(arg as Parameters<typeof registerCustomMotionPath>[0]);
}

/**
 * Mirror the custom-transition map into the engine registry so user
 * transitions behave exactly like built-ins (categories, panel cards,
 * previews). Removes stale "user.*" entries after resets/deletions.
 */
export function syncCustomTransitionsToRegistry(): void {
  const wanted = new Map(
    listCustomTransitions().map((def) => [customTransitionPluginId(def.id), wrapAsTransitionPlugin(def)])
  );
  for (const existing of engineRegistry.listTransitions()) {
    if (existing.id.startsWith("user.") && !wanted.has(existing.id)) {
      engineRegistry.unregisterTransition(existing.id);
    }
  }
  for (const [id, plugin] of wanted) {
    if (!engineRegistry.getTransition(id)) {
      try {
        engineRegistry.registerTransition(plugin);
      } catch (e) {
        console.warn("[vedit] registering user transition failed:", e);
      }
    } else {
      // Replace in place (definition may have changed).
      engineRegistry.unregisterTransition(id);
      try {
        engineRegistry.registerTransition(plugin);
      } catch (e) {
        console.warn("[vedit] re-registering user transition failed:", e);
      }
    }
  }
}

/**
 * Mirror the custom-animation map into the engine registry so user
 * animations behave exactly like built-ins (groups, panel cards, previews,
 * batch apply). Removes stale "user.*" entries after resets/deletions.
 */
export function syncCustomAnimationsToRegistry(): void {
  const wanted = new Map(
    listCustomAnimations().map((def) => [customAnimationPluginId(def.id), wrapAsAnimationPlugin(def)])
  );
  for (const existing of engineRegistry.listAnimations()) {
    if (existing.id.startsWith("user.") && !wanted.has(existing.id)) {
      engineRegistry.unregisterAnimation(existing.id);
    }
  }
  for (const [id, plugin] of wanted) {
    if (!engineRegistry.getAnimation(id)) {
      try {
        engineRegistry.registerAnimation(plugin);
      } catch (e) {
        console.warn("[vedit] registering user animation failed:", e);
      }
    } else {
      // Replace in place (definition may have changed).
      engineRegistry.unregisterAnimation(id);
      try {
        engineRegistry.registerAnimation(plugin);
      } catch (e) {
        console.warn("[vedit] re-registering user animation failed:", e);
      }
    }
  }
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
      registerBackground,
      registerTransition,
      registerAnimation,
      registerMotionPath,
    };
    new Function("vedit", `"use strict";\n${code}`)(api);
    syncCustomTransitionsToRegistry();
    syncCustomAnimationsToRegistry();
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

// ── Custom background snippets ───────────────────────────────────────────────
// Raw user code pasted/uploaded in the Backgrounds panel. Each snippet is
// evaluated with the same `vedit` API (typically calling
// vedit.registerBackground), persisted separately, and re-applied at boot
// after plugin code.

const BG_SNIPPETS_KEY = "vedit.backgrounds.snippets";

export interface BgSnippet {
  id: string;
  code: string;
}

export function listBgSnippets(): BgSnippet[] {
  try {
    const raw = localStorage.getItem(BG_SNIPPETS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (s): s is BgSnippet =>
        !!s && typeof s === "object" && typeof (s as BgSnippet).id === "string" && typeof (s as BgSnippet).code === "string"
    );
  } catch {
    return [];
  }
}

function persistBgSnippets(list: BgSnippet[]): void {
  try {
    localStorage.setItem(BG_SNIPPETS_KEY, JSON.stringify(list.slice(0, 30)));
  } catch {
    // quota — snippets stay for this session
  }
}

/** Evaluate background code live; on success persist it as a snippet. */
export function saveBgSnippet(code: string): { ok: boolean; error?: string } {
  const before = new Set(listCustomBackgrounds().map((b) => b.id));
  const result = runPluginCode(code, { reset: false });
  if (!result.ok) return { ok: false, error: result.error };
  const added = listCustomBackgrounds()
    .filter((b) => !before.has(b.id))
    .map((b) => b.name);
  const list = [
    ...listBgSnippets(),
    {
      id: `bgsnip_${Math.random().toString(36).slice(2, 9)}`,
      code: code.trim(),
    },
  ];
  persistBgSnippets(list);
  return { ok: true, error: added.length > 0 ? undefined : `Saved (no new background registered — existing ones updated).` };
}

/** Remove a snippet and re-apply everything that remains. */
export function removeBgSnippet(id: string): void {
  const list = listBgSnippets().filter((s) => s.id !== id);
  persistBgSnippets(list);
  resetCustomBackgrounds();
  for (const snippet of list) {
    const result = runPluginCode(snippet.code, { reset: false });
    if (!result.ok) console.warn("[vedit] background snippet failed:", result.error);
  }
  const stored = loadStoredPluginCode();
  if (stored.trim()) {
    const result = runPluginCode(stored, { reset: false });
    if (!result.ok) console.warn("[vedit] stored plugin code failed:", result.error);
  }
}

/** Boot: evaluate saved background snippets (after plugin code). */
export function initCustomBackgroundSnippets(): void {
  for (const snippet of listBgSnippets()) {
    const result = runPluginCode(snippet.code, { reset: false });
    if (!result.ok) {
      console.warn("[vedit] background snippet failed:", result.error);
    }
  }
}

// ── Custom transition snippets ───────────────────────────────────────────────
// Same model as background snippets: raw user code (typically calling
// vedit.registerTransition) pasted/uploaded in the Transitions panel,
// persisted in localStorage and re-applied at boot.

const TR_SNIPPETS_KEY = "vedit.transitions.snippets";

export interface TransitionSnippet {
  id: string;
  code: string;
}

export function listTransitionSnippets(): TransitionSnippet[] {
  try {
    const raw = localStorage.getItem(TR_SNIPPETS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (s): s is TransitionSnippet =>
        !!s && typeof s === "object" && typeof (s as TransitionSnippet).id === "string" && typeof (s as TransitionSnippet).code === "string"
    );
  } catch {
    return [];
  }
}

function persistTransitionSnippets(list: TransitionSnippet[]): void {
  try {
    localStorage.setItem(TR_SNIPPETS_KEY, JSON.stringify(list.slice(0, 30)));
  } catch {
    // quota — snippets stay for this session
  }
}

/** Evaluate transition code live; on success persist it as a snippet. */
export function saveTransitionSnippet(code: string): { ok: boolean; error?: string; names: string[] } {
  const before = new Set(listCustomTransitions().map((t) => t.id));
  const result = runPluginCode(code, { reset: false });
  if (!result.ok) return { ok: false, error: result.error, names: [] };
  const added = listCustomTransitions()
    .filter((t) => !before.has(t.id))
    .map((t) => t.name);
  const list = [
    ...listTransitionSnippets(),
    {
      id: `trsnip_${Math.random().toString(36).slice(2, 9)}`,
      code: code.trim(),
    },
  ];
  persistTransitionSnippets(list);
  return { ok: true, error: undefined, names: added };
}

/** Remove a snippet and re-apply everything that remains. */
export function removeTransitionSnippet(id: string): void {
  const list = listTransitionSnippets().filter((s) => s.id !== id);
  persistTransitionSnippets(list);
  resetCustomTransitions();
  for (const snippet of list) {
    const result = runPluginCode(snippet.code, { reset: false });
    if (!result.ok) console.warn("[vedit] transition snippet failed:", result.error);
  }
  const stored = loadStoredPluginCode();
  if (stored.trim()) {
    const result = runPluginCode(stored, { reset: false });
    if (!result.ok) console.warn("[vedit] stored plugin code failed:", result.error);
  }
}

/** Boot: evaluate saved transition snippets (after plugin + bg snippets). */
export function initCustomTransitionSnippets(): void {
  for (const snippet of listTransitionSnippets()) {
    const result = runPluginCode(snippet.code, { reset: false });
    if (!result.ok) {
      console.warn("[vedit] transition snippet failed:", result.error);
    }
  }
}

// ── Custom animation snippets ────────────────────────────────────────────────
// Same model as transition snippets: raw user code (typically calling
// vedit.registerAnimation) pasted/uploaded in the Animations panel, persisted
// in localStorage so bookmarked animations survive across projects, and
// re-applied at boot.

const ANIM_SNIPPETS_KEY = "vedit.animations.snippets";

export interface AnimationSnippet {
  id: string;
  code: string;
}

export function listAnimationSnippets(): AnimationSnippet[] {
  try {
    const raw = localStorage.getItem(ANIM_SNIPPETS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (s): s is AnimationSnippet =>
        !!s && typeof s === "object" && typeof (s as AnimationSnippet).id === "string" && typeof (s as AnimationSnippet).code === "string"
    );
  } catch {
    return [];
  }
}

function persistAnimationSnippets(list: AnimationSnippet[]): void {
  try {
    localStorage.setItem(ANIM_SNIPPETS_KEY, JSON.stringify(list.slice(0, 30)));
  } catch {
    // quota — snippets stay for this session
  }
}

/** Evaluate animation code live; on success persist it as a snippet. */
export function saveAnimationSnippet(code: string): { ok: boolean; error?: string; names: string[] } {
  const before = new Set(listCustomAnimations().map((a) => a.id));
  const result = runPluginCode(code, { reset: false });
  if (!result.ok) return { ok: false, error: result.error, names: [] };
  const added = listCustomAnimations()
    .filter((a) => !before.has(a.id))
    .map((a) => a.name);
  const list = [
    ...listAnimationSnippets(),
    {
      id: `anisnip_${Math.random().toString(36).slice(2, 9)}`,
      code: code.trim(),
    },
  ];
  persistAnimationSnippets(list);
  return { ok: true, error: undefined, names: added };
}

/** Remove a snippet and re-apply everything that remains. */
export function removeAnimationSnippet(id: string): void {
  const list = listAnimationSnippets().filter((s) => s.id !== id);
  persistAnimationSnippets(list);
  resetCustomAnimations();
  syncCustomAnimationsToRegistry();
  for (const snippet of list) {
    const result = runPluginCode(snippet.code, { reset: false });
    if (!result.ok) console.warn("[vedit] animation snippet failed:", result.error);
  }
  const stored = loadStoredPluginCode();
  if (stored.trim()) {
    const result = runPluginCode(stored, { reset: false });
    if (!result.ok) console.warn("[vedit] stored plugin code failed:", result.error);
  }
}

/** Boot: evaluate saved animation snippets (after plugin + bg + transition snippets). */
export function initCustomAnimationSnippets(): void {
  for (const snippet of listAnimationSnippets()) {
    const result = runPluginCode(snippet.code, { reset: false });
    if (!result.ok) {
      console.warn("[vedit] animation snippet failed:", result.error);
    }
  }
}

// ── Custom motion-path snippets ──────────────────────────────────────────────
// Same model as animation snippets: raw user code (typically calling
// vedit.registerMotionPath) pasted/uploaded in the Motion Path panel,
// persisted in localStorage so bookmarked paths survive across projects, and
// re-applied at boot.

const MOTIONPATH_SNIPPETS_KEY = "vedit.motionpaths.snippets";

export interface MotionPathSnippet {
  id: string;
  code: string;
}

export function listMotionPathSnippets(): MotionPathSnippet[] {
  try {
    const raw = localStorage.getItem(MOTIONPATH_SNIPPETS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (s): s is MotionPathSnippet =>
        !!s && typeof s === "object" && typeof (s as MotionPathSnippet).id === "string" && typeof (s as MotionPathSnippet).code === "string"
    );
  } catch {
    return [];
  }
}

function persistMotionPathSnippets(list: MotionPathSnippet[]): void {
  try {
    localStorage.setItem(MOTIONPATH_SNIPPETS_KEY, JSON.stringify(list.slice(0, 30)));
  } catch {
    // quota — snippets stay for this session
  }
}

/** Evaluate motion-path code live; on success persist it as a snippet. */
export function saveMotionPathSnippet(code: string): { ok: boolean; error?: string; names: string[] } {
  const before = new Set(listCustomMotionPaths().map((m) => m.id));
  const result = runPluginCode(code, { reset: false });
  if (!result.ok) return { ok: false, error: result.error, names: [] };
  const added = listCustomMotionPaths()
    .filter((m) => !before.has(m.id))
    .map((m) => m.name);
  const list = [
    ...listMotionPathSnippets(),
    {
      id: `mpsnip_${Math.random().toString(36).slice(2, 9)}`,
      code: code.trim(),
    },
  ];
  persistMotionPathSnippets(list);
  return { ok: true, error: undefined, names: added };
}

/** Remove a snippet and re-apply everything that remains. */
export function removeMotionPathSnippet(id: string): void {
  const list = listMotionPathSnippets().filter((s) => s.id !== id);
  persistMotionPathSnippets(list);
  resetCustomMotionPaths();
  for (const snippet of list) {
    const result = runPluginCode(snippet.code, { reset: false });
    if (!result.ok) console.warn("[vedit] motion-path snippet failed:", result.error);
  }
  const stored = loadStoredPluginCode();
  if (stored.trim()) {
    const result = runPluginCode(stored, { reset: false });
    if (!result.ok) console.warn("[vedit] stored plugin code failed:", result.error);
  }
}

/** Boot: evaluate saved motion-path snippets (after animation snippets). */
export function initCustomMotionPathSnippets(): void {
  for (const snippet of listMotionPathSnippets()) {
    const result = runPluginCode(snippet.code, { reset: false });
    if (!result.ok) {
      console.warn("[vedit] motion-path snippet failed:", result.error);
    }
  }
}
