/* WHERE A SUBTITLE FILE FITS A FILM'S SOUND: the shift (and the film speed) at which its lines are up
 * while somebody speaks. `speech` is how likely that is, one value per SPEECH_STEP seconds. */

export const SPEECH_STEP = 0.05;
export interface SpeechWindow { from: number; speech: Float32Array }
/** A line belongs at `time * rate + offset`. */
export interface SubTiming { offset: number; rate: number }
export interface SubMatch extends SubTiming { score: number; rival: number }
export type CueTime = [start: number, end: number];

/** How far off a file is looked for, either way. */
const REACH = 60;
/* A film sped up from 24 (23.976) frames a second to television's 25, or a file made for one and shown
 * over the other: 4% out, minutes by the end. */
const RATES = [1, 25 / 23.976, 23.976 / 25];
/* SURE, OR NOTHING. The best place must fit well, and clearly better than any other over 3s away. Tried on
 * two old films with 11 files from the web, 30s windows 50s apart from a random scene on, 4 to 8 of them:
 * 65 placed right (within .5s), 2 within 1.2s, 0 wrong, 27 left alone; of 132 tries with ANOTHER film's
 * file, none was taken. */
const SCORE = 0.35, LEAD = 1.35;
export const isSure = (m: SubMatch) => m.score >= SCORE && m.score >= m.rival * LEAD;

export function matchSubs(windows: SpeechWindow[], cues: CueTime[]): SubMatch {
  const L = Math.round(REACH / SPEECH_STEP), W = 2 * L + 1;
  let n = 0, sum = 0, sq = 0;
  // Running totals: how much speech there is under a line is then one subtraction, at any shift.
  const run = windows.map(({ speech }) => {
    const c = new Float64Array(speech.length + 1);
    for (let i = 0; i < speech.length; i++) { c[i + 1] = c[i] + speech[i]; sum += speech[i]; sq += speech[i] ** 2; }
    n += speech.length;
    return c;
  });
  const mean = n ? sum / n : 0, dev = n ? sq / n - mean ** 2 : 0;
  const none: SubMatch = { offset: 0, rate: 1, score: 0, rival: 0 };
  if (dev < 1e-4) return none;                      // all silence, or all talk: nothing to go by

  const all = RATES.map((rate) => {
    const under = new Float64Array(W), up = new Float64Array(W);
    windows.forEach(({ from }, w) => {
      const c = run[w], len = c.length - 1;
      let last = -Infinity;                         // lines that overlap are one line
      for (const [a, b] of cues) {
        const s = Math.max(last, Math.round((a * rate - from) / SPEECH_STEP));
        const e = Math.round((b * rate - from) / SPEECH_STEP);
        if (e > last) last = e;
        if (e <= s || e + L < 0 || s - L > len) continue;
        for (let o = 0; o < W; o++) {
          const x = Math.min(len, Math.max(0, s + o - L)), y = Math.min(len, Math.max(0, e + o - L));
          if (y > x) { under[o] += c[y] - c[x]; up[o] += y - x; }
        }
      }
    });
    // The correlation of the two, at every shift.
    return under.map((u, o) => {
      const p = up[o] / n, v = p * (1 - p);
      return v < 0.02 ? 0 : (u / n - mean * p) / Math.sqrt(v * dev);
    });
  });
  let best = 0, bi = L, br = 0;
  all.forEach((r, k) => r.forEach((x, i) => { if (x > best) { best = x; bi = i; br = k; } }));
  if (!best) return none;
  const mid = windows.reduce((a, w) => a + w.from, 0) / windows.length;
  let rival = 0;
  all.forEach((r, k) => r.forEach((x, i) => {
    if (x > rival && Math.abs((i - bi) * SPEECH_STEP + mid * (RATES[k] - RATES[br])) > 3) rival = x;
  }));
  return { offset: (bi - L) * SPEECH_STEP, rate: RATES[br], score: best, rival };
}
