import type { Project } from "@vedit/schema";
import { findClip, useEditor } from "../store";
import type { MenuItem } from "../components/timeline/ClipContextMenu";

/** Shared context-menu items for a timeline/stage clip (background, sizing, crop, edit ops). */
export function buildClipMenuItems(
  project: Project,
  clipId: string,
  opts?: { selectedIds?: string[] }
): MenuItem[] {
  const found = findClip(project, clipId);
  if (!found) return [];
  const clip = found.clip;
  const st = () => useEditor.getState();
  const select = (): void => st().selectClipOrGroup(clipId);
  const visual = clip.plugin !== "audio.basic";

  // Effective selection for group ops: the clicked clip's multi-selection
  // when it belongs to one, otherwise just this clip.
  const selIds =
    opts?.selectedIds && opts.selectedIds.includes(clipId) ? opts.selectedIds : [clipId];
  const groupSize = new Set(selIds).size;

  return [
    {
      label: groupSize > 1 ? `Group ${groupSize} clips` : "Group",
      keywords: "group combine link merge selection",
      disabled: groupSize < 2,
      run: (): void => {
        st().groupSelected();
      },
    },
    {
      label: "Ungroup",
      keywords: "ungroup separate unlink split group",
      disabled: !clip.groupId,
      run: (): void => {
        st().selectClipOrGroup(clipId);
        st().ungroupSelected();
      },
    },
    ...(visual
      ? [
          {
            label: "Set as background",
            keywords: "fill canvas full",
            run: (): void => {
              select();
              st().makeBackground(clipId);
            },
          },
          {
            label: "Size to canvas",
            children: (
              [
                ["Fit (contain)", "contain"],
                ["Fill (cover)", "cover"],
                ["Stretch", "stretch"],
                ["Actual size", "actual"],
              ] as const
            ).map(([label, mode]) => ({
              label,
              run: (): void => {
                select();
                st().fitClipToCanvas(clipId, mode);
              },
            })),
          },
          {
            label: "Crop handles",
            shortcut: "C",
            run: (): void => {
              select();
              st().toggleCropMode();
            },
          },
          {
            label: "Flip horizontal",
            run: (): void => {
              select();
              st().toggleFlip(clipId, "x");
            },
          },
          {
            label: "Flip vertical",
            run: (): void => {
              select();
              st().toggleFlip(clipId, "y");
            },
          },
        ]
      : []),
    {
      label: "Cut at playhead",
      shortcut: "S",
      run: (): void => {
        select();
        st().splitSelected();
      },
    },
    {
      label: "Duplicate",
      shortcut: "Ctrl/Cmd+D",
      run: (): void => {
        select();
        st().duplicateSelected();
      },
    },
    {
      label: "Select all clips in track",
      run: (): void => st().selectTrackClips(project.tracks[found.trackIndex]!.id),
    },
    {
      label: "Delete",
      shortcut: "Del",
      danger: true,
      run: (): void => {
        select();
        st().deleteSelected();
      },
    },
  ];
}
