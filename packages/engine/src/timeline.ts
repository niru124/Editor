import type { Clip, Project, Track } from "@vedit/schema";

export interface ActiveClip {
  track: Track;
  clip: Clip;
  localTime: number;
}

export function projectDuration(project: Project): number {
  let end = 0;
  for (const track of project.tracks) {
    for (const clip of track.clips) {
      end = Math.max(end, clip.start + clip.duration);
    }
  }
  return end;
}

export function clipsAtTime(project: Project, t: number): ActiveClip[] {
  const out: ActiveClip[] = [];
  for (const track of project.tracks) {
    // Hidden tracks are out of the program feed: no render, hit-test, or align.
    if (track.hidden) continue;
    const active: ActiveClip[] = [];
    for (const clip of track.clips) {
      const localTime = t - clip.start;
      if (localTime >= 0 && localTime < clip.duration) {
        active.push({ track, clip, localTime });
      }
    }
    active.sort((a, b) => a.clip.start - b.clip.start);
    out.push(...active);
  }
  return out;
}

export function sortClipsByStart(clips: Clip[]): Clip[] {
  return [...clips].sort((a, b) => a.start - b.start);
}
