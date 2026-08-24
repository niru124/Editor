import type { Project } from "@vedit/schema";
import { findClip, useEditor } from "../store";
import type { MenuItem } from "../components/timeline/ClipContextMenu";

/** Shared context-menu items for a timeline/stage clip (background, sizing, crop, edit ops). */
export function buildClipMenuItems(project: Project, clipId: string): MenuItem[] {
  const found = findClip(project, clipId);
  if (!found) return [];
  const clip = found.clip;
  const st = () => useEditor.getState();
  const select = (): void => st().select(clipId);
  const visual = clip.plugin !== "audio.basic";

  return [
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
