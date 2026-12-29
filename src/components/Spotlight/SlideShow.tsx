import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useGenre, useLang, useT } from '../../i18n/i18n';
import { ageOf, known, matchOf, runOf } from '../../lib/pvFacts';
import { useSlidePrep, type SlidePrep } from './slidePrep';
import type { SpotItem } from './spotData';
import '../../styles/spotlight.css';

const IS_TV = import.meta.env.MODE === 'tv';

/** A slide's stay on screen, its fade back to black, and its fade up out of it. */
const SLIDE_HOLD_MS = 6800;
const SLIDE_OUT_MS = 700;
const SLIDE_IN_MS = 950;
/** One drift lasts the slide's whole life, so the picture never stops moving while it is up. */
const SLIDE_PAN_MS = SLIDE_IN_MS + SLIDE_HOLD_MS + SLIDE_OUT_MS + 400;

export interface SlidesApi { step: (d: 1 | -1) => void; current: () => SpotItem | undefined }

const keyOf = (it: { type?: string; id?: string | number }) => `${it.type}:${it.id}`;
const reduceMotion = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/* ---- THE SLIDESHOW ------------------------------------------------------------------------------
 *
 * Post-play's second screen, and the screensaver (IdleSlideshow). One title at a time, the whole
 * screen: the picture, its wordmark, one line of facts. No row, no buttons, no dots.
 *
 * THE MOVE between two slides is through black: the words go first, then the picture fades out, then
 * the next fades up already drifting. THE DRIFT is the parallax: the picture is oversized and pans
 * across the slide's whole stay — even slides left to right with their words on the left, odd ones
 * right to left with their words on the right — while the words drift a little the other way and a
 * soft light crosses the frame faster still (web only; a moving full-screen layer is not a cost to
 * ask of a television). Everything moves by transform and opacity: the compositor's work.
 *
 * NOTHING GOES UP UNFINISHED: each slide is put together first (slidePrep). By itself the show leaves a
 * slide only once the next is ready; a press leaves at once, and the black between the two lasts until
 * the one it asked for is.
 *
 * One slide element at a time, keyed by the turn, so every arrival replays its entrance from the first
 * frame. */
export default function SlideShow(p: {
  items: SpotItem[];
  held: boolean;
  /* Post-play's remote: the slides are a stop for it, OK opens the title on screen, and the screen
   * above steps the slides (Left/Right live there). The screensaver passes none of these — any press
   * just wakes it. */
  mainRef?: RefObject<HTMLDivElement | null>;
  focused?: boolean;
  onFocus?: () => void;
  onOpen?: (it: SpotItem) => void;
  onApi?: (api: SlidesApi | null) => void;
}) {
  const { held, onOpen } = p;
  /* THE ORDER IS THE ONE IT STARTED IN. A refetch, or the film just finished joining what the viewer has
   * seen, re-made the list under a running show, and swapped the slide on screen for another. */
  const [started] = useState(p.items);
  const items = useMemo(() => {
    const now = new Map(p.items.map((it) => [keyOf(it), it]));
    return started.map((it) => now.get(keyOf(it)) ?? it);
  }, [p.items, started]);
  const n = items.length;
  const prepare = useSlidePrep();
  /** The slide up: as it was when it went up, whatever arrives for the title later. */
  const [up, setUp] = useState<{ at: number; turn: number; item: SpotItem; prep: SlidePrep } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const shown = up?.at ?? 0;
  const target = useRef(0);
  /** 'up' a slide is on screen; 'out' it is fading; 'black' waiting for the next to be ready. */
  const stage = useRef<'up' | 'out' | 'black'>('black');
  const timer = useRef(0);
  /** Counts what was asked for, so an answer for a slide the presses have passed is dropped. */
  const asked = useRef(0);

  const latest = useRef({ items, prepare });
  latest.current = { items, prepare };
  const arrive = useCallback(() => {
    stage.current = 'black';
    const mine = ++asked.current;
    const at = target.current;
    const item = latest.current.items[at];
    if (!item) return;
    const prep = latest.current.prepare(item);
    void prep.soon().then(() => {
      if (mine !== asked.current) return;
      stage.current = 'up';
      setUp((was) => ({ at, item, prep, turn: (was?.turn ?? -1) + 1 }));
      setLeaving(false);
    });
  }, []);
  // The first slide.
  useEffect(() => {
    arrive();
    const count = asked;
    return () => { count.current++; window.clearTimeout(timer.current); };
  }, [arrive]);

  /* A press during the fade-out moves where it is going, not what is fading: the next slide up is
   * wherever the presses have got to by the time the screen is black. */
  const step = useCallback((d: 1 | -1) => {
    if (n < 2) return;
    target.current = (target.current + d + n) % n;
    if (stage.current === 'black') { arrive(); return; }
    const { items: list, prepare: prep } = latest.current;
    prep(list[target.current]);   // under way while this one fades
    if (stage.current === 'out') return;
    stage.current = 'out';
    setLeaving(true);
    timer.current = window.setTimeout(arrive, reduceMotion() ? 1 : SLIDE_OUT_MS);
  }, [n, arrive]);

  // The next slide, put together while this one holds.
  useEffect(() => {
    if (up && n > 1) prepare(items[(up.at + 1) % n]);
  }, [up, items, n, prepare]);

  // On by itself, one slide every few seconds, while nobody is pressing anything.
  useEffect(() => {
    if (held || !up || n < 2 || leaving) return;
    let alive = true;
    const id = window.setTimeout(() => {
      const { items: list, prepare: prep } = latest.current;
      void prep(list[(up.at + 1) % n]).ready.then(() => { if (alive) step(1); });
    }, SLIDE_HOLD_MS);
    return () => { alive = false; window.clearTimeout(id); };
  }, [up, held, n, leaving, step]);

  const { onApi } = p;
  useEffect(() => {
    if (!onApi) return;
    onApi({ step, current: () => items[target.current] });
    return () => onApi(null);
  }, [onApi, step, items]);

  const it = items[shown];
  return (
    <div
      ref={p.mainRef}
      className={`pp-slides${p.focused ? ' is-zone' : ''}${leaving ? ' is-leaving' : ''}`}
      tabIndex={onOpen ? 0 : undefined}
      role="group"
      aria-roledescription="slideshow"
      aria-label={it?.title || ''}
      onFocus={p.onFocus}
      onClick={onOpen ? () => { const cur = items[target.current]; if (cur) onOpen(cur); } : undefined}
      style={{ ['--pan' as string]: `${SLIDE_PAN_MS}ms`, ['--fadein' as string]: `${SLIDE_IN_MS}ms` }}
    >
      {up && <Slide key={up.turn} item={up.item} prep={up.prep} side={up.turn % 2 === 0 ? 'l' : 'r'} />}
    </div>
  );
}

/** One slide: the drifting picture, its wordmark, and the line of facts every title page has:
 *  72% Match   Music   2026   1h 45m   [18+] */
function Slide({ item, prep, side }: { item: SpotItem; prep: SlidePrep; side: 'l' | 'r' }) {
  const genre = useGenre();
  const t = useT();
  const { lang } = useLang();
  // Read once: a slide does not change while it is up.
  const [{ art, logo, meta }] = useState(() => ({ ...prep }));
  const seasons = item.type === 'movie' ? 0 : meta?.seasons ?? item.seasons ?? 0;
  const facts = [
    ['match', matchOf(t, item.rating ?? meta?.rating)],
    ['genre', genre(known(item.genres?.[0] || item.genre || meta?.genre?.[0]))],
    ['year', known(item.year || meta?.year)],
    ['run', seasons && lang !== 'en'
      ? (seasons === 1 ? t('modal.season_one') : t('modal.seasons_count', { n: seasons }))
      : runOf(item, meta)],
    ['age', ageOf(item, meta)],
  ].filter(([, text]) => text);
  return (
    <div className={`pp-slide side-${side}`}>
      <div className="pp-slide-pan">
        <img className="pp-slide-art" src={art || undefined} alt="" decoding="async" />
      </div>
      {!IS_TV && <div className="pp-slide-light" aria-hidden="true" />}
      <div className="pp-slide-shade" aria-hidden="true" />
      <div className="pp-slide-copy">
        <div className="pp-slide-name">
          {logo
            ? <img className="pp-slide-logo" src={logo} alt={item.title || ''} decoding="sync" />
            : <div className="pp-slide-title">{item.title}</div>}
        </div>
        {facts.length > 0 && <div className="pp-slide-facts">{facts.map(([k, text]) => <span key={k} className={`is-${k}`}>{text}</span>)}</div>}
      </div>
    </div>
  );
}
