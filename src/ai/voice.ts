import { kept } from './kept';
import { report } from './trace';
import { choiceOf, edge, loadVoice, SERVICES, VoiceBusy, VOICES, type ServiceId, type Speech, type Synth } from './tts';
import { silentClip, speakingSeconds, type Clip, type Source } from './narrator';

export { edge, VoiceBusy, VOICES };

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

/** The first voice each service offers, by key, so it is asked for once. */
const firsts = new Map<string, Promise<string>>();
/** The voice that speaks: the one chosen, or else the first of those the service in use offers. */
export function voiceFor(id: ServiceId, key: string, voice: string): Promise<string> {
  if (voice) return Promise.resolve(voice);
  const service = SERVICES[id];
  if (service.stock) return Promise.resolve(service.stock[0].id);
  let first = firsts.get(`${id}|${key}`);
  if (!first) {
    const none = () => new Error(`${service.name} offered no voice. Paste a voice ID in Settings`);
    first = service.voices!(key).then(
      (found) => { if (!found[0]) throw none(); return found[0].id; },
      (error) => { report('Explain', `asking ${service.name} for a voice`, error); throw none(); },
    );
    firsts.set(`${id}|${key}`, first);
    first.catch(() => firsts.delete(`${id}|${key}`));
  }
  return first;
}

/** One limited queue for each voice. */
const queues = new Map<string, Synth>();
let chosen = VOICES[0][0];
export const chooseVoice = (id: string) => { chosen = VOICES.some(([v]) => v === id) ? id : VOICES[0][0]; };
async function say(text: string): Promise<Speech> {
  const config = await loadVoice(), id = config.provider;
  const own = id === 'edge' ? null : choiceOf(config, id);
  if (own) own.voice = await voiceFor(id as ServiceId, own.key, own.voice);
  const name = own ? `${id}|${own.voice}|${own.model}` : chosen;
  // A new key starts a new queue, so an old refusal does not stick.
  const slot = own ? `${name}|${own.key}` : name;
  let queue = queues.get(slot);
  if (!queue) {
    const voice = chosen;
    queue = limited(own ? (t: string) => kept(`${name}|${t}`, () => SERVICES[id as ServiceId].speak(t, own)) : (t: string) => edge(t, voice));
    queues.set(slot, queue);
  }
  return queue(text);
}

/** What the service is asked to say: the sentence, led by its mood if it has one. */
const spoken = (text: string, mood?: string) => (mood ? `[${mood}] ${text}` : text);

export const source: Source = {
  load: async (text, mood) => {
    let step = 'making the voice';
    try {
      const speech = await say(spoken(text, mood));
      step = 'playing the sound';
      const clip = await audioClip(speech, text);
      // Paid sound is new only the first time it is heard. Edge is free, so nothing is said of it.
      if ((await loadVoice()).provider !== 'edge') clip.saved = !speech.fresh;
      speech.fresh = false;
      return clip;
    } catch (error) {
      report('Explain', step, error);
      throw error;
    }
  },
  prefetch: (text, mood) => void say(spoken(text, mood)).catch(() => {}),
};
