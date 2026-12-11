import type { StateCreator } from "zustand";
import type { EditorState } from "../../store";

export const createPlaybackSlice: StateCreator<EditorState, [], [], Pick<EditorState, "time" | "playing" | "exporting" | "selectedClipId" | "selectedClipIds" | "pxPerSec" | "thumbs" | "importing" | "setTime" | "setPlaying" | "setExporting" | "togglePlay" | "select" | "toggleClipSelect" | "selectTrackClips" | "setZoom" | "setImporting" | "bump">> = (set, get) => ({
  time: 0,
  playing: false,
  exporting: false,
  selectedClipId: null,
  selectedClipIds: [],
  pxPerSec: 60,
  thumbs: new Map<string, string>(),
  importing: false,
  setTime: (t) => set({ time: t }),
  setPlaying: (v) => set({ playing: v }),
  setExporting: (v) => set({ exporting: v }),
  togglePlay: () => set((s) => ({ playing: !s.playing })),
  select: (id) => {
    set({ selectedClipId: id, selectedClipIds: id ? [id] : [], selectedPathKey: null });
  },

  toggleClipSelect: (id) => {
    const cur = get().selectedClipIds;
    const has = cur.includes(id);
    const next = has ? cur.filter((c) => c !== id) : [...cur, id];
    set({
      selectedClipIds: next,
      selectedClipId: has ? (next[next.length - 1] ?? null) : id,
    });
  },

  selectTrackClips: (trackId) => {
    const p = get().project;
    const track = p?.tracks.find((t) => t.id === trackId);
    if (!track) return;
    const ids = track.clips.map((c) => c.id);
    set({ selectedClipIds: ids, selectedClipId: ids[ids.length - 1] ?? null });
  },
  setZoom: (px) => set({ pxPerSec: Math.min(400, Math.max(6, px)) }),
  setImporting: (v) => set({ importing: v }),
  bump: () => set((s) => ({ rev: s.rev + 1 })),
});
