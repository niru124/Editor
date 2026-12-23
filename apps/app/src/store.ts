import { create } from "zustand";
import type {
  Asset,
  BlendMode,
  Clip,
  Crop,
  CustomAnim,
  Grade,
  Keyframe,
  Project,
  Track,
  Transform,
} from "@vedit/schema";
import type { TextPreset } from "./lib/textStyles";
import { loadCustomStyles } from "./lib/customStyles";
import { loadCustomShapes, type CustomShape } from "./lib/customShapes";
import type { BgScope } from "./lib/backgrounds";
import type { TemplateDef } from "./lib/templates";
import type { PanelId } from "./components/IconRail";
import { createMotionSlice, type MotionSlice } from "./lib/motionStoreSlice";
import { createHistorySlice } from "./lib/store/historySlice";
import { createPlaybackSlice } from "./lib/store/playbackSlice";
import { createAnimsSlice } from "./lib/store/animsSlice";
import { createPathSlice } from "./lib/store/pathSlice";
import { createClipsSlice } from "./lib/store/clipsSlice";

export { findClip } from "./lib/store/helpers";


export interface EditorState extends MotionSlice {
  project: Project | null;
  rev: number;
  duration: number;
  time: number;
  playing: boolean;
  /** True while a video export is running; suppresses heavy autosave churn. */
  exporting: boolean;
  selectedClipId: string | null;
  selectedClipIds: string[];
  toggleClipSelect: (id: string) => void;
  selectTrackClips: (trackId: string) => void;
  pxPerSec: number;
  thumbs: Map<string, string>;
  importing: boolean;
  past: Project[];
  future: Project[];
  activePanel: PanelId;
  setActivePanel: (id: PanelId) => void;
  leftPanelOpen: boolean;
  setLeftPanelOpen: (v: boolean) => void;
  rightDockOpen: boolean;
  setRightDockOpen: (v: boolean) => void;
  rightDockWidth: number;
  setRightDockWidth: (v: number) => void;
  screen: "home" | "editor";
  storageId: string | null;
  setScreen: (s: "home" | "editor") => void;
  markStored: (id: string) => void;

  setTime: (t: number) => void;
  setPlaying: (v: boolean) => void;
  setExporting: (v: boolean) => void;
  togglePlay: () => void;
  select: (id: string | null) => void;
  setZoom: (px: number) => void;
  setImporting: (v: boolean) => void;
  bump: () => void;

  loadProject: (
    p: Project,
    opts?: { storageId?: string | null }
  ) => void;
  updateClipTimes: (clipId: string, times: { start?: number; duration?: number }) => void;
  moveClip: (
    clipId: string,
    opts: { start?: number; trackId?: string }
  ) => void;
  deleteSelected: () => void;
  addAssetToTimeline: (
    asset: Asset,
    opts?: { trackId?: string; start?: number }
  ) => void;
  removeAsset: (assetId: string) => number;
  createGroup: (name: string) => boolean;
  removeGroup: (name: string) => void;
  reorderTracks: (from: number, to: number) => void;
  renameTrack: (index: number, name: string) => void;
  updateTransform: (clipId: string, patch: Partial<Transform>) => void;
  updateClipProps: (clipId: string, patch: Record<string, unknown>) => void;
  updateCrop: (clipId: string, patch: Partial<Crop>) => void;
  /** Merges into clip.grade (creating it); caller pushes history (like updateClipProps). */
  updateClipGrade: (clipId: string, patch: Partial<Grade>) => void;
  setClipBlendMode: (clipId: string, mode: BlendMode) => void;
  setTrackFlags: (
    index: number,
    patch: Partial<Pick<Track, "locked" | "muted" | "hidden" | "solo">>
  ) => void;
  /** Add a clip of any registered element plugin at the playhead (last-track placement rule). */
  addPluginClip: (input: { plugin: string; name: string; props: Record<string, unknown> }) => void;
  addMarker: (t: number, label?: string) => void;
  /** Caller pushes history once per drag (like path-key updates). */
  moveMarker: (id: string, t: number) => void;
  renameMarker: (id: string, label: string) => void;
  deleteMarker: (id: string) => void;
  updateProjectSettings: (patch: {
    name?: string;
    width?: number;
    height?: number;
    fps?: number;
    background?: string;
    /** Scale clip positions/sizes/keyframes to the new canvas size. */
    rescale?: boolean;
  }) => void;
  gizmoCropMode: boolean;
  toggleCropMode: () => void;
  addCustomAnim: (def: CustomAnim) => void;
  updateCustomAnim: (def: CustomAnim) => void;
  removeCustomAnim: (id: string) => void;
  addAnimationToClip: (clipId: string, entry: Clip["animations"][number]) => void;
  updateClipAnimParam: (clipId: string, animId: string, key: string, value: number) => void;
  updateClipAnimDuration: (clipId: string, animId: string, duration: number) => void;
  removeAnimationFromClip: (clipId: string, animId: string) => void;
  /** Motion-path waypoints live in the clip's x/y/scale/rotation/opacity keyframes. */
  showMotionPath: boolean;
  setShowMotionPath: (v: boolean) => void;
  /** When armed, clicking the stage drops a waypoint instead of selecting. */
  pathTool: boolean;
  setPathTool: (v: boolean) => void;
  togglePathTool: () => void;
  /** When on, dragging the stage moves every waypoint together (shape intact). */
  moveWholePath: boolean;
  setMoveWholePath: (v: boolean) => void;
  toggleMoveWholePath: () => void;
  /** Offsets all x/y waypoints equally; caller pushes history once per gesture. */
  translatePathKeys: (clipId: string, dx: number, dy: number) => void;
  /** Index into the merged waypoint list, or null. */
  selectedPathKey: number | null;
  setSelectedPathKey: (v: number | null) => void;
  addPathKey: (
    clipId: string,
    t: number,
    x: number,
    y: number,
    easing?: string,
    extra?: { scale?: number; rotation?: number; opacity?: number }
  ) => void;
  /** Hot-path friendly: does NOT push history (caller pushes once per gesture). */
  updatePathKey: (
    clipId: string,
    index: number,
    patch: { t?: number; x?: number; y?: number; scale?: number; rotation?: number; opacity?: number; easing?: string }
  ) => void;
  removePathKey: (clipId: string, index: number) => void;
  setPathKeys: (
    clipId: string,
    keys: { t: number; x: number; y: number; scale?: number; rotation?: number; opacity?: number; easing?: string }[]
  ) => void;
  clearPathKeys: (clipId: string) => void;
  splitSelected: () => void;
  duplicateSelected: () => void;
  fitClipToCanvas: (
    clipId: string,
    mode: "contain" | "cover" | "stretch" | "actual"
  ) => void;
  makeBackground: (clipId: string) => void;
  addAssetAsBackground: (asset: Asset) => void;
  toggleFlip: (clipId: string, axis: "x" | "y") => void;
  rotateClip90: (clipId: string, dir: 1 | -1) => void;
  addStyledText: (presetId: string) => void;
  customStyles: TextPreset[];
  saveCustomStyle: (clipId: string) => void;
  addCustomStyle: (name: string, styleProps: Record<string, unknown>) => void;
  deleteCustomStyle: (id: string) => void;
  textBuilderOpen: boolean;
  setTextBuilderOpen: (v: boolean) => void;
  pluginsOpen: boolean;
  setPluginsOpen: (v: boolean) => void;
  /** Clip currently being edited in-place on the stage (text only). */
  textEditClipId: string | null;
  setTextEditClipId: (v: string | null) => void;
  customShapes: CustomShape[];
  addCustomShape: (name: string, svg: string) => boolean;
  deleteCustomShape: (id: string) => void;
  addShapeClip: (input: { name: string; props: Record<string, unknown> }) => void;
  addAssetClip: (assetId: string) => void;
  applyBackground: (input: {
    name: string;
    plugin: string;
    props: Record<string, unknown>;
    scope: BgScope;
    range?: { start: number; end: number };
    duration?: number;
  }) => void;
  applyTemplate: (def: TemplateDef) => void;
  fillPlaceholder: (clipId: string, assetId: string) => void;
  applyTransitionIn: (
    clipId: string,
    presentation: string,
    opts?: { duration?: number; direction?: string; params?: Record<string, unknown> }
  ) => void;
  updateTransitionIn: (
    clipId: string,
    patch: Partial<{ duration: number; direction: string | undefined; easing: string }>
  ) => void;
  removeTransitionIn: (clipId: string) => void;
  groupSelected: () => boolean;
  ungroupSelected: () => void;
  selectClipOrGroup: (clipId: string) => void;
  applyTransformToSelection: (clipId: string, patch: Partial<Transform>) => void;
  undo: () => void;
  redo: () => void;
  pushHistory: () => void;
}


export const useEditor = create<EditorState>()((set, get, api) => ({
  project: null,
  rev: 0,
  duration: 0,
  activePanel: "media",
  leftPanelOpen: true,
  rightDockOpen: true,
  rightDockWidth: 320,
  screen: "home",
  storageId: null,
  gizmoCropMode: false,
  customStyles: loadCustomStyles(),
  customShapes: loadCustomShapes(),
  textBuilderOpen: false,
  pluginsOpen: false,
  textEditClipId: null,

  setActivePanel: (id) => set({ activePanel: id }),
  setTextBuilderOpen: (v) => set({ textBuilderOpen: v }),
  setPluginsOpen: (v) => set({ pluginsOpen: v }),
  setTextEditClipId: (v) => set({ textEditClipId: v }),
  setLeftPanelOpen: (v) => set({ leftPanelOpen: v }),
  setRightDockOpen: (v) => set({ rightDockOpen: v }),
  setRightDockWidth: (v) => set({ rightDockWidth: Math.round(Math.min(520, Math.max(240, v))) }),
  setScreen: (s) => set({ screen: s, playing: false }),
  markStored: (id) => set({ storageId: id }),
  toggleCropMode: () => set((s) => ({ gizmoCropMode: !s.gizmoCropMode })),







  ...createHistorySlice(set, get, api),
  ...createPlaybackSlice(set, get, api),
  ...createAnimsSlice(set, get, api),
  ...createPathSlice(set, get, api),
  ...createClipsSlice(set, get, api),
  ...createMotionSlice(set, get, api),
}));
