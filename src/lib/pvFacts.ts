import type { MediaItem, MetaDetail } from './types';

/* A title's facts as the Prime layout words them: on its page's panel and tiles (routes/PrimeTest), at the
   head of the title screen (DetailModal/TvDetail) and in search. */

/* '—' is the server's word for a year it does not know (once for a genre too, and still so in older watch
   histories): the word is left out. */
export const known = (v: string | number | undefined) => (v && v !== '—' ? String(v) : '');

const DAY = 864e5;
const within = (date: string | null | undefined, days: number) => {
  const at = date ? Date.parse(date) : NaN;
  return at <= Date.now() && Date.now() - at < days * DAY;
};
/* The reference's pill, on a tile and in the panel. A card knows a new film or a new show; a new season
   or episode only the title's detail knows (glance.ts's spans). */
export const badgeOf = (m: MediaItem, d?: MetaDetail) => {
  if (m.type === 'movie') return within(m.released, 45) ? 'New movie' : '';
  if (within(m.released, 60)) return 'New series';
  const last = d?.airing?.last;
  if (last && within(last.seasonStart, 30)) return last.season > 1 ? 'New season' : 'New series';
  return last && within(last.date, 7) ? 'New episode' : '';
};
/* From the title's detail, or before it lands, from the card (the home feed carries them). */
export const runOf = (m: MediaItem, d?: MetaDetail) => {
  const s = d ?? m;
  return m.type === 'movie' ? s.runtime || ''
    : s.seasons ? `${s.seasons} season${s.seasons > 1 ? 's' : ''}` : '';
};
/* The age as the reference writes it, an age and a plus. A board that rates by age keeps its number
   ("12", "12A", "16" → 12+, 16+); the US letters take the ages Prime Video gives them (its maturity
   ratings: G, TV-Y, TV-G all ages; TV-Y7, PG, TV-PG 7+; PG-13 13+; TV-14 16+; R, NC-17, TV-MA 18+). */
const US_AGE: Record<string, string> = {
  G: 'ALL', 'TV-G': 'ALL', 'TV-Y': 'ALL', U: 'ALL',
  'TV-Y7': '7+', 'TV-Y7-FV': '7+', PG: '7+', 'TV-PG': '7+',
  'PG-13': '13+', 'TV-14': '16+', R: '18+', 'NC-17': '18+', 'TV-MA': '18+',
};
export const ageOf = (m: MediaItem, d?: MetaDetail) => {
  const c = (d ? d.certification : m.certification)?.trim().toUpperCase();
  if (!c) return '';
  const n = /^\d+/.exec(c)?.[0];
  return n ? (Number(n) ? `${Number(n)}+` : 'ALL') : US_AGE[c] ?? '';
};

/* The public score as a percentage, "68% Match": the facts line's first item. '' for a title nobody has scored. */
export const matchOf = (t: (key: string, vars?: Record<string, string | number>) => string, rating?: number) =>
  (typeof rating === 'number' && rating > 0 ? t('tv.match', { n: Math.round(Math.min(10, rating) * 10) }) : '');

/* THE FACTS LINE COMES WHOLE (the user's call, Dec 30: the run and the age used to follow the rest in). A card
   that carries neither, with no detail read yet, holds its line back until the detail lands — or this long,
   for one that is slow or never comes. */
export const FACTS_WAIT = 900;
export const factsIn = (m: MediaItem, d?: MetaDetail) => !!(d || m.runtime || m.seasons || m.certification);
const waits = new WeakMap<HTMLElement, number>();
/** Holds a line of facts back, or lets it in. Answers whether it was being held until now. */
export const holdFacts = (line: HTMLElement, hold: boolean) => {
  const was = line.classList.contains('is-wait');
  window.clearTimeout(waits.get(line));
  line.classList.toggle('is-wait', hold);
  if (hold) waits.set(line, window.setTimeout(() => line.classList.remove('is-wait'), FACTS_WAIT));
  return was;
};
