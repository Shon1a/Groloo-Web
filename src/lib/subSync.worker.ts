import { matchSubs, SPEECH_STEP, type CueTime, type SpeechWindow } from './subMatch';
import { speechNet, SPEECH_FRAME, SPEECH_RATE, type SpeechNet } from './speechNet';

/* The two heavy halves of subtitle sync (lib/subSync), off the page's thread: the film plays on it. */
export type SyncJob = { net: ArrayBuffer; cues: CueTime[] } | { from: number; pcm: Float32Array };

let net: SpeechNet | null = null;
let cues: CueTime[] = [];
const windows: SpeechWindow[] = [];
const post = self as unknown as { postMessage: (m: unknown) => void };

self.onmessage = (e: MessageEvent<SyncJob>) => {
  const job = e.data;
  if ('net' in job) { net = speechNet(job.net); cues = job.cues; return; }
  if (!net) return;
  const p = net(job.pcm);
  const speech = new Float32Array(Math.floor(job.pcm.length / SPEECH_RATE / SPEECH_STEP));
  for (let i = 0; i < speech.length; i++) {
    speech[i] = p[Math.min(p.length - 1, Math.floor(((i + 0.5) * SPEECH_STEP * SPEECH_RATE) / SPEECH_FRAME))];
  }
  windows.push({ from: job.from, speech });
  post.postMessage(matchSubs(windows, cues));
};
