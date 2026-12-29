import { slowLink } from './slowLink';

/* THE ROWS' PICTURES, DOWNLOADED AHEAD OF THE REMOTE — bytes only (PrimeTest's picture loader).
 *
 * Downloading and drawing were one step, and drawing must wait for a still remote: so nothing was even
 * fetched while it moved, and a tab opened and walked at once showed grey tiles all the way down
 * (measured 2026-12-29: 58-78% of the tiles on screen). A row tile is ~15KB, a whole page of them ~2MB:
 * they are all asked for as the page opens, nearest first, and no press stops them. What arrives is held
 * as it came, undecoded, so a picture that is reached — or come back to — is one decode away. */
const AT_ONCE = 6;
const AT_ONCE_SLOW = 2;
/** The big pictures behind the panel have places of their own, so they never hold up a tile. */
const BIG_AT_ONCE = 2;
const BIG_AT_ONCE_SLOW = 1;
/** Bytes held for this many pictures (~15KB a tile, ~60KB a poster, ~70KB a big one behind the panel);
 *  the longest unused go first. */
const KEPT = 600;

type Pic = { got: Promise<Blob | null>; settle: (b: Blob | null) => void; asked: boolean };
const pics = new Map<string, Pic>();
type Line = { queue: string[]; busy: number };
const tiles: Line = { queue: [], busy: 0 };
const bigs: Line = { queue: [], busy: 0 };

const entry = (url: string): Pic => {
  let pic = pics.get(url);
  if (pic) { pics.delete(url); pics.set(url, pic); return pic; }
  let settle!: Pic['settle'];
  const got = new Promise<Blob | null>((done) => { settle = done; });
  pic = { got, settle, asked: false };
  pics.set(url, pic);
  return pic;
};

async function load(url: string, pic: Pic, line?: Line): Promise<void> {
  pic.asked = true;
  if (line) line.busy += 1;
  let blob: Blob | null = null;
  try {
    const res = await fetch(url);
    if (res.ok) blob = await res.blob();
  } catch { /* a host that will not let it be read, or no network: the caller tries an <img> */ }
  if (line) line.busy -= 1;
  pic.settle(blob);
  if (!blob) pics.delete(url);              // asked for afresh the next time
  if (pics.size > KEPT) for (const [u, p] of pics) {
    if (pics.size <= KEPT) break;
    if (p.asked && u !== url) pics.delete(u);
  }
  next();
}

function next(): void {
  const slow = slowLink();
  for (const [line, most] of [[tiles, slow ? AT_ONCE_SLOW : AT_ONCE], [bigs, slow ? BIG_AT_ONCE_SLOW : BIG_AT_ONCE]] as const) {
    while (line.busy < most && line.queue.length) {
      const url = line.queue.shift()!;
      const pic = entry(url);
      if (!pic.asked) void load(url, pic, line);
    }
  }
}

/** What to download, soonest wanted first. Replaces what was waiting; downloads under way go on. */
export function wantPics(urls: string[], big: string[]): void {
  const waiting = (list: string[]) => [...new Set(list)].filter((u) => !pics.get(u)?.asked);
  tiles.queue = waiting(urls);
  bigs.queue = waiting(big);
  next();
}

/** A picture's bytes — now if they are here, else as soon as they are; null if it cannot be read. */
export function picBytes(url: string): Promise<Blob | null> {
  const pic = entry(url);
  if (!pic.asked) void load(url, pic);
  return pic.got;
}
