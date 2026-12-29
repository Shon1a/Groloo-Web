/* HOW SHARP A TRAILER THIS CONNECTION CAN HAVE ON TIME.
 *
 * A trailer opens INTRO_SKIP seconds in, and a browser reaches that second by downloading everything
 * before it: ~4.4MB at 1080p, ~2.8MB at 720p, ~1.4MB at 480p, ~0.9MB at SD (measured, 2026-12-30). A file
 * cannot change size once it plays, so the size is settled at the mount, from what the last ones did.
 *
 * TWO TIMES, NOT ONE. A television's player takes 0.5-1.5s to open any file, whatever its size; only what
 * comes after that grows with it. The first version judged the sum: on an LG no trailer was ever "early",
 * so it started at 480p and could only go down. Now the part after the opening is scaled by the sizes'
 * bitrates, and the sharpest one that would still be on time is asked for — up at once, down only when two
 * in a row were late (or one hopelessly), so one slow file does not blur every trailer after it.
 *
 * Kept between visits. Measured rather than read from navigator.connection, which knows nothing of a slow
 * decoder and is missing on some sets. */
/* (3: the ones before it were left at the smallest sizes on LG sets.) */
const KEY = 'groloo.trailerpx3';
/** Rendition widths, and what IMDb encodes them at (Mbps, the same within 10% over eight titles). */
const STEPS = [640, 854, 1280, 1920];
const MBPS = [1.05, 1.65, 3.2, 5.1];
/** From here on a new set: 720p. */
const FIRST = 2;
/** The wait there is to hide the loading in: from the mount (1.2s on a title) to the cue (3s). */
const ON_TIME_MS = 1800;
/** Later than this, it kept the viewer waiting; than this, by so much that one is enough. */
const LATE_MS = 2300;
const HOPELESS_MS = 4500;

let at = -1;
let late = 0;
function step(): number {
  if (at < 0) {
    at = FIRST;
    try {
      const kept = STEPS.indexOf(Number(localStorage.getItem(KEY)));
      if (kept >= 0) at = kept;
    } catch { /* no storage: from the first, each visit */ }
  }
  return at;
}

/** The widest rendition to ask for now. */
export function trailerCeilingPx(): number { return STEPS[step()]; }

export interface TrailerLoad {
  /** From the mount to ready to play — or, not `ready`, to when it was left. */
  ms: number;
  /** From the mount to the file being open (its index read); 0 if it never was. */
  openedMs: number;
  /** The width of the rendition that was loaded, by its label; 0 if unknown. */
  px: number;
  ready: boolean;
}

export function noteTrailerLoad({ ms, openedMs, px, ready }: TrailerLoad): void {
  const was = step();
  if (ms > LATE_MS) {
    late += 1;
    if (late < 2 && ms < HOPELESS_MS) return;
    late = 0;
    at = Math.max(0, was - 1);
  } else if (ready) {
    late = 0;
    /* What this file would have taken at each size: a title may not have had the one asked for. */
    const had = STEPS.indexOf(px);
    if (had < 0) return;
    for (let i = STEPS.length - 1; i > was; i -= 1) {
      if (openedMs + (ms - openedMs) * (MBPS[i] / MBPS[had]) <= ON_TIME_MS) { at = i; break; }
    }
  }
  if (at === was) return;
  try { localStorage.setItem(KEY, String(STEPS[at])); } catch { /* kept for this visit only */ }
}
