import { useCallback } from 'react';
import { useLang } from '../../i18n/i18n';
import { imgW, rasterLogo } from '../../lib/img';
import { apiIdOf, useReadMeta } from '../../lib/queries';
import type { MetaDetail } from '../../lib/types';
import { loadPicture, slideArt } from './slideArt';
import type { SpotItem } from './spotData';

/* ---- A SLIDE IS PUT TOGETHER BEFORE IT IS SHOWN ---------------------------------------------------
 *
 * Its picture and its wordmark, fetched and decoded, and the facts its card does not carry (the runtime or
 * seasons, the age: /api/meta). Only the picture used to be, so on a slow line the wordmark's entrance
 * played over an empty box and the wordmark popped in after it.
 *
 * The slide goes up with what there is once each has answered or run out of patience, and is not touched
 * again: no wordmark by then means the name in type for that slide's whole stay.
 *
 * TWO PICTURES. The full-screen size is a slow file (0.6-2.4s measured: the art worker does not stock it and
 * sends the set on to TMDB); the w1280 the rows use comes from the worker's edge in under a tenth. A viewer
 * pressing through the slides waits RUSH_MS for the sharp one and then gets the other (`soon`); the show
 * moving on by itself has the whole of the slide before to fetch it in (`ready`). */
const PATIENCE_MS = 5000;
const FACTS_PATIENCE_MS = 2500;
const RUSH_MS = 700;
/** Slides kept decoded: the one up, the one after it, and one the presses have just passed. */
const KEEP = 3;

export interface SlidePrep {
  /** The best picture loaded so far; '' before any is. */
  art: string;
  /** '' until it has loaded, and for a title that has none. */
  logo: string;
  meta?: MetaDetail;
  /** All of it, the sharp picture included. */
  ready: Promise<void>;
  /** For a viewer who is waiting: `ready`, or a moment later whatever is good enough to show. */
  soon: () => Promise<void>;
  /** Held so the engine keeps the decoded pictures until the slide has used them. */
  pics: HTMLImageElement[];
}

const kept = new Map<string, SlidePrep>();

const pause = (ms: number) => new Promise<void>((done) => { window.setTimeout(done, ms); });
const within = (p: Promise<void>, ms: number) => Promise.race([p, pause(ms)]);

/** Starts putting a slide together, or answers with the one already under way. */
export function useSlidePrep(): (it: SpotItem) => SlidePrep {
  const readMeta = useReadMeta();
  const { lang } = useLang();
  return useCallback((it: SpotItem) => {
    const art = slideArt(it);
    const logo = rasterLogo(String(it.titleLogo || it.logo || ''), 'w500');
    const key = [it.type, it.id, lang, art, logo].join('|');
    const had = kept.get(key);
    if (had) { kept.delete(key); kept.set(key, had); return had; }

    const s: SlidePrep = { art: '', logo: '', pics: [], ready: Promise.resolve(), soon: () => s.ready };
    const small = imgW(it.backdrop || it.poster || '', 'w1280');
    const keep = (im: HTMLImageElement | null) => { if (im) s.pics.push(im); return !!im; };
    const basic = Promise.all([
      within(loadPicture(small).then((im) => { if (keep(im) && !s.art) s.art = small; }), PATIENCE_MS),
      within(loadPicture(logo).then((im) => { if (keep(im)) s.logo = logo; }), PATIENCE_MS),
      within(readMeta(apiIdOf(it) ?? it.id, it.type).then((m) => { s.meta = m; }), FACTS_PATIENCE_MS),
    ]).then(() => {});
    const sharp = within(loadPicture(art).then((im) => { if (keep(im)) s.art = art; }), PATIENCE_MS);
    s.ready = Promise.all([basic, sharp]).then(() => {});
    s.soon = () => Promise.race([s.ready, pause(RUSH_MS).then(() => basic)]);
    kept.set(key, s);
    for (const k of kept.keys()) { if (kept.size <= KEEP) break; kept.delete(k); }
    return s;
  }, [readMeta, lang]);
}
