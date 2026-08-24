import { useMemo, useRef, useState } from "react";
import type { Asset } from "@vedit/schema";
import { useEditor } from "../store";
import { importFiles } from "../lib/media";
import ContextMenu, { type MenuState } from "./timeline/ClipContextMenu";

const MIN_W = 170;
const MAX_W = 560;
const NO_ASSETS: Asset[] = [];

type FileWithPath = File & { webkitRelativePath?: string };

function dirGroupOf(file: FileWithPath): string | undefined {
  const rel = file.webkitRelativePath ?? "";
  const parts = rel.split("/").filter(Boolean);
  if (parts.length <= 1) return undefined;
  return parts.slice(0, -1).join("/");
}

export default function MediaDock({ onClose }: { onClose?: () => void }) {
  const project = useEditor((s) => s.project);
  const assets = useEditor((s) => s.project?.assets ?? NO_ASSETS);
  const thumbs = useEditor((s) => s.thumbs);
  const rev = useEditor((s) => s.rev);
  const importing = useEditor((s) => s.importing);
  const addAssetToTimeline = useEditor((s) => s.addAssetToTimeline);
  const removeAsset = useEditor((s) => s.removeAsset);
  const createGroup = useEditor((s) => s.createGroup);
  const removeGroup = useEditor((s) => s.removeGroup);

  const [width, setWidth] = useState(280);
  const [dragOver, setDragOver] = useState(false);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [query, setQuery] = useState("");
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const fileRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);

  const q = query.trim().toLowerCase();
  const visibleAssets = useMemo(
    () =>
      q
        ? assets.filter(
            (a) =>
              (a.name ?? "").toLowerCase().includes(q) ||
              a.id.toLowerCase().includes(q) ||
              (a.group ?? "").toLowerCase().includes(q)
          )
        : assets,
    [assets, q]
  );

  const sections = useMemo(() => {
    const declared = project?.mediaGroups ?? [];
    const map = new Map<string, Asset[]>();
    for (const name of declared) {
      if (!map.has(name)) map.set(name, []);
    }
    for (const asset of visibleAssets) {
      const key = asset.group && asset.group.length > 0 ? asset.group : "";
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(asset);
    }
    if (!map.has("")) map.set("", []);
    return [...map.entries()]
      .map(([name, items]) => ({ name, items }))
      .filter((s) => s.name !== "" || s.items.length > 0 || !q);
  }, [project?.mediaGroups, visibleAssets, rev, q]);

  function toggleGroup(name: string): void {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  function countClipsUsing(assetId: string): number {
    if (!project) return 0;
    let n = 0;
    for (const track of project.tracks) {
      for (const clip of track.clips) {
        if (clip.props.assetId === assetId) n++;
      }
    }
    return n;
  }

  function onRemove(asset: Asset): void {
    const used = countClipsUsing(asset.id);
    const label = asset.name ?? asset.id;
    if (
      used === 0 ||
      confirm(`"${label}" is used by ${used} clip(s). Remove the clips too?`)
    ) {
      removeAsset(asset.id);
    }
  }

  function onNewGroup(): void {
    const name = prompt("Group name:");
    if (name === null) return;
    createGroup(name);
  }

  function startResize(e: React.PointerEvent): void {
    e.preventDefault();
    const startX = e.clientX;
    const startW = width;
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const onMove = (ev: PointerEvent): void => {
      setWidth(Math.min(MAX_W, Math.max(MIN_W, startW + ev.clientX - startX)));
    };
    const onUp = () => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
  }

  function renderCard(asset: Asset) {
    const thumb = thumbs.get(asset.id);
    const isVisual = asset.type !== "audio";
    return (
      <li
        key={asset.id}
        className="asset-item"
        draggable={true}
                  onDragStart={(e) => {
                    e.dataTransfer.setData("application/x-vedit-asset", asset.id);
                    e.dataTransfer.setData("text/plain", asset.id);
                    e.dataTransfer.effectAllowed = "copy";
                  }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setMenu({
            x: e.clientX,
            y: e.clientY,
            items: [
              {
                label: "Add as background (full canvas)",
                disabled: !isVisual,
                run: () => useEditor.getState().addAssetAsBackground(asset),
              },
              ...(isVisual
                ? [
                    {
                      label: "Add fitted to canvas",
                      run: () => {
                        const st = useEditor.getState();
                        st.addAssetToTimeline(asset);
                        const id = st.selectedClipId;
                        if (id) st.fitClipToCanvas(id, "contain");
                      },
                    },
                  ]
                : []),
            ],
          });
        }}
      >
        <div className="asset-thumb">
          {thumb ? (
            <img src={thumb} alt={asset.name ?? asset.id} draggable={false} />
          ) : asset.type === "audio" ? (
            <span className="asset-thumb-glyph" aria-hidden>
              ♪
            </span>
          ) : null}
          <button
            className="card-remove"
            title="Remove from project"
            onClick={(e) => {
              e.stopPropagation();
              onRemove(asset);
            }}
          >
            ×
          </button>
        </div>
        <span className="asset-name" title={asset.name ?? asset.id}>
          {asset.name ?? asset.id}
        </span>
        <div className="asset-meta">
          <span className="asset-type">{asset.type}</span>
          {asset.type === "video" && asset.duration != null && (
            <span className="asset-duration">{Number(asset.duration).toFixed(1)}s</span>
          )}
          <button onClick={() => addAssetToTimeline(asset)}>Add</button>
        </div>
      </li>
    );
  }

  return (
    <>
      <aside className="assets-panel" style={{ width }}>
        <div className="panel-head">
          <span>
            Media <em className="asset-count">{assets.length > 0 ? `(${assets.length})` : ""}</em>
          </span>
          <span className="panel-head-actions">
            <button disabled={importing} onClick={() => fileRef.current?.click()}>
              {importing ? "..." : "Import"}
            </button>
            <button title="Import a folder as a group" disabled={importing} onClick={() => folderRef.current?.click()}>
              Dir
            </button>
            <button title="New group" onClick={onNewGroup}>
              +
            </button>
            {onClose && (
              <button className="dock-collapse" title="Hide panel" onClick={onClose}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
                  <path d="M15 6l-6 6 6 6" />
                </svg>
              </button>
            )}
          </span>
        </div>

        <div className="panel-search">
          <input
            placeholder="Search media…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div
          className={`asset-scroll${dragOver ? " drop-target" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={async (e) => {
            e.preventDefault();
            setDragOver(false);
            await importFiles(Array.from(e.dataTransfer.files));
          }}
        >
          {sections.map(({ name, items }) => {
            const isCollapsed = collapsedGroups.has(name);
            return (
              <section key={name || "__ungrouped"} className="asset-section">
                <header className="group-head">
                  <button className="group-toggle" onClick={() => toggleGroup(name)}>
                    {isCollapsed ? "▸" : "▾"} {name || "Ungrouped"}{" "}
                    <em>({items.length})</em>
                  </button>
                  {name && (
                    <button
                      className="group-remove"
                      title="Remove group (assets become ungrouped)"
                      onClick={() => {
                        if (confirm(`Remove group "${name}"? Assets stay in the project.`)) {
                          removeGroup(name);
                        }
                      }}
                    >
                      ×
                    </button>
                  )}
                </header>
                {!isCollapsed && (
                  <ul className="asset-list">
                    {items.length === 0 ? (
                      <li className="empty-assets">Empty — drop files here.</li>
                    ) : (
                      items.map(renderCard)
                    )}
                  </ul>
                )}
              </section>
            );
          })}
        </div>

        <p className="hint">Images and videos. Drop files or folders anywhere.</p>

        <input
          type="file"
          accept="image/*,video/*,audio/*"
          multiple
          hidden
          ref={fileRef}
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = "";
            importFiles(files);
          }}
        />
        <input
          type="file"
          multiple
          hidden
          ref={folderRef}
          {...({ webkitdirectory: "", directory: "" } as Record<string, string>)}
          onChange={(e) => {
            const files = Array.from((e.target.files ?? []) as FileWithPath[]);
            e.target.value = "";
            importFiles(files, dirGroupOf);
          }}
        />
      </aside>

      <div className="panel-resizer" onPointerDown={startResize} />
      {menu && <ContextMenu state={menu} onClose={() => setMenu(null)} />}
    </>
  );
}
