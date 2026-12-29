import { slowLink } from './slowLink';

/* PICTURES DOWNLOADED BEFORE THEY ARE SHOWN, FOR THE SCREENS THAT DRAW THEM AS <img> — an opened title's
 * episodes, trailers and More Like This, and the search page's big picture. (The browse pages draw into
 * canvases and have their own: lib/tilePics.)
 *
 * Each screen says what it will want next, soonest first, and says so again as the remote moves: what
 * was still waiting is replaced, what is on its way goes on. The bytes are held as an Image nobody has
 * painted — so nothing is decoded — and an <img> given the same address has its picture from its first
 * frame (`aheadReady`), with no fade to wait for. */
const AT_ONCE = 4;
/** On a slow link, one at a time and only the first few: the rest is not worth the link. */
const SLOW_REACH = 4;
/** Pictures held (stills and cards ~20-60KB each, a big one ~70KB); the longest unused go first. */
const KEPT = 140;

const held = new Map<string, HTMLImageElement>();
/** What each screen is waiting for; the one that spoke last is served first. */
const lines = new Map<string, string[]>();
let busy = 0;

function next(): void {
  const most = slowLink() ? 1 : AT_ONCE;
  for (const who of [...lines.keys()].reverse()) {
    const line = lines.get(who)!;
    while (busy < most && line.length) load(line.shift()!);
    if (!line.length) lines.delete(who);
  }
}

function load(url: string): void {
  if (held.has(url)) return;
  const im = new Image();
  busy += 1;
  const done = (ok: boolean) => {
    im.onload = im.onerror = null;
    busy -= 1;
    if (!ok) held.delete(url);             // asked for afresh the next time
    next();
  };
  im.onload = () => done(true);
  im.onerror = () => done(false);
  im.decoding = 'async';
  im.src = url;
  held.set(url, im);
  for (const [u, old] of held) {
    if (held.size <= KEPT) break;
    if (old.complete) held.delete(u);
  }
}

/** `who` wants these next, soonest first; an empty list: nothing any more. */
export function aheadPics(who: string, urls: (string | null | undefined)[]): void {
  const want = [...new Set(urls)].filter((u): u is string => !!u).slice(0, slowLink() ? SLOW_REACH : KEPT / 2);
  for (const u of want) {
    const im = held.get(u);
    if (im) { held.delete(u); held.set(u, im); }
  }
  lines.delete(who);
  const waiting = want.filter((u) => !held.has(u));
  if (waiting.length) lines.set(who, waiting);
  next();
}

/** Whether this picture is here already, so whatever shows it can do so at once. */
export function aheadReady(url: string | null | undefined): boolean {
  const im = url ? held.get(url) : undefined;
  return !!im && im.complete && im.naturalWidth > 0;
}
