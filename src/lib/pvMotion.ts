/* How a title's block gives way to the next: the Prime page's panel (routes/PrimeTest) and search's
   (components/TvSearch), the same on both. Measured against the reference. */

/* The title panel. Out: fades where it is, a frame ahead of the rows (it starts 15ms in). In: from the
   side the rows come from, easing out — a sideways press slides it sideways, Up/Down slides it
   vertically. */
export const OUT_MS = 200;
export const OUT_LEAD = 15;
export const IN_AT = 210;
export const IN_MS = 200;
export const IN_SLIDE_MS = 200;
export const IN_PX_V = 39;
export const IN_PX_H = 32;
export const IN_EASE = 'cubic-bezier(.11, .14, .26, 1)';
/* A panel this far into its in is still all but invisible (under 10%): a press then simply gives it the
   new title, as before its in. A hold steps right as each in starts, and so never has the two panels
   trade places on every step (measured: a quarter more main-thread frames through a held Down). */
export const IN_SEEN_MS = 20;
/* After a tap, the next title is written into the hidden panel this late — past the press's own frame,
   so drawing it never holds up the start of the move. */
export const WRITE_AT = 50;
