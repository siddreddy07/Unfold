import { report } from './trace';
import { silentClip, speakingSeconds, type Clip, type Source } from './narrator';

/** One spoken sentence: the sound, and when each word starts, in seconds. */
export interface Speech { audio: Blob; words: [number, string][] }
export type Synth<T = Speech> = (text: string) => Promise<T>;
export class VoiceBusy extends Error {
  constructor(public retryAt: number) { super('The voice service limit is reached'); }
}

/** Where scripts/voice-server.py listens. A hosted server is set at build time, and also goes in the CSP. */
export const VOICE_URL: string = import.meta.env?.VITE_VOICE_URL || 'http://127.0.0.1:5050';

export const VOICES: [id: string, name: string][] = [
  ['en-US-AvaNeural', 'Ava (US)'], ['en-US-AndrewNeural', 'Andrew (US)'],
  ['en-IN-NeerjaNeural', 'Neerja (India)'], ['en-IN-PrabhatNeural', 'Prabhat (India)'],
  ['en-GB-SoniaNeural', 'Sonia (UK)'],
];

export async function edge(text: string, voice: string): Promise<Speech> {
  const res = await fetch(`${VOICE_URL}/speak`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text, voice }), signal: AbortSignal.timeout(25_000),
  }).catch(() => { throw new Error('The voice server is not running. Start it with: npm run voice'); });
  if (res.status === 429) throw new VoiceBusy(Date.now() + Number(res.headers.get('retry-after') || 30) * 1000);
  if (!res.ok) throw new Error(`The voice server could not speak that (${res.status})`);
  const { audio, words } = await res.json();
  return { audio: new Blob([Uint8Array.from(atob(audio), (c) => c.charCodeAt(0))], { type: 'audio/mpeg' }), words };
}

/** Requests go one at a time, this far apart. */
export const GAP = 1200;
/** A short wait is sat out; a longer one falls back to captions. */
const PATIENCE = 20_000, KEPT = 120;
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/** Rate limits a voice service and keeps what it has made, so replaying a lesson asks for nothing. */
export function limited<T>(synth: Synth<T>, gap = GAP): Synth<T> {
  const made = new Map<string, Promise<T>>();
  let line: Promise<unknown> = Promise.resolve(), last = 0, blockedUntil = 0;
  const ask = async (text: string) => {
    for (let again = true; ; again = false) {
      if (blockedUntil - Date.now() > PATIENCE) throw new VoiceBusy(blockedUntil);
      await sleep(Math.max(0, last + gap - Date.now(), blockedUntil - Date.now()));
      last = Date.now();
      try {
        return await synth(text);
      } catch (error) {
        if (!(error instanceof VoiceBusy)) throw error;
        blockedUntil = error.retryAt;
        if (!again) throw error;
      }
    }
  };
  return (text) => {
    let audio = made.get(text);
    if (audio) return audio;
    audio = line.then(() => ask(text));
    line = audio.catch(() => {});
    made.set(text, audio);
    // A failure is not worth keeping.
    audio.catch(() => made.delete(text));
    if (made.size > KEPT) made.delete(made.keys().next().value!);
    return audio;
  };
}

/** Where each spoken word begins in the sentence, so the captions land exactly on the voice. */
export function marks(text: string, words: Speech['words']): [time: number, at: number][] {
  let from = 0;
  return words.flatMap(([time, word]): [number, number][] => {
    const at = text.indexOf(word, from);
    if (at < 0) return [];
    from = at + word.length;
    // Back to the start of the written word, past any quote or bracket.
    return [[time, text.lastIndexOf(' ', at) + 1]];
  });
}

async function audioClip({ audio: blob, words }: Speech, text: string): Promise<Clip> {
  const url = URL.createObjectURL(blob), audio = new Audio(url);
  await new Promise<void>((ok, fail) => {
    audio.onloadedmetadata = () => ok();
    audio.onerror = () => { URL.revokeObjectURL(url); fail(new Error('The voice service sent audio that cannot be played')); };
  });
  const starts = marks(text, words);
  return {
    // Some streamed files do not say how long they are.
    duration: Number.isFinite(audio.duration) ? audio.duration : speakingSeconds(text),
    time: () => (audio.ended ? Infinity : audio.currentTime),
    at: starts.length ? () => starts.findLast(([time]) => time <= audio.currentTime)?.[1] ?? 0 : undefined,
    play: () => (audio.ended ? undefined : audio.play()),
    pause: () => audio.pause(),
    stop: () => { audio.pause(); URL.revokeObjectURL(url); },
    setRate: (rate) => { audio.defaultPlaybackRate = audio.playbackRate = rate; },
    setMuted: (muted) => { audio.muted = muted; },
  };
}

/** One limited queue for each voice. */
const queues = new Map<string, Synth>();
let chosen = VOICES[0][0];
export const chooseVoice = (id: string) => { chosen = VOICES.some(([v]) => v === id) ? id : VOICES[0][0]; };
function say(text: string) {
  const voice = chosen;
  const queue = queues.get(voice) ?? limited((t) => edge(t, voice));
  queues.set(voice, queue);
  return queue(text);
}

export const source: Source = {
  load: async (text) => {
    let step = 'making the voice';
    try {
      const speech = await say(text);
      step = 'playing the sound';
      return await audioClip(speech, text);
    } catch (error) {
      report('Explain', step, error);
      throw error;
    }
  },
  prefetch: (text) => void say(text).catch(() => {}),
};
