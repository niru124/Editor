import { useEffect, useState } from "react";
import type { ProjectInput } from "@vedit/schema";
import { parseProject } from "@vedit/schema";
import { renderer } from "../lib/render";
import { loadDemoProject, loadProjectFile } from "../lib/media";
import { ensureAllThumbs } from "../lib/media";
import {
  deleteProjectFromStorage,
  formatRelative,
  getProjectThumbnail,
  listProjects,
  loadProjectFromStorage,
  type StoredProjectMeta,
} from "../lib/storage";
import { useEditor } from "../store";

const PRESETS = [
  { name: "Full HD", w: 1920, h: 1080 },
  { name: "Vertical HD", w: 1080, h: 1920 },
  { name: "Square", w: 1080, h: 1080 },
  { name: "HD 720p", w: 1280, h: 720 },
  { name: "4K UHD", w: 3840, h: 2160 },
];

const FPSES = [24, 30, 60];

function rid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

export default function HomeScreen() {
  const [name, setName] = useState("untitled");
  const [presetIdx, setPresetIdx] = useState(0);
  const [fps, setFps] = useState(30);
  const [recents, setRecents] = useState<StoredProjectMeta[]>([]);
  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    let cancelled = false;
    void listProjects().then(async (metas) => {
      if (cancelled) return;
      setRecents(metas);
      const urls: Record<string, string> = {};
      for (const meta of metas) {
        const blob = await getProjectThumbnail(meta.id);
        if (blob && !cancelled) urls[meta.id] = URL.createObjectURL(blob);
      }
      if (!cancelled) setThumbUrls(urls);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  function refreshRecents(): void {
    void listProjects().then((metas) => {
      setRecents(metas);
      setThumbUrls((prev) => {
        for (const url of Object.values(prev)) URL.revokeObjectURL(url);
        return {};
      });
    });
  }

  async function create(): Promise<void> {
    const preset = PRESETS[presetIdx]!;
    const raw: ProjectInput = {
      version: 1,
      meta: {
        name: name.trim() || "untitled",
        fps,
        width: preset.w,
        height: preset.h,
        background: "#11111b",
      },
      mediaGroups: [],
      assets: [],
      tracks: [{ id: rid("track"), name: "Track 1", clips: [] }],
    };
    const project = parseProject(raw);
    await renderer.prepare(project);
    useEditor.getState().loadProject(project);
    useEditor.getState().setScreen("editor");
  }

  async function openRecent(id: string): Promise<void> {
    const project = await loadProjectFromStorage(id);
    if (!project) {
      alert("Could not open this project (missing or corrupted).");
      deleteProjectFromStorage(id);
      refreshRecents();
      return;
    }
    await renderer.prepare(project);
    useEditor.getState().loadProject(project, { storageId: id });
    void ensureAllThumbs();
    useEditor.getState().setScreen("editor");
  }

  async function openFile(): Promise<void> {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".vproj,.json";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      const ok = await loadProjectFile(file);
      if (ok) useEditor.getState().setScreen("editor");
    };
    input.click();
  }

  function removeRecent(id: string): void {
    if (confirm("Delete this saved project permanently?")) {
      deleteProjectFromStorage(id);
      refreshRecents();
    }
  }

  async function demo(): Promise<void> {
    await loadDemoProject();
    useEditor.getState().setScreen("editor");
  }

  return (
    <div className="home">
      <header className="home-hero">
        <span className="brand">VEDIT</span>
        <h1>What are we editing today?</h1>
        <p className="home-sub">
          Browser-native, reproducible video projects. Everything stays on your machine.
        </p>
      </header>

      <section className="home-section">
        <h2>New project</h2>
        <div className="new-project">
          <div className="np-row">
            <label>
              Project name
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="untitled"
                maxLength={60}
              />
            </label>
            <label>
              Frame rate
              <select value={fps} onChange={(e) => setFps(Number(e.target.value))}>
                {FPSES.map((f) => (
                  <option key={f} value={f}>
                    {f} fps
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="preset-grid">
            {PRESETS.map((p, i) => (
              <button
                key={p.name}
                className={`preset-card${i === presetIdx ? " sel" : ""}`}
                onClick={() => setPresetIdx(i)}
              >
                <span
                  className="preset-aspect"
                  style={{ aspectRatio: `${p.w} / ${p.h}` }}
                >
                  {p.w}×{p.h}
                </span>
                <span className="preset-name">{p.name}</span>
              </button>
            ))}
          </div>

          <div className="np-actions">
            <button className="primary big" onClick={() => void create()}>
              Create project
            </button>
            <button onClick={() => void openFile()}>Open .vproj…</button>
            <button onClick={() => void demo()}>Open demo project</button>
          </div>
        </div>
      </section>

      <section className="home-section">
        <h2>
          Recent projects <em>({recents.length})</em>
        </h2>
        {recents.length === 0 ? (
          <p className="home-empty">
            No saved projects yet. Projects appear here after your first Save, then
            autosave as you edit.
          </p>
        ) : (
          <div className="recent-grid">
            {recents.map((r) => (
              <div key={r.id} className="recent-card" onClick={() => void openRecent(r.id)}>
                <div className="recent-thumb">
                  {thumbUrls[r.id] ? (
                    <img src={thumbUrls[r.id]} alt="" draggable={false} />
                  ) : (
                    <span>
                      {r.width}×{r.height}
                    </span>
                  )}
                </div>
                <div className="recent-info">
                  <span className="recent-name">{r.name}</span>
                  <span className="recent-meta">
                    {r.fps} fps · {formatRelative(r.savedAt)}
                  </span>
                </div>
                <button
                  className="recent-remove"
                  title="Delete project"
                  onClick={(e) => {
                    e.stopPropagation();
                    removeRecent(r.id);
                  }}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
