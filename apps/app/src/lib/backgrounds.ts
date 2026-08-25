import type { Clip, Project, Track } from "@vedit/schema";

/**
 * Background placement — pure track surgery for the Backgrounds panel.
 *
 * Backgrounds live on track 0 (rendered first, under everything). Applying a
 * background to a range trims/splits any overlapping background clips so
 * ranges compose: apply aurora to all, then a gradient over the selected
 * span — the gradient wins exactly there.
 */

export type BgScope = "all" | "selected" | "range";

export interface BgRange {
  start: number;
  end: number;
}

/** Resolve a scope to a concrete time range. */
export function resolveBackgroundRange(
  project: Project,
  scope: BgScope,
  selectedIds: string[],
  range: BgRange
): BgRange | null {
  if (scope === "all") {
    const end = project.tracks.reduce(
      (max, t) => t.clips.reduce((m, c) => Math.max(m, c.start + c.duration), max),
      0
    );
    return { start: 0, end: Math.max(range.end, end) };
  }
  if (scope === "selected") {
    const ids = new Set(selectedIds);
    let min = Infinity;
    let max = -Infinity;
    for (const track of project.tracks) {
      for (const clip of track.clips) {
        if (!ids.has(clip.id)) continue;
        min = Math.min(min, clip.start);
        max = Math.max(max, clip.start + clip.duration);
      }
    }
    if (!Number.isFinite(min) || max <= min) return null;
    return { start: min, end: max };
  }
  if (!(range.end > range.start)) return null;
  return { start: Math.max(0, range.start), end: range.end };
}

const overlaps = (c: Clip, start: number, end: number): boolean =>
  c.start < end && c.start + c.duration > start;

/**
 * Place a background clip on track 0, resolving overlaps: fully covered
 * clips are removed, side overlaps are trimmed, and clips straddling the
 * range are split so the remainder plays after it.
 */
export function placeBackground(tracks: Track[], clip: Clip): Track[] {
  const result: Track[] = tracks.map((t) => ({ ...t, clips: [...t.clips] }));
  let bg: Track;
  if (result.length === 0) {
    bg = { id: `track_bg_${Math.random().toString(36).slice(2, 7)}`, name: "Background", clips: [] };
    result.push(bg);
  } else {
    bg = result[0]!;
  }

  const start = clip.start;
  const end = clip.start + clip.duration;
  const kept: Clip[] = [];
  const remainder: Clip[] = [];
  for (const c of bg.clips) {
    if (!overlaps(c, start, end)) {
      kept.push(c);
      continue;
    }
    const cEnd = c.start + c.duration;
    const leftOverhang = c.start < start;
    const rightOverhang = cEnd > end;
    if (leftOverhang) {
      kept.push({ ...c, duration: start - c.start });
    }
    if (rightOverhang) {
      remainder.push({
        ...c,
        id: `${c.id}_r${Math.random().toString(36).slice(2, 6)}`,
        start: end,
        duration: cEnd - end,
      });
    }
    // Fully covered clips simply drop.
  }
  bg.clips = [...kept, clip, ...remainder].sort((a, b) => a.start - b.start);
  return result;
}
