import { useEditor } from "../store";
import { importFolderDialog, importMediaDialog, openProjectDialog, saveProjectFile } from "./dialogs";

export interface Command {
  id: string;
  title: string;
  category: string;
  keywords?: string;
  shortcut?: string;
  run: () => void;
}

export function fuzzyScore(query: string, text: string): number | null {
  const t = text.toLowerCase();
  let ti = 0;
  let score = 0;
  let prev = -2;
  for (const ch of query.toLowerCase()) {
    if (ch === " ") continue;
    const found = t.indexOf(ch, ti);
    if (found === -1) return null;
    score += found === prev + 1 ? 3 : 1;
    if (found === 0 || " /-_(".includes(t[found - 1] ?? "")) score += 2;
    prev = found;
    ti = found + 1;
  }
  return score - t.length * 0.01;
}

export function filterCommands(commands: Command[], query: string): Command[] {
  const q = query.trim();
  if (!q) return commands;
  return commands
    .map((c) => ({ c, s: fuzzyScore(q, `${c.title} ${c.category} ${c.keywords ?? ""}`) }))
    .filter((r): r is { c: Command; s: number } => r.s !== null)
    .sort((a, b) => b.s - a.s)
    .map((r) => r.c);
}

export function buildCommands(): Command[] {
  const st = () => useEditor.getState();
  const playing = () => useEditor.getState().playing;
  const leftOpen = () => useEditor.getState().leftPanelOpen;
  const rightOpen = () => useEditor.getState().rightDockOpen;

  return [
    {
      id: "playback.toggle",
      title: playing() ? "Pause" : "Play",
      category: "Playback",
      keywords: "play pause start stop",
      shortcut: "Space",
      run: () => st().togglePlay(),
    },
    {
      id: "playback.reset",
      title: "Reset playhead to start",
      category: "Playback",
      keywords: "rewind beginning zero",
      run: () => {
        st().setPlaying(false);
        st().setTime(0);
      },
    },
    {
      id: "playback.end",
      title: "Jump to end of timeline",
      category: "Playback",
      keywords: "end last finish tail",
      run: () => st().setTime(st().duration),
    },
    {
      id: "history.undo",
      title: "Undo",
      category: "History",
      shortcut: "Ctrl+Z",
      run: () => st().undo(),
    },
    {
      id: "history.redo",
      title: "Redo",
      category: "History",
      shortcut: "Ctrl+Shift+Z",
      run: () => st().redo(),
    },
    {
      id: "edit.split",
      title: "Split clip at playhead",
      category: "Edit",
      keywords: "cut blade razor",
      shortcut: "S",
      run: () => st().splitSelected(),
    },
    {
      id: "edit.duplicate",
      title: "Duplicate selected clip",
      category: "Edit",
      keywords: "copy clone",
      shortcut: "Ctrl+D",
      run: () => st().duplicateSelected(),
    },
    {
      id: "edit.delete",
      title: "Delete selected clip",
      category: "Edit",
      keywords: "remove",
      shortcut: "Del",
      run: () => st().deleteSelected(),
    },
    {
      id: "selection.clear",
      title: "Deselect everything",
      category: "Edit",
      keywords: "clear none",
      run: () => st().select(null),
    },
    {
      id: "selection.track",
      title: "Select all clips in selected clip's track",
      category: "Edit",
      keywords: "select track row all multi batch",
      run: () => {
        const s = st();
        if (!s.selectedClipId || !s.project) return;
        const track = s.project.tracks.find((t) => t.clips.some((c) => c.id === s.selectedClipId));
        if (track) s.selectTrackClips(track.id);
      },
    },
    {
      id: "selection.background",
      title: "Set selected clip as background (fill canvas)",
      category: "Edit",
      keywords: "background cover full canvas behind bottom layer",
      run: () => {
        const id = st().selectedClipId;
        if (id) st().makeBackground(id);
      },
    },
    {
      id: "selection.fit-contain",
      title: "Fit selection to canvas (contain)",
      category: "Edit",
      keywords: "fit contain size canvas scale",
      run: () => {
        const id = st().selectedClipId;
        if (id) st().fitClipToCanvas(id, "contain");
      },
    },
    {
      id: "selection.fit-cover",
      title: "Fill canvas with selection (cover)",
      category: "Edit",
      keywords: "fill cover crop background size",
      run: () => {
        const id = st().selectedClipId;
        if (id) st().fitClipToCanvas(id, "cover");
      },
    },
    {
      id: "selection.stretch",
      title: "Stretch selection to canvas",
      category: "Edit",
      keywords: "stretch distort full size",
      run: () => {
        const id = st().selectedClipId;
        if (id) st().fitClipToCanvas(id, "stretch");
      },
    },
    {
      id: "gizmo.crop-toggle",
      title: "Toggle crop handles on selection",
      category: "Edit",
      keywords: "crop trim edges c",
      shortcut: "C",
      run: () => st().toggleCropMode(),
    },
    {
      id: "gizmo.crop-reset",
      title: "Reset crop of selected clip",
      category: "Edit",
      keywords: "crop clear undo",
      run: () => {
        const s = st();
        if (!s.selectedClipId) return;
        s.pushHistory();
        s.updateCrop(s.selectedClipId, { left: 0, right: 0, top: 0, bottom: 0 });
      },
    },
    {
      id: "gizmo.transform-reset",
      title: "Reset position, scale and rotation of selection",
      category: "Edit",
      keywords: "transform center reset move",
      run: () => {
        const s = st();
        if (!s.selectedClipId || !s.project) return;
        s.pushHistory();
        s.updateTransform(s.selectedClipId, {
          x: s.project.meta.width / 2,
          y: s.project.meta.height / 2,
          scale: 1,
          rotation: 0,
        });
      },
    },
    {
      id: "track.add",
      title: "Add track",
      category: "Tracks",
      keywords: "new layer row",
      run: () => {
        const p = st().project;
        if (!p) return;
        st().pushHistory();
        p.tracks.push({
          id: `track_${Math.random().toString(36).slice(2, 9)}`,
          name: `Track ${p.tracks.length + 1}`,
          clips: [],
        });
        st().bump();
      },
    },
    {
      id: "view.zoom.in",
      title: "Zoom timeline in",
      category: "View",
      keywords: "bigger scale",
      shortcut: "+",
      run: () => st().setZoom(st().pxPerSec * 1.25),
    },
    {
      id: "view.zoom.out",
      title: "Zoom timeline out",
      category: "View",
      keywords: "smaller scale",
      shortcut: "-",
      run: () => st().setZoom(st().pxPerSec / 1.25),
    },
    {
      id: "view.zoom.fit",
      title: "Fit timeline to project length",
      category: "View",
      keywords: "fit zoom whole overview",
      run: () => {
        const el = document.querySelector(".tl-body");
        const dur = st().duration;
        if (el && dur > 0) st().setZoom((el.clientWidth - 170) / dur);
      },
    },
    {
      id: "view.left-panel",
      title: leftOpen() ? "Hide left panel" : "Show left panel",
      category: "View",
      keywords: "left panel collapse expand dock media animations",
      run: () => {
        const s = useEditor.getState();
        s.setLeftPanelOpen(!s.leftPanelOpen);
      },
    },
    {
      id: "view.right-dock",
      title: rightOpen() ? "Hide properties dock" : "Show properties dock",
      category: "View",
      keywords: "properties right dock collapse expand inspector",
      run: () => {
        const s = useEditor.getState();
        s.setRightDockOpen(!s.rightDockOpen);
      },
    },
    {
      id: "project.save",
      title: "Save project (download .vproj + autosave)",
      category: "Project",
      keywords: "export download write save",
      shortcut: "Ctrl+S",
      run: () => void saveProjectFile(),
    },
    {
      id: "effect.blur-region",
      title: "Add blur region (blur/pixelate what's beneath)",
      category: "Effects",
      keywords: "blur pixelate mosaic region face privacy effect overlay",
      run: () => {
        const s = st();
        s.setActivePanel("shape");
        s.setLeftPanelOpen(true);
        s.addPluginClip({
          plugin: "effect.blurRegion",
          name: "Blur region",
          props: { width: 320, height: 180, blurType: "gaussian", blurAmount: 12, feather: 8 },
        });
      },
    },
    {
      id: "timeline.marker",
      title: "Add marker at playhead",
      category: "Timeline",
      keywords: "marker beat point label chapter snap",
      shortcut: "M",
      run: () => st().addMarker(st().time),
    },
    {
      id: "project.settings",
      title: "Project settings… (size, fps, background)",
      category: "Project",
      keywords: "project settings size resolution fps background canvas dimensions 1080 vertical",
      run: () => window.dispatchEvent(new CustomEvent("vedit:open-settings")),
    },
    {
      id: "export.video",
      title: "Export video… (MP4 / WebM)",
      category: "Export",
      keywords: "export video render mp4 webm movie download share",
      shortcut: "Ctrl+E",
      run: () => window.dispatchEvent(new CustomEvent("vedit:open-export")),
    },
    {
      id: "motionpath.tool",
      title: "Toggle motion-path point tool",
      category: "Motion path",
      keywords: "motion path waypoint keyframe move animate point tool",
      shortcut: "P",
      run: () => {
        const s = st();
        if (!s.selectedClipId) return;
        s.togglePathTool();
      },
    },
    {
      id: "project.home",
      title: "Back to projects home",
      category: "Project",
      keywords: "home exit close projects list",
      run: () => st().setScreen("home"),
    },
    {
      id: "project.load",
      title: "Open project file…",
      category: "Project",
      keywords: "load import open vproj",
      run: () => void openProjectDialog(),
    },
    {
      id: "media.import",
      title: "Import media files…",
      category: "Media",
      keywords: "add image video audio music sound upload",
      run: () => void importMediaDialog(),
    },
    {
      id: "media.import-folder",
      title: "Import folder as group…",
      category: "Media",
      keywords: "directory batch group",
      run: () => void importFolderDialog(),
    },
    {
      id: "voiceover.open",
      title: "Open voiceover recorder",
      category: "Media",
      keywords: "mic record narration voice voiceover audio",
      shortcut: "V",
      run: () => {
        st().setActivePanel("voiceover");
        st().setLeftPanelOpen(true);
      },
    },
    {
      id: "text.add",
      title: "Add styled text (open Text panel)",
      category: "Text",
      keywords: "add text title caption preset style typography",
      run: () => {
        st().setActivePanel("text");
        st().setLeftPanelOpen(true);
      },
    },
    {
      id: "text.photo-fill",
      title: "Add photo-fill text (image knockout)",
      category: "Text",
      keywords: "text image fill photo knockout letters mask picture",
      run: () => {
        const s = st();
        if (!s.project) return;
        s.addStyledText("photo-fill");
      },
    },
    {
      id: "text.animate",
      title: "Animate text (Text animation in Properties)",
      category: "Text",
      keywords: "animate text motion typewriter wave pop cascade in out loop",
      run: () => st().setRightDockOpen(true),
    },
    {
      id: "text.new-style",
      title: "Create text style from scratch",
      category: "Text",
      keywords: "new style builder custom create design text",
      run: () => {
        const s = st();
        s.setActivePanel("text");
        s.setLeftPanelOpen(true);
        s.setTextBuilderOpen(true);
      },
    },
    {
      id: "text.save-style",
      title: "Save selected text as reusable style",
      category: "Text",
      keywords: "save style custom preset my styles reuse text",
      run: () => {
        const s = st();
        if (s.project && s.selectedClipId) s.saveCustomStyle(s.selectedClipId);
      },
    },
    {
      id: "plugins.editor",
      title: "Open user plugins editor",
      category: "Plugins",
      keywords: "plugins user code script font register extend javascript custom",
      run: () => {
        const s = st();
        s.setActivePanel("text");
        s.setLeftPanelOpen(true);
        s.setPluginsOpen(true);
      },
    },
    {
      id: "selection.manage-transition",
      title: "Manage transition on selected clip (Transitions panel)",
      category: "Selection",
      keywords: "transition fade wipe edit manage jump selected",
      run: () => {
        const s = st();
        s.setActivePanel("transitions");
        s.setLeftPanelOpen(true);
      },
    },
    {
      id: "selection.manage-animations",
      title: "Manage animations on selected clip (Animations panel)",
      category: "Selection",
      keywords: "animations presets motion manage jump selected",
      run: () => {
        const s = st();
        s.setActivePanel("animations");
        s.setLeftPanelOpen(true);
      },
    },
    {
      id: "animations.custom-motions",
      title: "Custom motions: keyframes, templates, rails & code scripts (Animations panel)",
      category: "Animations",
      keywords: "custom motion keyframes templates rails sliders record drag-along code script movement",
      run: () => {
        const s = st();
        s.setActivePanel("animations");
        s.setLeftPanelOpen(true);
      },
    },
    {
      id: "transitions.apply-fade",
      title: "Apply crossfade transition to selected clip",
      category: "Transitions",
      keywords: "transition crossfade fade blend cut",
      run: () => {
        const s = st();
        if (!s.selectedClipId) return;
        s.applyTransitionIn(s.selectedClipId, "fade", { duration: 0.6 });
        s.setActivePanel("transitions");
        s.setLeftPanelOpen(true);
      },
    },
    {
      id: "transitions.remove",
      title: "Remove transition from selected clip",
      category: "Transitions",
      keywords: "remove transition clear cut",
      run: () => {
        const id = st().selectedClipId;
        if (id) st().removeTransitionIn(id);
      },
    },
    {
      id: "templates.save",
      title: "Save current timeline as template (Templates panel)",
      category: "Templates",
      keywords: "save template reuse layout export serialize",
      run: () => {
        const s = st();
        s.setActivePanel("templates");
        s.setLeftPanelOpen(true);
      },
    },
    ...(
      [
        ["media", "Media", "library assets"],
        ["voiceover", "Voiceover", "mic record narration voiceover audio"],
        ["templates", "Templates", "template layout preset scene structure quick start"],
        ["animations", "Animations", "presets motion batch curve"],
        ["motion", "Motion Path", "motion path waypoint keyframe move point curve"],
        ["text", "Text", "titles typography captions"],
        ["shape", "Shapes", "rect circle vector"],
        ["backgrounds", "Background", "background gradient solid animated aurora bubbles stars"],
        ["transitions", "Transitions", "fade wipe slide"],
        ["lottie", "Lottie", "json animation motion"],
      ] as const
    ).map(([id, label, kw]) => ({
      id: `panel.${id}`,
      title: `Open ${label} panel`,
      category: "Panels",
      keywords: kw,
      run: () => st().setActivePanel(id as never),
    })),
  ];
}
