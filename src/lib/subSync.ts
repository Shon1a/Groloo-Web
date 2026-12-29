/* SUBTITLES PUT IN TIME BY LISTENING TO THE FILM.
 *
 * A subtitle add-on's file was made for some copy of the film, often not this one: a different cut, a studio
 * logo more, a television speed. So short stretches of this copy's sound are read, from the scene being
 * watched on, a small network says where somebody is speaking (speechNet), and the lines are slid until
 * they are up while somebody is (subMatch). From the scene being watched, not across the whole film: copies
 * are often cut differently in one place, and then no single shift is right for all of it.
 *
 * IT NEEDS TO READ THE FILE, which a page may only do when the file's host allows it (see lib/browserDemux).
 * Where it does not, or the file is a live-made stream, the answer is 'blocked' and the player offers the
 * timing by hand. The sound sits between the pictures in the file, so what is read costs about as much as
 * playing it would: MAX_BYTES holds that down, and it waits while the film itself is short of buffer. */

import { ALL_FORMATS, AudioBufferSink, EncodedPacketSink, Input, CustomSource, type InputAudioTrack } from 'mediabunny';
import { readThrough } from './streamingServer';
import { decodeToPcm, decoderLoaded, needsWasmDecoder } from './wasmAudio';
import { IS_PACKAGED, WEB_ORIGIN, asset } from './packaged';
import { isSure, type CueTime, type SubMatch, type SubTiming } from './subMatch';
import { SPEECH_RATE } from './speechNet';
import SyncWorker from './subSync.worker?worker&inline';

const LEN = 30, PITCH = 50;                 // seconds listened to, and from one start to the next
const FIRST = 4, MOST = 10;                 // stretches before the first answer is believed, and in all
const OPENING = 60;                         // logos and music: a film just begun is listened to from here
const MAX_BYTES = { auto: 200e6, asked: 500e6 };
const BUFFER_OK = 5;                        // seconds the film must have in hand before more is read (Chrome keeps about 10)

export type SyncResult = ({ kind: 'synced' } & SubTiming) | { kind: 'unsure' | 'blocked' };

interface SyncJobInput {
  url: string; video: HTMLVideoElement; vtt: string; audioIndex: number;
  /** The viewer pressed for it: it may cost more. */
  asked: boolean; signal: AbortSignal;
}

/** The lines somebody says, as times: a [door slams] or a ♪ is not speech. */
export function cueTimes(vtt: string): CueTime[] {
  const out: CueTime[] = [];
  for (const block of vtt.split(/\n{2,}/)) {
    const lines = block.split('\n');
    const at = lines.findIndex((l) => l.includes('-->'));
    if (at < 0) continue;
    const text = lines.slice(at + 1).join(' ').replace(/<[^>]*>|\{\\[^}]*\}/g, '').trim();
    if (!text || /^[[(♪#].*[\])♪#]$/.test(text)) continue;
    const [a, b] = lines[at].split('-->').map(seconds);
    if (b > a) out.push([a, b]);
  }
  return out.sort((x, y) => x[0] - y[0]);
}
const STAMP = /(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{3})/;
const seconds = (s: string) => {
  const m = STAMP.exec(s);
  return m ? +(m[1] ?? 0) * 3600 + +m[2] * 60 + +m[3] + +m[4] / 1000 : NaN;
};
const stamp = (t: number) => {
  const ms = Math.max(0, Math.round(t * 1000)), p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)}.${p(ms % 1000, 3)}`;
};
/** The file with every line moved. One that would end before the film starts is left out. */
export function retime(vtt: string, { offset, rate }: SubTiming): string {
  if (!offset && rate === 1) return vtt;
  return vtt.split(/\n{2,}/).map((block) => {
    const lines = block.split('\n');
    const at = lines.findIndex((l) => l.includes('-->'));
    if (at < 0) return block;
    const [a, b] = lines[at].split('-->');
    const to = seconds(b) * rate + offset;
    if (!(to > 0)) return '';
    lines[at] = `${stamp(seconds(a) * rate + offset)} --> ${stamp(to)}${b.replace(/^\s*[\d:.,]+/, '')}`;
    return lines.join('\n');
  }).filter(Boolean).join('\n\n');
}

/** One mono 16kHz piece of any sound, by the browser's own resampler. */
async function toMono(parts: { at: number; buffer: AudioBuffer }[], secs: number): Promise<Float32Array> {
  const ctx = new OfflineAudioContext(1, Math.round(secs * SPEECH_RATE), SPEECH_RATE);
  for (const { at, buffer } of parts) {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);
    if (at >= 0) src.start(at); else if (-at < buffer.duration) src.start(0, -at);
  }
  return (await ctx.startRendering()).getChannelData(0);
}

const ADTS_RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000];
/** AAC as it sits in a film has no headers of its own; with them any browser's decoder takes it. */
function adts(packets: Uint8Array[], rate: number, channels: number): Uint8Array {
  const out = new Uint8Array(packets.reduce((n, p) => n + p.byteLength + 7, 0));
  const freq = ADTS_RATES.indexOf(rate), ch = channels === 8 ? 7 : channels;
  let o = 0;
  for (const p of packets) {
    const len = p.byteLength + 7;
    out.set([0xff, 0xf1, (1 << 6) | (freq << 2) | (ch >> 2), ((ch & 3) << 6) | (len >> 11), (len >> 3) & 255, ((len & 7) << 5) | 31, 0xfc], o);
    out.set(p, o + 7);
    o += len;
  }
  return out;
}

/** The file, by the piece. The library's own reader (UrlSource) runs up to 16MB ahead of what is asked,
 *  which is right for playing and twice the cost for a stretch here and a stretch there. */
const PIECE = 512 * 1024, HELD = 16;
function pieces(url: string, signal: AbortSignal) {
  let size = 0, read = 0;
  const held = new Map<number, Promise<Uint8Array>>();
  const get = async (range: string, run: AbortSignal) => {
    const r = await fetch(url, { headers: { Range: range }, signal: run });
    if (r.status !== 206) throw new Error(`range ${r.status}`);
    return r;
  };
  const piece = (n: number) => {
    let p = held.get(n);
    if (p) held.delete(n);                    // back in as the latest
    else {
      p = get(`bytes=${n * PIECE}-${Math.min(size, (n + 1) * PIECE) - 1}`, signal)
        .then((r) => r.arrayBuffer()).then((b) => { read += b.byteLength; return new Uint8Array(b); });
      p.catch(() => held.delete(n));
      if (held.size >= HELD) held.delete(held.keys().next().value!);
    }
    held.set(n, p);
    return p;
  };
  const source = new CustomSource({
    maxCacheSize: 8e6,
    getSize: async () => {
      // "All of it, from the start", dropped at its headers: their length is one a page may always read.
      const head = new AbortController();
      const stop = () => head.abort();
      signal.addEventListener('abort', stop, { once: true });
      try { size = Number((await get('bytes=0-', head.signal)).headers.get('Content-Length')); } finally { stop(); signal.removeEventListener('abort', stop); }
      if (!(size > 0)) throw new Error('no length');
      return size;
    },
    read: async (start, end) => {
      const out = new Uint8Array(end - start);
      for (let n = Math.floor(start / PIECE); n * PIECE < end; n++) {
        const p = await piece(n), at = n * PIECE;
        out.set(p.subarray(Math.max(0, start - at), end - at), Math.max(0, at - start));
      }
      return out;
    },
  });
  return { source, bytes: () => read };
}

type Listen = (from: number, secs: number) => Promise<Float32Array | null>;

/** How this track's sound can be had here, or null: the browser's decoder, the page's own for Dolby and DTS
 *  (32MB, so not by itself on a file nobody asked about), or AAC dressed for browsers without WebCodecs. */
async function listener(track: InputAudioTrack, asked: boolean): Promise<Listen | null> {
  const codec = track.codec ?? '';
  if (typeof AudioDecoder !== 'undefined' && await track.canDecode().catch(() => false)) {
    const sink = new AudioBufferSink(track);
    return async (from, secs) => {
      const parts: { at: number; buffer: AudioBuffer }[] = [];
      for await (const b of sink.buffers(from, from + secs)) parts.push({ at: b.timestamp - from, buffer: b.buffer });
      return parts.length ? toMono(parts, secs) : null;
    };
  }
  const wasm = needsWasmDecoder(codec);
  if (wasm ? !asked && !decoderLoaded() : codec !== 'aac' || ADTS_RATES.indexOf(track.sampleRate) < 0) return null;
  const sink = new EncodedPacketSink(track);
  return async (from, secs) => {
    const first = await sink.getPacket(from);
    if (!first) return null;
    const data: Uint8Array[] = [];
    for await (const p of sink.packets(first)) {
      if (p.timestamp >= from + secs) break;
      data.push(p.data);
    }
    const at = first.timestamp - from;
    if (wasm) {
      const pcm = await decodeToPcm(codec, data, SPEECH_RATE);
      const skip = Math.max(0, Math.round(-at * SPEECH_RATE));
      const out = new Float32Array(Math.round(secs * SPEECH_RATE));
      const lead = Math.min(out.length, Math.max(0, Math.round(at * SPEECH_RATE)));
      out.set(pcm.subarray(skip, skip + out.length - lead), lead);
      return out;
    }
    const bytes = adts(data, track.sampleRate, track.numberOfChannels);
    const buffer = await new OfflineAudioContext(1, 1, SPEECH_RATE).decodeAudioData(bytes.buffer as ArrayBuffer);
    return toMono([{ at, buffer }], secs);
  };
}

const ahead = (v: HTMLVideoElement) => {
  for (let i = 0; i < v.buffered.length; i++) {
    if (v.currentTime >= v.buffered.start(i) - 0.25 && v.currentTime <= v.buffered.end(i)) {
      return v.buffered.end(i) >= v.duration - 1 ? Infinity : v.buffered.end(i) - v.currentTime;
    }
  }
  return 0;
};
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

let netFile: Promise<ArrayBuffer> | null = null;
const loadNet = () => {
  // Not in the packaged app: fetched from the site, as the Dolby decoder is.
  netFile ??= fetch(IS_PACKAGED ? `${WEB_ORIGIN}/sync/speech.bin` : asset('/sync/speech.bin'))
    .then((r) => { if (!r.ok) throw new Error(`speech.bin ${r.status}`); return r.arrayBuffer(); })
    .catch((e) => { netFile = null; throw e; });
  return netFile;
};

export async function syncSubs({ url, video, vtt, audioIndex, asked, signal }: SyncJobInput): Promise<SyncResult> {
  const cues = cueTimes(vtt);
  if (cues.length < 20) return { kind: 'unsure' };
  let input: Input | null = null;
  let worker: Worker | null = null;
  const stop = () => { if (signal.aborted) throw new DOMException('stopped', 'AbortError'); };
  try {
    const { source, bytes } = pieces(readThrough(url), signal);
    input = new Input({ source, formats: ALL_FORMATS });
    const file = input;
    signal.addEventListener('abort', () => file.dispose(), { once: true });   // drops what is still being read
    const tracks = await input.getAudioTracks();
    // The one being heard, else any that can be: they are all cut to the same picture.
    let listen: Listen | null = null;
    for (const t of [tracks[audioIndex], ...tracks.filter((_, i) => i !== audioIndex)]) {
      if (t && (listen = await listener(t, asked))) break;
    }
    stop();
    if (!listen) return { kind: 'blocked' };
    const net = await loadNet();
    stop();
    worker = new SyncWorker();
    const w = worker;
    w.postMessage({ net, cues });
    const hear = (from: number, pcm: Float32Array) => new Promise<SubMatch>((res, rej) => {
      w.onmessage = (e: MessageEvent<SubMatch>) => res(e.data);
      w.onerror = (e) => rej(new Error(e.message));
      w.postMessage({ from, pcm }, [pcm.buffer]);
    });

    const dur = video.duration || await input.computeDuration();
    // Near the end there is nothing left to listen ahead to: the same stretch, further back.
    const start = Math.max(0, Math.min(Math.max(video.currentTime, OPENING), dur - MOST * PITCH));
    for (let i = 0; i < MOST; i++) {
      for (let s = 0; ahead(video) < BUFFER_OK && !video.ended && s < 60; s++) { stop(); await wait(500); }
      stop();
      if (bytes() > MAX_BYTES[asked ? 'asked' : 'auto']) break;
      const from = start + i * PITCH;
      if (from + LEN > dur) break;
      const pcm = await listen(from, LEN);
      stop();
      if (!pcm) continue;
      const m = await hear(from, pcm);
      stop();
      if (import.meta.env.DEV) console.info('[subsync]', i + 1, m, Math.round(bytes() / 1e6) + 'MB');
      if (i + 1 >= FIRST && isSure(m)) return { kind: 'synced', offset: m.offset, rate: m.rate };
    }
    return { kind: 'unsure' };
  } catch (e) {
    if (signal.aborted) throw e;
    if (import.meta.env.DEV) console.info('[subsync] cannot listen:', (e as Error).message);
    return { kind: 'blocked' };
  } finally {
    worker?.terminate();
    input?.dispose();
  }
}

/* ---- WHAT WAS FOUND, OR SET BY HAND, IS KEPT, per film, copy (its length tells copies apart) and file. ---- */
const KEPT = 'groloo.subtiming.v1', KEPT_MAX = 100;
const readKept = (): Record<string, SubTiming> => {
  try { return JSON.parse(localStorage.getItem(KEPT) || '{}') || {}; } catch { return {}; }
};
export const timingKey = (media: string | undefined, dur: number, subUrl: string) =>
  (media && dur > 0 ? `${media}|${Math.round(dur)}|${subUrl}` : null);
export const loadTiming = (key: string | null): SubTiming | null => (key ? readKept()[key] ?? null : null);
export function saveTiming(key: string | null, timing: SubTiming) {
  if (!key) return;
  const all = readKept();
  delete all[key];
  all[key] = timing;
  const keys = Object.keys(all);
  for (const k of keys.slice(0, Math.max(0, keys.length - KEPT_MAX))) delete all[k];
  try { localStorage.setItem(KEPT, JSON.stringify(all)); } catch { /* full */ }
}
