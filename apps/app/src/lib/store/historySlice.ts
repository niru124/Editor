import type { StateCreator } from "zustand";
import type { EditorState } from "../../store";
import { projectDuration } from "@vedit/engine";
import { cloneProject } from "../cloneProject";
import { HISTORY_LIMIT } from "./helpers";

export const createHistorySlice: StateCreator<EditorState, [], [], Pick<EditorState, "past" | "future" | "pushHistory" | "undo" | "redo">> = (set, get) => ({
  past: [],
  future: [],
  pushHistory(): void {
    const p = get().project;
    if (!p) return;
    const past = [...get().past, cloneProject(p)].slice(-HISTORY_LIMIT);
    set({ past, future: [] });
  },
  undo: () => {
    const { past, future, project, rev } = get();
    if (!project || past.length === 0) return;
    const previous = past[past.length - 1]!;
    set({
      project: previous,
      past: past.slice(0, -1),
      future: [...future, cloneProject(project)].slice(-HISTORY_LIMIT),
      duration: projectDuration(previous),
      selectedClipId: null,
      selectedClipIds: [],
      rev: rev + 1,
    });
  },

  redo: () => {
    const { past, future, project, rev } = get();
    if (!project || future.length === 0) return;
    const next = future[future.length - 1]!;
    set({
      project: next,
      past: [...past, cloneProject(project)].slice(-HISTORY_LIMIT),
      future: future.slice(0, -1),
      duration: projectDuration(next),
      selectedClipId: null,
      selectedClipIds: [],
      rev: rev + 1,
    });
  },
});
