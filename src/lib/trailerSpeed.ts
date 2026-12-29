/* HOW SHARP A TRAILER THIS CONNECTION CAN HAVE ON TIME.
 *
 * A trailer opens INTRO_SKIP seconds in, and a browser reaches that second by downloading everything
 * before it: ~2.7MB of a 720p file, ~1.4MB at 480p, ~0.9MB at SD (measured, 2026-12-29). At 8Mbps the
 * 720p one was two seconds late for its cue; at 3Mbps it never arrived, nor could it have kept playing.
 *
 * So the size follows what the last trailers did: from 480p, up when one was ready early enough that the
 * next size would be on time too, down when one was late. Kept between visits. Measured rather than read
 * from navigator.connection, which knows nothing of a slow decoder and is missing on some sets. */
/* (2: the first one's readings were wrong on LG sets, which it left at the smallest.) */
const KEY = 'groloo.trailerpx2';
/** Rendition widths: SD, 480p, 720p. */
const STEPS = [640, 854, 1280];
/** Ready within this of its mount: the next size up, up to twice the bytes, would still be on time. */
const EARLY_MS = 1100;
/** Later than this, it kept the viewer waiting. */
const LATE_MS = 2300;

let at = -1;
function step(): number {
  if (at < 0) {
    at = 1;
    try {
      const kept = STEPS.indexOf(Number(localStorage.getItem(KEY)));
      if (kept >= 0) at = kept;
    } catch { /* no storage: from the middle, each visit */ }
  }
  return at;
}

/** The widest rendition to ask for now. */
export function trailerCeilingPx(): number { return STEPS[step()]; }

/** A trailer took `ms` from its mount to be ready to play — or, not `ready`, was left after `ms`. */
export function noteTrailerLoad(ms: number, ready: boolean): void {
  const was = step();
  if (ms > LATE_MS) at = Math.max(0, was - 1);
  else if (ready && ms <= EARLY_MS) at = Math.min(STEPS.length - 1, was + 1);
  if (at === was) return;
  try { localStorage.setItem(KEY, String(STEPS[at])); } catch { /* kept for this visit only */ }
}
