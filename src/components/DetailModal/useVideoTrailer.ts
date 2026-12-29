import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { trailerLog } from '../../lib/trailerLog';
import type { TrailerLoad } from '../../lib/trailerSpeed';
import { useT } from '../../i18n/i18n';
import { claimPreviewSlot, releasePreviewSlot } from '../../lib/tvPreviewPolicy';
import { acquirePreview, releasePreview, sharedPreviewEnabled } from '../../lib/tvPreviewElement';

/** Distinguishes concurrent callers in the preview register. Module scope, not a hook — two rows
 *  rendering in the same pass must not be handed the same id. */
let slotSeq = 0;

/* THE SAME JOB AS useTrailer, WITHOUT YOUTUBE — a trailer that is a plain video FILE.
 *
 * It sits next to useTrailer because the two are alternatives for one surface and a reader
 * comparing them should not have to go looking; the TV row billboard (TvSpotlight) picks
 * between them per title. IMDb serves its trailers as ordinary progressive MP4s, which our
 * backend resolves at /api/imdb-trailer/:imdb — when a title has one the billboard plays it
 * here, and only falls back to the embed when it does not.
 *
 * WHY IT IS WORTH A SECOND ENGINE. Almost everything awkward in useTrailer is the price of
 * driving a cross-origin player we do not own: the postMessage handshake, `listening` /
 * `infoDelivery` / `onStateChange`, revealing only on a state the embed reports, and above all
 * waiting ~4.8 SECONDS OF PLAYBACK for YouTube's centre pause glyph to fade — an eternity on a
 * shelf, and unreachable by any crop because it is drawn inside the player. A <video> we own
 * has no glyph, no branding, no ads and no region gate. So the reveal here is not a workaround
 * with a number tuned off real frames; it is just "the picture has started", and the preview
 * opens roughly four and a half seconds sooner.
 *
 * It keeps useTrailer's contract deliberately — same argument order, same {muted, toggleMute},
 * same `has-trailer` on the hero, same reveal-late/tear-down-clean shape — so the caller
 * chooses an engine and changes nothing else. */

/** Seconds of ACTUAL playback before the video is faded up over the artwork. Playback time, not
 *  wall clock, for the reason spelled out in useTrailer: a set that is still buffering must wait
 *  rather than reveal a frozen frame.
 *
 *  AS SMALL AS THE MECHANISM ALLOWS, and 0.3 was three times too big. The watcher below runs on
 *  `requestVideoFrameCallback`, which fires once per PRESENTED frame — so the frame that latches
 *  `origin` has already been painted, and everything after it is proof the picture is moving.
 *  There is no black frame left to outlast by then; the only thing 0.3 bought was ~300ms of
 *  poster after the trailer was demonstrably running. 0.08 is two frames at 25fps, which is
 *  still "it moved" and no longer a wait anybody can see. Measured on a real row: reveal landed
 *  380ms after the first painted frame at 0.3, and 60ms at this value. */
const REVEAL_AT = 0.08;
/** Longest we wait on playback time before showing the video anyway — `currentTime` is not a
 *  contract, and a video that plays but never reports one must not stay invisible forever. */
const REVEAL_FALLBACK = 6000;
/** The same for one that has been running through its hold (`rollInHold`): it has had its time. */
const ROLL_FALLBACK = 400;

/* ---- WHERE A PREVIEW SHOULD START, WHICH IS NOT AT THE BEGINNING --------------------------
 *
 * NOBODY CALLS THIS RIGHT NOW, and that is a decision rather than rot. Everything below is still
 * true about WHICH second of a trailer is worth showing; what it left out is what the seek costs
 * to get there. Measured on the TV row: starting at byte zero puts a frame on screen ~0.4s after
 * the file's index arrives, while seeking a third of the way into a 60 MB MP4 takes ~2.5s — the
 * decoder needs the range at that offset and enough past it to decode, and no amount of picking
 * the moment well survives the viewer having moved on. The shelf chose the wait over the logos
 * (see the note at its `startAt` in TvSpotlight). Kept, documented and one line from coming back.
 *
 * A shelf preview is a handful of seconds long, and the first handful of seconds of a trailer is
 * the worst part of it: distributor logos, a certification card, and — reported from a real set,
 * on Spider-Man: Brand New Day — a franchise RECAP. That trailer spends its first fifty seconds
 * on footage from the previous films, so the billboard for a 2026 release played scenes from
 * 2017 and the viewer, quite reasonably, called it the wrong trailer. It was not: it was the
 * right trailer, seen only for the part that is about other films. The same shape, less
 * dramatically, is why a billboard used to open on a full-screen Universal logo.
 *
 * So the preview starts a third of the way in, where a trailer is reliably showing the film it
 * is selling and is still well short of the title card it ends on. That is a heuristic and it is
 * worth being honest about the failure mode: nothing here can see the picture (the video is
 * cross-origin, so a canvas read is out), so a start can land on a cut or a dark frame. Landing
 * mid-scene occasionally is a far better average than opening on a logo every time.
 *
 * The floor matters more than the fraction for short videos: a 30-second teaser has no recap to
 * skip but it still opens on a logo, and 8 seconds clears one without eating a teaser whole. */
const START_FRACTION = 0.35;
const MIN_START = 8;
/** Where to begin a trailer of `runtime` seconds. 0 when the runtime is unknown or too short to
 *  have anything worth skipping — in which case the beginning is all there is. */
export function trailerStartOffset(runtime?: number | null): number {
  if (typeof runtime !== 'number' || !Number.isFinite(runtime) || runtime < 25) return 0;
  return Math.max(MIN_START, Math.round(runtime * START_FRACTION));
}

/* THE OFFSET THE SHELF ACTUALLY USES, AND WHY IT IS A SMALL FIXED ONE.
 *
 * Everything above is about the best-chosen second of a trailer; this is about the cheapest
 * second that is still past the intro. The two are different problems because the cost of a seek
 * is not flat — it is a function of how far into the file the byte range sits. A third of the way
 * into a 60 MB MP4 is a range the browser has not begun fetching and will not have for seconds
 * (measured ~2.5s on the row); ten seconds in is a range that is usually ALREADY ARRIVING by the
 * time metadata has parsed, because it is a few hundred KB from the start of the same sequential
 * download. So the deep seek is bought at a price nobody wants to pay and this one is close to
 * free — the same mechanism, on the flat part of its curve.
 *
 * What ten seconds buys: distributor logos and the certification card, which is what opens
 * essentially every trailer and was the complaint that started this. What it does NOT buy is the
 * franchise recap described above — fifty seconds of it on Spider-Man: Brand New Day — and that
 * is the honest limit of the compromise. Skipping those means the deep seek, and the deep seek
 * means a preview that arrives after the viewer has moved on. */
/* 7 — PAST THE BANNERS, AND CHOSEN AGAINST THE COST OF GETTING THERE.
 *
 * THIS NUMBER HAS BEEN 10, THEN 0, AND IS NOW 7, so the whole trade is worth having in one place.
 *
 *   THE COST OF A LARGE OFFSET IS A TELEVISION-ONLY COST. The file is a progressive MP4 fetched
 *   sequentially, so a frame at N seconds cannot be presented until roughly N seconds of it have
 *   arrived. On a PC that is instant and the offset looks free; on the set it is the difference
 *   the user reported — the same build, visibly slower to start on the television. That is why 10
 *   went to 0.
 *
 *   THE COST OF ZERO IS WHAT THE OFFSET EXISTED FOR. A trailer opens on a distributor logo and
 *   often a certification card, so the shelf opened on a banner every single time.
 *
 * 7 IS THE COMPROMISE, and two things have made it much cheaper than the old 10 was. The shelf now
 * caps its rendition at 720p, roughly halving the bytes per second of video, and 7 is under the
 * CHEAP_SEEK_MAX below, so `preload: 'auto'` is kept and the seek lands inside a download that is
 * already running rather than provoking a fresh range request. So the wait is for ~7 seconds of a
 * 720p file, not ~10 of a 1080p one — a little over a third of what it was.
 *
 * IT IS STILL NOT FREE, and if the preview again feels slow to appear this is the first thing to
 * lower: it is the only remaining term that scales with the network. The banner is the thing being
 * bought with it. */
export const INTRO_SKIP = 7;
/* Below this, `preload: 'auto'` is the right call — the seek target is inside the bytes an eager
 * preload was fetching anyway, so eagerness pays for the seek instead of being thrown away by it.
 * Above it, 'auto' would download a run of file we are about to abandon (see `preload` below). */
const CHEAP_SEEK_MAX = 15;

/* ---- CHOOSING A RENDITION, FROM THE SIZE IT IS ACTUALLY PAINTED AT ------------------------
 *
 * The backend picks a sensible default (720p) knowing nothing about the screen. That is right
 * for a television and wrong for everything else, because the number that matters is not the
 * panel's resolution — it is the box the video is painted into, times the crop magnifying it.
 * Measured on the TV billboard: 676 CSS px wide at 1920, times the 1.35 crop, is 912. A
 * 1280-wide 720p file covers that with room to spare, and 1080p would be 2.1x oversampled —
 * bought and thrown away. Decided here, where the box can actually be measured.
 *
 * DEVICE PIXEL RATIO USED TO BE IN THAT SUM AND HAS BEEN TAKEN OUT. It is right for a canvas and
 * wrong for a video, and on this television it quietly defeated the whole function: the shelf's
 * billboard is nearer 977 CSS px, and at the dpr the set reports the requirement came out around
 * 2600 — wider than any rendition offered, so the picker fell through to "the best there is" and
 * every preview fetched the 1080p file. A preview is decoration in a sub-1000px box; the bytes
 * bought nothing visible and cost the one thing it cannot afford, which is time to first frame.
 * Callers that genuinely want every pixel say so with `maxRenditionPx` left unset — the detail
 * sheet, where the video IS the content — and the shelf caps itself.
 *
 * IMDb'S LABELS ARE NOT MEASUREMENTS, and that is the trap this has to survive. Probed against
 * real files: The Odyssey's '480p' is a true 854x480, but The Shawshank Redemption's '480p' is
 * 640x360 and its 'SD' is 480x270. Old catalogue, legacy encodes, generous labels. So a label
 * is treated as an upper bound on what a file might be, never as a promise — hence the floor
 * below rather than a tight "smallest that fits" fit.
 *
 * THE FLOOR IS THE WHOLE SAFETY ARGUMENT. Never drop below 720p when a 720p exists, even when
 * arithmetic says something smaller would do. It keeps every screen at least as sharp as it was
 * before this function existed, so the only thing this can do is improve a picture — and it
 * costs nothing on a TV, where 720p is what would have been chosen anyway. */
const SAFE_FLOOR = '720p';
/** Nominal pixel width of an IMDb rendition label. Unknown labels sort last. */
function labelWidth(label: string): number {
  const p = /^(\d+)p$/.exec(label);
  if (p) return Math.round((parseInt(p[1], 10) * 16) / 9);
  if (label === 'SD') return 640;
  return 0;
}

/** Pick the rendition to play for a box needing `neededPx` device pixels of width. */
export /* ASKED ONCE PER PAGE, NOT ONCE PER PREVIEW. This built a throwaway <video> on every call — a
 * second media element created and dropped inside the same keypress already paying to mount the
 * real one. The answer is a property of the engine and cannot change while the app runs.
 * (Unmeasured on its own; it is strictly less work rather than a tuning choice.) */
let hlsAnswer: boolean | null = null;
function hlsSupported(): boolean {
  if (hlsAnswer === null) {
    hlsAnswer = typeof document !== 'undefined'
      && !!document.createElement('video').canPlayType('application/vnd.apple.mpegurl');
  }
  return hlsAnswer;
}

function pickTrailerRendition(
  urls: Record<string, string> | undefined,
  neededPx: number,
  fallback?: string,
  ceilingPx = Infinity,
): string | undefined {
  if (!urls) return fallback;
  /* AUTO is an HLS playlist, not a file. A <video> plays it natively on the TV platforms and on
   * Safari, and not at all in Chrome — so it is only ever a candidate where the browser says it
   * can, and even then only as a last resort behind every progressive rendition. */
  const canHls = hlsSupported();
  let ladder = Object.keys(urls)
    .filter((l) => l !== 'AUTO' && labelWidth(l) > 0)
    .sort((a, b) => labelWidth(a) - labelWidth(b));
  /* A CAP IS A CEILING, NOT A HINT. "The smallest rendition that covers the box" could still pass the
   * cap when the one under it was missing — a trailer offered in 720p and 2160p, asked for 1080p, got
   * the 4K file. Above the ceiling only when there is nothing at or under it. */
  if (Number.isFinite(ceilingPx)) {
    const under = ladder.filter((l) => labelWidth(l) <= ceilingPx);
    if (under.length) ladder = under;
  }
  if (!ladder.length) return (canHls && urls.AUTO) || fallback;

  const floorAt = ladder.indexOf(SAFE_FLOOR);
  const enough = ladder.findIndex((l) => labelWidth(l) >= neededPx);
  // No rendition is big enough → the best there is. Otherwise the smallest that covers the box,
  // never below the floor.
  const at = enough === -1 ? ladder.length - 1 : Math.max(enough, floorAt);
  return urls[ladder[at]] || fallback;
}

export interface VideoTrailerOptions {
  /** ms the src must stay put before the element is created at all. */
  mountDelay?: number;
  /** Seconds of playback before the reveal. Defaults to REVEAL_AT. */
  revealAt?: number;
  /** Seconds into the trailer to begin at — see trailerStartOffset. 0 / omitted starts at the top. */
  startAt?: number;
  /** Every rendition the backend offered, by IMDb's label. Given these, the engine measures the
   *  box and upgrades `src` to the right one — see pickTrailerRendition. */
  renditions?: Record<string, string>;
  /** How much CSS magnifies the video over its box (the billboard's crop is 1.35). Multiplies
   *  the measured width, because a cropped video is sampled at more than its box's worth. */
  cropScale?: number;
  /** Fill the box as if the PICTURE were this wide. 2.39 pushes a scope trailer's bands (pixels IMDb
   *  bakes into its 16:9 file, which no object-fit reaches) out of a box of any shape, by only as much
   *  as that box needs: a phone's 16:9 band is magnified 1.34x, the wider desktop hero ~1.2x. Laid out
   *  the same way as `cropScale` (see `place`). */
  coverAspect?: number;
  /** Hard ceiling, in CSS pixels, on the rendition width this surface will ask for. A preview that
   *  starts sooner beats a preview that is sharper, so the row billboard caps itself at 720p's
   *  1280 rather than pulling a 1080p file it cannot show the benefit of. Unset means no ceiling,
   *  which is what the detail sheet wants — there the video IS the content. */
  maxRenditionPx?: number;
  /* Called when this engine cannot deliver — a decode error, a refused autoplay, a link that
   * 403s because its signature has expired. The billboard uses it to fall back to the YouTube
   * embed for that title, so a dead IMDb link costs a beat rather than the preview. */
  onFail?: () => void;
  /* CALLER-OWNED SOUND, for a surface where mute outlives the trailer that is playing.
   *
   * The modal does not pass it and does not need to: one trailer, one mute button beside it, and
   * the engine's own `muted` state is the whole story. The TV shelf is the other case — the red
   * button toggles sound for the PREVIEW, not for a title, so it has to survive the walk to the
   * next card, which tears this engine down and builds a new one. State that lives inside the
   * engine cannot do that, so when this is supplied the engine follows it instead and `muted` is
   * just a mirror.
   *
   * Applied AFTER playback has started, never before: `play()` is only permitted on a muted
   * element without user activation, so a video that mounted unmuted would be refused outright
   * and `onFail` would throw away a perfectly good trailer over its volume. */
  sound?: boolean;
  /** When the picture is revealed with sound on, the volume rises from silence over this many ms
   *  instead of arriving at full — post-play's trailers fade in AND out (see `fadeOutSound`). */
  fadeSoundMs?: number;
  /** Ask for this rendition width whatever the box measures (still under `maxRenditionPx`): a surface
   *  whose video IS the screen wants the best there is up to its cap, not what the box arithmetic
   *  happens to come to on a smaller window. */
  targetRenditionPx?: number;
  /** A new value starts the trailer over even when `src` is the same string — post-play hands the
   *  stage from one title to the next, and two titles can share a trailer file. */
  restartKey?: string;
  /** Hold the start back this many ms from the element's mount — the TV's "Trailer starts in 3, 2, 1"
   *  (TrailerSoon). The file loads meanwhile but does not play, and `trailer-soon` sits on the hero
   *  from the mount until the reveal. */
  holdMs?: number;
  /** Let it run, silent and unseen, through the hold rather than wait paused: a television's player
   *  takes 0.5-1.5s from play() to a moving picture (measured on an LG, 2026-12-29), and this way that
   *  is spent before the cue. The viewer joins it a moment further in. */
  rollInHold?: boolean;
  /** Told `true` at the reveal and `false` when a revealed trailer goes — the TV's red-button guide
   *  (lib/tvSoundHint.ts) hangs off it. */
  onShown?: (shown: boolean) => void;
  /** Told once how long the file took from the mount to be ready to play at `startAt` — or, with
   *  `ready` false, how long it had been loading when it was taken away (lib/trailerSpeed). */
  onLoad?: (load: TrailerLoad) => void;
  /** Give the decoder back only once the remote is still, not inside the press's own movement. */
  calmRelease?: boolean;
}

/* ---- A VOLUME RAMP -------------------------------------------------------------------------------
 * Linear, in small steps on a timer: `volume` is a property of the media element, not something the
 * renderer draws, so this costs nothing per frame and needs no animation clock. One ramp per element
 * at a time — a new one (a fade-out arriving during the fade-in) takes over from wherever the volume
 * has got to. */
const ramps = new WeakMap<HTMLVideoElement, number>();
function rampVolume(v: HTMLVideoElement, to: number, ms: number): void {
  const prev = ramps.get(v);
  if (prev) window.clearInterval(prev);
  const from = v.volume;
  if (ms <= 0 || from === to) { v.volume = to; ramps.delete(v); return; }
  const t0 = performance.now();
  const id = window.setInterval(() => {
    const k = Math.min(1, (performance.now() - t0) / ms);
    try { v.volume = Math.max(0, Math.min(1, from + (to - from) * k)); } catch { /* a set that refuses volume */ }
    if (k >= 1) { window.clearInterval(id); ramps.delete(v); }
  }, 40);
  ramps.set(v, id);
}

/* THE ROW OWNS ITS PREVIEW OUTRIGHT. There was briefly a `detach` here — an escape hatch that
 * released the playing element to another owner, so the TV title screen could adopt the billboard's
 * trailer and grow it to full screen. That feature was removed; the account of it is at the head of
 * TvDetail.tsx. What matters here is that nothing takes an element away from this engine any more,
 * so "created on `src`, torn down on `src`" is the whole of its lifetime again, with no second
 * owner and no guard against one. */

export function useVideoTrailer(
  slotRef: RefObject<HTMLDivElement | null>,
  heroRef: RefObject<HTMLElement | null>,
  src: string | undefined,
  title: string,
  opts?: VideoTrailerOptions,
) {
  const t = useT();
  const mountDelay = opts?.mountDelay ?? 0;
  const restartKey = opts?.restartKey;
  const revealAt = opts?.revealAt ?? REVEAL_AT;
  const startAt = opts?.startAt ?? 0;
  const holdMs = opts?.holdMs ?? 0;
  const roll = !!opts?.rollInHold;
  const [muted, setMuted] = useState(true);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const muteFnRef = useRef<((m: boolean) => void) | null>(null);
  const revealed = useRef(false);
  // Latest title/callback without re-running the mount effect — which would restart the video.
  const titleRef = useRef(title);
  titleRef.current = title;
  const onFailRef = useRef(opts?.onFail);
  onFailRef.current = opts?.onFail;
  const onShownRef = useRef(opts?.onShown);
  onShownRef.current = opts?.onShown;
  const onLoadRef = useRef(opts?.onLoad);
  onLoadRef.current = opts?.onLoad;
  const calm = !!opts?.calmRelease;
  /* Takes the mounted trailer away, now, without a render: see `leave`. */
  const leaveRef = useRef<(() => void) | null>(null);
  /* Held in a ref, not read from `opts` inside the effect: the renditions arrive in a fresh
   * object on every render, and the effect deliberately runs only when `src` changes (anything
   * else would restart the video). The ref keeps the two in step without widening the deps. */
  const renditionsRef = useRef(opts?.renditions);
  renditionsRef.current = opts?.renditions;
  const cropScale = opts?.cropScale ?? 1;
  const coverAspect = opts?.coverAspect ?? 0;
  /* A caller that names a crop gets it LAID OUT, not transformed — see `place` in the mount. */
  const layoutCrop = opts?.cropScale !== undefined || coverAspect > 0;
  const maxRendition = opts?.maxRenditionPx ?? Infinity;
  const targetRendition = opts?.targetRenditionPx;
  /* Read through a ref inside the mount effect for the same reason as the renditions above: the
   * effect runs on `src` alone, and a preview that restarted because someone pressed the red
   * button would defeat the point of the button. */
  const soundOpt = opts?.sound;
  const soundRef = useRef(!!soundOpt);
  soundRef.current = !!soundOpt;
  const fadeSoundRef = useRef(opts?.fadeSoundMs ?? 0);
  fadeSoundRef.current = opts?.fadeSoundMs ?? 0;
  /* This hook's identity in the one-pipeline-at-a-time register (lib/tvPreviewPolicy.ts). Every
   * caller of this hook mounts a real media pipeline, so every caller has to be counted — the row
   * preview and the detail sheet's trailer must not both hold a decoder. */
  const slotIdRef = useRef('');
  if (!slotIdRef.current) slotIdRef.current = `trailer-${++slotSeq}`;

  useEffect(() => {
    const slot = slotRef.current, hero = heroRef.current;
    revealed.current = false;
    // The element below always STARTS muted whatever the caller wants (autoplay policy); this is
    // the intent, which `start` applies once the file is actually running.
    setMuted(!soundRef.current);
    muteFnRef.current = null;
    hero?.classList.remove('has-trailer', 'trailer-soon');
    videoRef.current = null;
    if (!src || !slot) return;

    /* No low-power gate here, and that is not an oversight. useTrailer skips the embed on weak
     * hardware because an autoplaying YouTube player is the heaviest thing on the screen; a
     * muted <video> at the rendition the billboard actually paints is a fraction of that, and
     * the caller that uses this engine (the TV) opts out of the gate anyway and offers the
     * viewer a switch instead. */

    let el: HTMLVideoElement | null = null;
    let revealTimer = 0;
    let holdTimer = 0;
    let done = false;   // teardown is reachable from several events; only run it once

    /* Set when this mount is using the ONE shared element rather than one of its own. Read by both
     * teardown paths, which must not destroy an element other rows are going to reuse. */
    let usedShared = false;
    /* Set by the mount so the effect cleanup — which lives outside that closure and can only see
     * `el` — can still take this row's listeners off a SHARED element. Without it the one element
     * would accumulate a full set of handlers for every row ever focused. */
    let detachListeners: (() => void) | null = null;
    /* When the file began loading; 0 before that and once `onLoad` has been told. */
    let loadFrom = 0;
    let openedMs = 0;
    let loadPx = 0;
    const loaded = (ready: boolean) => {
      if (!loadFrom) return;
      const ms = performance.now() - loadFrom;
      loadFrom = 0;
      onLoadRef.current?.({ ms, openedMs, px: loadPx, ready });
    };
    /* Re-runs `place` when the slot changes size (a card that grows, a resize). */
    let resizeObs: ResizeObserver | null = null;

    const mountTimer = window.setTimeout(() => {
      /* THE RENDITION IS PICKED FIRST, because the shared element wants its `src` at acquire time
       * and both paths need the same answer. Measured HERE rather than at render, because here the
       * billboard is laid out and its box is a fact. */
      const boxPx0 = (hero?.clientWidth || slot.clientWidth || 0);
      /* ---- devicePixelRatio IS NOT PART OF THIS SUM, AND TAKING IT OUT IS THE POINT ------------
       *
       * It used to be, by analogy with sizing a canvas. The analogy is wrong for video and it cost
       * the row preview its start time: the billboard is ~977 CSS px, the crop is 1.35, and the TV
       * reports a dpr of 2 or more — so `needed` came out around 2600px, no rendition is that wide,
       * the picker fell through to "the best there is", and every preview downloaded the 1080p file.
       *
       * A preview is decoration playing in a box under a thousand pixels wide, and video upscaling
       * is nothing like as visible as bitmap upscaling. What the extra bytes DO buy is a later
       * first frame, which is the one thing this surface cannot afford — it is already behind a
       * dwell, and the viewer is looking at a still picture waiting for it.
       *
       * So the box is measured in CSS pixels and `maxRenditionPx` lets a caller cap it outright.
       * SAFE_FLOOR still applies underneath, so this can never pick something genuinely soft. */
      const coverMag = coverAspect && slot.clientWidth ? Math.max(1, (slot.clientHeight * coverAspect) / slot.clientWidth) : 1;
      const needed0 = Math.round(Math.min(targetRendition ?? boxPx0 * cropScale * coverMag, maxRendition));
      const chosen0 = (boxPx0 > 0 || targetRendition
        ? pickTrailerRendition(renditionsRef.current, needed0, src, maxRendition)
        : src) || src;
      loadPx = labelWidth(Object.entries(renditionsRef.current ?? {}).find(([, u]) => u === chosen0)?.[0] ?? '');

      let v: HTMLVideoElement;
      if (sharedPreviewEnabled()) {
        /* ONE ELEMENT FOR THE WHOLE APP. Re-parenting it and swapping a src reuses the decoder;
         * building a new element allocates a pipeline, which is the cost this arm exists to remove.
         * A refusal means another surface genuinely holds it and has not released. */
        const got = acquirePreview(slotIdRef.current, slot, chosen0);
        if (!got) return;
        v = got;
        usedShared = true;
      } else {
        /* ONE DECODER ON THE SCREEN. Claiming forces any teardown that was merely SCHEDULED to run
         * right now, synchronously — deferring a release is only safe while nothing else wants the
         * pipeline, and the moment something does, "late" is worse than "on the keypress frame". */
        if (!claimPreviewSlot(slotIdRef.current)) return;
        v = document.createElement('video');
      }
      el = v;
      /* BOTH THE PROPERTY AND THE ATTRIBUTE for muted/playsinline. The property is what the
       * autoplay policy reads at play() time; the attribute is what some TV browsers read when
       * they decide whether the element may start at all, and setting only one of them is the
       * classic way to get a promise rejection on a set that would otherwise have played. */
      if (!usedShared) {
        v.muted = true; v.defaultMuted = true; v.setAttribute('muted', '');
        v.playsInline = true; v.setAttribute('playsinline', '');
      }
      /* THE COUNTDOWN (`holdMs`): the file loads from here but plays only once the hold is up — an
       * autoplaying element would start under the count. Set on the shared element too, every time. */
      v.autoplay = !holdMs || roll;
      const playAt = performance.now() + holdMs;
      if (holdMs) hero?.classList.add('trailer-soon');
      /* 'metadata' ONLY FOR A SEEK DEEP ENOUGH TO WASTE IT. `auto` starts pulling the file from
       * byte one the moment the src is set; when we are about to jump a third of the way in, all
       * of that is thrown away, so fetching the index first and letting the seek issue the range
       * request it actually needs is both faster to first frame and less of a TV's bandwidth.
       *
       * A SHORT SKIP IS THE OPPOSITE CASE and wants `auto` exactly as much as starting at zero
       * does: ten seconds in is a few hundred KB into the same sequential download, so the eager
       * fetch is not wasted — it is what makes the seek land in already-buffered bytes rather than
       * in a fresh range request. Gating on `startAt > 0` here would have quietly handed the cheap
       * offset the expensive offset's bandwidth profile. */
      v.preload = startAt > CHEAP_SEEK_MAX ? 'metadata' : 'auto';
      if (!usedShared) {
        v.controls = false;
        v.setAttribute('disablepictureinpicture', '');
        v.setAttribute('disableremoteplayback', '');
        v.tabIndex = -1;
        v.setAttribute('aria-hidden', 'true');
      }
      v.title = t('modal.trailer_title', { title: titleRef.current || '' });
      /* Measured HERE rather than at render, because here the billboard is laid out and its box
       * is a fact. `hero` is the element the video is painted behind, so its width is the box;
       * the slot is the same size and stands in if the caller gave no hero. */
      // No crossOrigin: we only ever paint this, never read its pixels, and asking for CORS
      // would make the CDN's answer to a preflight our problem for no gain.
      if (!usedShared) {
        v.src = chosen0;
        slot.appendChild(v);
      }
      videoRef.current = v;
      muteFnRef.current = (m: boolean) => { v.muted = m; if (!m) v.volume = 1; };

      /* ---- THE CROP IS LAID OUT, NOT TRANSFORMED --------------------------------------------------
       * The crop used to be `object-fit: cover` plus `transform: scale(crop)` in tv.css, and on the
       * television the black bands it exists to remove were still there, top and bottom. Exactly the
       * picture of the transform not reaching the video: cover alone fills the width of a box wider
       * than 16:9, and the band baked into a scope trailer's 16:9 file survives inside it. A set is
       * free to hand video to its own media pipeline, which positions the picture from the element's
       * box and need not apply a CSS transform on top.
       *
       * So the element's BOX is made the cropped size: wide enough to cover the slot, times the crop,
       * at the file's own aspect, centred, with the slot's `overflow: hidden` taking the excess. That
       * is the same picture the transform drew on a desktop, pixel for pixel, expressed in the one
       * thing every way of drawing a video honours — where the element is and how big it is. The
       * element's aspect is the file's, so the fit has nothing left to decide. 16:9 until the file
       * says otherwise, which is what IMDb encodes everything into. */
      const place = () => {
        if (!layoutCrop || done || !el) return;
        const bw = slot.clientWidth, bh = slot.clientHeight;
        if (!bw || !bh) return;
        const a = v.videoWidth > 0 && v.videoHeight > 0 ? v.videoWidth / v.videoHeight : 16 / 9;
        /* The bands `coverAspect` pushes out are a 16:9 file's. An old 4:3 file may hold a 16:9 picture
         * inside its own bands instead (Paycheck's), which the cover alone already trims. */
        const w = Math.max(bw, bh * a, a > 1.7 ? bh * coverAspect : 0) * cropScale;
        const h = w / a;
        v.style.width = `${w}px`;
        v.style.height = `${h}px`;
        v.style.left = `${(bw - w) / 2}px`;
        v.style.top = `${(bh - h) / 2}px`;
      };
      place();
      if (layoutCrop) {
        v.addEventListener('loadedmetadata', place);
        if (typeof ResizeObserver === 'function') { resizeObs = new ResizeObserver(place); resizeObs.observe(slot); }
      }

      const show = () => {
        if (revealed.current || done) return;
        revealed.current = true;
        stopWatch();
        if (revealTimer) { window.clearTimeout(revealTimer); revealTimer = 0; }
        if (videoRef.current !== v) return;
        v.classList.add('on');
        trailerLog(`SHOWN at ${v.currentTime.toFixed(1)}s of it`);
        hero?.classList.remove('trailer-soon');
        hero?.classList.add('has-trailer');
        /* SOUND ARRIVES WITH THE PICTURE, and this line is the whole of that. It used to be
         * applied the moment play() resolved, which is seconds earlier: the reveal deliberately
         * waits for `revealAt` of ACTUAL playback (see onTime), so a preview announced itself out
         * of a still poster and the trailer only faded up afterwards. Whatever the file is doing
         * before this point, the viewer is still looking at artwork, so it plays silently. */
        if (soundRef.current && fadeSoundRef.current > 0) {
          v.volume = 0;
          v.muted = false;
          rampVolume(v, 1, fadeSoundRef.current);
        } else muteFnRef.current?.(!soundRef.current);
        onShownRef.current?.(true);
      };

      /* Played through once, then gone — the same rule as the embed. A row left resting must not
       * loop a trailer at someone indefinitely; the artwork comes back and the shelf goes quiet. */
      const teardown = () => {
        if (done) return;
        done = true;
        stopWatch();
        if (revealTimer) { window.clearTimeout(revealTimer); revealTimer = 0; }
        if (holdTimer) { window.clearTimeout(holdTimer); holdTimer = 0; }
        v.removeEventListener('timeupdate', onTime);
        v.removeEventListener('seeking', onSeeking);
        v.removeEventListener('ended', teardown);
        v.removeEventListener('error', fail);
        v.removeEventListener('pause', onPause);
        v.removeEventListener('loadedmetadata', place);
        resizeObs?.disconnect(); resizeObs = null;
        detachListeners = null;
        if (usedShared) {
          /* The element belongs to the whole app, not to this row. Hand it back: the picture goes
           * now, and the pipeline is released once nothing has navigated for a moment. Destroying it
           * here would defeat the entire point of sharing one. */
          releasePreview(slotIdRef.current);
        } else {
          try { v.pause(); v.removeAttribute('src'); v.load(); } catch { /* ignore */ }
          v.remove();
        }
        if (videoRef.current === v) videoRef.current = null;
        hero?.classList.remove('has-trailer', 'trailer-soon');
        if (revealed.current) onShownRef.current?.(false);
      };

      function fail() {
        if (done) return;
        const notify = onFailRef.current;
        teardown();
        notify?.();
      }

      /* MEASURED FROM WHERE PLAYBACK ACTUALLY BEGAN, not from zero — otherwise a preview that
       * starts a minute in is already "past" the reveal threshold on its first frame, and the
       * fade-up would land on whatever the seek happened to leave on screen. `origin` is latched
       * from the first time we see the clock move, so it is right whether the seek took effect,
       * was clamped by the browser, or was refused outright and the file played from the top. */
      let origin: number | null = null;
      /* Dropped on every seek, because a `timeupdate` can be delivered mid-seek: latching the
       * origin off one of those would record the position we are LEAVING, and the jump to the
       * target would then read as half a minute of instant progress and reveal on the spot. */
      function onSeeking() { origin = null; }

      /* THE ONE WAY UNMUTING CAN GO WRONG, ANSWERED IN PLACE. Chromium's policy is that an
       * element which began playing muted without user activation is PAUSED if it is later
       * unmuted — and the row does exactly that, on the frame the red button is pressed. The
       * press itself grants activation, so this should not fire; what it covers is the set whose
       * activation has lapsed, or a policy stricter than the one documented. Going back to muted
       * and resuming turns the worst case into "the button appeared not to work", instead of a
       * billboard that silently freezes on the frame the viewer asked for sound. */
      function onPause() {
        if (done || v.ended || v.muted) return;
        v.muted = true;
        const r = v.play();
        if (r && typeof r.catch === 'function') r.catch(() => { /* nothing left to try */ });
      }
      function onTime() {
        if (v.seeking) return;
        if (origin === null) { origin = v.currentTime; return; }
        if (v.currentTime - origin >= revealAt && (!roll || performance.now() >= playAt)) show();
      }

      /* WATCHED PER FRAME, NOT PER `timeupdate`.
       *
       * `timeupdate` is specified as "about 4 to 66 times a second" and browsers sit at the slow
       * end — ~4Hz in practice, so a 250ms quantum on a 300ms threshold. Measured on this row:
       * the video reached `playing` at 2965ms and the reveal landed at 3492ms, and essentially
       * all of that 527ms was waiting for the next tick to notice a threshold already crossed.
       *
       * `requestVideoFrameCallback` fires once per PRESENTED frame, which is both the finest
       * resolution available and the honest one — it says a frame has actually been painted, not
       * that a clock advanced. It is Chromium 83, inside the 87 floor this build targets, and
       * `rAF` covers anything older. `timeupdate` stays wired as the backstop for the case both
       * are throttled (a backgrounded tab presents no frames and runs no rAF). */
      let rafId = 0;
      let vfcId = 0;
      const hasVfc = typeof (v as HTMLVideoElement & { requestVideoFrameCallback?: unknown }).requestVideoFrameCallback === 'function';
      type WithVfc = HTMLVideoElement & {
        requestVideoFrameCallback: (cb: () => void) => number;
        cancelVideoFrameCallback: (id: number) => void;
      };
      const tick = () => {
        if (done || revealed.current) return;
        onTime();
        if (revealed.current) return;
        if (hasVfc) vfcId = (v as WithVfc).requestVideoFrameCallback(tick);
        else rafId = requestAnimationFrame(tick);
      };
      const stopWatch = () => {
        if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
        if (vfcId && hasVfc) { try { (v as WithVfc).cancelVideoFrameCallback(vfcId); } catch { /* ignore */ } vfcId = 0; }
      };
      tick();

      /* `canplay` can come for the top of the file before the seek has been asked for. */
      const onCanPlay = () => {
        if (v.seeking || v.readyState < 3 || !begun) return;
        if (loadFrom) trailerLog(`ready ${v.videoWidth}px`);
        loaded(true);
      };
      let begun = false;
      loadFrom = performance.now();
      v.addEventListener('canplay', onCanPlay);
      /* An LG set says `canplay` before the seek is done and not again after it: without these a file
       * that was early was put down as one that never came, and the next one asked for smaller. */
      v.addEventListener('seeked', onCanPlay);
      v.addEventListener('playing', onCanPlay);
      v.addEventListener('timeupdate', onTime);
      v.addEventListener('seeking', onSeeking);
      v.addEventListener('ended', teardown);
      v.addEventListener('error', fail);
      v.addEventListener('pause', onPause);
      detachListeners = () => {
        v.removeEventListener('canplay', onCanPlay);
        v.removeEventListener('seeked', onCanPlay);
        v.removeEventListener('playing', onCanPlay);
        v.removeEventListener('timeupdate', onTime);
        v.removeEventListener('seeking', onSeeking);
        v.removeEventListener('ended', teardown);
        v.removeEventListener('error', fail);
        v.removeEventListener('pause', onPause);
        v.removeEventListener('loadedmetadata', start);
        v.removeEventListener('loadedmetadata', place);
      };


      const start = () => {
        if (done) return;   // torn down while we waited on metadata
        /* Seek before playing, and only somewhere the file actually goes. The guard is the honest
         * part: `runtime` comes from IMDb's metadata and the file is the file, so a mismatch must
         * not park us in the dead air at the end (or past it, where some browsers simply stall).
         * Anything that does not leave a comfortable tail plays from the top instead. */
        if (startAt > 0 && Number.isFinite(v.duration) && startAt < v.duration - 10) {
          try { v.currentTime = startAt; } catch { /* a browser that refuses just plays from 0 */ }
        }
        begun = true;
        openedMs = performance.now() - loadFrom;
        trailerLog('file opened');
        onCanPlay();
        // Muted autoplay is permitted everywhere, but a set can still refuse (power saving, an
        // ancient policy); treat a rejection as this engine failing rather than a dead billboard.
        // Muted autoplay is permitted everywhere, but a set can still refuse; a rejection is this
        // engine failing. Sound is NOT applied here — it waits for the reveal, see `show`.
        const play = () => {
          holdTimer = 0;
          if (done) return;
          const p = v.play();
          if (p && typeof p.catch === 'function') p.catch(() => fail());
        };
        // Seeked already, so the countdown is spent buffering the second the preview opens on.
        const wait = roll ? 0 : playAt - performance.now();
        if (wait > 0) holdTimer = window.setTimeout(play, wait);
        else play();
      };
      if (v.readyState >= 1) start();
      else v.addEventListener('loadedmetadata', start, { once: true });

      /* The fallback is for a video that plays without reporting it, not for one still loading: that
       * was a frozen frame over the artwork (a slow connection, 9s after the rest). It waits on. */
      const fallback = () => {
        if (v.readyState >= 3 && !v.seeking && !v.paused) { trailerLog('clock not moving: shown anyway'); show(); }
        else revealTimer = window.setTimeout(fallback, roll ? 200 : 500);
      };
      revealTimer = window.setTimeout(fallback, holdMs + (roll ? ROLL_FALLBACK : REVEAL_FALLBACK));
    }, mountDelay);

    /* The effect's cleanup, and what the hook's `leave` runs early: a caller that must not render inside
     * a press takes the trailer away by hand and tells React after the movement. Once, whoever is first. */
    let left = false;
    const leave = () => {
      if (left) return;
      left = true;
      /* Latching `done` here is what stops the per-frame watcher above. This path does NOT run
       * `teardown` (it predates it and tears the element down itself), so without this the `rAF`
       * fallback would keep rescheduling against a removed element for the life of the page. The
       * `requestVideoFrameCallback` path self-stops — a detached, paused video presents no
       * frames — which is exactly the kind of difference that leaks only on old hardware. */
      done = true;
      loaded(false);
      window.clearTimeout(mountTimer);
      if (revealTimer) window.clearTimeout(revealTimer);
      if (holdTimer) window.clearTimeout(holdTimer);
      resizeObs?.disconnect(); resizeObs = null;
      if (el) {
        /* SPLIT IN TWO, AND THE SPLIT IS THE POINT. This cleanup runs inside the React commit for
         * the keypress the viewer is watching, so whatever happens here happens on that frame.
         *
         * IMMEDIATE — detaching the element. It is one DOM removal, it is cheap, and it is what
         * brings the artwork back. Deferring it would leave the trailer's last frame sitting on the
         * billboard under the next title's name for up to 200ms, which reads as a bug.
         *
         * DEFERRED — pause/unset-src/load, the platform media calls that actually give the decoder
         * back. This is the expensive half and none of it is visible, so it goes to idle time. It is
         * forced to run synchronously the instant any other surface claims the pipeline, so the
         * decoder is never double-booked. */
        if (detachListeners) { detachListeners(); detachListeners = null; }
        if (usedShared) {
          /* Shared element: hide now, release the pipeline after the movement settles. It is NOT
           * removed from the document here — the next row re-parents the same element. */
          releasePreview(slotIdRef.current);
        } else {
          const dying = el;
          dying.remove();
          releasePreviewSlot(slotIdRef.current, () => {
            try { dying.pause(); dying.removeAttribute('src'); dying.load(); } catch { /* ignore */ }
          }, calm);
        }
      }
      videoRef.current = null;
      hero?.classList.remove('has-trailer', 'trailer-soon');
      if (revealed.current) onShownRef.current?.(false);
    };
    leaveRef.current = leave;
    return leave;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, restartKey]);

  /* The caller's switch, applied to a preview that is already running. Deliberately does NOT
   * touch the mount effect above — this is a property of the element, not of the src, and the
   * one thing pressing the button must never do is restart the trailer. Skipped entirely when
   * the caller owns no sound state (the modal), which keeps `toggleMute` the only writer there. */
  useEffect(() => {
    if (soundOpt === undefined) return;
    setMuted(!soundOpt);
    muteFnRef.current?.(!soundOpt);
  }, [soundOpt]);

  const toggleMute = () => setMuted((m) => { const nm = !m; muteFnRef.current?.(nm); return nm; });
  /** Take the playing trailer's sound down to silence over `ms` — the caller's picture fade-out runs
   *  alongside it, and the element itself is left playing until the caller moves on. */
  const fadeOutSound = useCallback((ms: number) => {
    const v = videoRef.current;
    if (v && !v.muted) rampVolume(v, 0, ms);
  }, []);
  /** Take the trailer away at once — picture, sound and all — ahead of the render that drops `src`. */
  const leave = useCallback(() => leaveRef.current?.(), []);
  return { muted, toggleMute, fadeOutSound, leave };
}
