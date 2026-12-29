import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FocusEvent as ReactFocusEvent, type KeyboardEvent as ReactKeyboardEvent, type MutableRefObject } from 'react';
import { keepPreviousData, useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { aheadPics } from '../lib/aheadPics';
import { gridUrl, type GridDesc } from '../lib/grid';
import { imgW } from '../lib/img';
import { openRail, setPageEntry } from '../lib/tvBar';
import { apiIdOf, useGenres, useMetaOf, usePrefetchMeta, useWarmDetail } from '../lib/queries';
import { retainImage } from '../lib/useImageReady';
import { useT, useGenre, useLang } from '../i18n/i18n';
import { useModal, openItem } from '../stores/modal';
import { useAddonSearch } from './AddonSearchRows';
import { ageOf, badgeOf, factsIn, holdFacts, known, matchOf, runOf } from '../lib/pvFacts';
import { IN_AT, IN_EASE, IN_MS, IN_PX_H, IN_PX_V, IN_SEEN_MS, IN_SLIDE_MS, OUT_LEAD, OUT_MS, WRITE_AT } from '../lib/pvMotion';
import type { MediaItem } from '../lib/types';

/* THE TV SEARCH PAGE — an on-screen keyboard at the left with the genres under it (Netflix's), and the
 * results at the right as Prime Video's TV app draws them (its search on an Android TV emulator, Nov 11):
 * the query's suggestions as a row of chips on top, then three 16:9 tiles across. With the remote on a
 * tile, the chips give way to the title's block — the Prime page's own panel (wordmark, facts, pill, three
 * lines of plot: tv.css `.pv-head`'s parts) — its picture comes up top-right, and the grid
 * drops so the row the remote is on sits on one line under them — rows above it gone.
 *
 * Nothing typed (or a genre chosen), the chips' place is the heading of what the grid shows.
 *
 * THE KEYBOARD IS OURS, NOT THE PLATFORM'S. The page used to be a text field, and a text field on a TV
 * is a negotiation with whichever IME the set ships (see lib/tvIme.ts for what it took to raise one at
 * all). Here every letter is a button the remote already knows how to walk to and press, so typing
 * works the same on every set, and the results stay on screen while the query grows.
 *
 * THE GENRES UNDER THE KEYBOARD, THE QUERY'S TITLES IN THE CHIPS. The first chip is the query itself, the
 * rest the titles it is finding. Resting on a line or a chip shows it (DWELL, the same follow-focus the
 * top bar uses), OK shows it at once — a genre's titles, or the query's results with that title moved to
 * the front — and while the remote rests, the grid dims, so a viewer can see that what is on screen is
 * about to change.
 *
 * THE PAGE OWNS ALL FOUR ARROWS. Keys, lines, chips and tiles are regular shapes, and walking them is
 * arithmetic over row and column; TvSpatialNav's geometry would answer the edges between them by
 * whichever box happens to score nearest. There is no top bar here (the user's call, Dec 30): Up from the
 * top of the keyboard or of the grid stays, and Left off the keyboard is the side rail, whose Main menu is
 * the way to the other pages. */

type Pick = { kind: 'genre' | 'title'; value: string };
const samePick = (a: Pick | null, b: Pick | null) => !!a && !!b && a.kind === b.kind && a.value === b.value;

const KEYS = ['abcdef', 'ghijkl', 'mnopqr', 'stuvwx', 'yz1234', '567890'].map((r) => r.split(''));
const LAST_ROW = KEYS.length - 1;
const COLS = 3;
/* The title's picture top-right comes once the remote has rested on a tile this long. */
const ART_REST = 300;
/* A card without its run and age holds its line of facts back for the detail, so that is asked for sooner:
   past the steps of a held key. */
const FACTS_REST = 120;
/* A held key repeats every ~30-50ms; this long without one means it was let go (a set may drop the keyup). */
const REPEAT_GONE = 150;
/* A title whose wordmark is not on its card has it in its detail, asked for at that rest. Its name in type
   waits this long for it, so it is not put up only to be swapped a moment later. */
const NAME_WAIT = 900;
const logoOf = (m: MediaItem | null | undefined) => imgW(m?.titleLogo ?? '', 'w300');
/** That picture for a title, and the tiles whose pictures are downloaded ahead with it: the next presses'
 *  first (right, down, left, up), then the ones after. */
const bigOf = (m: MediaItem | null | undefined) => imgW(m?.bgArt ?? m?.backdrop ?? '', 'w1280');
/** Tiles on screen before the remote is in the grid. */
const FIRST_TILES = COLS * 3;
const NEXT_TILES = [1, 3, -1, -3, 2, 4, 6];
/** How long the remote rests on a line before the grid follows it. The reference swaps ~600ms after. */
const DWELL = 600;
/** Letters come off the keyboard slowly enough that most of a longer wait lands after the last one. */
const TYPE_DEBOUNCE = 150;
const SUGGESTIONS = 8;
/** Results the grid wants before it stops asking for pages by itself, and how many pages it may ask. */
const FILL = COLS * 2;
const FILL_PAGES = 4;
/** Results it goes on to have in hand, once the query has stood this long. */
const AHEAD = COLS * 7;
const SETTLED_MS = 250;
/** How long a Right pressed before the results are in stays owed (see `enter`). */
const OWED_MS = 3000;
const ARROWS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

interface GridResponse { totalPages?: number; results?: MediaItem[] }

/* Same key and reader as TvCatalogRow, so a query the list is suggesting from and the grid showing it
 * are one cache entry. Previous data is held while the next arrives: typing a letter dims the old
 * results instead of blanking the grid to a spinner for every key. */
function useGridPages(desc: GridDesc | null, lang: string) {
  return useInfiniteQuery({
    queryKey: ['grid', desc, lang],
    enabled: !!desc,
    initialPageParam: 1,
    queryFn: ({ pageParam }) => api<GridResponse>(gridUrl(desc as GridDesc, pageParam as number, lang)),
    getNextPageParam: (last, _pages, lastPageParam) => {
      const tp = Math.max(1, Math.min(500, last.totalPages || 1));
      const next = (lastPageParam as number) + 1;
      return next <= tp ? next : undefined;
    },
    placeholderData: keepPreviousData,
  });
}

const sameKey = (m: MediaItem) => `${String(m.title || '').trim().toLowerCase()}|${String(m.year || '').slice(0, 4)}`;
const idOf = (m: MediaItem) => `${m.type || ''}:${m.id}`;

/** Installed add-ons' answers that the catalogue did not already return (same IMDb id, or same title and year). */
function onlyNew(all: MediaItem[], lead: MediaItem[]): MediaItem[] {
  if (!lead.length) return [];
  const have = new Set(all.map(sameKey));
  const imdbs = new Set(all.map((m) => m.imdb).filter(Boolean));
  return lead.filter((m) => m.poster && !have.has(sameKey(m)) && !(m.imdb && imdbs.has(m.imdb)) && !imdbs.has(String(m.id)));
}

/** `list` with whatever of the catalogue's `all` and the add-ons' `extra` it does not have yet added after it. */
function grow(list: MediaItem[], all: MediaItem[], extra: MediaItem[]): MediaItem[] {
  const ids = new Set(list.map(idOf));
  const exIds = new Set(extra.map(idOf));
  // A catalogue page landing after an add-on already answered with the same title adds nothing.
  const exKeys = new Set(list.filter((m) => exIds.has(idOf(m))).map(sameKey));
  const out = list.slice();
  for (const m of all) {
    if (ids.has(idOf(m)) || exKeys.has(sameKey(m))) continue;
    ids.add(idOf(m));
    out.push(m);
  }
  for (const m of onlyNew(out, extra)) {
    if (ids.has(idOf(m))) continue;
    ids.add(idOf(m));
    out.push(m);
  }
  return out.length === list.length ? list : out;
}

/* The reference's two glyphs, measured off its keyboard: space a wide, flat bracket (4:1), delete a
   solid tag pointing left with the cross cut out of it (2:1). */
const SpaceGlyph = (
  <svg className="tv-sk-space" viewBox="0 0 40 10" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="M1.2 0V8.8H38.8V0" /></svg>
);
const DeleteGlyph = (
  <svg className="tv-sk-del" viewBox="0 0 42 20" fill="currentColor" fillRule="evenodd" aria-hidden="true">
    <path d="M0 10L10 0H39.5A2.5 2.5 0 0 1 42 2.5V17.5A2.5 2.5 0 0 1 39.5 20H10Z M29.57 4.52 31.48 6.43 27.91 10 31.48 13.57 29.57 15.48 26 11.91 22.43 15.48 20.52 13.57 24.09 10 20.52 6.43 22.43 4.52 26 8.09Z" />
  </svg>
);

export default function TvSearch() {
  const t = useT();
  const genreT = useGenre();
  const { lang } = useLang();
  const openModal = useModal((s) => s.open);
  const { data: genresData } = useGenres();

  // A genre card elsewhere links here as /explore?genre=<name>: land on that genre's results.
  const [params] = useSearchParams();
  const seedGenre = params.get('genre') || '';

  const [typed, setTyped] = useState('');
  const [query, setQuery] = useState('');
  /** The line whose results the grid shows, once chosen. Typing clears it. */
  const [pick, setPick] = useState<Pick | null>(seedGenre ? { kind: 'genre', value: seedGenre } : null);
  /** The line the remote is resting on, not yet chosen. */
  const [hover, setHover] = useState<Pick | null>(null);

  useEffect(() => { if (seedGenre) setPick({ kind: 'genre', value: seedGenre }); }, [seedGenre]);
  useEffect(() => { const id = setTimeout(() => setQuery(typed.trim()), TYPE_DEBOUNCE); return () => clearTimeout(id); }, [typed]);

  const typedDesc = useMemo<GridDesc | null>(
    () => (query ? { kind: 'search', query, type: 'all', title: query } : null),
    [query],
  );
  const desc = useMemo<GridDesc>(() => {
    if (pick?.kind === 'genre') return { kind: 'filter', filters: { genre: pick.value }, title: genreT(pick.value) };
    return typedDesc ?? { kind: 'category', cat: 'trending_movie', title: t('explore.trending') };
  }, [pick, typedDesc, genreT, t]);
  /* The suggestions are the titles the TYPED query finds — not the shown one, or resting on a
     suggestion would rewrite the list under the remote. The last ones stay up while the next letter's
     load, so the list does not empty between letters; but never across a cleared query, where they
     would be some other search's. */
  const sug = useGridPages(typedDesc, lang);
  const fresh = useMemo(() => {
    if (!typedDesc || sug.isPlaceholderData) return null;
    const seen = new Set<string>();
    const out: string[] = [];
    // Every page loaded, not the first: that can be people only (see FILL in SearchGrid).
    for (const m of (sug.data?.pages ?? []).flatMap((p) => p.results ?? [])) {
      const name = String(m.title || '').trim();
      if (!name || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      out.push(name);
      if (out.length === SUGGESTIONS) break;
    }
    return out;
  }, [sug.data, sug.isPlaceholderData, typedDesc]);
  const typing = !!typed.trim();
  const lastSug = useRef<string[]>([]);
  if (!typing) lastSug.current = [];
  else if (fresh) lastSug.current = fresh;
  const list: Pick[] = (genresData?.genres ?? []).map((value) => ({ kind: 'genre' as const, value }));
  /* The first chip (value '') is the query as typed: its results with nothing moved to the front. */
  const chips: Pick[] = typing
    ? [{ kind: 'title' as const, value: '' }, ...lastSug.current.map((value) => ({ kind: 'title' as const, value }))]
    : [];

  /* A title chip is not searched for on its own: an exact title finds that title and little else, and
     a grid that shrank to one poster each time the remote passed a chip read as broken. The query's
     results stay, with that title first — while it is one of the titles they are suggesting. */
  const shown = pick && (pick.kind === 'genre' || chips.some((p) => samePick(p, pick))) ? pick : null;
  const front = shown?.kind === 'title' ? shown.value : '';
  const showChips = chips.length > 0 && shown?.kind !== 'genre';

  const { items: addonHits, searching } = useAddonSearch(desc.kind === 'search' ? desc.query : '');
  const heading = shown ? (shown.kind === 'genre' ? genreT(shown.value) : shown.value) : (typing ? typed : t('explore.trending'));

  /* ---- RESTING ON A LINE ---------------------------------------------------------------------- */
  const dwell = useRef(0);
  useEffect(() => () => window.clearTimeout(dwell.current), []);
  const rest = (p: Pick) => {
    setHover(p);
    window.clearTimeout(dwell.current);
    dwell.current = window.setTimeout(() => setPick(p), DWELL);
  };
  const choose = (p: Pick) => { window.clearTimeout(dwell.current); setPick(p); };
  const leaveLine = () => { window.clearTimeout(dwell.current); setHover(null); };
  /* Whether a line or chip is what the grid shows: the query's own chip is, while nothing else is chosen. */
  const isShown = (p: Pick) => samePick(p, shown) || (!shown && p.kind === 'title' && !p.value);
  const pending = !!hover && !isShown(hover);

  // Typing ends any rest; on a line, the remote rests again on whatever the line now says (below).
  const press = (k: string) => {
    const next = k === 'del' ? typed.slice(0, -1)
      : k === ' ' ? (typed && !typed.endsWith(' ') ? `${typed} ` : typed)
        : `${typed}${k}`.slice(0, 100);
    if (next === typed) return;
    // A new query's chips start from the first.
    chipX.current = 0;
    if (chipsInRef.current) chipsInRef.current.style.transform = '';
    setTyped(next);
    setPick(null);
    leaveLine();
  };

  /* ---- ONE WHITE BOX THAT GLIDES, OVER A COLUMN AND A GRID THAT SCROLL ----------------------------
   * The box is the focus indicator for every key, line and poster on the page: one element moved by
   * transform, so it travels from key to key, down into the list and across into the grid rather than
   * cutting — the reference's box does, and so does the top bar's pill here. It, the column's scroll
   * and the grid's are written straight to the nodes: a press re-renders nothing.
   *
   * It is placed where its target WILL be, not where it is: offsets ignore the scrolls' transforms, so
   * a press that scrolls aims the box at the scroll's end, and the box and the scroll share one clock
   * (the top bar's pill's, in tv.css), landing together. */
  const pageRef = useRef<HTMLElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLSpanElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const sgRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<HTMLSpanElement>(null);
  const chipsRef = useRef<HTMLDivElement>(null);
  const chipsInRef = useRef<HTMLDivElement>(null);
  const chipX = useRef(0);
  const grid = useRef<GridApi | null>(null);
  const kbCol = useRef(0);
  /** Where the remote last was on the page — what Left out of the grid and Down out of the bar return to. */
  const side = useRef<HTMLElement | null>(null);
  const last = useRef<HTMLElement | null>(null);

  /* Into the chips, on the one whose results are showing. False when there are none. */
  const toChip = useCallback(() => {
    const box = chipsRef.current;
    const to = box?.querySelector<HTMLElement>('.tv-sg-chip.is-on') ?? box?.querySelector<HTMLElement>('.tv-sg-chip');
    to?.focus({ preventScroll: true });
    return !!to;
  }, []);
  const keyAt = useCallback((r: number, c: number) => (
    innerRef.current?.querySelector<HTMLElement>(`.tv-sk-key[data-r="${r}"][data-c="${c}"]`) ?? null
  ), []);
  const backToSide = useCallback(() => {
    (side.current?.isConnected ? side.current : keyAt(0, 0))?.focus({ preventScroll: true });
  }, [keyAt]);
  useEffect(() => setPageEntry(() => (last.current?.isConnected ? last.current : keyAt(0, 0))), [keyAt]);

  const place = useCallback((el: HTMLElement) => {
    const page = pageRef.current;
    const ring = ringRef.current;
    const view = viewRef.current;
    const inner = innerRef.current;
    if (!page || !ring || !view || !inner) return;
    const tile = el.classList.contains('tv-sg-tile');
    const chip = el.classList.contains('tv-sg-chip');
    let scroll = 0;
    let dx = 0;
    if (tile) {
      /* With the remote in the grid, the grid has dropped to the focus line (.tv-sg.is-info): offsets
         do not see that move, so it is added here. */
      const gv = sgRef.current?.querySelector<HTMLElement>('.tv-sg-view');
      scroll = (grid.current?.y() ?? 0) - Math.max(0, (lineRef.current?.offsetTop ?? 0) - (gv?.offsetTop ?? 0));
    } else if (chip) {
      // The chips slide sideways to keep the one the remote is on inside their row.
      const box = chipsRef.current;
      const w = box?.clientWidth ?? 0;
      let sx = chipX.current;
      if (el.offsetLeft === 0) sx = 0;
      else if (el.offsetLeft + el.offsetWidth > sx + w) sx = el.offsetLeft + el.offsetWidth - w;
      else if (el.offsetLeft < sx) sx = el.offsetLeft;
      chipX.current = sx;
      if (chipsInRef.current) chipsInRef.current.style.transform = sx ? `translate3d(${-sx}px, 0, 0)` : '';
      dx = -sx;
    } else {
      /* In the list, the keyboard rolls up out of the way (its last row stays, as the reference's does)
         and the column follows the remote down from there, a whole key row or line at a time — never
         part of one left under the top edge. On the keyboard it is all the way back. */
      if (listRef.current?.contains(el)) {
        const want = Math.max(keyAt(LAST_ROW, 0)?.offsetTop ?? 0, el.offsetTop + el.offsetHeight * 3 - view.clientHeight);
        for (const s of inner.querySelectorAll<HTMLElement>('.tv-sk-key[data-c="0"], .tv-sk-item')) {
          if (s.offsetTop >= want) { scroll = s.offsetTop; break; }
        }
      }
      inner.style.transform = scroll ? `translate3d(0, ${-scroll}px, 0)` : '';
    }
    let x = dx;
    let y = -scroll;
    for (let n: HTMLElement | null = el; n && n !== page; n = n.offsetParent as HTMLElement | null) {
      x += n.offsetLeft;
      y += n.offsetTop;
    }
    ring.classList.toggle('is-tile', tile);
    ring.classList.toggle('is-chip', chip);
    ring.style.transform = `translate(${x}px, ${y}px)`;
    ring.style.width = `${el.offsetWidth}px`;
    ring.style.height = `${el.offsetHeight}px`;
    if (!ring.classList.contains('is-on')) {
      // Arriving on the page, it is placed where it lands rather than slid in from where it last was.
      ring.classList.add('is-on');
      requestAnimationFrame(() => { if (ring.classList.contains('is-on')) ring.classList.add('is-armed'); });
    }
  }, [keyAt]);

  /* ---- THE TITLE THE REMOTE IS ON: its name and facts over the grid, its picture top-right ---------- */
  /* Two blocks take turns, as the Prime page's panels do (lib/pvMotion): the one on screen fades where it is,
     and the next title, written into the other, slides in from the side the remote is going. `items`: the
     title each holds; `inAt`: when the front one comes (or came) in, Infinity until it is written; `at`: the
     tile it is for; `hidden`: the remote is not on a tile. */
  const infoRefs = useRef<(HTMLDivElement | null)[]>([null, null]);
  const info = useRef({ front: 0, items: [null, null] as (MediaItem | null)[], inAt: 0, at: -1, hidden: true });
  const writeTimer = useRef(0);
  const pendingInfo = useRef<null | (() => void)>(null);
  const repeatAt = useRef(-Infinity);
  const artRef = useRef<HTMLImageElement>(null);
  const artTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(artTimer.current), []);
  const warm = useWarmDetail();
  const prefetchMeta = usePrefetchMeta();
  const factsTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(factsTimer.current), []);
  const metaOf = useMetaOf();
  const qc = useQueryClient();
  const infoOn = useRef<MediaItem | null>(null);
  const nameTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(nameTimer.current), []);
  /* The title's block, straight into its nodes: at the press with what the card knows, and again (`late`)
     when its detail lands — the wordmark, a new season's pill, the run and the age may only be there. */
  const writeInfo = useCallback((i: number, m: MediaItem, late: boolean) => {
    const el = infoRefs.current[i];
    if (!el) return;
    info.current.items[i] = m;
    const q = (s: string) => el.querySelector<HTMLElement>(s)!;
    const d = metaOf(m);
    const held = holdFacts(q('.pv-meta'), !factsIn(m, d));   // the line comes whole (lib/pvFacts)
    const set = (s: string, text: string) => {
      const n = q(s);
      if (n.textContent === text) return;
      n.textContent = text;
      n.classList.toggle('is-late', late && !held && !!text);
    };
    const logo = q('.pv-logo') as HTMLImageElement;
    const src = logoOf(m) || imgW(d?.titleLogo ?? '', 'w300');
    if (logo.getAttribute('src') !== src) {
      logo.removeAttribute('src');                 // never the last title's over this one's words
      if (src) logo.src = src;
    }
    logo.style.display = src ? '' : 'none';
    const name = q('.pv-title');
    name.textContent = m.title ?? '';
    window.clearTimeout(nameTimer.current);
    name.style.display = !src && d ? '' : 'none';
    if (!src && !d) nameTimer.current = window.setTimeout(() => { name.style.display = ''; }, NAME_WAIT);
    const badge = badgeOf(m, d);
    set('.pv-badge', badge);
    q('.pv-tags').style.display = badge ? '' : 'none';
    set('.pv-match', matchOf(t, m.rating ?? d?.rating));
    set('.pv-genre', known(m.genre) ? genreT(known(m.genre)) : '');
    set('.pv-year', known(m.year).slice(0, 4));
    set('.pv-run', runOf(m, d));
    set('.pv-age', ageOf(m, d) || ageOf(m));
    set('.pv-synopsis', String(m.overview || d?.overview || ''));
  }, [genreT, metaOf, t]);
  useEffect(() => qc.getQueryCache().subscribe((e) => {
    if (e.type !== 'updated' || e.action.type !== 'success' || e.query.queryKey[0] !== 'meta') return;
    const m = infoOn.current;
    const I = info.current;
    // One not written yet reads it then.
    if (m && I.items[I.front] === m && metaOf(m) === e.query.state.data) writeInfo(I.front, m, true);
  }), [qc, metaOf, writeInfo]);
  const fillInfo = useCallback(() => {
    window.clearTimeout(writeTimer.current);
    // Nothing is written between a held key's steps: no text, no wordmark to fetch.
    if (pendingInfo.current && performance.now() - repeatAt.current < REPEAT_GONE) {
      writeTimer.current = window.setTimeout(fillInfo, REPEAT_GONE);
      return;
    }
    const f = pendingInfo.current;
    pendingInfo.current = null;
    f?.();
  }, []);
  useEffect(() => {
    const down = (e: KeyboardEvent) => { repeatAt.current = e.repeat ? performance.now() : -Infinity; };
    const up = () => {
      if (repeatAt.current === -Infinity) return;
      repeatAt.current = -Infinity;
      fillInfo();
    };
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    return () => {
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
      window.clearTimeout(writeTimer.current);
    };
  }, [fillInfo]);
  const infoTo = useCallback((m: MediaItem | null, at: number) => {
    const I = info.current;
    const [a, b] = infoRefs.current;
    if (!a || !b) return;
    const els = [a, b];
    const now = performance.now();
    if (m && !I.hidden && infoOn.current === m) { I.at = at; return; }
    window.clearTimeout(writeTimer.current);
    pendingInfo.current = null;
    const fadeOut = (el: HTMLElement, lead: number) => {
      el.style.transition = `opacity ${OUT_MS}ms linear ${-lead}ms, transform ${IN_SLIDE_MS}ms ${IN_EASE}`;
      el.style.opacity = '0';
    };
    if (!m) {
      if (!I.hidden) fadeOut(els[I.front], 0);
      I.hidden = true;
      return;
    }
    const enter = I.hidden;
    if (!enter && now >= I.inAt + IN_SEEN_MS) {
      fadeOut(els[I.front], OUT_LEAD);
      I.front = 1 - I.front;
    }
    const i = I.front;
    const el = els[i];
    const rows = enter ? 0 : Math.sign(Math.floor(at / COLS) - Math.floor(I.at / COLS));
    const cols = enter || rows ? 0 : Math.sign(at - I.at);
    const px = Math.min(window.innerHeight / 1080, window.innerWidth / 1920);   // tv.css --p
    I.hidden = false;
    I.at = at;
    I.inAt = Infinity;
    el.style.transition = 'none';
    el.style.opacity = '0';
    el.style.transform = `translate3d(${cols * IN_PX_H * px}px, ${rows * IN_PX_V * px}px, 0)`;
    const comeIn = () => {
      writeInfo(i, m, false);
      void getComputedStyle(el).opacity;           // where it starts from, committed
      const t0 = performance.now();
      const delay = enter ? 0 : Math.max(0, Math.round(now + IN_AT - t0));
      el.style.transition = `opacity ${IN_MS}ms linear ${delay}ms, transform ${IN_SLIDE_MS}ms ${IN_EASE} ${delay}ms`;
      el.style.opacity = '1';
      el.style.transform = 'translate3d(0, 0, 0)';
      I.inAt = t0 + delay;
    };
    if (enter) { comeIn(); return; }
    pendingInfo.current = comeIn;
    writeTimer.current = window.setTimeout(fillInfo, WRITE_AT);
  }, [fillInfo, writeInfo]);
  const showInfo = useCallback((m: MediaItem | null, at = -1) => {
    // On the section: its className never changes, so React never writes over this.
    pageRef.current?.classList.toggle('is-info', !!m);
    const art = artRef.current;
    window.clearTimeout(artTimer.current);
    window.clearTimeout(factsTimer.current);
    art?.classList.remove('rdy');
    infoTo(m, at);
    infoOn.current = m;
    if (!m || !art) { window.clearTimeout(nameTimer.current); return; }
    const src = bigOf(m);
    const near = (d: number) => bigOf(grid.current?.item(at + d));
    // On the move, no more than the next press's: the tiles coming up need the link too.
    const logos = [1, COLS, -1, -COLS].map((d) => logoOf(grid.current?.item(at + d)));
    aheadPics('search', [src, near(1), near(COLS), ...logos]);
    const askFacts = (list: (MediaItem | null | undefined)[]) =>
      prefetchMeta(list.flatMap((x) => (x && !factsIn(x) ? [{ id: apiIdOf(x), type: x.type }] : [])));
    factsTimer.current = window.setTimeout(() => askFacts([m]), FACTS_REST);
    artTimer.current = window.setTimeout(() => {
      askFacts([1, COLS, -1, -COLS].map((d) => grid.current?.item(at + d)));
      /* Rested on: the title is got ready to open, and the next presses' pictures are decoded. */
      aheadPics('search', [src, ...logos, ...NEXT_TILES.map(near)]);
      const el = document.activeElement;
      warm(m, undefined, () => document.activeElement === el);
      for (const url of [near(1), near(COLS)]) if (url) retainImage(url).decode?.().catch(() => { /* shown as it comes */ });
      if (!src) return;
      if (art.getAttribute('src') === src && art.complete) art.classList.add('rdy');
      else art.src = src;
    }, ART_REST);
  }, [infoTo, warm, prefetchMeta]);
  useEffect(() => () => aheadPics('search', []), []);

  const onPageFocus = (e: ReactFocusEvent<HTMLElement>) => {
    const el = e.target as HTMLElement;
    if (!el.matches('.tv-sk-key, .tv-sk-item, .tv-sg-chip, .tv-sg-tile')) return;
    last.current = el;
    const tile = el.classList.contains('tv-sg-tile');
    if (el.matches('.tv-sk-key, .tv-sk-item')) side.current = el;
    showInfo(tile ? grid.current?.item(Number(el.dataset.gi)) ?? null : null, tile ? Number(el.dataset.gi) : -1);
    place(el);
  };
  const onPageBlur = (e: ReactFocusEvent<HTMLElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    ringRef.current?.classList.remove('is-on', 'is-armed');
    showInfo(null);
  };
  // A window that changes size moves everything under the box.
  useEffect(() => {
    const onResize = () => {
      const a = document.activeElement as HTMLElement | null;
      if (a && pageRef.current?.contains(a)) place(a);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [place]);

  /* THE CHIPS ARE REWRITTEN UNDER THE REMOTE as the query's titles come in. A chip that now says
     something else is rested on afresh — what was being rested on is gone — and a chip that went
     altogether hands the remote to the last one left, or to the keyboard. */
  useLayoutEffect(() => {
    const a = document.activeElement as HTMLElement | null;
    if (a?.classList.contains('tv-sg-chip')) {
      const p = chips[Number(a.dataset.i)];
      if (p && !samePick(p, hover)) rest(p);
      return;
    }
    const s = last.current;
    if (!s || s.isConnected || !s.classList.contains('tv-sg-chip')) return;
    if (a && a !== document.body) return;
    leaveLine();
    const all = chipsRef.current?.querySelectorAll<HTMLElement>('.tv-sg-chip');
    (all?.length ? all[all.length - 1] : keyAt(0, 5))?.focus({ preventScroll: true });
  });

  const onColKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    /* A keyboard with letters on it — the desktop driving the TV build, or a remote's number keys —
       types straight into the query. Backspace is the delete key here, not Back: the column carries
       `data-tv-typing`, which lib/tvKeys reads. */
    if (!e.altKey && !e.ctrlKey && !e.metaKey) {
      const k = e.key === 'Backspace' ? 'del' : e.key.toLowerCase();
      if (k === 'del' || /^[a-z0-9 ]$/.test(k)) {
        e.preventDefault();
        press(k);
        return;
      }
    }
    if (!ARROWS.includes(e.key)) return;
    const el = e.target as HTMLElement;
    const isKey = el.classList.contains('tv-sk-key');
    if (!isKey && !el.classList.contains('tv-sk-item')) return;
    // Every arrow is answered here, even one that goes nowhere — see THE PAGE OWNS ALL FOUR ARROWS.
    e.preventDefault();
    e.stopPropagation();
    const go = (to: HTMLElement | null | undefined) => { to?.focus({ preventScroll: true }); };
    const line = (i: number) => listRef.current?.querySelector<HTMLElement>(`.tv-sk-item[data-i="${i}"]`);

    if (!isKey) {
      const i = Number(el.dataset.i);
      if (e.key === 'ArrowUp') go(i > 0 ? line(i - 1) : keyAt(LAST_ROW, kbCol.current));
      else if (e.key === 'ArrowDown') go(line(i + 1));
      else if (e.key === 'ArrowRight') {
        // Right off a line means "show me these": a line not yet chosen is chosen, and the remote
        // follows its results in once they arrive.
        const p = list[i];
        if (p && !samePick(p, shown)) { choose(p); grid.current?.enter(true); } else grid.current?.enter();
      }
      return;
    }
    // Space and Delete are row -1, at columns 0 and 3; each covers three columns of letters.
    const r = Number(el.dataset.r);
    const c = Number(el.dataset.c);
    if (r >= 0) kbCol.current = c;
    if (e.key === 'ArrowUp') {
      go(r < 0 ? null : r === 0 ? keyAt(-1, c < 3 ? 0 : 3) : keyAt(r - 1, c));
    } else if (e.key === 'ArrowDown') {
      if (r < 0) {
        const k = kbCol.current;
        go(keyAt(0, c === 0 ? (k < 3 ? k : 1) : (k >= 3 ? k : 4)));
      } else if (r < LAST_ROW) go(keyAt(r + 1, c));
      else go(line(0));
    } else if (e.key === 'ArrowLeft') {
      /* Off the keyboard's left edge: the side rail (TvTopNav's RAIL), on a tap. */
      if (r < 0) { if (c === 3) go(keyAt(-1, 0)); else if (!e.repeat) openRail(); } else if (c > 0) go(keyAt(r, c - 1)); else if (!e.repeat) openRail();
    } else if (r < 0 ? c === 0 : c < 5) {
      go(r < 0 ? keyAt(-1, 3) : keyAt(r, c + 1));
    } else if (!toChip()) {
      grid.current?.enter();
    }
  };

  const onChipKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!ARROWS.includes(e.key)) return;
    const el = e.target as HTMLElement;
    if (!el.classList.contains('tv-sg-chip')) return;
    e.preventDefault();
    e.stopPropagation();
    const i = Number(el.dataset.i);
    const chip = (n: number) => chipsRef.current?.querySelector<HTMLElement>(`.tv-sg-chip[data-i="${n}"]`);
    if (e.key === 'ArrowLeft') (i > 0 ? chip(i - 1) : side.current?.isConnected ? side.current : keyAt(0, 5))?.focus({ preventScroll: true });
    else if (e.key === 'ArrowRight') chip(i + 1)?.focus({ preventScroll: true });
    else if (e.key === 'ArrowDown') {
      // Down off a chip means "show me these", as Right off a genre does.
      const p = chips[i];
      if (p && !isShown(p)) { choose(p); grid.current?.enter(true); } else grid.current?.enter();
    }
  };

  const onOpen = useCallback((m: MediaItem) => openModal(openItem(m)), [openModal]);
  // Up off the grid's first row: the chips, when there are any.
  const onGridUp = useCallback(() => { toChip(); }, [toChip]);
  /* No top bar on this page (tv.css `tv-bar-off`), as on Settings. */
  useLayoutEffect(() => {
    document.body.classList.add('tv-bar-off');
    return () => document.body.classList.remove('tv-bar-off');
  }, []);

  return (
    <section className="page active tv-srch" id="explore" aria-label="Explore" ref={pageRef} onFocus={onPageFocus} onBlur={onPageBlur}>
      <span className="tv-srch-ring" ref={ringRef} aria-hidden="true" />
      <div className="tv-sk" ref={viewRef} data-tv-typing="" onKeyDown={onColKey}>
        <div className="tv-sk-in" ref={innerRef}>
          <div className="tv-sk-keys" role="group" aria-label={t('search.aria')}>
            <button type="button" className="tv-sk-key tv-sk-wide" data-r={-1} data-c={0} aria-label={t('search.key_space')} onClick={() => press(' ')}>{SpaceGlyph}</button>
            <button type="button" className="tv-sk-key tv-sk-wide" data-r={-1} data-c={3} aria-label={t('search.key_delete')} onClick={() => press('del')}>{DeleteGlyph}</button>
            {KEYS.map((row, r) => row.map((k, c) => (
              <button key={k} type="button" className="tv-sk-key" data-r={r} data-c={c} onClick={() => press(k)}>{k}</button>
            )))}
          </div>
          {list.length > 0 && (
            <div className="tv-sk-list" ref={listRef}>
              {/* Keyed by position, so a list that changes under the remote keeps its focus on the line. */}
              {list.map((p, i) => (
                <button
                  key={i}
                  type="button"
                  className={`tv-sk-item${samePick(p, shown) ? ' is-on' : ''}`}
                  data-i={i}
                  onFocus={() => rest(p)}
                  onBlur={leaveLine}
                  onClick={() => choose(p)}
                >
                  {p.kind === 'genre' ? genreT(p.value) : p.value}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="tv-sg-art" aria-hidden="true">
        <img ref={artRef} alt="" decoding="async" onLoad={(e) => e.currentTarget.classList.add('rdy')} />
      </div>
      <div className={`tv-sg${pending ? ' is-dim' : ''}`} ref={sgRef}>
        <span className="tv-sg-line" ref={lineRef} aria-hidden="true" />
        {[0, 1].map((i) => (
          <div key={i} className="tv-sg-info" ref={(el) => { infoRefs.current[i] = el; }} aria-hidden="true">
            <img className="pv-logo" alt="" decoding="async" onError={(e) => {
              /* No wordmark after all: the name in type. */
              e.currentTarget.style.display = 'none';
              (e.currentTarget.nextElementSibling as HTMLElement).style.display = '';
            }} />
            <p className="pv-title" />
            <p className="pv-meta">
              <span className="pv-match" /><span className="pv-genre" /><span className="pv-year" /><span className="pv-run" /><span className="pv-age" />
              <span className="pv-tags"><span className="pv-badge" /></span>
            </p>
            <p className="pv-synopsis" />
          </div>
        ))}
        <div className="tv-sg-top">
          {showChips ? (
            <div className="tv-sg-chips" ref={chipsRef} onKeyDown={onChipKey}>
              <div className="tv-sg-chipsin" ref={chipsInRef}>
                {/* Keyed by position, so chips that change under the remote keep its focus where it is. */}
                {chips.map((p, i) => (
                  <button
                    key={i}
                    type="button"
                    className={`tv-sg-chip${isShown(p) ? ' is-on' : ''}`}
                    data-i={i}
                    onFocus={() => rest(p)}
                    onBlur={leaveLine}
                    onClick={() => choose(p)}
                  >
                    {p.value || typed.trim()}
                  </button>
                ))}
                {searching && <span className="tv-sg-note">{t('search.addons_searching')}</span>}
              </div>
            </div>
          ) : (
            <h2 className="tv-sg-head" aria-live="polite">{heading}</h2>
          )}
        </div>
        <SearchGrid
          desc={desc}
          front={front}
          extra={addonHits}
          emptyText={desc.kind === 'search' ? t('grid.no_results', { q: desc.query }) : t('grid.no_titles')}
          onOpen={onOpen}
          onExitLeft={backToSide}
          onExitUp={onGridUp}
          apiRef={grid}
        />
      </div>
    </section>
  );
}

/* ---- THE GRID -------------------------------------------------------------------------------------- */

interface GridApi {
  /** Focus the first tile of the rows on screen — or, when the results on screen are about to be
   *  replaced (`later`: the caller has just changed them), the first new one once it lands. */
  enter(later?: boolean): void;
  /** How far the rows are scrolled — where they are going, not where they are mid-move. */
  y(): number;
  /** The title on the tile at this index. */
  item(i: number): MediaItem | null;
}

interface SearchGridProps {
  desc: GridDesc;
  /** A title to move to the front of the results. */
  front: string;
  extra: MediaItem[];
  emptyText: string;
  onOpen: (m: MediaItem) => void;
  onExitLeft: () => void;
  onExitUp: () => void;
  apiRef: MutableRefObject<GridApi | null>;
}

const SearchGrid = memo(function SearchGrid({ desc, front, extra, emptyText, onOpen, onExitLeft, onExitUp, apiRef }: SearchGridProps) {
  const t = useT();
  const { lang } = useLang();
  const q = useGridPages(desc, lang);
  // Cards with no wide picture are dropped, as on every TV row: the grid is nothing but artwork.
  const all = useMemo(() => (q.data?.pages ?? []).flatMap((p) => p.results ?? []).filter((m) => m.tileArt || m.backdrop), [q.data]);
  const stale = q.isPlaceholderData;

  /* ONE ORDER PER SET OF RESULTS, ONLY EVER ADDED TO. The catalogue's pages and the add-ons' answers land
     separately and in either order; built afresh each time, the grid moved the poster the remote was on
     whenever one landed — rows away, or out from under it altogether. So what is on screen keeps its
     place and what arrives goes after it, until the results are other ones: another query or line, or
     an add-on search that started over. Catalogue first: TMDB's first answer is the best match. */
  const kept = useRef<{ desc: GridDesc | null; front: string; extra: MediaItem[]; list: MediaItem[] }>({ desc: null, front: '', extra: [], list: [] });
  const items = useMemo(() => {
    const k = kept.current;
    if (stale) return k.list; // the last results, dimmed, until these land
    const over = k.desc !== desc || k.front !== front || extra.length < k.extra.length || (k.extra.length > 0 && extra[0] !== k.extra[0]);
    const f = front.toLowerCase();
    const first = (m: MediaItem) => String(m.title || '').trim().toLowerCase() === f;
    const base = over && f ? [...all.filter(first), ...all.filter((m) => !first(m))] : all;
    const list = grow(over ? [] : k.list, base, extra);
    kept.current = { desc, front, extra, list };
    return list;
  }, [desc, front, all, extra, stale]);
  /* Read by the page when a tile takes focus, which can happen in an effect before `apiRef` is redone
     (the owed Right below): so the items on screen are kept here as they are rendered. */
  const shownItems = useRef(items);
  shownItems.current = items;

  /* SCROLLED BY TRANSFORM, ONE ROW AT A TIME. The row the remote is on sits at the top, on the focus
     line the grid drops to (.tv-srch.is-info), with the next ones under it — Prime Video's search: the
     rows above it are gone under the title's name. A single composited move per press. */
  const rowsRef = useRef<HTMLDivElement>(null);
  const top = useRef(0);
  const y = useRef(0);
  const scrollTo = (i: number) => {
    const rows = rowsRef.current;
    if (!rows) return;
    const r = Math.floor(i / COLS);
    const anchor = r > 0 ? rows.children[r * COLS] as HTMLElement | undefined : undefined;
    y.current = anchor?.offsetTop ?? 0;
    rows.style.transform = y.current ? `translate3d(0, ${-y.current}px, 0)` : '';
    top.current = r;
  };
  /* A RIGHT PRESSED BEFORE THE RESULTS ARE IN IS OWED, NOT REFUSED. Landing in results that are about to
     be replaced would leave the remote on a tile that vanishes under it, and dropping the press made Right
     off a line do nothing whenever the line had just been chosen — which, with DWELL, is most of the time.
     So it is kept, and paid once the new results land: only if the remote is still where it pressed from. */
  const owed = useRef<{ at: number; from: Element | null } | null>(null);
  const loading = q.isLoading;
  /* A FIRST PAGE OF PEOPLE IS NOT AN EMPTY SEARCH. TMDB's search ranks people among the titles, and
     for a short prefix its first page can be people only ("brid": twenty of them, Bridgerton on the
     next), which the server drops — so the grid said "no results" halfway through a word. Short of
     two rows it asks for the next page, for a few pages at most, and reads as loading meanwhile. */
  const pages = q.data?.pages.length ?? 0;
  const filling = !stale && !!q.hasNextPage && items.length < FILL && pages < FILL_PAGES;
  useEffect(() => {
    if (filling && !q.isFetching) void q.fetchNextPage();
  }, [filling, q]);
  const waiting = !items.length && filling;
  /* AND ONCE THE LETTERS HAVE STOPPED, ENOUGH TO WALK. After the cards with no picture are dropped a first
     page is often seven to twelve titles, and a search nobody has made before takes the server a second or
     more a page: asked for only as the remote came into the grid, the third row stood bare. So pages keep
     coming until AHEAD titles are in hand past the remote (`reach`, the first tile of the furthest row it
     has been on; -1 before it comes into the grid, when a few pages are enough). */
  const [reach, setReach] = useState(-1);
  useEffect(() => { setReach(-1); }, [desc]);
  const short = !stale && !loading && !!q.hasNextPage && items.length < Math.max(0, reach) + AHEAD
    && pages < (reach < 0 ? FILL_PAGES : FILL_PAGES * 2 + reach);
  const { isFetching, fetchNextPage } = q;
  useEffect(() => {
    if (!short || isFetching) return;
    const id = window.setTimeout(() => { void fetchNextPage(); }, reach < 0 ? SETTLED_MS : 0);
    return () => window.clearTimeout(id);
  }, [short, isFetching, fetchNextPage, desc, pages, reach]);
  // A new set of results starts at the top.
  useEffect(() => {
    if (stale || loading || waiting) return;
    top.current = 0;
    y.current = 0;
    if (rowsRef.current) rowsRef.current.style.transform = '';
    const o = owed.current;
    owed.current = null;
    if (o && performance.now() - o.at < OWED_MS && document.activeElement === o.from) {
      (rowsRef.current?.children[0] as HTMLElement | undefined)?.focus({ preventScroll: true });
    }
  }, [desc, front, stale, loading, waiting]);

  useEffect(() => {
    apiRef.current = {
      enter: (later = false) => {
        if (later || stale || loading || waiting) { owed.current = { at: performance.now(), from: document.activeElement }; return; }
        (rowsRef.current?.children[top.current * COLS] as HTMLElement | undefined)?.focus({ preventScroll: true });
      },
      y: () => y.current,
      item: (i) => shownItems.current[i] ?? null,
    };
  });

  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!ARROWS.includes(e.key)) return;
    const i = Number((e.target as HTMLElement).dataset.gi);
    if (Number.isNaN(i)) return;
    e.preventDefault();
    e.stopPropagation();
    const n = items.length;
    const c = i % COLS;
    let to = -1;
    if (e.key === 'ArrowLeft') {
      if (c === 0) { onExitLeft(); return; }
      to = i - 1;
    } else if (e.key === 'ArrowRight') {
      if (c < COLS - 1 && i + 1 < n) to = i + 1;
    } else if (e.key === 'ArrowUp') {
      if (i < COLS) { onExitUp(); return; }
      to = i - COLS;
    } else if (i + COLS < n) {
      to = i + COLS;
    } else if (Math.floor(i / COLS) < Math.floor((n - 1) / COLS)) {
      to = n - 1; // the last row is short and this column is past its end
    }
    if (to < 0) return;
    // Scrolled first: the white box is aimed at where the poster is going.
    scrollTo(to);
    (rowsRef.current?.children[to] as HTMLElement | undefined)?.focus({ preventScroll: true });
  };
  /* THE PICTURES COME DOWN IN ORDER: the rows on screen, then — as those land — two rows more at a time,
     and always four past the remote. All at once, the ones on screen shared a slow link with rows nobody
     had reached; left to the browser (`lazy`), a row was asked for only once on screen, since the box
     that clips the rows hides the next one from it. */
  const [upto, setUpto] = useState(FIRST_TILES);
  const landed = useRef(new Set<string>());
  const [firstIn, setFirstIn] = useState(false);
  const onLanded = useCallback((id: string) => {
    landed.current.add(id);
    if (shownItems.current.slice(0, FIRST_TILES).every((m) => landed.current.has(idOf(m)))) setFirstIn(true);
    setUpto((u) => (shownItems.current.slice(0, u).every((m) => landed.current.has(idOf(m))) ? Math.min(u + COLS * 2, Math.max(u, shownItems.current.length)) : u));
  }, []);
  useEffect(() => { setUpto(FIRST_TILES); setFirstIn(false); }, [desc]);
  // Titles that arrive once all before them are in: nothing is left to land, so they are let in here.
  const count = items.length;
  useEffect(() => {
    if (count > upto && shownItems.current.slice(0, upto).every((m) => landed.current.has(idOf(m)))) setUpto(Math.min(upto + COLS * 2, count));
  }, [count, upto]);
  // The first screen is in: the first row's big pictures, for when the remote comes into the grid.
  useEffect(() => {
    if (firstIn && !rowsRef.current?.contains(document.activeElement)) aheadPics('search', shownItems.current.slice(0, COLS).map(bigOf));
  }, [firstIn, desc]);
  const onTile = (e: ReactFocusEvent<HTMLDivElement>) => {
    const i = Number((e.target as HTMLElement).dataset.gi);
    setUpto((u) => Math.max(u, i - (i % COLS) + COLS * 5));
    setReach((x) => Math.max(x, i - (i % COLS)));
  };

  if (loading || waiting) {
    return <div className="tv-sg-view"><span className="cat-loader" role="status" aria-label={t('grid.loading')} /></div>;
  }
  if (!items.length && !q.isFetching) {
    return <div className="tv-sg-view"><p className="tv-sg-empty">{emptyText}</p></div>;
  }
  return (
    <div className={`tv-sg-view${stale ? ' is-stale' : ''}`}>
      <div className="tv-sg-rows" ref={rowsRef} role="list" onKeyDown={onKey} onFocus={onTile}>
        {items.map((m, i) => <GridTile key={idOf(m)} item={m} index={i} load={i < upto} onLanded={onLanded} onOpen={onOpen} />)}
      </div>
    </div>
  );
});

/* One tile, drawn as the Prime page's rows draw theirs: the backdrop with the title lettered in
   (`tileArt`), else the title's backdrop. No name is laid over it (lettered art, never stamped). */
const GridTile = memo(function GridTile({ item: it, index, load, onLanded, onOpen }: { item: MediaItem; index: number; load: boolean; onLanded: (id: string) => void; onOpen: (m: MediaItem) => void }) {
  const src = imgW(it.tileArt ?? it.backdrop ?? '', 'w500');
  const asked = useRef(false);
  if (load) asked.current = true;                 // once asked for, it stays
  return (
    <button
      type="button"
      role="listitem"
      className="tv-sg-tile"
      data-gi={index}
      aria-label={it.title}
      onClick={() => onOpen(it)}
    >
      {src && asked.current && (
        <img
          className="tv-sg-pic"
          src={src}
          decoding="async"
          alt=""
          onLoad={(e) => { e.currentTarget.classList.add('rdy'); onLanded(idOf(it)); }}
          onError={() => onLanded(idOf(it))}
        />
      )}
    </button>
  );
});
