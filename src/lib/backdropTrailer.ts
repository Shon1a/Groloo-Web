/* The trailer the Prime page carries on under a title screen opened from it (routes/PrimeTest), and how that
   screen ends it (DetailModal/TvDetail). */
let stop: (() => void) | null = null;

export function setBackdropTrailer(fn: () => void): () => void {
  stop = fn;
  return () => { if (stop === fn) stop = null; };
}

export function stopBackdropTrailer(): void { stop?.(); }
