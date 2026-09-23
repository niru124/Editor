import type { Asset } from "@vedit/schema";
import { migrate, parseProject, type Project } from "@vedit/schema";
import { renderer } from "./render.js";
import { ensureFilmstrip, ensureWaveform } from "./mediaclips.js";
import { ensureAllProcessedAudio } from "./noise.js";
import { useEditor } from "../store.js";

export function readFileAsDataURL(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export function probeImage(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () =>
      resolve({ width: img.naturalWidth || 400, height: img.naturalHeight || 300 });
    img.onerror = () => resolve({ width: 400, height: 300 });
    img.src = url;
  });
}

/**
 * Recorded/streamed files (MediaRecorder webm, screen captures, phone clips)
 * often report `Infinity` in metadata. Seeking near the end forces the
 * browser to resolve the true duration — the standard workaround. Always
 * settles (fallback at the latest) so imports can't hang.
 */
export function resolveFiniteDuration(
  el: HTMLMediaElement,
  fallback: number
): Promise<number> {
  return new Promise((resolve) => {
    const finish = (v: number): void => {
      el.onseeked = null;
      el.ondurationchange = null;
      try {
        el.currentTime = 0;
      } catch {
        /* probe element is discarded anyway */
      }
      resolve(v);
    };
    const d = el.duration;
    if (Number.isFinite(d) && d > 0) {
      finish(d);
      return;
    }
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        finish(fallback);
      }
    }, 4000);
    const check = (): void => {
      if (settled) return;
      const cur = el.duration;
      if (Number.isFinite(cur) && cur > 0) {
        settled = true;
        window.clearTimeout(timer);
        finish(cur);
      }
    };
    el.onseeked = check;
    el.ondurationchange = check;
    try {
      el.currentTime = 1e7; // clamps to EOF, resolving the real duration
    } catch {
      settled = true;
      window.clearTimeout(timer);
      finish(fallback);
    }
  });
}

export function probeVideo(
  url: string
): Promise<{ width: number; height: number; duration: number }> {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    video.muted = true;
    video.preload = "metadata";
    video.onloadedmetadata = () => {
      void resolveFiniteDuration(video, 5).then((duration) =>
        resolve({
          width: video.videoWidth || 640,
          height: video.videoHeight || 360,
          duration,
        })
      );
    };
    video.onerror = () => resolve({ width: 640, height: 360, duration: 5 });
    video.src = url;
  });
}

export function probeAudio(url: string): Promise<{ duration: number }> {
  return new Promise((resolve) => {
    const audio = document.createElement("audio");
    audio.preload = "metadata";
    audio.onloadedmetadata = () => {
      void resolveFiniteDuration(audio, 5).then((duration) => resolve({ duration }));
    };
    audio.onerror = () => resolve({ duration: 5 });
    audio.src = url;
  });
}

export function captureVideoThumb(el: HTMLVideoElement): Promise<string | null> {
  return new Promise((resolve) => {
    const grab = (): string | null => {
      try {
        if (el.videoWidth === 0) return null;
        const c = document.createElement("canvas");
        c.width = 160;
        c.height = Math.max(1, Math.round((160 * el.videoHeight) / el.videoWidth));
        const cx = c.getContext("2d")!;
        cx.drawImage(el, 0, 0, c.width, c.height);
        return c.toDataURL("image/jpeg", 0.7);
      } catch {
        return null;
      }
    };
    let settled = false;
    const finish = (v: string | null) => {
      if (!settled) {
        settled = true;
        resolve(v);
      }
    };
    window.setTimeout(() => finish(grab()), 4000);
    el.onseeked = () => {
      el.onseeked = null;
      finish(grab());
    };
    try {
      el.currentTime = Number.isFinite(el.duration) ? Math.min(0.1, el.duration / 2) : 0;
    } catch {
      finish(grab());
    }
  });
}

async function ensureThumb(asset: Asset): Promise<void> {
  const { thumbs } = useEditor.getState();
  if (thumbs.has(asset.id)) return;
  if (asset.type === "audio") {
    void ensureWaveform(asset);
    return;
  }
  if (asset.type === "video") {
    void ensureFilmstrip(asset);
    const el = renderer.assets.getVideo(asset.id);
    if (el) {
      const t = await captureVideoThumb(el);
      if (t) thumbs.set(asset.id, t);
    }
  } else {
    thumbs.set(asset.id, asset.src);
  }
}

export async function ensureAllThumbs(): Promise<void> {
  const project = useEditor.getState().project;
  if (!project) return;
  for (const asset of project.assets) await ensureThumb(asset);
  useEditor.getState().bump();
  await ensureAllProcessedAudio();
}

export async function importFiles(
  files: File[],
  groupOf?: (file: File, index: number) => string | undefined
): Promise<Asset[]> {
  const state = useEditor.getState();
  const project = state.project;
  if (!project) return [];
  const created: Asset[] = [];
  state.setImporting(true);
  try {
    for (const [index, file] of files.entries()) {
      const isVideo = file.type.startsWith("video/");
      const isImage = file.type.startsWith("image/");
      const isAudio = file.type.startsWith("audio/");
      if (!isVideo && !isImage && !isAudio) {
        alert(`Unsupported file type: ${file.name}`);
        continue;
      }
      try {
        const src = await readFileAsDataURL(file);
        const kind = isVideo ? "vid" : isAudio ? "aud" : "img";
        const id = `${kind}_${Math.random().toString(36).slice(2, 9)}`;
        const asset: Asset = {
          id,
          type: isVideo ? "video" : isAudio ? "audio" : "image",
          src,
          name: file.name,
        };
        if (isVideo) {
          Object.assign(asset, await probeVideo(src));
          asset.duration = asset.duration ?? 5;
        } else if (isAudio) {
          Object.assign(asset, await probeAudio(src));
          asset.duration = asset.duration ?? 5;
        } else {
          Object.assign(asset, await probeImage(src));
        }
        const groupName = groupOf?.(file, index)?.trim();
        if (groupName) {
          asset.group = groupName;
          if (!project.mediaGroups.includes(groupName)) {
            project.mediaGroups.push(groupName);
          }
        }
        project.assets.push(asset);
        created.push(asset);
        await renderer.assets.loadAsset(id, asset.type, src);

        let broken = false;
        if (isVideo) {
          const el = renderer.assets.getVideo(id)!;
          broken = Boolean(el.error) || el.readyState < 2;
        } else if (isAudio) {
          const el = renderer.assets.getAudio(id)!;
          broken = Boolean(el.error) || el.readyState < 2;
        } else {
          broken = (renderer.assets.getImage(id)?.naturalWidth ?? 0) === 0;
        }
        if (broken) {
          alert(`Imported "${file.name}" but this browser could not decode it. It will show as a placeholder.`);
        }

        await ensureThumb(asset);
        state.bump();
      } catch (e) {
        alert(`Failed to import ${file.name}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  } finally {
    useEditor.getState().setImporting(false);
  }
  return created;
}

export async function loadDemoProject(): Promise<void> {
  const { makeDemoProject } = await import("../demo-project.js");
  const parsed = parseProject(makeDemoProject());
  await renderer.prepare(parsed);
  useEditor.getState().loadProject(parsed);
  await ensureAllThumbs();
}

export async function loadProjectFile(file: File): Promise<boolean> {
  try {
    const raw = JSON.parse(await file.text());
    const result = migrate(raw);
    if (!result.ok) {
      alert(result.error);
      return false;
    }
    const parsed: Project = result.project;
    await renderer.prepare(parsed);
    useEditor.getState().loadProject(parsed);
    await ensureAllThumbs();
    return true;
  } catch (e) {
    alert(`Failed to load: ${e instanceof Error ? e.message : String(e)}`);
    return false;
  }
}
