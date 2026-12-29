/* HOW LIKELY SOMEBODY IS SPEAKING, every 32ms of 16kHz sound: the Silero VAD v5 network (MIT licence,
 * github.com/snakers4/silero-vad), run in plain JavaScript. Its usual runtime is a 15MB WebAssembly build
 * older sets cannot start; the network itself is a spectrum, four small convolutions and one LSTM, and its
 * numbers are 487KB (public/sync/speech.bin: per tensor a float32 scale, then int16s padded to four bytes).
 * Checked against that runtime on twenty minutes of film: .0005 apart on average, .01 at most. */

export const SPEECH_RATE = 16000;
/** Samples per answer: 32ms. */
export const SPEECH_FRAME = 512;
const CONTEXT = 64, N = 256, HOP = 128, BINS = 129, H = 128;

/** Shapes in the file's order: four convolutions (out, in, stride), the LSTM, the last layer. */
const CONVS: [number, number, number][] = [[128, BINS, 1], [64, 128, 2], [64, 64, 2], [128, 64, 1]];

export type SpeechNet = (pcm: Float32Array) => Float32Array;

export function speechNet(file: ArrayBuffer): SpeechNet {
  let at = 0;
  const read = (n: number) => {
    const scale = new DataView(file).getFloat32(at, true);
    const q = new Int16Array(file, at + 4, n);
    at += 4 + n * 2;
    if (at % 4) at += 2;
    return Float32Array.from(q, (x) => x * scale);
  };
  const convs = CONVS.map(([out, inp, stride]) => ({ out, inp, stride, w: read(out * inp * 3), b: read(out) }));
  const wi = read(4 * H * H), wh = read(4 * H * H), bi = read(4 * H), bh = read(4 * H);
  const lw = read(H), lb = read(1)[0];

  const hann = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  const cos = Float32Array.from({ length: N / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / N));
  const sin = Float32Array.from({ length: N / 2 }, (_, i) => -Math.sin((2 * Math.PI * i) / N));
  const rev = Uint8Array.from({ length: N }, (_, i) => { let r = 0; for (let b = 0; b < 8; b++) if (i & (1 << b)) r |= 128 >> b; return r; });
  const re = new Float32Array(N), im = new Float32Array(N);
  /** One column of the spectrum: |FFT| of a windowed 256-sample slice, written to `out` at `col` of 4. */
  const column = (x: Float32Array, from: number, out: Float32Array, col: number) => {
    for (let i = 0; i < N; i++) { re[rev[i]] = x[from + i] * hann[i]; im[i] = 0; }
    for (let size = 2; size <= N; size *= 2) {
      const half = size / 2, step = N / size;
      for (let s = 0; s < N; s += size) {
        for (let k = 0; k < half; k++) {
          const a = s + k, b = a + half, c = cos[k * step], d = sin[k * step];
          const tr = re[b] * c - im[b] * d, ti = re[b] * d + im[b] * c;
          re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        }
      }
    }
    for (let k = 0; k < BINS; k++) out[k * 4 + col] = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
  };
  /** Width-3 convolution, one of padding each side, then ReLU. `x` is channel by channel, `len` wide. */
  const conv = (x: Float32Array, len: number, c: (typeof convs)[number]) => {
    const n = Math.ceil(len / c.stride), y = new Float32Array(c.out * n);
    for (let o = 0; o < c.out; o++) {
      for (let t = 0; t < n; t++) {
        const p = t * c.stride;
        let s = c.b[o];
        for (let i = 0, w = o * c.inp * 3, r = p; i < c.inp; i++, w += 3, r += len) {
          s += x[r] * c.w[w + 1];
          if (p > 0) s += x[r - 1] * c.w[w];
          if (p + 1 < len) s += x[r + 1] * c.w[w + 2];
        }
        y[o * n + t] = s > 0 ? s : 0;
      }
    }
    return y;
  };
  const sig = (x: number) => 1 / (1 + Math.exp(-x));

  return (pcm) => {
    const frames = Math.floor(pcm.length / SPEECH_FRAME), out = new Float32Array(frames);
    let h: Float32Array = new Float32Array(H), c: Float32Array = new Float32Array(H);
    // The frame with the 64 samples before it, and 64 mirrored after.
    const x = new Float32Array(CONTEXT + SPEECH_FRAME + 64);
    const end = CONTEXT + SPEECH_FRAME;
    const spec = new Float32Array(BINS * 4);
    const g = new Float32Array(4 * H);
    for (let f = 0; f < frames; f++) {
      const from = f * SPEECH_FRAME;
      for (let i = 0; i < end; i++) { const k = from + i - CONTEXT; x[i] = k < 0 ? 0 : pcm[k]; }
      for (let i = 0; i < 64; i++) x[end + i] = x[end - 2 - i];
      for (let t = 0; t < 4; t++) column(x, t * HOP, spec, t);
      let y: Float32Array = spec, len = 4;
      for (const cv of convs) { y = conv(y, len, cv); len = Math.ceil(len / cv.stride); }
      for (let i = 0; i < 4 * H; i++) {
        let s = bi[i] + bh[i];
        for (let k = 0, w = i * H; k < H; k++, w++) s += wi[w] * y[k] + wh[w] * h[k];
        g[i] = s;
      }
      const nh = new Float32Array(H), nc = new Float32Array(H);
      let s = lb;
      for (let k = 0; k < H; k++) {
        nc[k] = sig(g[H + k]) * c[k] + sig(g[k]) * Math.tanh(g[2 * H + k]);
        nh[k] = sig(g[3 * H + k]) * Math.tanh(nc[k]);
        if (nh[k] > 0) s += nh[k] * lw[k];
      }
      h = nh; c = nc;
      out[f] = sig(s);
    }
    return out;
  };
}
